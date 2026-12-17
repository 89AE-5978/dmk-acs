'use strict';
/**
 * Configuração do roteador pelo painel (Central e painel do provedor): acesso à tela do roteador (usuário
 * e senha), acesso remoto (ligar, porta e origem liberada), rede local (IP, máscara e faixa do DHCP) e,
 * desde a 1.12.0, internet (login e senha PPPoE), DNS entregue aos aparelhos, servidor de hora e fuso e,
 * desde a 1.13.0, VLAN da internet, tempo de concessão do DHCP, rádios do Wi-Fi (largura do canal, modo,
 * nome visível e segurança, por faixa) e UPnP.
 *
 * Campo "lista" (1.13.0): o painel usa valores próprios (ex.: largura "80", segurança "wpa2-wpa3") e o
 * mapa de cada modelo traduz para o valor do roteador (mapa.traducao[campo][valor]). Opção que o modelo
 * não tem na tradução é recusada para ele. Um valor pode ocupar mais de um parâmetro: o caminho vira um
 * objeto { parte: caminho } e a tradução, { parte: valor } (ex.: BeaconType + modo de autenticação).
 *
 * - Cada campo vai para o CAMINHO do modelo do roteador (lib/mapa-marcas.js). Modelo sem mapa ou com
 *   situação "não testada": alteração bloqueada.
 * - Mesmo caminho do Wi-Fi (lib/nbi.js): setParameterValues pela NBI do GenieACS; HTTP 202 = tarefa na
 *   fila. O comando é acompanhado (criada -> aguardando -> enviada -> confirmada | erro) e confirmado
 *   pela leitura posterior dos campos (a senha não volta na leitura: o roteador só aceita ou recusa).
 * - Senha nunca volta em resposta, log, auditoria ou arquivo de comandos. Nos padrões do provedor ela
 *   fica cifrada (AES-256-GCM, chave em <dados>/chave-config.bin, permissão 600).
 * - Padrões por provedor: um conjunto de valores aplicado a um ou a vários roteadores. Em lote: o
 *   primeiro roteador precisa CONFIRMAR antes de seguir; o lote para no primeiro erro.
 *
 * Para acrescentar um campo (PPPoE, DNS, fuso...): declare em CAMPOS (com tipo e validação) e coloque o
 * caminho dele no mapa de cada modelo. O resto (tela, plano, conferência) usa a lista.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { MAPA, SITUACOES, acharMapa } = require('./mapa-marcas');
const { no, valorDe, booleano, existe, gravavel, modeloDe, ESTADOS, Erro400 } = require('./redes-wifi');
const seg = require('./seguranca');

// ---------------------------------------------------------------- campos que o painel configura
const GRUPOS = { acesso: 'Acesso à tela do roteador', remoto: 'Acesso remoto', lan: 'Rede local e DHCP', wan: 'Internet (PPPoE e VLAN)', wifi24: 'Wi-Fi 2,4 GHz (rede principal)', wifi5: 'Wi-Fi 5 GHz (rede principal)', servicos: 'DNS, hora e UPnP' };
/** Opções dos campos "lista": [valor do painel, rótulo]. Cada modelo aceita as que tiver na tradução do mapa. */
const OPCOES = {
  largura24: [['20', '20 MHz'], ['40', '40 MHz'], ['auto', '20/40 MHz automática']],
  largura5: [['20', '20 MHz'], ['40', '40 MHz'], ['80', '80 MHz'], ['160', '160 MHz'], ['auto', 'Automática']],
  modo24: [['bgn', 'b/g/n (Wi-Fi 4)'], ['bgnax', 'b/g/n/ax (Wi-Fi 6)']],
  modo5: [['anac', 'a/n/ac (Wi-Fi 5)'], ['anacax', 'a/n/ac/ax (Wi-Fi 6)']],
  seguranca: [['wpa2', 'WPA2 (AES)'], ['wpa2-wpa3', 'WPA2/WPA3 (misto)'], ['wpa3', 'WPA3']],
};
const wifi = (f, nome) => [
  { id: `wifi${f}Largura`, grupo: `wifi${f}`, rotulo: `Largura do canal (${nome})`, tipo: 'lista', opcoes: OPCOES[`largura${f}`] },
  { id: `wifi${f}Modo`, grupo: `wifi${f}`, rotulo: `Modo do Wi-Fi (${nome})`, tipo: 'lista', opcoes: OPCOES[`modo${f}`] },
  { id: `wifi${f}Seguranca`, grupo: `wifi${f}`, rotulo: `Segurança (${nome})`, tipo: 'lista', opcoes: OPCOES.seguranca },
  { id: `wifi${f}Visivel`, grupo: `wifi${f}`, rotulo: `Nome da rede visível (${nome})`, tipo: 'booleano' },
];
const CAMPOS = [
  { id: 'acessoUsuario', grupo: 'acesso', rotulo: 'Usuário da tela do roteador', tipo: 'usuario' },
  { id: 'acessoSenha', grupo: 'acesso', rotulo: 'Senha da tela do roteador', tipo: 'senha', secreto: true },
  { id: 'remotoLigado', grupo: 'remoto', rotulo: 'Acesso remoto', tipo: 'booleano' },
  { id: 'remotoPorta', grupo: 'remoto', rotulo: 'Porta do acesso remoto', tipo: 'porta' },
  { id: 'remotoOrigem', grupo: 'remoto', rotulo: 'Origem liberada', tipo: 'origem' },
  { id: 'lanIp', grupo: 'lan', rotulo: 'IP do roteador na rede local', tipo: 'ipv4' },
  { id: 'lanMascara', grupo: 'lan', rotulo: 'Máscara da rede local', tipo: 'mascara' },
  { id: 'dhcpInicio', grupo: 'lan', rotulo: 'DHCP: primeiro endereço', tipo: 'ipv4' },
  { id: 'dhcpFim', grupo: 'lan', rotulo: 'DHCP: último endereço', tipo: 'ipv4' },
  { id: 'dhcpConcessao', grupo: 'lan', rotulo: 'DHCP: tempo de concessão (segundos)', tipo: 'concessao' },
  // PPPoE é de cada cliente: fica fora dos padrões (lote)
  { id: 'pppoeUsuario', grupo: 'wan', rotulo: 'Login PPPoE', tipo: 'pppoe', semPadrao: true },
  { id: 'pppoeSenha', grupo: 'wan', rotulo: 'Senha PPPoE', tipo: 'senhaPppoe', secreto: true, semPadrao: true },
  // VLAN errada também derruba a internet e o contato com o ACS: mesmo aviso do PPPoE, fora dos padrões
  { id: 'wanVlan', grupo: 'wan', rotulo: 'VLAN da internet', tipo: 'vlan', semPadrao: true },
  { id: 'wanIpv6', grupo: 'wan', rotulo: 'IPv6 na internet', tipo: 'booleano' },
  ...wifi('24', '2,4 GHz'),
  ...wifi('5', '5 GHz'),
  { id: 'dnsLan', grupo: 'servicos', rotulo: 'DNS entregue aos aparelhos', tipo: 'dns' },
  { id: 'ntpServidor', grupo: 'servicos', rotulo: 'Servidor de hora (NTP)', tipo: 'host' },
  { id: 'fuso', grupo: 'servicos', rotulo: 'Fuso horário', tipo: 'fuso' },
  { id: 'upnp', grupo: 'servicos', rotulo: 'UPnP (portas abertas pelos aparelhos)', tipo: 'booleano' },
];
const CAMPO = Object.fromEntries(CAMPOS.map((c) => [c.id, c]));
const NUMERICOS = ['porta', 'concessao', 'vlan'];
const TIPO_TR = { booleano: 'xsd:boolean', porta: 'xsd:unsignedInt', concessao: 'xsd:unsignedInt', vlan: 'xsd:unsignedInt' };
const ehWifi = (id) => /^wifi(24|5)/.test(id);
const rotuloOpcao = (id, v) => ((CAMPO[id].opcoes || []).find(([k]) => k === v) || [])[1] || v;
/** Valor da tradução -> [texto enviado, tipo TR-069]. */
const valorTr = (x) => (typeof x === 'boolean' ? [String(x), 'xsd:boolean'] : typeof x === 'number' ? [String(x), 'xsd:unsignedInt'] : [String(x), 'xsd:string']);
const PORTA_TR069 = 7547;

// ---------------------------------------------------------------- IPv4
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const ipNum = (ip) => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
const numIp = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
function prefixo(mascara) {
  const n = ipNum(mascara);
  const bits = n.toString(2).padStart(32, '0');
  return /^1*0*$/.test(bits) ? bits.indexOf('0') === -1 ? 32 : bits.indexOf('0') : -1;
}
const privado = (n) => (n >= ipNum('10.0.0.0') && n <= ipNum('10.255.255.255')) || (n >= ipNum('172.16.0.0') && n <= ipNum('172.31.255.255')) || (n >= ipNum('192.168.0.0') && n <= ipNum('192.168.255.255'));

/** "IP", "IP/nn" ou "IP-IP" -> { inicio, fim } ('' = qualquer origem). */
function faixaOrigem(v) {
  const s = String(v).trim();
  if (!s) return { inicio: '', fim: '' };
  let m = /^([\d.]+)\/(\d{1,2})$/.exec(s);
  if (m && IPV4.test(m[1]) && Number(m[2]) >= 8 && Number(m[2]) <= 32) {
    const tam = 2 ** (32 - Number(m[2]));
    const ini = Math.floor(ipNum(m[1]) / tam) * tam;
    return { inicio: numIp(ini), fim: numIp(ini + tam - 1) };
  }
  m = /^([\d.]+)\s*-\s*([\d.]+)$/.exec(s);
  if (m && IPV4.test(m[1]) && IPV4.test(m[2]) && ipNum(m[1]) <= ipNum(m[2])) return { inicio: m[1], fim: m[2] };
  if (IPV4.test(s)) return { inicio: s, fim: s };
  return null;
}
const textoOrigem = ({ inicio, fim }) => (!inicio && !fim ? '' : inicio === fim || !fim ? inicio : `${inicio}-${fim}`);

/** Confere e normaliza o valor de um campo (sem contexto do roteador). */
function normalizar(id, v) {
  const c = CAMPO[id];
  if (!c) throw new Erro400('Campo desconhecido.', id);
  const s = typeof v === 'string' ? v.trim() : v;
  switch (c.tipo) {
    case 'usuario':
      if (!/^[A-Za-z0-9._@-]{3,32}$/.test(String(s))) throw new Erro400('Usuário: 3 a 32 letras sem acento, números, ponto, hífen, _ ou @.', id);
      return String(s);
    case 'senha': {
      const t = String(v ?? '');
      if (t.length > 32) throw new Erro400('A senha da tela do roteador pode ter no máximo 32 caracteres (limite comum dos roteadores).', id);
      if (!/^[\x21-\x7E]+$/.test(t)) throw new Erro400('Use na senha só letras sem acento, números e símbolos comuns, sem espaço.', id);
      const p = seg.problemaSenha(t, '', 10);
      if (p) throw new Erro400(p, id);
      return t;
    }
    case 'pppoe':
      if (!/^[\x21-\x7E]{1,64}$/.test(String(s))) throw new Erro400('Login PPPoE: 1 a 64 caracteres sem espaço nem acento.', id);
      return String(s);
    case 'senhaPppoe': {
      const t = String(v ?? '');
      if (!/^[\x21-\x7E]{1,64}$/.test(t)) throw new Erro400('Senha PPPoE: 1 a 64 caracteres sem espaço nem acento (a mesma do cadastro do cliente).', id);
      return t;
    }
    case 'dns': {
      const lista = String(s).split(/[\s,;]+/).filter(Boolean);
      if (!lista.length || lista.length > 2 || !lista.every((x) => IPV4.test(x))) throw new Erro400('DNS: um ou dois IPs separados por vírgula. Ex.: 8.8.8.8,1.1.1.1', id);
      return lista.join(',');
    }
    case 'host':
      if (!/^(?=.{1,253}$)([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(String(s))) throw new Erro400('Servidor de hora: um nome (ex.: a.st1.ntp.br) ou um IP.', id);
      return String(s).toLowerCase();
    case 'fuso': {
      const m = /^([+-])(\d{1,2}):?(\d{2})$/.exec(String(s));
      if (!m || Number(m[2]) > 14 || !['00', '30', '45'].includes(m[3])) throw new Erro400('Fuso: no formato -03:00 (Brasília), -04:00, -05:00…', id);
      return `${m[1]}${m[2].padStart(2, '0')}:${m[3]}`;
    }
    case 'booleano':
      if (s === true || s === 'true') return true;
      if (s === false || s === 'false') return false;
      throw new Erro400('Escolha ligar ou desligar.', id);
    case 'porta': {
      const n = Number(s);
      if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Erro400('Porta: um número de 1 a 65535.', id);
      if (n === PORTA_TR069) throw new Erro400('A porta 7547 é do TR-069 (o ACS fala com o roteador por ela). Use outra.', id);
      return n;
    }
    case 'ipv4':
      if (!IPV4.test(String(s))) throw new Erro400('IP inválido. Ex.: 192.168.1.1', id);
      return String(s);
    case 'mascara': {
      const t = String(s);
      const p = IPV4.test(t) ? prefixo(t) : -1;
      if (p < 16 || p > 30) throw new Erro400('Máscara inválida. Use de 255.255.0.0 a 255.255.255.252 (ex.: 255.255.255.0).', id);
      return t;
    }
    case 'concessao': {
      const n = Number(s);
      if (!Number.isInteger(n) || n < 120 || n > 604800) throw new Erro400('Tempo de concessão: de 120 a 604800 segundos (2 minutos a 7 dias). Ex.: 86400 = 1 dia.', id);
      return n;
    }
    case 'vlan': {
      const n = Number(s);
      if (!Number.isInteger(n) || n < 1 || n > 4094) throw new Erro400('VLAN: um número de 1 a 4094 (o mesmo da OLT ou do concentrador).', id);
      return n;
    }
    case 'lista':
      if (!c.opcoes.some(([k]) => k === String(s))) throw new Erro400(`${c.rotulo}: escolha uma das opções (${c.opcoes.map(([, r]) => r).join(', ')}).`, id);
      return String(s);
    case 'origem': {
      const f = faixaOrigem(s ?? '');
      if (!f) throw new Erro400('Origem: um IP (200.1.2.3), uma rede (200.1.2.0/24) ou uma faixa (200.1.2.10-200.1.2.20). Vazio = qualquer origem.', id);
      return textoOrigem(f);
    }
    default: return s;
  }
}

/** Rede local coerente: IP privado, DHCP dentro da rede e sem o IP do roteador. */
function conferirLan({ lanIp, lanMascara, dhcpInicio, dhcpFim }) {
  if (!lanIp || !lanMascara) return;
  const ip = ipNum(lanIp), p = prefixo(lanMascara);
  const tam = 2 ** (32 - p), rede = Math.floor(ip / tam) * tam, difusao = rede + tam - 1;
  if (!privado(ip)) throw new Erro400('O IP da rede local precisa ser privado (10.x, 172.16-31.x ou 192.168.x).', 'lanIp');
  if (ip === rede || ip === difusao) throw new Erro400(`${lanIp} é o endereço da rede ou de difusão. Use outro (ex.: ${numIp(rede + 1)}).`, 'lanIp');
  if (!dhcpInicio || !dhcpFim) return;
  const a = ipNum(dhcpInicio), b = ipNum(dhcpFim);
  const fora = (n) => n <= rede || n >= difusao;
  if (fora(a)) throw new Erro400(`O primeiro endereço do DHCP precisa estar na rede ${numIp(rede)}/${p}.`, 'dhcpInicio');
  if (fora(b)) throw new Erro400(`O último endereço do DHCP precisa estar na rede ${numIp(rede)}/${p}.`, 'dhcpFim');
  if (a > b) throw new Erro400('O primeiro endereço do DHCP precisa vir antes do último.', 'dhcpFim');
  if (ip >= a && ip <= b) throw new Erro400(`A faixa do DHCP não pode incluir o IP do roteador (${lanIp}).`, 'dhcpInicio');
}

// ---------------------------------------------------------------- leitura do roteador
const caminhosDe = (cam) => (typeof cam === 'string' ? [cam] : cam ? Object.values(cam) : []);
const PROJECAO = [...new Set(['_id', '_lastInform', '_deviceId._Manufacturer', '_deviceId._ProductClass', '_deviceId._SerialNumber',
  'InternetGatewayDevice.DeviceInfo.SoftwareVersion', 'Device.DeviceInfo.SoftwareVersion',
  // Reconhecimento quando o ProductClass é genérico ("IGD"): nome do modelo e versão de hardware
  'InternetGatewayDevice.DeviceInfo.ModelName', 'Device.DeviceInfo.ModelName', 'InternetGatewayDevice.DeviceInfo.HardwareVersion', 'Device.DeviceInfo.HardwareVersion',
  ...MAPA.flatMap((m) => Object.values(m.caminhos).flatMap(caminhosDe))])];

/** Campo "lista": valor do painel cuja tradução bate com o que o roteador mostra; senão o valor cru dele. */
function listaAtual(doc, campo, cam, traducao) {
  const ler = (c) => valorDe(no(doc, c));
  const cru = typeof cam === 'string' ? ler(cam) : Object.fromEntries(Object.entries(cam).map(([k, c]) => [k, ler(c)]));
  const igual = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
  for (const [k, x] of Object.entries(traducao || {})) {
    if (typeof cam === 'string' ? igual(cru, x) : Object.entries(x).every(([p, y]) => igual(cru[p], y))) return k;
  }
  return typeof cam === 'string' ? String(cru ?? '') : Object.values(cru).map((x) => String(x ?? '')).join(' / ');
}

function valorAtual(doc, campo, cam, mapa) {
  if (campo.secreto) return null;   // senha nunca sai daqui
  if (campo.tipo === 'lista') return listaAtual(doc, campo, cam, (mapa.traducao || {})[campo.id]);
  if (campo.tipo === 'origem') {
    const i = String(valorDe(no(doc, cam.inicio)) ?? ''), f = String(valorDe(no(doc, cam.fim)) ?? '');
    return textoOrigem({ inicio: i === '0.0.0.0' ? '' : i, fim: f === '0.0.0.0' ? '' : f });
  }
  const v = valorDe(no(doc, cam));
  if (v === undefined) return null;
  if (campo.tipo === 'booleano') return booleano(v);
  if (NUMERICOS.includes(campo.tipo)) return Number(v) || null;
  return String(v);
}
/** Opções do campo "lista" que este modelo aceita (as que têm tradução no mapa). */
const opcoesDoModelo = (c, mapa) => (c.tipo === 'lista' && mapa ? c.opcoes.filter(([k]) => ((mapa.traducao || {})[c.id] || {})[k] !== undefined).map(([k]) => k) : undefined);

/** Campos do roteador: mapeado? informado? gravável? valor atual (sem senha). */
function camposDoDocumento(doc, mapa) {
  return CAMPOS.map((c) => {
    const cam = mapa && mapa.caminhos[c.id];
    if (!cam) return { id: c.id, grupo: c.grupo, rotulo: c.rotulo, tipo: c.tipo, mapeado: false, informado: false, gravavel: false, valor: null };
    const nos = caminhosDe(cam).map((x) => no(doc, x));
    const informado = nos.every(existe);
    return { id: c.id, grupo: c.grupo, rotulo: c.rotulo, tipo: c.tipo, ...(c.tipo === 'lista' ? { opcoes: opcoesDoModelo(c, mapa) } : {}), mapeado: true, informado, gravavel: informado && nos.every(gravavel), valor: informado ? valorAtual(doc, c, cam, mapa) : null };
  });
}

/**
 * Plano: { valores (setParameterValues), alvos (para conferir; senha sem valor), campos, mudancas }.
 * pedido: { campo: valor }; senha '' = manter. Erro400 com a explicação; nada:true quando já está assim.
 */
function planejar(doc, mapa, pedido, { senhaPeloPainel = false, confirmarLan = false, confirmarRemoto = false, confirmarWan = false, confirmarWifi = false } = {}) {
  if (!pedido || typeof pedido !== 'object' || Array.isArray(pedido)) throw new Erro400('Pedido inválido.');
  const campos = camposDoDocumento(doc, mapa);
  const porId = Object.fromEntries(campos.map((c) => [c.id, c]));
  const quero = {};
  for (const [id, v] of Object.entries(pedido)) {
    if (!CAMPO[id]) throw new Erro400(`Campo desconhecido: ${id}.`);
    if (CAMPO[id].secreto && (v == null || v === '')) continue;
    if (v == null || (v === '' && CAMPO[id].tipo !== 'origem')) continue;
    quero[id] = normalizar(id, v);
  }
  const faltas = [];
  for (const id of Object.keys(quero)) {
    const c = porId[id];
    if (!c.mapeado) faltas.push(`${c.rotulo}: o modelo ${mapa.modelo} não tem esse campo no mapa`);
    else if (!c.informado) faltas.push(`${c.rotulo}: o roteador ainda não informou esse campo (use "Ler do roteador")`);
    else if (!c.gravavel) faltas.push(`${c.rotulo}: somente leitura neste roteador`);
  }
  if (faltas.length) throw new Erro400(`Nada foi enviado. ${faltas.join('; ')}.`);
  // Lista: só as opções que este modelo tem na tradução do mapa
  for (const [id, v] of Object.entries(quero)) {
    if (CAMPO[id].tipo !== 'lista' || ((mapa.traducao || {})[id] || {})[v] !== undefined) continue;
    const aceitas = opcoesDoModelo(CAMPO[id], mapa).map((k) => rotuloOpcao(id, k));
    throw new Erro400(`${CAMPO[id].rotulo}: o ${mapa.marca} ${mapa.modelo} não aceita "${rotuloOpcao(id, v)}". Opções deste modelo: ${aceitas.join(', ') || 'nenhuma'}.`, id);
  }

  // Rede local: confere o conjunto final (o que muda + o que já está no roteador)
  const final = (id) => (id in quero ? quero[id] : porId[id].valor);
  const mudouLan = ['lanIp', 'lanMascara', 'dhcpInicio', 'dhcpFim'].some((id) => id in quero && quero[id] !== porId[id].valor);
  if (mudouLan) conferirLan({ lanIp: final('lanIp'), lanMascara: final('lanMascara'), dhcpInicio: final('dhcpInicio'), dhcpFim: final('dhcpFim') });
  const mudaRedeLocal = ['lanIp', 'lanMascara'].some((id) => id in quero && quero[id] !== porId[id].valor);
  if (mudaRedeLocal && !confirmarLan) throw Object.assign(new Erro400('Mudar o IP da rede local derruba os aparelhos do cliente até eles renovarem o endereço. Confirme o aviso para seguir.', 'lanIp'), { confirmar: 'lan' });

  // Internet: login ou senha PPPoE errados deixam o cliente sem internet e o roteador sem falar com o ACS
  const mudaWan = 'pppoeSenha' in quero || ['pppoeUsuario', 'wanVlan'].some((id) => id in quero && quero[id] !== porId[id].valor);
  if (mudaWan && !confirmarWan) throw Object.assign(new Erro400(`Mudar ${'wanVlan' in quero && quero.wanVlan !== porId.wanVlan.valor ? 'a VLAN ou o PPPoE' : 'o PPPoE'} derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.`, 'wanVlan' in quero ? 'wanVlan' : 'pppoeUsuario'), { confirmar: 'wan' });

  // Rádio do Wi-Fi: os aparelhos conectados caem por alguns segundos; WPA3/Wi-Fi 6 podem deixar aparelhos antigos fora
  const mudaWifi = Object.keys(quero).filter((id) => ehWifi(id) && quero[id] !== porId[id].valor);
  if (mudaWifi.length && !confirmarWifi) throw Object.assign(new Erro400('Mudar o rádio do Wi-Fi derruba por alguns segundos os aparelhos conectados. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar, e com o nome escondido o cliente precisa digitá-lo. Confirme o aviso para seguir.', mudaWifi[0]), { confirmar: 'wifi' });

  // Acesso remoto: ligar exige senha forte (nesta mudança ou já gravada pelo painel) e o aviso
  const ligando = quero.remotoLigado === true && porId.remotoLigado.valor !== true;
  if (ligando) {
    if (!mapa.caminhos.acessoSenha) throw new Erro400(`O modelo ${mapa.modelo} não tem o campo de senha da tela no mapa: sem senha forte o painel não liga o acesso remoto.`, 'remotoLigado');
    if (!quero.acessoSenha && !senhaPeloPainel) throw new Erro400('Para ligar o acesso remoto, defina junto uma senha forte para a tela do roteador.', 'acessoSenha');
    if (!confirmarRemoto) throw Object.assign(new Erro400('O acesso remoto expõe a tela do roteador na internet. Confirme o aviso para seguir.', 'remotoLigado'), { confirmar: 'remoto' });
  }

  const valores = [], alvos = [], mudancas = [];
  for (const [id, v] of Object.entries(quero)) {
    const c = CAMPO[id], atual = porId[id];
    if (!c.secreto && v === atual.valor) continue;
    const cam = mapa.caminhos[id];
    if (c.tipo === 'origem') {
      const f = faixaOrigem(v);
      for (const [k, x] of [['inicio', f.inicio], ['fim', f.fim]]) {
        valores.push([cam[k], x, 'xsd:string']);
        alvos.push({ campo: id, caminho: cam[k], esperado: x });
      }
    } else if (c.tipo === 'lista') {
      const t = mapa.traducao[id][v];
      const partes = typeof cam === 'string' ? [[cam, t]] : Object.entries(cam).map(([k, p]) => [p, t[k]]).filter(([, x]) => x !== undefined);
      for (const [p, x] of partes) {
        const [texto, tipo] = valorTr(x);
        valores.push([p, texto, tipo]);
        alvos.push({ campo: id, caminho: p, esperado: texto });
      }
    } else {
      valores.push([cam, c.tipo === 'booleano' || NUMERICOS.includes(c.tipo) ? String(v) : v, TIPO_TR[c.tipo] || 'xsd:string']);
      alvos.push({ campo: id, caminho: cam, esperado: c.secreto ? null : v });
    }
    mudancas.push(c.secreto ? { campo: id } : { campo: id, de: atual.valor, para: v });
  }
  if (!valores.length) throw Object.assign(new Erro400('Nada para alterar: o roteador já está assim.'), { nada: true });
  return { valores, alvos, campos: [...new Set(alvos.map((a) => a.campo))], mudancas };
}

// ---------------------------------------------------------------- arquivos (gravação atômica, 600)
function arquivoJson(arquivo, vazio) {
  const ler = () => { try { const d = JSON.parse(fs.readFileSync(arquivo, 'utf8')); return d && typeof d === 'object' ? d : vazio(); } catch { return vazio(); } };
  const gravar = (d) => { fs.writeFileSync(arquivo + '.tmp', JSON.stringify(d), { mode: 0o600 }); fs.renameSync(arquivo + '.tmp', arquivo); };
  return { ler, gravar };
}

function criarConfigRoteador({ nbi, dados, log = () => {}, esperaPrimeiroMs = 90000, intervaloMs = 3000 }) {
  const cmds = arquivoJson(path.join(dados, 'comandos-config.json'), () => ({ comandos: [] }));
  const situacoes = arquivoJson(path.join(dados, 'marcas-situacao.json'), () => ({}));
  const senhas = arquivoJson(path.join(dados, 'config-senhas.json'), () => ({}));   // só QUANDO o painel gravou senha forte
  const padroesArq = arquivoJson(path.join(dados, 'padroes-config.json'), () => ({}));
  const lotesArq = arquivoJson(path.join(dados, 'lotes-config.json'), () => ({ lotes: [] }));

  // Chave dos padrões (a senha do padrão precisa ser enviada depois, então fica cifrada, não em hash)
  const arqChave = path.join(dados, 'chave-config.bin');
  let chave;
  try { chave = fs.readFileSync(arqChave); } catch { chave = crypto.randomBytes(32); fs.writeFileSync(arqChave, chave, { mode: 0o600 }); }
  const cifrar = (t) => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', chave, iv); const x = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), x].map((b) => b.toString('base64')).join('.'); };
  const decifrar = (s) => { const [iv, tag, x] = s.split('.').map((b) => Buffer.from(b, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', chave, iv); d.setAuthTag(tag); return Buffer.concat([d.update(x), d.final()]).toString('utf8'); };

  // ------------------------------------------------ mapa e situação
  function situacaoDe(m) {
    const x = situacoes.ler()[m.id];
    return x && SITUACOES[x.situacao] ? x : { situacao: m.situacao, por: '', em: '' };
  }
  const mapaParaTela = (m) => {
    const s = situacaoDe(m);
    return { id: m.id, marca: m.marca, modelo: m.modelo, dados: m.dados, situacao: s.situacao, rotuloSituacao: SITUACOES[s.situacao], marcadoPor: s.por || '', marcadoEm: s.em || '', liberado: s.situacao !== 'nao-testada', notas: m.notas || [], campos: CAMPOS.filter((c) => m.caminhos[c.id]).map((c) => c.id), opcoes: Object.fromEntries(CAMPOS.filter((c) => c.tipo === 'lista' && m.caminhos[c.id]).map((c) => [c.id, opcoesDoModelo(c, m)])) };
  };
  const listarMapa = () => MAPA.map(mapaParaTela);
  function marcarSituacao(id, situacao, por) {
    const m = MAPA.find((x) => x.id === id);
    if (!m) throw Object.assign(new Error('Modelo não encontrado no mapa.'), { status: 404 });
    if (!SITUACOES[situacao]) throw new Erro400('Situação inválida.', 'situacao');
    const s = situacoes.ler();
    if (situacao === m.situacao) delete s[id]; else s[id] = { situacao, por, em: new Date().toISOString() };
    situacoes.gravar(s);
    return mapaParaTela(m);
  }

  async function documento(id) {
    const [doc] = await nbi.dispositivos({ _id: id }, PROJECAO);
    if (!doc) throw Object.assign(new Error('Roteador não encontrado nesta conta.'), { status: 404 });
    return doc;
  }
  const info = (doc, campo) => String(valorDe(no(doc, `InternetGatewayDevice.DeviceInfo.${campo}`)) ?? valorDe(no(doc, `Device.DeviceInfo.${campo}`)) ?? '');
  const identificacao = (doc) => ({ fabricante: String(no(doc, '_deviceId._Manufacturer') || ''), produto: String(no(doc, '_deviceId._ProductClass') || ''), nomeModelo: info(doc, 'ModelName'), hardware: info(doc, 'HardwareVersion'), dadosModelo: modeloDe(doc) });
  const mapaDe = (doc) => { const i = identificacao(doc); return acharMapa({ ...i, dados: i.dadosModelo }); };
  /** Mapa liberado para alterar (lança 409 se o modelo não tem mapa ou não foi testado). */
  function mapaLiberado(doc) {
    const m = mapaDe(doc);
    const i = identificacao(doc);
    if (!m) throw Object.assign(new Error(`O modelo ${i.fabricante} ${i.nomeModelo && i.nomeModelo !== i.produto ? `${i.nomeModelo} (${i.produto})` : i.produto}${i.hardware ? `, hardware ${i.hardware}` : ''} ainda não está no mapa de marcas: alteração bloqueada. Teste no laboratório e acrescente ao mapa antes.`), { status: 409, bloqueado: true });
    if (situacaoDe(m).situacao === 'nao-testada') throw Object.assign(new Error(`${m.marca} ${m.modelo} ainda não foi testado: alteração bloqueada. Teste no laboratório antes de usar.`), { status: 409, bloqueado: true });
    return m;
  }

  // ------------------------------------------------ comandos (acompanhamento)
  function salvarComando(c) {
    const d = cmds.ler();
    d.comandos = Array.isArray(d.comandos) ? d.comandos : [];
    const i = d.comandos.findIndex((x) => x.id === c.id);
    if (i >= 0) d.comandos[i] = c; else d.comandos.push(c);
    const doRoteador = d.comandos.filter((x) => x.dono === c.dono && x.roteador === c.roteador);
    const sobra = new Set(doRoteador.slice(0, Math.max(0, doRoteador.length - 20)).map((x) => x.id));
    d.comandos = d.comandos.filter((x) => !sobra.has(x.id)).slice(-1000);
    cmds.gravar(d);
  }
  const paraTela = (c) => ({ id: c.id, estado: c.estado, rotulo: ESTADOS[c.estado] || c.estado, mensagem: c.mensagem || '', criadoEm: c.criadoEm, atualizadoEm: c.atualizadoEm || c.criadoEm, por: c.por || '', campos: c.campos, lote: c.lote || '' });

  function conferirLeitura(c, doc) {
    let lidos = 0;
    const diferentes = [];
    const conferiveis = c.alvos.filter((a) => a.esperado !== null);
    for (const a of conferiveis) {
      const n = doc ? no(doc, a.caminho) : null;
      if (!n || !n._timestamp || new Date(n._timestamp) < new Date(c.criadoEm)) continue;
      lidos++;
      const tipo = CAMPO[a.campo].tipo;
      const atual = tipo === 'booleano' ? booleano(valorDe(n)) : NUMERICOS.includes(tipo) ? Number(valorDe(n)) : tipo === 'lista' ? String(valorDe(n) ?? '') : String(valorDe(n) ?? '');
      if (tipo === 'lista' ? atual.toLowerCase() !== String(a.esperado).toLowerCase() : atual !== a.esperado) diferentes.push(`${CAMPO[a.campo].rotulo}: o roteador mostra "${tipo === 'booleano' ? (atual ? 'ligado' : 'desligado') : atual}"`);
    }
    if (diferentes.length) return { ...c, estado: 'erro', mensagem: `O roteador aceitou, mas a leitura não confere: ${diferentes.join('; ')}.`, atualizadoEm: new Date().toISOString() };
    if (lidos === conferiveis.length) return { ...c, estado: 'confirmada', mensagem: c.alvos.some((a) => a.esperado === null) ? 'Senha aceita pelo roteador (o roteador não devolve senha na leitura).' : '', atualizadoEm: new Date().toISOString() };
    return { ...c, estado: 'enviada' };
  }
  async function conferir(c, doc) {
    if (c.estado === 'confirmada' || c.estado === 'erro') return c;
    if (c.tarefa) {
      if (await nbi.tarefaPendente(c.tarefa)) {
        const falha = await nbi.falhaDaTarefa(c.roteador, c.tarefa);
        if (falha) { await nbi.descartarTarefa(c.tarefa, falha._id); return { ...c, estado: 'erro', mensagem: falha.frase, atualizadoEm: new Date().toISOString() }; }
        return { ...c, estado: 'aguardando' };
      }
      // Saiu da fila: o roteador aceitou. Lê de novo os campos (a senha também: o ACS troca o valor
      // enviado pelo que o roteador devolve, vazio pelo padrão TR-069)
      if (!c.relido) {
        c = { ...c, relido: true };
        nbi.tarefa(c.roteador, { name: 'getParameterValues', parameterNames: c.alvos.map((a) => a.caminho) }).catch(() => {});
      }
    }
    return conferirLeitura(c, doc);
  }
  function lembrarSenha(c) {
    if (c.estado !== 'confirmada' || !c.campos.includes('acessoSenha')) return;
    const s = senhas.ler();
    s[c.roteador] = { dono: c.dono, em: c.atualizadoEm || new Date().toISOString(), por: c.por };
    senhas.gravar(s);
  }
  async function comandos(dono, id) {
    const lista = (cmds.ler().comandos || []).filter((c) => c.dono === dono && c.roteador === id);
    if (!lista.some((c) => !['confirmada', 'erro'].includes(c.estado))) return lista.reverse().map(paraTela);
    const doc = await documento(id).catch(() => null);
    const novos = [];
    for (const c of lista) {
      let n = c;
      try { n = await conferir(c, doc); } catch (e) { log(`Configuração: conferência do comando ${c.id} falhou: ${e.message}`); }
      if (n !== c && (n.estado !== c.estado || n.mensagem !== c.mensagem || n.relido !== c.relido)) { salvarComando(n); lembrarSenha(n); }
      novos.push(n);
    }
    return novos.reverse().map(paraTela);
  }
  const senhaPeloPainel = (dono, id) => { const x = senhas.ler()[id]; return x && x.dono === dono ? { em: x.em } : null; };

  // ------------------------------------------------ tela, leitura e alteração de um roteador
  async function lerConfig(dono, id) {
    const doc = await documento(id);
    const m = mapaDe(doc);
    return {
      roteador: { id, ...identificacao(doc), ultimoContato: doc._lastInform ? new Date(doc._lastInform).toISOString() : '' },
      mapa: m ? mapaParaTela(m) : null,
      grupos: GRUPOS,
      campos: camposDoDocumento(doc, m),
      senhaPeloPainel: senhaPeloPainel(dono, id),
      comandos: await comandos(dono, id),
    };
  }
  /** Pede ao roteador a leitura dos campos do mapa, objeto por objeto (objeto que ele não tem é pulado). */
  async function lerDoRoteador(id) {
    const doc = await documento(id);
    let m = mapaDe(doc);
    if (!m) {
      // Fora do mapa: talvez só falte o nome do modelo e o hardware (ProductClass genérico, ex.: "IGD")
      const raiz = modeloDe(doc) === 'TR-181' ? 'Device' : 'InternetGatewayDevice';
      try { await nbi.tarefa(id, { name: 'getParameterValues', parameterNames: [`${raiz}.DeviceInfo.ModelName`, `${raiz}.DeviceInfo.HardwareVersion`] }); } catch (e) { if (e.status !== 422) throw e; }
      m = mapaDe(await documento(id));
    }
    if (!m) throw Object.assign(new Error('Este modelo ainda não está no mapa de marcas: não há o que ler.'), { status: 409 });
    // Sem ponto no final: o GenieACS recusa "Objeto." ("Invalid parameter path") quando ainda não conhece o objeto.
    const objetos = [...new Set(Object.values(m.caminhos).flatMap(caminhosDe).map((c) => c.replace(/\.[^.]+$/, '')))];
    let situacao = 'aplicado';
    const faltam = [];
    for (const o of objetos) {
      try { const s = await nbi.tarefa(id, { name: 'refreshObject', objectName: o }); if (s !== 'aplicado') situacao = s; } catch (e) {
        if (e.status !== 422) throw e;
        faltam.push(o);
      }
      if (situacao !== 'aplicado') break;   // não atendeu: o resto fica para o próximo contato
    }
    if (faltam.length) log(`Configuração: o roteador ${id} não tem ${faltam.join(', ')}`);
    return { situacao, faltam };
  }

  /** Confere o pedido sem enviar nada (mesmo erro que o envio daria). */
  async function conferirPedido({ dono, id, valores, confirmarLan = false, confirmarRemoto = false, confirmarWan = false, confirmarWifi = false }) {
    const doc = await documento(id);
    return planejar(doc, mapaLiberado(doc), valores, { senhaPeloPainel: !!senhaPeloPainel(dono, id), confirmarLan, confirmarRemoto, confirmarWan, confirmarWifi }).mudancas;
  }

  /** Envia a alteração. HTTP 202 = tarefa agendada: o comando fica "aguardando" até o roteador buscar. */
  async function alterar({ dono, por, id, valores, confirmarLan = false, confirmarRemoto = false, confirmarWan = false, confirmarWifi = false, lote = '' }) {
    const doc = await documento(id);
    const m = mapaLiberado(doc);
    const plano = planejar(doc, m, valores, { senhaPeloPainel: !!senhaPeloPainel(dono, id), confirmarLan, confirmarRemoto, confirmarWan, confirmarWifi });
    const comando = { id: crypto.randomBytes(8).toString('hex'), dono, roteador: id, por, lote, mapa: m.id, criadoEm: new Date().toISOString(), estado: 'criada', mensagem: '', alvos: plano.alvos, campos: plano.campos };
    salvarComando(comando);
    let r;
    try { r = await nbi.tarefaDetalhada(id, { name: 'setParameterValues', parameterValues: plano.valores }); } catch (e) {
      const falha = { ...comando, estado: 'erro', mensagem: e.message, atualizadoEm: new Date().toISOString() };
      salvarComando(falha);
      e.comando = paraTela(falha);
      throw e;
    }
    comando.tarefa = r.tarefa || '';
    if (r.situacao === 'aplicado') {
      comando.estado = 'enviada'; comando.relido = true;
      try { await nbi.tarefa(id, { name: 'getParameterValues', parameterNames: plano.alvos.map((a) => a.caminho) }); } catch (e) { log(`Configuração: leitura de confirmação falhou: ${e.message}`); }
      Object.assign(comando, conferirLeitura({ ...comando, tarefa: '' }, await documento(id)));
    } else comando.estado = 'aguardando';
    salvarComando(comando);
    lembrarSenha(comando);
    return { ...paraTela(comando), mudancas: plano.mudancas };
  }

  // ------------------------------------------------ padrões do provedor
  function padroesDe(dono) { const d = padroesArq.ler()[dono]; return d && typeof d === 'object' ? d : {}; }
  const padraoParaTela = (p) => ({ id: p.id, nome: p.nome, valores: p.valores, temSenha: !!p.senha, por: p.por || '', em: p.em || '' });
  const listarPadroes = (dono) => Object.values(padroesDe(dono)).map(padraoParaTela).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  /** so: 'conferir' = só valida (antes de gastar o código do autenticador), não grava. */
  function gravarPadrao(dono, por, { id, nome, valores, so = '' }) {
    const n = String(nome || '').trim();
    if (n.length < 2 || n.length > 40) throw new Erro400('Dê um nome ao padrão (2 a 40 caracteres).', 'nome');
    const todos = padroesArq.ler();
    const meus = padroesDe(dono);
    const antigo = id ? meus[id] : null;
    if (id && !antigo) throw Object.assign(new Error('Padrão não encontrado.'), { status: 404 });
    if (Object.values(meus).some((p) => p.nome.toLowerCase() === n.toLowerCase() && p.id !== id)) throw new Erro400('Já existe um padrão com esse nome.', 'nome');
    const limpos = {};
    let senha = antigo ? antigo.senha : '';
    for (const [k, v] of Object.entries(valores && typeof valores === 'object' ? valores : {})) {
      if (!CAMPO[k]) throw new Erro400(`Campo desconhecido: ${k}.`);
      if (CAMPO[k].semPadrao) { if (v === '' || v == null) continue; throw new Erro400(`${CAMPO[k].rotulo}: é de cada cliente e não entra em padrão. Mude na aba Configurar do roteador.`, k); }
      if (CAMPO[k].secreto) { if (v) senha = cifrar(normalizar(k, v)); continue; }
      if (v === '' || v == null) continue;
      limpos[k] = normalizar(k, v);
    }
    if (limpos.remotoLigado === true && !senha) throw new Erro400('Um padrão que liga o acesso remoto precisa ter a senha forte da tela do roteador.', 'acessoSenha');
    if (['lanIp', 'lanMascara', 'dhcpInicio', 'dhcpFim'].some((k) => limpos[k])) {
      if (!limpos.lanIp || !limpos.lanMascara) throw new Erro400('Na rede local do padrão, informe pelo menos o IP e a máscara.', limpos.lanIp ? 'lanMascara' : 'lanIp');
      if (!!limpos.dhcpInicio !== !!limpos.dhcpFim) throw new Erro400('Informe o primeiro e o último endereço do DHCP (ou nenhum).', limpos.dhcpInicio ? 'dhcpFim' : 'dhcpInicio');
      conferirLan(limpos);
    }
    if (!Object.keys(limpos).length && !senha) throw new Erro400('Preencha pelo menos um campo do padrão.');
    if (so === 'conferir') return null;
    const p = { id: antigo ? antigo.id : crypto.randomBytes(6).toString('hex'), nome: n, valores: limpos, senha, por, em: new Date().toISOString() };
    todos[dono] = { ...meus, [p.id]: p };
    padroesArq.gravar(todos);
    return padraoParaTela(p);
  }
  function removerPadrao(dono, id) {
    const todos = padroesArq.ler();
    if (!todos[dono] || !todos[dono][id]) return false;
    delete todos[dono][id];
    padroesArq.gravar(todos);
    return true;
  }
  /** Valores completos do padrão (com a senha decifrada): só para enviar ao roteador, nunca para a tela. */
  function valoresDoPadrao(dono, id) {
    const p = padroesDe(dono)[id];
    if (!p) throw Object.assign(new Error('Padrão não encontrado.'), { status: 404 });
    return { nome: p.nome, valores: { ...p.valores, ...(p.senha ? { acessoSenha: decifrar(p.senha) } : {}) }, campos: [...Object.keys(p.valores), ...(p.senha ? ['acessoSenha'] : [])] };
  }

  /** Antes do lote: cada roteador está pronto para o padrão? (sem enviar nada) */
  async function verificarPadrao(dono, padraoId, ids) {
    const { valores } = valoresDoPadrao(dono, padraoId);
    const r = [];
    for (const id of ids) {
      try {
        const doc = await documento(id);
        const m = mapaLiberado(doc);
        const plano = planejar(doc, m, valores, { senhaPeloPainel: !!senhaPeloPainel(dono, id), confirmarLan: true, confirmarRemoto: true, confirmarWifi: true });
        r.push({ roteador: id, pronto: true, mudancas: plano.mudancas.map((x) => x.campo), mensagem: '' });
      } catch (e) {
        r.push({ roteador: id, pronto: false, semMudanca: !!e.nada, mensagem: e.message });
      }
    }
    return r;
  }

  // ------------------------------------------------ lote: um primeiro, conferir, depois os outros
  const ativos = new Map();
  { // lote que estava andando quando o painel parou
    const d = lotesArq.ler();
    let mudou = false;
    for (const l of d.lotes || []) if (l.estado === 'andamento') { l.estado = 'interrompido'; l.mensagem = 'O painel reiniciou no meio do lote. Confira os roteadores e aplique de novo nos que faltaram.'; for (const it of l.itens) if (['pendente', 'enviando'].includes(it.estado)) it.estado = 'nao-enviado'; mudou = true; }
    if (mudou) lotesArq.gravar(d);
  }
  function salvarLote(l) {
    const d = lotesArq.ler();
    d.lotes = (d.lotes || []).filter((x) => x.id !== l.id);
    d.lotes.push(l);
    d.lotes = d.lotes.slice(-30);
    lotesArq.gravar(d);
  }
  const ROT_ITEM = { pendente: 'Na vez', enviando: 'Enviando', 'nao-enviado': 'Não enviado', 'sem-mudanca': 'Já estava assim', ...ESTADOS };
  const loteParaTela = (l) => ({ id: l.id, padrao: l.padrao, por: l.por, criadoEm: l.criadoEm, estado: l.estado, mensagem: l.mensagem || '', itens: l.itens.map((i) => ({ ...i, rotulo: ROT_ITEM[i.estado] || i.estado })) });
  function lote(dono, id) {
    const l = ativos.get(id) || (lotesArq.ler().lotes || []).find((x) => x.id === id);
    if (!l || l.dono !== dono) throw Object.assign(new Error('Lote não encontrado.'), { status: 404 });
    return loteParaTela(l);
  }
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  async function esperarConfirmacao(dono, id, cmdId) {
    const fim = Date.now() + esperaPrimeiroMs;
    for (;;) {
      const c = (await comandos(dono, id)).find((x) => x.id === cmdId);
      if (!c || ['confirmada', 'erro'].includes(c.estado) || Date.now() >= fim) return c;
      await esperar(intervaloMs);
    }
  }

  /** Antes do código do autenticador: padrão existe e os avisos que ele exige foram confirmados. */
  function conferirLote({ dono, padraoId, ids, confirmarLan, confirmarRemoto, confirmarWifi }) {
    if (!ids.length) throw new Erro400('Escolha pelo menos um roteador.', 'roteadores');
    const { valores } = valoresDoPadrao(dono, padraoId);
    if ((valores.lanIp || valores.lanMascara) && !confirmarLan) throw Object.assign(new Erro400('Este padrão muda o IP da rede local: os aparelhos dos clientes caem até renovarem o endereço. Confirme o aviso para seguir.', 'lanIp'), { confirmar: 'lan' });
    if (valores.remotoLigado === true && !confirmarRemoto) throw Object.assign(new Erro400('Este padrão liga o acesso remoto: a tela dos roteadores fica exposta na internet. Confirme o aviso para seguir.', 'remotoLigado'), { confirmar: 'remoto' });
    if (Object.keys(valores).some(ehWifi) && !confirmarWifi) throw Object.assign(new Erro400('Este padrão muda o rádio do Wi-Fi: em cada roteador, os aparelhos conectados caem por alguns segundos, e WPA3 ou Wi-Fi 6 podem deixar aparelhos antigos sem conectar. Confirme o aviso para seguir.', Object.keys(valores).find(ehWifi)), { confirmar: 'wifi' });
  }

  function aplicarPadrao({ dono, por, padraoId, ids, confirmarLan, confirmarRemoto, confirmarWifi, aoTerminar = () => {} }) {
    const lista = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
    if (!lista.length) throw new Erro400('Escolha pelo menos um roteador.', 'roteadores');
    if (lista.length > 500) throw new Erro400('No máximo 500 roteadores por lote.', 'roteadores');
    const p = valoresDoPadrao(dono, padraoId);
    const l = { id: crypto.randomBytes(8).toString('hex'), dono, por, padrao: p.nome, criadoEm: new Date().toISOString(), estado: 'andamento', mensagem: '', itens: lista.map((roteador) => ({ roteador, estado: 'pendente', mensagem: '' })) };
    ativos.set(l.id, l);
    salvarLote(l);
    const parar = (msg) => { l.estado = 'parado'; l.mensagem = msg; };
    (async () => {
      for (let i = 0; i < l.itens.length; i++) {
        const it = l.itens[i];
        if (l.estado !== 'andamento') { it.estado = 'nao-enviado'; continue; }
        it.estado = 'enviando'; salvarLote(l);
        try {
          let c = await alterar({ dono, por, id: it.roteador, valores: p.valores, confirmarLan, confirmarRemoto, confirmarWifi, lote: l.id });
          if (i === 0 && !['confirmada', 'erro'].includes(c.estado)) c = (await esperarConfirmacao(dono, it.roteador, c.id)) || c;
          it.estado = c.estado; it.mensagem = c.mensagem; it.comando = c.id;
          if (c.estado === 'erro') parar(`Parou no roteador ${i + 1} de ${l.itens.length}: ${c.mensagem} Os seguintes não foram enviados.`);
          else if (i === 0 && c.estado !== 'confirmada') parar('O primeiro roteador não confirmou a mudança a tempo. Nada mais foi enviado: confira o primeiro (ou comece por um roteador online) e aplique de novo.');
        } catch (e) {
          if (e.nada) { it.estado = 'sem-mudanca'; it.mensagem = 'Já estava assim.'; } else {
            it.estado = 'erro'; it.mensagem = e.message;
            parar(`Parou no roteador ${i + 1} de ${l.itens.length}: ${e.message} Os seguintes não foram enviados.`);
          }
        }
        salvarLote(l);
      }
      if (l.estado === 'andamento') l.estado = 'concluido';
    })().catch((e) => { log(`Configuração: lote ${l.id} falhou: ${e.stack || e.message}`); l.estado = 'parado'; l.mensagem = 'Erro interno no lote. Confira os roteadores.'; })
      .finally(() => { salvarLote(l); ativos.delete(l.id); try { aoTerminar(loteParaTela(l)); } catch { /* auditoria não derruba */ } });
    return loteParaTela(l);
  }

  return { lerConfig, lerDoRoteador, conferirPedido, alterar, conferirLote, comandos, listarMapa, marcarSituacao, listarPadroes, gravarPadrao, removerPadrao, verificarPadrao, aplicarPadrao, lote, CAMPOS, GRUPOS };
}

module.exports = { criarConfigRoteador, planejar, normalizar, conferirLan, camposDoDocumento, faixaOrigem, CAMPOS, GRUPOS, OPCOES, PROJECAO };
