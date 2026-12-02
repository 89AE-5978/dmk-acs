'use strict';
/**
 * Roteador TR-069 simulado (CPE) para o laboratório do DMK ACS.
 *
 * Fala CWMP de verdade com o GenieACS (HTTP + SOAP): Inform, GetParameterNames,
 * GetParameterValues, SetParameterValues, Reboot, e atende o "connection request".
 * O modelo de dados vem de um perfil (cpe/perfis.js): caminho -> { v, t, w }.
 * Cada perfil pode ter "regras" que imitam o comportamento do firmware (ex.: recusar um
 * pedido com a falha 9003 "Invalid arguments").
 *
 * Sem dependências: só o Node.
 */
const http = require('node:http');
const { EventEmitter } = require('node:events');

const NS = 'xmlns:soap-env="http://schemas.xmlsoap.org/soap/envelope/" xmlns:soap-enc="http://schemas.xmlsoap.org/soap/encoding/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:cwmp="urn:dslforum-org:cwmp-1-0"';
const FALHAS = {
  9000: 'Method not supported', 9002: 'Internal error', 9003: 'Invalid arguments',
  9005: 'Invalid parameter name', 9006: 'Invalid parameter type', 9007: 'Invalid parameter value', 9008: 'Attempt to set a non-writable parameter',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const desc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, nome) => { const m = new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`).exec(xml); return m ? m[1] : null; };
const tags = (xml, nome) => { const r = []; const re = new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`, 'g'); let m; while ((m = re.exec(xml))) r.push(m[1]); return r; };

class FalhaCwmp extends Error {
  constructor(codigo, detalhes = []) { super(FALHAS[codigo] || 'Fault'); this.codigo = codigo; this.detalhes = detalhes; }
}

class Cpe extends EventEmitter {
  /**
   * @param {object} perfil   { nome, deviceId:{Manufacturer,OUI,ProductClass,SerialNumber}, params, regras? }
   * @param {object} opcoes   { acs: 'http://127.0.0.1:7547/starnet', portaCr, intervaloMaxS }
   */
  constructor(perfil, opcoes) {
    super();
    this.perfil = perfil;
    this.p = JSON.parse(JSON.stringify(perfil.params));   // cópia: cada roteador tem o seu
    this.regras = perfil.regras || {};
    this.opcoes = opcoes;
    this.raiz = Object.keys(this.p)[0].split('.')[0];
    this.eventos = new Set(['0 BOOTSTRAP', '1 BOOT']);
    this.log = [];
    this.ligado = true;
    this.emSessao = false;
    this.definir('ManagementServer.URL', opcoes.acs);
    this.definir('ManagementServer.ConnectionRequestURL', `http://127.0.0.1:${opcoes.portaCr}/cr`);
  }

  definir(rel, v) { const k = `${this.raiz}.${rel}`; if (k in this.p) this.p[k].v = v; }
  ler(rel) { const k = `${this.raiz}.${rel}`; return k in this.p ? this.p[k].v : undefined; }
  registrar(tipo, texto) {
    const linha = { quando: new Date().toISOString(), tipo, texto };
    this.log.push(linha); if (this.log.length > 300) this.log.shift();
    this.emit('log', linha);
  }

  // ------------------------------------------------------------------ RPCs pedidos pelo ACS
  existeObjeto(prefixo) { return Object.keys(this.p).some((k) => k.startsWith(prefixo)); }

  getParameterNames(caminho, proximoNivel) {
    const regra = this.regras.getParameterNames && this.regras.getParameterNames(caminho, proximoNivel, this);
    if (regra) throw new FalhaCwmp(regra);
    const lista = [];
    const todos = Object.keys(this.p);
    if (caminho && !caminho.endsWith('.')) {   // nome completo de parâmetro
      if (!(caminho in this.p)) throw new FalhaCwmp(9005);
      if (proximoNivel) throw new FalhaCwmp(9003);
      return [[caminho, this.p[caminho].w]];
    }
    if (caminho && !this.existeObjeto(caminho)) throw new FalhaCwmp(9005);
    if (proximoNivel) {
      const vistos = new Set();
      for (const k of todos) {
        if (!k.startsWith(caminho)) continue;
        const resto = k.slice(caminho.length).split('.');
        const nome = caminho + resto[0] + (resto.length > 1 ? '.' : '');
        if (!vistos.has(nome)) { vistos.add(nome); lista.push([nome, nome.endsWith('.') ? this.objetoGravavel(nome) : this.p[k].w]); }
      }
    } else {
      const vistos = new Set();
      if (caminho) { vistos.add(caminho); lista.push([caminho, this.objetoGravavel(caminho)]); }
      for (const k of todos) {
        if (!k.startsWith(caminho)) continue;
        const partes = k.split('.');
        for (let i = caminho ? caminho.split('.').length - 1 : 0; i < partes.length - 1; i++) {
          const obj = partes.slice(0, i + 1).join('.') + '.';
          if (!vistos.has(obj)) { vistos.add(obj); lista.push([obj, this.objetoGravavel(obj)]); }
        }
        lista.push([k, this.p[k].w]);
      }
    }
    return lista;
  }
  objetoGravavel(obj) { return /\.\d+\.$/.test(obj) ? false : /\.(WANConnectionDevice|WANPPPConnection|WANIPConnection|Host|AssociatedDevice)\.$/.test(obj); }

  getParameterValues(nomes) {
    const regra = this.regras.getParameterValues && this.regras.getParameterValues(nomes, this);
    if (regra) throw new FalhaCwmp(regra);
    const r = [];
    for (const n of nomes) {
      if (n === '' || n.endsWith('.')) {
        if (n && !this.existeObjeto(n)) throw new FalhaCwmp(9005);
        for (const k of Object.keys(this.p)) if (k.startsWith(n)) r.push([k, this.valorLido(k), this.p[k].t]);
      } else {
        if (!(n in this.p)) throw new FalhaCwmp(9005);
        r.push([n, this.valorLido(n), this.p[n].t]);
      }
    }
    return r;
  }
  valorLido(k) {
    const x = this.p[k];
    if (x.oculto) return '';   // senhas: o roteador não devolve
    return x.v;
  }

  setParameterValues(lista) {
    const detalhes = [];
    for (const [nome, valor, tipo] of lista) {
      const x = this.p[nome];
      if (!x) { detalhes.push([nome, 9005]); continue; }
      if (!x.w) { detalhes.push([nome, 9008]); continue; }
      const regra = this.regras.setParameterValue && this.regras.setParameterValue(nome, valor, tipo, this, lista);
      if (regra) detalhes.push([nome, regra]);
    }
    if (detalhes.length) throw new FalhaCwmp(9003, detalhes);
    for (const [nome, valor] of lista) {
      const x = this.p[nome];
      x.v = x.t === 'xsd:boolean' ? (valor === 'true' || valor === '1') : /int$/i.test(x.t) ? Number(valor) : valor;
    }
    if (this.regras.depoisDeGravar) this.regras.depoisDeGravar(lista, this);
    return 0;
  }

  // ------------------------------------------------------------------ SOAP
  envelope(id, corpo) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<soap-env:Envelope ${NS}><soap-env:Header><cwmp:ID soap-env:mustUnderstand="1">${esc(id)}</cwmp:ID></soap-env:Header><soap-env:Body>${corpo}</soap-env:Body></soap-env:Envelope>`;
  }
  inform() {
    const d = this.perfil.deviceId;
    const r = this.raiz;
    const nomes = [`${r}.DeviceInfo.HardwareVersion`, `${r}.DeviceInfo.SoftwareVersion`, `${r}.DeviceInfo.ProvisioningCode`, `${r}.ManagementServer.ConnectionRequestURL`, `${r}.ManagementServer.ParameterKey`];
    if (r === 'InternetGatewayDevice') nomes.push(`${r}.DeviceSummary`, ...Object.keys(this.p).filter((k) => /WANPPPConnection\.\d+\.ExternalIPAddress$|WANIPConnection\.\d+\.ExternalIPAddress$/.test(k)));
    else nomes.push('Device.RootDataModelVersion');
    const pl = nomes.filter((n) => n in this.p).map((n) => `<ParameterValueStruct><Name>${esc(n)}</Name><Value xsi:type="${this.p[n].t}">${esc(this.valorLido(n))}</Value></ParameterValueStruct>`);
    const ev = [...this.eventos].map((e) => `<EventStruct><EventCode>${e}</EventCode><CommandKey></CommandKey></EventStruct>`);
    return this.envelope('inform-' + Date.now(), `<cwmp:Inform><DeviceId><Manufacturer>${esc(d.Manufacturer)}</Manufacturer><OUI>${esc(d.OUI)}</OUI><ProductClass>${esc(d.ProductClass)}</ProductClass><SerialNumber>${esc(d.SerialNumber)}</SerialNumber></DeviceId><Event soap-enc:arrayType="cwmp:EventStruct[${ev.length}]">${ev.join('')}</Event><MaxEnvelopes>1</MaxEnvelopes><CurrentTime>${new Date().toISOString()}</CurrentTime><RetryCount>0</RetryCount><ParameterList soap-enc:arrayType="cwmp:ParameterValueStruct[${pl.length}]">${pl.join('')}</ParameterList></cwmp:Inform>`);
  }
  falha(id, f) {
    const det = f.detalhes.map(([n, c]) => `<SetParameterValuesFault><ParameterName>${esc(n)}</ParameterName><FaultCode>${c}</FaultCode><FaultString>${esc(FALHAS[c] || '')}</FaultString></SetParameterValuesFault>`).join('');
    return this.envelope(id, `<soap-env:Fault><faultcode>Client</faultcode><faultstring>CWMP fault</faultstring><detail><cwmp:Fault><FaultCode>${f.codigo}</FaultCode><FaultString>${esc(FALHAS[f.codigo] || 'Fault')}</FaultString>${det}</cwmp:Fault></detail></soap-env:Fault>`);
  }

  /** Atende um pedido do ACS e devolve o XML da resposta (ou de falha). */
  responder(xml) {
    const id = desc(tag(xml, 'ID') || '');
    const corpo = tag(xml, 'Body') || '';
    const metodo = (/<cwmp:(\w+)[\s>]/.exec(corpo) || [])[1];
    try {
      if (metodo === 'GetParameterNames') {
        const caminho = desc(tag(corpo, 'ParameterPath') || '');
        const nivel = ['1', 'true'].includes(String(tag(corpo, 'NextLevel')).trim());
        this.registrar('rpc', `GetParameterNames "${caminho}" NextLevel=${nivel}`);
        const l = this.getParameterNames(caminho, nivel);
        return this.envelope(id, `<cwmp:GetParameterNamesResponse><ParameterList soap-enc:arrayType="cwmp:ParameterInfoStruct[${l.length}]">${l.map(([n, w]) => `<ParameterInfoStruct><Name>${esc(n)}</Name><Writable>${w ? 1 : 0}</Writable></ParameterInfoStruct>`).join('')}</ParameterList></cwmp:GetParameterNamesResponse>`);
      }
      if (metodo === 'GetParameterValues') {
        const nomes = tags(tag(corpo, 'ParameterNames') || '', 'string').map(desc);
        this.registrar('rpc', `GetParameterValues (${nomes.length}) ${nomes.slice(0, 4).join(', ')}${nomes.length > 4 ? ', …' : ''}`);
        const l = this.getParameterValues(nomes);
        return this.envelope(id, `<cwmp:GetParameterValuesResponse><ParameterList soap-enc:arrayType="cwmp:ParameterValueStruct[${l.length}]">${l.map(([n, v, t]) => `<ParameterValueStruct><Name>${esc(n)}</Name><Value xsi:type="${t}">${esc(v)}</Value></ParameterValueStruct>`).join('')}</ParameterList></cwmp:GetParameterValuesResponse>`);
      }
      if (metodo === 'SetParameterValues') {
        const lista = tags(tag(corpo, 'ParameterList') || '', 'ParameterValueStruct').map((s) => {
          const v = /<Value(?:\s+xsi:type="([^"]*)")?[^>]*>([\s\S]*?)<\/Value>|<Value[^>]*\/>/.exec(s) || [];
          return [desc(tag(s, 'Name')), desc(v[2] || ''), v[1] || 'xsd:string'];
        });
        this.registrar('rpc', `SetParameterValues ${lista.map(([n, v]) => `${n}=${/Pass|Key/i.test(n) ? '***' : v}`).join(', ')}`);
        const st = this.setParameterValues(lista);
        this.definir('ManagementServer.ParameterKey', desc(tag(corpo, 'ParameterKey') || ''));
        return this.envelope(id, `<cwmp:SetParameterValuesResponse><Status>${st}</Status></cwmp:SetParameterValuesResponse>`);
      }
      if (metodo === 'Reboot') {
        this.registrar('rpc', 'Reboot');
        this.reiniciarDepois = true;
        return this.envelope(id, '<cwmp:RebootResponse></cwmp:RebootResponse>');
      }
      this.registrar('rpc', `${metodo || '?'} (não suportado)`);
      throw new FalhaCwmp(9000);
    } catch (e) {
      if (!(e instanceof FalhaCwmp)) throw e;
      this.registrar('falha', `${metodo}: ${e.codigo} ${FALHAS[e.codigo]}${e.detalhes.length ? ' [' + e.detalhes.map(([n, c]) => `${n}: ${c}`).join('; ') + ']' : ''}`);
      return this.falha(id, e);
    }
  }

  // ------------------------------------------------------------------ sessão HTTP com o ACS
  post(corpo, cookie) {
    const u = new URL(this.opcoes.acs);
    return new Promise((ok, erro) => {
      const dados = Buffer.from(corpo || '');
      const req = http.request({ hostname: u.hostname, port: u.port || 80, path: u.pathname, method: 'POST', agent: this.agente,
        headers: { 'Content-Type': 'text/xml; charset="utf-8"', 'Content-Length': dados.length, SOAPAction: '', ...(cookie ? { Cookie: cookie } : {}) } }, (res) => {
        const partes = []; res.on('data', (c) => partes.push(c));
        res.on('end', () => ok({ status: res.statusCode, corpo: Buffer.concat(partes).toString('utf8'), cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') }));
      });
      req.setTimeout(60000, () => req.destroy(new Error('tempo esgotado')));
      req.on('error', erro);
      req.end(dados);
    });
  }

  async sessao(evento) {
    if (!this.ligado) return;
    if (evento) this.eventos.add(evento);
    if (this.emSessao) { this.pendente = true; return; }
    this.emSessao = true;
    this.agente = new http.Agent({ keepAlive: true, maxSockets: 1 });
    try {
      this.registrar('sessao', `Inform [${[...this.eventos].join(', ')}]`);
      let r = await this.post(this.inform());
      if (r.status !== 200) throw new Error(`ACS respondeu ${r.status} ao Inform`);
      let cookie = r.cookie;
      this.eventos.clear();
      r = await this.post('', cookie);
      for (let i = 0; i < 400 && r.status === 200 && r.corpo.trim(); i++) {
        cookie = r.cookie || cookie;
        r = await this.post(this.responder(r.corpo), cookie);
      }
      this.registrar('sessao', 'fim da sessão');
      this.ultimaSessao = new Date().toISOString();
    } catch (e) {
      this.registrar('erro', e.message);
    } finally {
      this.agente.destroy();
      this.emSessao = false;
    }
    if (this.reiniciarDepois) {
      this.reiniciarDepois = false;
      this.registrar('sessao', 'reiniciando (10 s)…');
      this.ligado = false;
      setTimeout(() => { this.ligado = true; this.sessao('1 BOOT'); }, 10000).unref();
      this.eventos.add('M Reboot');
      return;
    }
    if (this.pendente) { this.pendente = false; this.sessao(); }
  }

  ligar() {
    this.servidorCr = http.createServer((req, res) => {
      if (!this.ligado) { req.socket.destroy(); return; }
      res.writeHead(200); res.end();
      this.registrar('sessao', 'connection request recebido');
      setTimeout(() => this.sessao('6 CONNECTION REQUEST'), 50);
    });
    this.servidorCr.listen(this.opcoes.portaCr, '127.0.0.1');
    const agendar = () => {
      const s = Number(this.ler('ManagementServer.PeriodicInformInterval')) || 300;
      const espera = Math.min(s, this.opcoes.intervaloMaxS || s) * 1000;
      this.relogio = setTimeout(async () => { await this.sessao('2 PERIODIC'); agendar(); }, espera);
    };
    this.sessao().then(agendar);
  }
  desligar() { clearTimeout(this.relogio); if (this.servidorCr) this.servidorCr.close(); }

  resumo() {
    return { nome: this.perfil.nome, serial: this.perfil.deviceId.SerialNumber, modelo: this.perfil.deviceId.ProductClass, acs: this.opcoes.acs, ultimaSessao: this.ultimaSessao || '', ligado: this.ligado };
  }
}

module.exports = { Cpe, FalhaCwmp };
