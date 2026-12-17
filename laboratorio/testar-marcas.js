'use strict';
/**
 * Testa, marca por marca, a configuração do roteador pelo painel (Central e, desde a 1.12.0, o painel do
 * provedor com o autenticador do provedor) com o laboratório no ar
 * (node iniciar.js) e gera um relatório por marca em docs/marcas-config/ + o resumo
 * docs/MARCAS-CONFIGURACAO.md.
 *
 *   node testar-marcas.js          (LAB_DESLOCAMENTO=100 se o laboratório subiu com portas deslocadas)
 *
 * Usa uma conta de administrador SÓ do laboratório (criada na 1ª vez pelo primeiro acesso, com segredo
 * do autenticador guardado em laboratorio/dados/admin-lab.json, que não vai para o git). Dados fictícios.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const seg = require('../servidor/lib/seguranca');
const { MAPA } = require('../servidor/lib/mapa-marcas');
const { CAMPOS, OPCOES } = require('../servidor/lib/config-roteador');

const PAINEL = `http://127.0.0.1:${17580 + (Number(process.env.LAB_DESLOCAMENTO) || 0)}`;
const DADOS = path.join(__dirname, 'dados');
const DOCS = path.join(__dirname, '..', 'docs');
const VERSAO = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim();
const HOJE = new Date().toISOString().slice(0, 10);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const ROT = Object.fromEntries(CAMPOS.map((c) => [c.id, c.rotulo]));

let ck = '';
async function pedir(metodo, caminho, corpo) {
  const r = await fetch(PAINEL + caminho, { method: metodo, redirect: 'manual', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
  let json = null; try { json = await r.json(); } catch { /* sem json */ }
  return { status: r.status, json };
}

// Código do autenticador: cada um vale uma vez; usa o passo atual ou o seguinte (tolerância de 1)
let segredo = '', ultimo = -1;
async function codigo() {
  for (;;) {
    const p = seg.passoAtual();
    const c = Math.max(p, ultimo + 1);
    if (c <= p + 1) {
      ultimo = c;
      // guarda o passo usado: a próxima rodada não repete um código que o painel já aceitou
      try { const a = path.join(DADOS, 'admin-lab.json'); const conta = JSON.parse(fs.readFileSync(a, 'utf8')); conta.ultimo = c; fs.writeFileSync(a, JSON.stringify(conta), { mode: 0o600 }); } catch { /* conta ainda não gravada */ }
      return seg.codigoTotp(segredo, c);
    }
    await esperar(2000);
  }
}

async function entrarComoAdmin() {
  const arq = path.join(DADOS, 'admin-lab.json');
  let conta = null;
  try { conta = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { /* cria abaixo */ }
  const estado = (await pedir('GET', '/api/acesso/estado')).json;
  if (!estado.temAdmin) {
    const senha = `Lab#${crypto.randomBytes(6).toString('base64url')}9a`;
    const cod = fs.readFileSync(path.join(DADOS, 'painel', 'primeiro-acesso.txt'), 'utf8').trim();
    const r = await pedir('POST', '/api/acesso/primeiro/iniciar', { codigo: cod, usuario: 'laboratorio', senha, confirmar: senha });
    if (r.status !== 200) throw new Error(`primeiro acesso: ${r.json && r.json.erro}`);
    segredo = r.json.segredo;
    const f = await pedir('POST', '/api/acesso/primeiro/concluir', { token: r.json.token, codigo: await codigo() });
    if (f.status !== 200) throw new Error(`primeiro acesso: ${f.json && f.json.erro}`);
    conta = { usuario: 'laboratorio', senha, segredo };
    fs.writeFileSync(arq, JSON.stringify(conta), { mode: 0o600 });
  }
  if (!conta) throw new Error('O painel do laboratório já tem administrador, mas falta laboratorio/dados/admin-lab.json. Apague laboratorio/dados/painel e suba o laboratório de novo.');
  segredo = conta.segredo;
  ultimo = Math.max(ultimo, Number(conta.ultimo) || -1);
  const a = await pedir('POST', '/api/acesso/entrar', { usuario: conta.usuario, senha: conta.senha });
  const b = await pedir('POST', '/api/acesso/autenticador', { desafio: a.json.desafio, codigo: await codigo() });
  if (b.status !== 200) throw new Error(`entrada do admin: ${b.json && b.json.erro}`);
}

/** Próximo IP da rede local (3º octeto + 1) e faixa do DHCP na mesma /24. */
function novaRede(ip) {
  const p = ip.split('.').map(Number);
  p[2] = (p[2] + 1) % 250;
  const b = p.slice(0, 3).join('.');
  return { lanIp: `${b}.1`, lanMascara: '255.255.255.0', dhcpInicio: `${b}.10`, dhcpFim: `${b}.150` };
}

(async () => {
  await entrarComoAdmin();
  const resultados = {};   // mapaId -> { roteador, passos: [[ok, texto]] }
  const marcas = (await pedir('GET', '/api/central/marcas')).json;
  const URL_R = (p, id) => `/api/central/provedores/${p}/roteadores/${encodeURIComponent(id)}/config`;

  for (const prov of ['starnet', 'exemplo']) {
    const rs = (await pedir('GET', `/api/central/provedores/${prov}/roteadores`)).json;
    for (const r of rs) {
      let d = (await pedir('GET', URL_R(prov, r.id))).json;
      const chave = d.mapa ? d.mapa.id : `fora-${r.fabricante}-${r.modelo}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const res = resultados[chave] = { roteador: `${r.fabricante} ${r.modelo} (${r.serial}, provedor ${prov})`, passos: [] };
      const passo = (ok, texto) => { res.passos.push([ok, texto]); console.log(`${ok ? 'ok ' : 'FALHA'} ${r.modelo}: ${texto}`); };
      if (!d.mapa || !d.mapa.liberado) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { remotoLigado: false }, previa: true });
        passo(x.status === 409, `alteração bloqueada (${x.status}): ${x.json && x.json.erro}`);
        continue;
      }
      // Lê os campos do mapa no roteador
      const l = await pedir('POST', `${URL_R(prov, r.id)}/ler`);
      passo(l.status === 200, `ler do roteador: ${l.json && (l.json.situacao || l.json.erro)}${l.json && l.json.faltam && l.json.faltam.length ? ` (não tem: ${l.json.faltam.join(', ')})` : ''}`);
      for (let i = 0; i < 10 && l.json && l.json.campos && l.json.campos.some((c) => c.mapeado && !c.informado); i++) { await esperar(1000); d = (await pedir('GET', URL_R(prov, r.id))).json; }
      d = (await pedir('GET', URL_R(prov, r.id))).json;
      const c = Object.fromEntries(d.campos.map((x) => [x.id, x]));
      const faltando = d.campos.filter((x) => x.mapeado && !x.informado).map((x) => x.id);
      passo(!faltando.length, faltando.length ? `campos do mapa que o roteador não informou: ${faltando.join(', ')}` : `todos os campos do mapa informados (${d.campos.filter((x) => x.mapeado).map((x) => x.id).join(', ')})`);
      // Validações do painel (nada vai ao roteador)
      if (c.acessoSenha.mapeado) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { acessoSenha: 'fraca123' }, previa: true });
        passo(x.status === 400 && x.json.campo === 'acessoSenha', `senha fraca recusada pelo painel: ${x.json && x.json.erro}`);
      }
      if (c.dhcpInicio.mapeado && c.lanIp.valor) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { dhcpInicio: '172.31.0.10' }, previa: true });
        passo(x.status === 400, `DHCP fora da rede local recusado pelo painel: ${x.json && x.json.erro}`);
      }
      if (c.remotoLigado.mapeado && !c.acessoSenha.mapeado) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { remotoLigado: true }, confirmarRemoto: true, previa: true });
        passo(x.status === 400, `ligar acesso remoto sem campo de senha no mapa: recusado (${x.json && x.json.erro})`);
      }
      // A mudança de verdade: tudo o que o modelo tem, num comando só
      const v = {};
      if (c.acessoUsuario.gravavel) v.acessoUsuario = 'suporte.lab';
      if (c.acessoSenha.gravavel) v.acessoSenha = `Lab#Tela-${crypto.randomBytes(3).toString('hex')}`;
      if (c.remotoLigado.gravavel && c.acessoSenha.gravavel) v.remotoLigado = true;
      if (c.remotoPorta.gravavel) v.remotoPorta = c.remotoPorta.valor === 8443 ? 8444 : 8443;
      if (c.remotoOrigem.gravavel) v.remotoOrigem = '200.10.20.0/24';
      if (c.lanIp.gravavel && c.lanIp.valor) Object.assign(v, novaRede(c.lanIp.valor));
      if (!c.lanMascara.gravavel) delete v.lanMascara;
      // 1.12.0: DNS entregue aos aparelhos, hora e senha PPPoE (o login PPPoE fica: é o vínculo do cliente)
      if (c.dnsLan.gravavel) v.dnsLan = c.dnsLan.valor === '8.8.8.8,1.1.1.1' ? '1.1.1.1,8.8.4.4' : '8.8.8.8,1.1.1.1';
      if (c.ntpServidor.gravavel) v.ntpServidor = c.ntpServidor.valor === 'a.st1.ntp.br' ? 'b.st1.ntp.br' : 'a.st1.ntp.br';
      if (c.fuso.gravavel) v.fuso = c.fuso.valor === '-04:00' ? '-03:00' : '-04:00';
      if (c.pppoeSenha.gravavel) v.pppoeSenha = `ppp-${crypto.randomBytes(4).toString('hex')}`;
      // 1.13.0: concessão do DHCP, VLAN, IPv6, UPnP e rádios do Wi-Fi (largura, modo, segurança, nome visível)
      if (c.dhcpConcessao.gravavel) v.dhcpConcessao = c.dhcpConcessao.valor === 43200 ? 86400 : 43200;
      if (c.wanVlan.gravavel) {
        v.wanVlan = c.wanVlan.valor === 101 ? 100 : 101;
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { wanVlan: v.wanVlan }, previa: true });
        passo(x.status === 400 && x.json.confirmar === 'wan', `mudar a VLAN pede o aviso antes: ${x.json && x.json.erro}`);
      }
      for (const k of ['wanIpv6', 'upnp', 'wifi24Visivel', 'wifi5Visivel']) if (c[k].gravavel) v[k] = !c[k].valor;
      for (const x of d.campos.filter((y) => y.tipo === 'lista' && y.gravavel)) {
        const outra = x.opcoes.find((o) => o !== x.valor);
        if (outra) v[x.id] = outra;
        // Opção que o modelo não tem na tradução: recusada pelo painel, antes de ir ao roteador
        const todas = CAMPOS.find((y) => y.id === x.id).opcoes.map(([o]) => o);
        const fora = todas.find((o) => !x.opcoes.includes(o));
        if (fora) {
          const y = await pedir('POST', URL_R(prov, r.id), { valores: { [x.id]: fora }, confirmarWifi: true, previa: true });
          passo(y.status === 400 && y.json.campo === x.id, `opção que o modelo não tem recusada (${x.id} = ${fora}): ${y.json && y.json.erro}`);
        }
      }
      if (Object.keys(v).some((k) => /^wifi/.test(k))) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: Object.fromEntries(Object.entries(v).filter(([k]) => /^wifi/.test(k))), previa: true });
        passo(x.status === 400 && x.json.confirmar === 'wifi', `mudar o rádio do Wi-Fi pede o aviso antes: ${x.json && x.json.erro}`);
      }
      if (c.pppoeUsuario.gravavel) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { pppoeUsuario: `${c.pppoeUsuario.valor}.novo` }, previa: true });
        passo(x.status === 400 && x.json.confirmar === 'wan', `mudar o login PPPoE pede o aviso antes: ${x.json && x.json.erro}`);
      }
      const flags = { confirmarLan: true, confirmarRemoto: true, confirmarWan: true, confirmarWifi: true };
      const pv = await pedir('POST', URL_R(prov, r.id), { valores: v, ...flags, previa: true });
      passo(pv.status === 200, `prévia: ${pv.status === 200 ? pv.json.previa.map((x) => x.campo).join(', ') : pv.json && pv.json.erro}`);
      if (pv.status !== 200) continue;
      const ap = await pedir('POST', URL_R(prov, r.id), { valores: v, ...flags, codigo: await codigo() });
      const cmd = ap.json && ap.json.comando;
      passo(ap.status === 200 && cmd.estado === 'confirmada', `aplicar ${Object.keys(v).join(', ')}: ${cmd ? `${cmd.rotulo}${cmd.mensagem ? ` (${cmd.mensagem})` : ''}` : ap.json && ap.json.erro}`);
      if (ap.status === 200) {
        const depois = Object.fromEntries(ap.json.campos.map((x) => [x.id, x.valor]));
        const conferir = Object.entries(v).filter(([k]) => !['acessoSenha', 'pppoeSenha'].includes(k));
        const errados = conferir.filter(([k, x]) => depois[k] !== (k === 'remotoOrigem' ? '200.10.20.0-200.10.20.255' : x));
        passo(!errados.length, errados.length ? `leitura depois não confere: ${errados.map(([k]) => `${k}=${depois[k]}`).join(', ')}` : 'leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)');
        passo(!JSON.stringify(ap.json).includes(v.acessoSenha || '###') && !JSON.stringify(ap.json).includes(v.pppoeSenha || '###'), 'senhas (tela e PPPoE) não aparecem na resposta do painel');
      }
      // Desligar o acesso remoto de novo (com a senha forte já gravada, não pede senha outra vez)
      if (v.remotoLigado) {
        const x = await pedir('POST', URL_R(prov, r.id), { valores: { remotoLigado: false }, codigo: await codigo() });
        passo(x.status === 200 && x.json.comando.estado === 'confirmada', `desligar acesso remoto: ${x.json && (x.json.comando ? x.json.comando.rotulo : x.json.erro)}`);
      }
    }
  }

  // ---------------------------------------------------------------- lote (padrão do provedor starnet)
  const lote = [];
  const PAD = '/api/central/provedores/starnet/padroes';
  const existentes = (await pedir('GET', PAD)).json;
  for (const p of existentes.filter((x) => x.nome === 'Laboratório: rede local')) await pedir('DELETE', `${PAD}/${p.id}`, { codigo: await codigo() });
  const pad = await pedir('POST', PAD, { nome: 'Laboratório: rede local', valores: { lanIp: '192.168.77.1', lanMascara: '255.255.255.0', dhcpInicio: '192.168.77.10', dhcpFim: '192.168.77.100' }, codigo: await codigo() });
  lote.push([pad.status === 201, `padrão "rede local 192.168.77.1/24" criado: ${pad.status}`]);
  const rsSt = (await pedir('GET', '/api/central/provedores/starnet/roteadores')).json;
  const idDe = (modelo) => (rsSt.find((x) => x.modelo === modelo) || {}).id;
  async function rodar(modelos, esperado, padrao = pad, extra = {}) {
    const ids = modelos.map(idDe);
    const ver = await pedir('POST', `${PAD}/${padrao.json.id}/verificar`, { roteadores: ids });
    if (!Array.isArray(ver.json)) { lote.push([false, `pré-verificação ${modelos.join(' → ')}: ${ver.status} ${ver.json && ver.json.erro}`]); return; }
    lote.push([true, `pré-verificação ${modelos.join(' → ')}: ${ver.json.map((x, i) => `${modelos[i]} ${x.pronto ? 'pronto' : `não (${x.mensagem})`}`).join('; ')}`]);
    const a = await pedir('POST', `${PAD}/${padrao.json.id}/aplicar`, { roteadores: ids, confirmarLan: true, ...extra, codigo: await codigo() });
    if (a.status !== 202) { lote.push([false, `lote não começou: ${a.json && a.json.erro}`]); return; }
    let l = a.json;
    for (let i = 0; i < 120 && l.estado === 'andamento'; i++) { await esperar(1000); l = (await pedir('GET', `/api/central/provedores/starnet/lotes/${a.json.id}`)).json; }
    const estados = l.itens.map((x) => x.estado);
    lote.push([estados.length === esperado.length && estados.every((x, i) => [].concat(esperado[i]).includes(x)), `lote ${modelos.join(' → ')}: ${l.estado}; ${l.itens.map((x, i) => `${modelos[i]} ${x.rotulo}`).join(', ')}${l.mensagem ? ` — ${l.mensagem}` : ''}`]);
  }
  await rodar(['H199A', 'EG8145V5', 'W4-300F'], ['confirmada', 'confirmada', 'confirmada']);
  await rodar(['H199A', 'EC220-G5', 'EG8145V5'], ['sem-mudanca', 'erro', 'nao-enviado']);
  // 1.13.0: padrão do Wi-Fi 5 GHz (WPA2 e 80 MHz). Pede o aviso do rádio; o W4-300F (só 2,4 GHz) para o lote.
  for (const p of existentes.filter((x) => x.nome === 'Laboratório: Wi-Fi 5 GHz')) await pedir('DELETE', `${PAD}/${p.id}`, { codigo: await codigo() });
  const padW = await pedir('POST', PAD, { nome: 'Laboratório: Wi-Fi 5 GHz', valores: { wifi5Seguranca: 'wpa2', wifi5Largura: '80' }, codigo: await codigo() });
  lote.push([padW.status === 201, `padrão "Wi-Fi 5 GHz: WPA2 e 80 MHz" criado: ${padW.status}`]);
  const semAviso = await pedir('POST', `${PAD}/${padW.json.id}/aplicar`, { roteadores: [idDe('F6600P')], previa: true });
  lote.push([semAviso.status === 400 && semAviso.json.confirmar === 'wifi', `lote do Wi-Fi sem o aviso: recusado (${semAviso.json && semAviso.json.erro})`]);
  await rodar(['F6600P', 'W6-1500', 'W4-300F'], [['confirmada', 'sem-mudanca'], ['confirmada', 'sem-mudanca'], 'erro'], padW, { confirmarWifi: true });
  for (const [ok, t] of lote) console.log(`${ok ? 'ok ' : 'FALHA'} lote: ${t}`);


  // ---------------------------------------------------------------- painel do provedor (1.12.0)
  // A Central gera o código de ativação; o provedor (sessão do "Prisma" simulado) cadastra o autenticador
  // dele e configura o Archer C20 pelo painel dele. Cookie e códigos separados dos do admin.
  const provedor = [];
  {
    let ckP = '';
    const pedirP = async (metodo, caminho, corpo) => {
      const r = await fetch(PAINEL + caminho, { method: metodo, redirect: 'manual', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(ckP ? { Cookie: ckP } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) ckP = sc.split(';')[0];
      let json = null; try { json = await r.json(); } catch { /* sem json */ }
      return { status: r.status, json };
    };
    const ok = (c, t) => { provedor.push([!!c, t]); };
    const t = await pedirP('POST', '/simulacao/entrar', { papel: 'provedor', provedor: 'starnet' });
    await pedirP('GET', '/' + t.json.caminho);
    const rs = (await pedirP('GET', '/api/provedor/roteadores')).json;
    const archer = rs.find((x) => x.serial === 'CC32E5LAB0001'), isca = rs.find((x) => x.serial === 'CC32E5LAB0050');
    const URL_P = (id) => `/api/provedor/roteadores/${encodeURIComponent(id)}/config`;
    if (!archer || !isca) ok(false, 'Archer C20 e a isca "IGD" precisam estar no provedor starnet');
    else {
      const ex = (await pedir('GET', '/api/central/provedores/exemplo/roteadores')).json;
      ok((await pedirP('GET', URL_P(ex[0].id))).status === 404, 'isolamento: roteador do provedor "exemplo" não aparece para o "starnet" (404)');
      ok((await pedirP('GET', '/api/central/marcas')).status === 401, 'provedor não usa as rotas da Central (401)');
      // Antes de ativar: vê e confere, não muda
      const d0 = (await pedirP('GET', URL_P(archer.id))).json;
      ok(d0.mapa && d0.mapa.id === 'tplink-archer-c20-v5', `Archer C20 reconhecido pelo painel do provedor: ${d0.mapa ? d0.mapa.marca + ' ' + d0.mapa.modelo : 'fora do mapa'} (${d0.roteador.produto}, ${d0.roteador.nomeModelo}, ${d0.roteador.hardware})`);
      for (const [serial, id] of [['ITBS6LAB0001', 'intelbras-w6-1500'], ['ZTEXLAB00066', 'zte-f6600p']]) {
        const x = rs.find((y) => y.serial === serial);
        const dx = x ? (await pedirP('GET', URL_P(x.id))).json : null;
        const wifi = dx ? dx.campos.filter((y) => /^wifi/.test(y.id) && y.mapeado).length : 0;
        ok(dx && dx.mapa && dx.mapa.id === id && wifi >= 6, `${id} reconhecido pelo painel do provedor, com ${wifi} campos de Wi-Fi`);
      }
      const di = (await pedirP('GET', URL_P(isca.id))).json;
      ok(!di.mapa, `isca "IGD" (${di.roteador.nomeModelo}, ${di.roteador.hardware}) fora do mapa`);
      // Rodada repetida no mesmo laboratório: começa com o autenticador do provedor desligado
      if ((await pedir('GET', '/api/central/provedores/starnet/autenticador')).json.ativo) await pedir('DELETE', '/api/central/provedores/starnet/autenticador', { codigo: await codigo() });
      const semAut = await pedirP('POST', URL_P(archer.id), { valores: { acessoUsuario: 'suporte.prov' }, codigo: '123456' });
      ok(semAut.status === 403 && semAut.json.semAutenticador, `sem autenticador do provedor: mudança recusada (${semAut.status})`);
      // Ativação: Central gera, provedor cadastra
      const at = await pedir('POST', '/api/central/provedores/starnet/autenticador/ativacao', { codigo: await codigo() });
      ok(at.status === 200 && at.json.codigo, `Central gerou o código de ativação (${at.status})`);
      const ini = await pedirP('POST', '/api/provedor/autenticador/iniciar', { ativacao: at.json.codigo });
      const segP = ini.json && ini.json.segredo;
      let ultP = -1;
      const codP = async () => { for (;;) { const p = seg.passoAtual(); const c = Math.max(p, ultP + 1); if (c <= p + 1) { ultP = c; return seg.codigoTotp(segP, c); } await esperar(2000); } };
      const fim = await pedirP('POST', '/api/provedor/autenticador/concluir', { token: ini.json && ini.json.token, codigo: await codP() });
      ok(fim.status === 200 && fim.json.ativo, `provedor ativou o autenticador dele (QR + 1º código): ${fim.status}`);
      ok((await pedirP('POST', '/api/provedor/autenticador/iniciar', { ativacao: at.json.codigo })).status === 400, 'código de ativação gasto não vale de novo');
      // Mudança pelo provedor, confirmada pela leitura do roteador
      await pedirP('POST', `${URL_P(archer.id)}/ler`);
      const d1 = (await pedirP('GET', URL_P(archer.id))).json;
      const porta = (d1.campos.find((c) => c.id === 'remotoPorta') || {}).valor === 8081 ? 8082 : 8081;
      const errado = await pedirP('POST', URL_P(archer.id), { valores: { acessoUsuario: 'suporte.prov', remotoPorta: porta }, codigo: '000000' });
      ok(errado.status === 400 && errado.json.campo === 'codigo', 'código errado do autenticador do provedor recusado');
      const ap = await pedirP('POST', URL_P(archer.id), { valores: { acessoUsuario: 'suporte.prov', remotoPorta: porta }, codigo: await codP() });
      const cmd = ap.json && ap.json.comando;
      ok(ap.status === 200 && cmd.estado === 'confirmada', `provedor aplicou usuário da tela e porta remota no Archer C20: ${cmd ? `${cmd.rotulo} por ${cmd.por}` : ap.json && ap.json.erro}`);
      const reg = (await pedir('GET', '/api/central/seguranca')).json.registros.find((x) => x.evento === 'config-roteador' && x.via === 'provedor' && x.roteador === archer.id);
      ok(reg && /provedor starnet/.test(reg.por), `registro de acessos: ${reg ? `${reg.por}, ${reg.mudou.join('; ')}` : 'não achou'}`);
      // Central (administrador geral): vê todos os parâmetros e muda o Wi-Fi só com o autenticador
      const RT = `/api/central/provedores/starnet/roteadores/${encodeURIComponent(archer.id)}`;
      const pr = await pedir('GET', `${RT}/parametros`);
      const ocultos = pr.json ? pr.json.parametros.filter((x) => x.oculto) : [];
      ok(pr.status === 200 && pr.json.total > 40 && ocultos.length && ocultos.every((x) => ['', '(oculto)'].includes(x.valor)), `Central lê todos os parâmetros do Archer C20: ${pr.json ? `${pr.json.total} parâmetros, ${ocultos.length} senhas/chaves ocultas` : pr.status}`);
      const rd = (await pedir('GET', `${RT}/redes`)).json;
      const rede = rd && rd.redes && rd.redes[0];
      const w0 = await pedir('POST', `${RT}/redes`, { redes: [rede.caminho], nome: 'LUCAS_CENTRAL' });
      ok(w0.status === 400 && w0.json.campo === 'codigo', 'Wi-Fi pela Central sem código do autenticador: recusado');
      const w1 = await pedir('POST', `${RT}/redes`, { redes: [rede.caminho], nome: 'LUCAS_CENTRAL', codigo: await codigo() });
      ok(w1.status === 200 && ['confirmada', 'enviada'].includes(w1.json.comando.estado), `Wi-Fi pela Central com o autenticador: ${w1.json && w1.json.comando ? w1.json.comando.rotulo : w1.json && w1.json.erro}`);
      await pedir('POST', `${RT}/redes`, { redes: [rede.caminho], nome: rede.nome, codigo: await codigo() });
    }
  }
  for (const [o, t] of provedor) console.log(`${o ? 'ok ' : 'FALHA'} provedor: ${t}`);

  // ---------------------------------------------------------------- relatórios
  const pasta = path.join(DOCS, 'marcas-config');
  fs.mkdirSync(pasta, { recursive: true });
  const linhasResumo = [];
  for (const m of MAPA) {
    const sit = marcas.find((x) => x.id === m.id);
    const r = resultados[m.id];
    const ok = r ? r.passos.every(([o]) => o) : null;
    const tabela = CAMPOS.map((c) => {
      const cam = m.caminhos[c.id];
      const txt = !cam ? 'não mapeado' : typeof cam === 'string' ? `\`${cam}\`` : cam.inicio ? `de \`${cam.inicio}\` até \`${cam.fim}\`` : Object.values(cam).map((x) => `\`${x}\``).join(' + ');
      const tr = (m.traducao || {})[c.id];
      const ops = tr ? ` (${Object.entries(tr).map(([k, x]) => `${(c.opcoes.find(([o]) => o === k) || [])[1] || k} = ${typeof x === 'object' ? Object.values(x).join('+') : x}`).join('; ')})` : '';
      return `| ${c.rotulo} | ${txt}${ops} | ${!cam ? '' : (m.hipoteses || []).includes(c.id) ? 'hipótese' : 'fonte'} |`;
    }).join('\n');
    const passos = r ? r.passos.map(([o, t]) => `- ${o ? 'OK' : '**FALHA**'}: ${t}`).join('\n') : '- Não há roteador simulado deste modelo no laboratório.';
    fs.writeFileSync(path.join(pasta, `${m.id}.md`), `# ${m.marca} ${m.modelo} (${m.dados})

Relatório do teste da configuração pelo painel, gerado por \`laboratorio/testar-marcas.js\` em ${HOJE}
(DMK ACS ${VERSAO}, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** ${sit.rotuloSituacao}${sit.liberado ? '' : ' (alteração bloqueada no painel)'}
- **Resultado no laboratório:** ${ok === null ? 'sem teste (não há perfil no simulador)' : ok ? 'tudo certo' : 'com falhas (ver abaixo)'}
- **Roteador testado:** ${r ? r.roteador : '—'}
- **Como o painel reconhece:** fabricante \`${m.fabricante.source}\` e ${(m.reconhecer || [m]).map((f) => `ProductClass \`${f.produto.source}\`${f.nomeModelo ? ` + modelo (DeviceInfo.ModelName) \`${f.nomeModelo.source}\`` : ''}${f.hardware ? ` + hardware (DeviceInfo.HardwareVersion) \`${f.hardware.source}\`` : ''}`).join(', ou ')}

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
${tabela}

## O que foi testado

${passos}

## Observações

${(m.notas || []).map((n) => `- ${n}`).join('\n') || '- Nenhuma.'}

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (\`bash vps/diagnostico-roteador.sh ${m.modelo}\` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
`);
    linhasResumo.push(`| ${m.marca} ${m.modelo} | ${m.dados} | ${sit.rotuloSituacao} | ${CAMPOS.filter((c) => m.caminhos[c.id]).length} de ${CAMPOS.length} | ${ok === null ? 'sem teste' : ok ? 'OK' : 'falhas'} | [relatório](marcas-config/${m.id}.md) |`);
  }
  const fora = Object.entries(resultados).filter(([k]) => !MAPA.some((m) => m.id === k));
  fs.writeFileSync(path.join(DOCS, 'MARCAS-CONFIGURACAO.md'), `# Configuração do roteador por marca e modelo

Gerado por \`laboratorio/testar-marcas.js\` em ${HOJE} (DMK ACS ${VERSAO}). Roteadores **simulados**
(\`laboratorio/cpe/perfis.js\`), GenieACS real do laboratório, dados fictícios. Um relatório por marca em
\`docs/marcas-config/\`.

"Testada no simulador" prova que o painel lê, valida, envia e confere pela leitura usando os caminhos do
mapa. **Não prova** que o firmware real usa esses nomes: os caminhos de fabricante (X_HW_*, X_ZTE-COM_*, X_TP_*) são
hipóteses a confirmar no equipamento real antes de marcar "Testada em roteador real". Os da linha Wi-Force da
Intelbras (X_ITBS_*) vêm do manual TR-069 oficial; cada relatório diz, campo a campo, o que é fonte e o que é hipótese.

| Marca e modelo | Dados | Situação | Campos no mapa | Laboratório | Detalhes |
|---|---|---|---|---|---|
${linhasResumo.join('\n')}

## Lote (padrão do provedor)

${lote.map(([o, t]) => `- ${o ? 'OK' : '**FALHA**'}: ${t}`).join('\n')}

## Painel do provedor (autenticador do provedor)

${provedor.map(([o, t]) => `- ${o ? 'OK' : '**FALHA**'}: ${t}`).join('\n')}
${fora.length ? `\n## Roteadores fora do mapa\n\n${fora.map(([, r]) => `- ${r.roteador}: ${r.passos.map(([o, t]) => `${o ? 'OK' : 'FALHA'} ${t}`).join('; ')}`).join('\n')}\n` : ''}`);
  const falhas = [...Object.values(resultados).flatMap((r) => r.passos), ...lote, ...provedor].filter(([o]) => !o).length;
  console.log(`\nRelatórios em docs/marcas-config/ e docs/MARCAS-CONFIGURACAO.md. ${falhas ? `${falhas} FALHA(S).` : 'Tudo OK.'}`);
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
