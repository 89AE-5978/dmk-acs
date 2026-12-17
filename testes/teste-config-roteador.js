'use strict';
/**
 * Configuração do roteador pela Central (acesso à tela, acesso remoto, rede local), padrões do provedor
 * e lote, com um GenieACS IMITADO (NBI falsa em memória). Dados fictícios, sem rede:
 *   node testes/teste-config-roteador.js
 *
 * Cenários: permissões (provedor e Prisma não mexem; só admin com autenticador), código do autenticador
 * errado e reusado, isolamento entre provedores (roteador, padrão e lote), marca não testada e modelo
 * fora do mapa bloqueados, avisos de rede local e acesso remoto, senha forte, campo somente leitura,
 * confirmação pela leitura, fila, recusa, lote que confere o primeiro e para no primeiro erro, senha
 * nunca em resposta, log, auditoria ou arquivo.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const relogioReal = Date.now;
let deslocamento = 0;
Date.now = () => relogioReal() + deslocamento;
const avancar = (s) => { deslocamento += s * 1000; };

const SENHA_ADMIN = 'Rio#Verde-2026x';
const SENHA_TELA = 'Tela#Forte-2026';
const SENHA_PADRAO = 'Padrao#Lote-77';
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dmkacs-config-'));
const antigo = new Date(relogioReal() - 3600e3).toISOString();

// ------------------------------------------------------------------ roteadores fictícios (caminho -> valor)
const SECRETO = /Password$|AdminPassword$/;
function montar(id, tag, fab, prod, plano, { somenteLeitura = [] } = {}) {
  const doc = { _id: id, _lastInform: new Date().toISOString(), _tags: [tag], _deviceId: { _Manufacturer: fab, _ProductClass: prod, _SerialNumber: id } };
  for (const [k, v] of Object.entries(plano)) {
    const partes = k.split('.');
    let n = doc;
    for (const p of partes.slice(0, -1)) n = n[p] ||= {};
    n[partes.at(-1)] = { _value: v, _type: typeof v === 'boolean' ? 'xsd:boolean' : typeof v === 'number' ? 'xsd:unsignedInt' : 'xsd:string', _writable: !somenteLeitura.includes(k), _timestamp: antigo };
  }
  return doc;
}
const LAN = 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement';
const UI = 'InternetGatewayDevice.UserInterface';
const RI = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_Remote';
const zte = (id, tag) => montar(id, tag, 'ZTE', 'H199A', {
  'InternetGatewayDevice.DeviceInfo.SoftwareVersion': 'V9',
  [`${UI}.X_ZTE-COM_WebUserInfo.AdminName`]: 'admin', [`${UI}.X_ZTE-COM_WebUserInfo.AdminPassword`]: '',
  [`${UI}.RemoteAccess.Enable`]: false, [`${UI}.RemoteAccess.Port`]: 8080,
  'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MinSrcIp': '', 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MaxSrcIp': '',
  [`${LAN}.IPInterface.1.IPInterfaceIPAddress`]: '192.168.1.1', [`${LAN}.IPInterface.1.IPInterfaceSubnetMask`]: '255.255.255.0',
  [`${LAN}.MinAddress`]: '192.168.1.2', [`${LAN}.MaxAddress`]: '192.168.1.254',
});
const ST = 'dmk_127_0_0_1_starnet', EX = 'dmk_127_0_0_1_exemplo';
const DISP = [
  zte('Z-1', ST), zte('Z-2', ST), zte('Z-3', ST), zte('Z-4', ST), zte('Z-FILA', ST),
  montar('W-1', ST, 'Intelbras', 'W4-300F', {
    'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1.33.19',
    // 1.13.0: linha Wi-Force (manual Intelbras); usuário/senha da tela ainda não lidos deste roteador
    [`${RI}.WanAccessEnable`]: false, [`${RI}.WanAccessPort`]: 80,
    [`${LAN}.IPInterface.1.IPInterfaceIPAddress`]: '10.0.0.1', [`${LAN}.IPInterface.1.IPInterfaceSubnetMask`]: '255.255.255.0',
    [`${LAN}.MinAddress`]: '10.0.0.100', [`${LAN}.MaxAddress`]: '10.0.0.200',
  }, { somenteLeitura: [`${RI}.WanAccessPort`] }),
  montar('T-1', ST, 'TP-Link', 'EC220-G5', { 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1.0', [`${UI}.RemoteAccess.Enable`]: false }),
  montar('U-1', ST, 'Marca Nova', 'XYZ-1', { 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1.0' }),
  montar('E-1', EX, 'Exemplo Networks', 'EX-BE9000', {
    'Device.DeviceInfo.SoftwareVersion': '5', 'Device.Users.User.1.Username': 'admin', 'Device.Users.User.1.Password': '',
    'Device.UserInterface.RemoteAccess.Enable': false, 'Device.UserInterface.RemoteAccess.Port': 8443,
    'Device.IP.Interface.2.IPv4Address.1.IPAddress': '192.168.10.1', 'Device.IP.Interface.2.IPv4Address.1.SubnetMask': '255.255.255.0',
    'Device.DHCPv4.Server.Pool.1.MinAddress': '192.168.10.10', 'Device.DHCPv4.Server.Pool.1.MaxAddress': '192.168.10.200',
  }),
];
const porId = (id) => DISP.find((d) => d._id === id);
// Comportamento: fila (não atende), recusa (falha 9007 no set), lento (aceita, mas a leitura chega depois)
const MODO = { 'Z-FILA': 'fila', 'Z-3': 'recusa' };
const tarefas = [];
const pendentes = new Set();
const falhas = {};
let nTarefa = 0;
const noDe = (d, k) => k.split('.').reduce((n, p) => n?.[p], d);
const valorDe = (d, k) => { const n = noDe(d, k); return n && typeof n === 'object' && '_value' in n ? n._value : n; };
function casa(d, q) {
  return Object.entries(q).every(([k, v]) => {
    if (k === '_tags') return d._tags.includes(v);
    if (v && typeof v === 'object' && v.$in) return v.$in.includes(valorDe(d, k));
    return String(valorDe(d, k)) === String(v);
  });
}
const nbiFalsa = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => { corpo += c; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'PUT') return res.end();
    if (req.method === 'DELETE') { const t = /^\/tasks\/(.+)$/.exec(u.pathname); if (t) pendentes.delete(decodeURIComponent(t[1])); return res.end(); }
    if (req.method === 'GET' && u.pathname === '/devices/') return res.end(JSON.stringify(DISP.filter((d) => casa(d, JSON.parse(u.searchParams.get('query') || '{}')))));
    if (req.method === 'GET' && u.pathname === '/tasks/') { const q = JSON.parse(u.searchParams.get('query')); return res.end(JSON.stringify(pendentes.has(q._id) ? [{ _id: q._id }] : [])); }
    if (req.method === 'GET' && u.pathname === '/faults/') { const q = JSON.parse(u.searchParams.get('query')); return res.end(JSON.stringify(q._id && falhas[q._id] ? [falhas[q._id]] : [])); }
    if (req.method === 'GET') return res.end('[]');
    const m = /^\/devices\/([^/]+)\/tasks$/.exec(u.pathname);
    if (req.method === 'POST' && m) {
      const id = decodeURIComponent(m[1]);
      const t = JSON.parse(corpo);
      tarefas.push({ id, ...t });
      const idT = `t${++nTarefa}`;
      const d = porId(id);
      const modo = MODO[id];
      if (modo === 'fila') { pendentes.add(idT); res.statusCode = 202; return res.end(JSON.stringify({ _id: idT })); }
      if (modo === 'recusa' && t.name === 'setParameterValues') {
        pendentes.add(idT);
        falhas[`${id}:task_${idT}`] = { _id: `${id}:task_${idT}`, code: 'cwmp.9003', message: 'Invalid arguments', detail: { setParameterValuesFault: [{ parameterName: t.parameterValues[0][0], faultCode: '9007', faultString: 'Invalid parameter value' }] } };
        res.statusCode = 202; return res.end(JSON.stringify({ _id: idT }));
      }
      const agora = new Date().toISOString();
      if (t.name === 'setParameterValues') for (const [k, v] of t.parameterValues) { const n = noDe(d, k); n._value = n._type === 'xsd:boolean' ? v === 'true' : n._type === 'xsd:unsignedInt' ? Number(v) : v; }
      if (t.name === 'getParameterValues') for (const k of t.parameterNames) { const n = noDe(d, k); if (n) { n._timestamp = agora; if (SECRETO.test(k)) n._value = ''; } }
      return res.end(JSON.stringify({ _id: idT }));
    }
    res.statusCode = 404; res.end();
  });
});

(async () => {
  await new Promise((r) => nbiFalsa.listen(0, '127.0.0.1', r));
  for (const k of Object.keys(process.env)) if (k.startsWith('DMK_ACS_')) delete process.env[k];
  Object.assign(process.env, { DMK_ACS_NBI: `http://127.0.0.1:${nbiFalsa.address().port}`, DMK_ACS_DADOS: pasta, DMK_ACS_MODO: 'simulacao', DMK_ACS_PROXY: '1', DMK_ACS_ESPERA_LOTE_MS: '400' });
  const seg = require('../servidor/lib/seguranca');
  const logs = [];
  const logOriginal = console.log;
  console.log = (...a) => { const t = a.join(' '); if (/^\d{4}-/.test(t)) logs.push(t); else logOriginal(...a); };
  const { servidor } = require('../servidor/servidor');
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const respostas = [];

  function navegador(ip) {
    const ck = {};
    return async (metodo, caminho, corpo, cab = {}) => {
      const cookies = Object.entries(ck).map(([k, v]) => `${k}=${v}`).join('; ');
      const r = await fetch(base + caminho, { method: metodo, redirect: 'manual', headers: { 'X-Real-IP': ip, ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(cookies ? { Cookie: cookies } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
      for (const sc of r.headers.getSetCookie?.() || []) { const [kv] = sc.split(';'); const [k, v] = kv.split('='); if (v) ck[k] = v; else delete ck[k]; }
      const texto = await r.text();
      respostas.push(texto);
      let json = null; try { json = JSON.parse(texto); } catch { /* sem json */ }
      return { status: r.status, json };
    };
  }
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------ admin (usuário + senha + autenticador) e provedores
  const adm = navegador('10.0.0.1');
  const codigoPA = fs.readFileSync(path.join(pasta, 'primeiro-acesso.txt'), 'utf8').trim();
  let r = await adm('POST', '/api/acesso/primeiro/iniciar', { codigo: codigoPA, usuario: 'danilo', senha: SENHA_ADMIN, confirmar: SENHA_ADMIN });
  const segredo = r.json.segredo;
  r = await adm('POST', '/api/acesso/primeiro/concluir', { token: r.json.token, codigo: seg.codigoTotp(segredo, seg.passoAtual()) });
  assert.equal(r.status, 200);
  avancar(30);
  const a = await adm('POST', '/api/acesso/entrar', { usuario: 'danilo', senha: SENHA_ADMIN });
  r = await adm('POST', '/api/acesso/autenticador', { desafio: a.json.desafio, codigo: seg.codigoTotp(segredo, seg.passoAtual()) });
  assert.equal(r.status, 200);
  /** Código novo do autenticador (o mesmo código não vale duas vezes). */
  const codigo = () => { avancar(30); return seg.codigoTotp(segredo, seg.passoAtual()); };
  for (const [id, nome] of [['starnet', 'Starnet'], ['exemplo', 'Exemplo']]) {
    r = await adm('POST', '/api/central/provedores', { id, nome, enderecoAcs: `http://127.0.0.1:7547/${id}` });
    assert.equal(r.status, 201);
  }
  const URL_R = (p, id) => `/api/central/provedores/${p}/roteadores/${encodeURIComponent(id)}/config`;

  // ------------------------------------------------ 1) mapa por marca e modelo
  r = await adm('GET', '/api/central/marcas');
  const tp = r.json.find((x) => x.id === 'tplink-ec220-g5');
  assert.equal(tp.situacao, 'nao-testada'); assert.equal(tp.liberado, false);
  const w4 = r.json.find((x) => x.id === 'intelbras-w4-300f');
  assert.ok(w4.campos.includes('acessoSenha') && w4.campos.includes('upnp'), 'W4-300F com a conta da tela e o UPnP do manual Wi-Force');
  console.log('ok  mapa por marca e modelo (situação, campos por modelo)');

  // ------------------------------------------------ 2) leitura da tela de um roteador (sem senha)
  r = await adm('GET', URL_R('starnet', 'Z-1'));
  assert.equal(r.status, 200);
  assert.equal(r.json.mapa.id, 'zte-h199a');
  const campo = (x, id) => x.campos.find((c) => c.id === id);
  assert.equal(campo(r.json, 'lanIp').valor, '192.168.1.1');
  assert.equal(campo(r.json, 'acessoSenha').valor, null, 'senha nunca volta');
  assert.equal(campo(r.json, 'remotoOrigem').mapeado, true);
  r = await adm('GET', URL_R('starnet', 'W-1'));
  assert.equal(campo(r.json, 'remotoPorta').gravavel, false, 'somente leitura informado');
  r = await adm('POST', `${URL_R('starnet', 'Z-1')}/ler`);
  assert.equal(r.status, 200); assert.equal(r.json.situacao, 'aplicado');
  assert.ok(tarefas.some((t) => t.id === 'Z-1' && t.name === 'refreshObject' && t.objectName === LAN), 'leitura pede os objetos do mapa');
  console.log('ok  leitura dos campos do modelo (valor atual, sem senha, somente leitura)');

  // ------------------------------------------------ 3) permissões
  const starnet = navegador('10.0.0.2');
  const t = await starnet('POST', '/simulacao/entrar', { papel: 'provedor', provedor: 'starnet' });
  await starnet('GET', '/' + t.json.caminho);
  assert.equal((await starnet('GET', URL_R('starnet', 'Z-1'))).status, 401, 'provedor não entra na configuração da Central');
  assert.equal((await starnet('POST', URL_R('starnet', 'Z-1'), { valores: { acessoUsuario: 'x' } })).status, 401);
  const prisma = navegador('10.0.0.3');
  const tc = await prisma('POST', '/simulacao/entrar', { papel: 'central' });
  await prisma('GET', '/' + tc.json.caminho);
  assert.equal((await prisma('GET', URL_R('starnet', 'Z-1'))).status, 200, 'Prisma (Central) vê');
  r = await prisma('POST', URL_R('starnet', 'Z-1'), { valores: { acessoUsuario: 'suporte' }, codigo: codigo() });
  assert.equal(r.status, 403, 'Central aberta pelo Prisma não muda roteador (sem autenticador)');
  assert.equal((await navegador('10.0.0.4')('GET', URL_R('starnet', 'Z-1'))).status, 401, 'sem sessão');
  console.log('ok  permissões (provedor e Prisma não alteram; só admin com autenticador)');

  // ------------------------------------------------ 4) código do autenticador
  const nTarefas = () => tarefas.filter((x) => x.name === 'setParameterValues').length;
  let antes = nTarefas();
  r = await adm('POST', URL_R('starnet', 'Z-1'), { valores: { acessoUsuario: 'suporte' }, codigo: '000000' });
  assert.equal(r.status, 400); assert.equal(r.json.campo, 'codigo');
  r = await adm('POST', URL_R('starnet', 'Z-1'), { valores: { acessoUsuario: 'suporte' } });
  assert.equal(r.json.campo, 'codigo', 'sem código não muda');
  assert.equal(nTarefas(), antes, 'nada enviado sem código válido');
  const c1 = codigo();
  r = await adm('POST', URL_R('starnet', 'Z-1'), { valores: { acessoUsuario: 'suporte' }, codigo: c1 });
  assert.equal(r.status, 200); assert.equal(r.json.comando.estado, 'confirmada');
  assert.equal(valorDe(porId('Z-1'), `${UI}.X_ZTE-COM_WebUserInfo.AdminName`), 'suporte');
  r = await adm('POST', URL_R('starnet', 'Z-1'), { valores: { acessoUsuario: 'outro' }, codigo: c1 });
  assert.equal(r.json.campo, 'codigo', 'o mesmo código não vale duas vezes');
  console.log('ok  autenticador (errado, ausente e reusado são recusados; nada vai ao roteador)');

  // ------------------------------------------------ 5) isolamento entre provedores
  assert.equal((await adm('GET', URL_R('starnet', 'E-1'))).status, 404, 'roteador de outro provedor');
  assert.equal((await adm('GET', URL_R('exemplo', 'Z-1'))).status, 404);
  r = await adm('POST', URL_R('starnet', 'E-1'), { valores: { acessoUsuario: 'x' }, codigo: codigo() });
  assert.equal(r.status, 404);
  console.log('ok  isolamento: roteador de outro provedor não aparece nem recebe comando');

  // ------------------------------------------------ 6) marca não testada e modelo fora do mapa
  antes = nTarefas();
  r = await adm('POST', URL_R('starnet', 'T-1'), { valores: { remotoLigado: false }, codigo: codigo() });
  assert.equal(r.status, 409); assert.equal(r.json.bloqueado, true); assert.match(r.json.erro, /não foi testado/);
  r = await adm('POST', URL_R('starnet', 'U-1'), { valores: { lanIp: '192.168.5.1' }, codigo: codigo() });
  assert.equal(r.status, 409); assert.match(r.json.erro, /não está no mapa/);
  assert.equal(nTarefas(), antes, 'nada enviado a marca não testada');
  r = await adm('GET', URL_R('starnet', 'U-1'));
  assert.equal(r.json.mapa, null); assert.ok(r.json.campos.every((c) => !c.mapeado));
  // Marcar como testada (com autenticador) libera; voltar a "não testada" bloqueia de novo
  r = await adm('PUT', '/api/central/marcas/tplink-ec220-g5', { situacao: 'simulador', codigo: '111111' });
  assert.equal(r.json.campo, 'codigo');
  r = await adm('PUT', '/api/central/marcas/tplink-ec220-g5', { situacao: 'simulador', codigo: codigo() });
  assert.equal(r.json.situacao, 'simulador');
  r = await adm('POST', URL_R('starnet', 'T-1'), { valores: { remotoLigado: false }, codigo: codigo() });
  assert.match(r.json.erro || '', /Nada para alterar/, 'liberada: passa da trava (já estava desligado)');
  r = await adm('PUT', '/api/central/marcas/tplink-ec220-g5', { situacao: 'nao-testada', codigo: codigo() });
  assert.equal(r.json.liberado, false);
  console.log('ok  marca não testada e modelo fora do mapa bloqueados; situação marcada com autenticador');

  // ------------------------------------------------ 7) validações e avisos (antes de gastar o código)
  const semCodigo = async (id, valores, extra = {}) => adm('POST', URL_R('starnet', id), { valores, ...extra });
  r = await semCodigo('Z-1', { lanIp: '192.168.50.1', lanMascara: '255.255.255.0', dhcpInicio: '192.168.50.10', dhcpFim: '192.168.50.100' });
  assert.equal(r.json.confirmar, 'lan', 'mudar o IP da rede local pede o aviso');
  r = await semCodigo('Z-1', { lanIp: '8.8.8.8' }, { confirmarLan: true });
  assert.equal(r.json.campo, 'lanIp'); assert.match(r.json.erro, /privado/);
  r = await semCodigo('Z-1', { dhcpInicio: '192.168.2.10' });
  assert.equal(r.json.campo, 'dhcpInicio'); assert.match(r.json.erro, /na rede 192\.168\.1\.0\/24/);
  r = await semCodigo('Z-1', { dhcpInicio: '192.168.1.1' });
  assert.match(r.json.erro, /não pode incluir o IP do roteador/);
  r = await semCodigo('Z-1', { remotoPorta: 7547 });
  assert.equal(r.json.campo, 'remotoPorta');
  r = await semCodigo('Z-1', { remotoLigado: true });
  assert.equal(r.json.campo, 'acessoSenha', 'ligar o acesso remoto exige senha forte');
  r = await semCodigo('Z-1', { remotoLigado: true, acessoSenha: 'fraca123' });
  assert.equal(r.json.campo, 'acessoSenha');
  r = await semCodigo('Z-1', { remotoLigado: true, acessoSenha: SENHA_TELA });
  assert.equal(r.json.confirmar, 'remoto', 'ligar o acesso remoto pede o aviso');
  r = await semCodigo('W-1', { remotoLigado: true }, { confirmarRemoto: true });
  assert.equal(r.json.campo, 'acessoSenha', 'sem senha forte (nem lida do roteador) o acesso remoto não liga');
  r = await semCodigo('W-1', { remotoPorta: 8081 });
  assert.match(r.json.erro, /somente leitura/);
  r = await semCodigo('W-1', { acessoUsuario: 'suporte' });
  assert.match(r.json.erro, /ainda não informou esse campo/);
  r = await semCodigo('Z-1', { remotoOrigem: 'abc' });
  assert.equal(r.json.campo, 'remotoOrigem');
  r = await semCodigo('Z-1', { campoInventado: 1 });
  assert.equal(r.status, 400);
  console.log('ok  validações e avisos (rede local, DHCP, porta, senha forte, acesso remoto, somente leitura)');

  // ------------------------------------------------ 8) aplicar: rede local + acesso remoto com senha, confirmado
  r = await adm('POST', URL_R('starnet', 'Z-1'), {
    valores: { acessoSenha: SENHA_TELA, remotoLigado: true, remotoPorta: 8443, remotoOrigem: '200.10.20.0/24', lanIp: '192.168.50.1', dhcpInicio: '192.168.50.10', dhcpFim: '192.168.50.100' },
    confirmarLan: true, confirmarRemoto: true, codigo: codigo(),
  });
  assert.equal(r.status, 200, r.json && r.json.erro);
  assert.equal(r.json.comando.estado, 'confirmada');
  assert.match(r.json.comando.mensagem, /Senha aceita/);
  assert.equal(valorDe(porId('Z-1'), 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MaxSrcIp'), '200.10.20.255');
  assert.equal(valorDe(porId('Z-1'), `${UI}.X_ZTE-COM_WebUserInfo.AdminPassword`), '', 'a senha foi relida: o ACS guarda o que o roteador devolve (vazio)');
  assert.ok(r.json.senhaPeloPainel, 'painel lembra QUE gravou senha forte (sem o valor)');
  assert.equal(campo(r.json, 'remotoLigado').valor, true);
  // Com a senha já gravada pelo painel, ligar de novo (em outro momento) não exige senha nesta mudança
  r = await adm('POST', URL_R('starnet', 'Z-1'), { valores: { remotoLigado: false }, codigo: codigo() });
  assert.equal(r.json.comando.estado, 'confirmada');
  r = await semCodigo('Z-1', { remotoLigado: true }, { confirmarRemoto: true });
  assert.notEqual(r.json && r.json.campo, 'acessoSenha');
  console.log('ok  aplicado e confirmado pela leitura (rede local, DHCP, acesso remoto, origem, senha forte)');

  // ------------------------------------------------ 9) fila e recusa (um roteador)
  r = await adm('POST', URL_R('starnet', 'Z-FILA'), { valores: { acessoUsuario: 'suporte' }, codigo: codigo() });
  assert.equal(r.json.comando.estado, 'aguardando');
  r = await adm('POST', URL_R('starnet', 'Z-3'), { valores: { acessoUsuario: 'suporte' }, codigo: codigo() });
  assert.equal(r.status, 422); assert.match(r.json.erro, /recusou o comando/);
  console.log('ok  roteador que não atende (fila) e que recusa (explicação, nada pendurado)');

  // ------------------------------------------------ 10) padrões do provedor
  const PAD = (p) => `/api/central/provedores/${p}/padroes`;
  r = await adm('POST', PAD('starnet'), { nome: 'Padrão Starnet', valores: { acessoUsuario: 'starnet', acessoSenha: SENHA_PADRAO, remotoLigado: true, remotoPorta: 8443 }, codigo: '000000' });
  assert.equal(r.json.campo, 'codigo');
  r = await adm('POST', PAD('starnet'), { nome: 'Sem senha', valores: { remotoLigado: true }, codigo: codigo() });
  assert.equal(r.json.campo, 'acessoSenha', 'padrão que liga o remoto precisa de senha');
  r = await adm('POST', PAD('starnet'), { nome: 'Padrão Starnet', valores: { acessoUsuario: 'starnet', acessoSenha: SENHA_PADRAO, remotoLigado: true, remotoPorta: 8443 }, codigo: codigo() });
  assert.equal(r.status, 201); assert.equal(r.json.temSenha, true); assert.ok(!('acessoSenha' in r.json.valores));
  const padrao = r.json;
  r = await adm('PUT', `${PAD('starnet')}/${padrao.id}`, { nome: 'Padrão Starnet', valores: { acessoUsuario: 'starnet', acessoSenha: '', remotoLigado: true, remotoPorta: 8443 }, codigo: codigo() });
  assert.equal(r.status, 200); assert.equal(r.json.temSenha, true, 'senha vazia = manter');
  assert.equal((await adm('GET', PAD('exemplo'))).json.length, 0, 'padrão é do provedor');
  r = await adm('POST', `${PAD('exemplo')}/${padrao.id}/verificar`, { roteadores: ['E-1'] });
  assert.equal(r.status, 404, 'padrão de outro provedor');
  r = await adm('POST', `${PAD('starnet')}/${padrao.id}/verificar`, { roteadores: ['Z-2', 'E-1'] });
  assert.equal(r.status, 404, 'roteador de outro provedor no lote derruba o pedido');
  r = await adm('POST', `${PAD('starnet')}/${padrao.id}/verificar`, { roteadores: ['Z-2', 'W-1', 'T-1'] });
  assert.deepEqual(r.json.map((x) => x.pronto), [true, false, false], 'pré-verificação por roteador');
  console.log('ok  padrões do provedor (autenticador, senha cifrada e nunca devolvida, isolamento, pré-verificação)');

  // ------------------------------------------------ 11) lote: confere o primeiro e para no primeiro erro
  const aplicar = (ids, extra = {}) => adm('POST', `${PAD('starnet')}/${padrao.id}/aplicar`, { roteadores: ids, codigo: codigo(), ...extra });
  r = await aplicar(['Z-2', 'Z-4']);
  assert.equal(r.json.confirmar, 'remoto', 'lote que liga o remoto pede o aviso');
  async function fimDoLote(id) {
    for (let i = 0; i < 100; i++) {
      const x = await adm('GET', `/api/central/provedores/starnet/lotes/${id}`);
      if (x.json.estado !== 'andamento') return x.json;
      await esperar(50);
    }
    throw new Error('lote não terminou');
  }
  // Para no primeiro erro: Z-2 ok, Z-3 recusa, Z-4 não é enviado
  r = await aplicar(['Z-2', 'Z-3', 'Z-4'], { confirmarRemoto: true });
  assert.equal(r.status, 202);
  let l = await fimDoLote(r.json.id);
  assert.equal(l.estado, 'parado');
  assert.deepEqual(l.itens.map((i) => i.estado), ['confirmada', 'erro', 'nao-enviado']);
  assert.match(l.mensagem, /Parou no roteador 2 de 3/);
  assert.equal(valorDe(porId('Z-4'), `${UI}.X_ZTE-COM_WebUserInfo.AdminName`), 'admin', 'Z-4 não recebeu nada');
  assert.equal(valorDe(porId('Z-2'), `${UI}.RemoteAccess.Port`), 8443);
  // O primeiro precisa confirmar: começando por um que não atende, nada mais é enviado
  r = await aplicar(['Z-FILA', 'Z-4'], { confirmarRemoto: true });
  l = await fimDoLote(r.json.id);
  assert.equal(l.estado, 'parado'); assert.deepEqual(l.itens.map((i) => i.estado), ['aguardando', 'nao-enviado']);
  assert.match(l.mensagem, /primeiro roteador não confirmou/);
  // Tudo certo: segue um por um (a senha vai sempre: o roteador não devolve senha para comparar)
  r = await aplicar(['Z-2', 'Z-4'], { confirmarRemoto: true });
  l = await fimDoLote(r.json.id);
  assert.equal(l.estado, 'concluido'); assert.deepEqual(l.itens.map((i) => i.estado), ['confirmada', 'confirmada']);
  assert.equal((await adm('GET', `/api/central/provedores/exemplo/lotes/${r.json.id}`)).status, 404, 'lote é do provedor');
  console.log('ok  lote (primeiro confere antes dos outros; para no primeiro erro; andamento por roteador)');

  // ------------------------------------------------ 12) registro de acessos e senha em lugar nenhum
  r = await adm('GET', '/api/central/seguranca');
  const regs = r.json.registros.filter((x) => /^config-|^marca-/.test(x.evento));
  const z1 = regs.find((x) => x.evento === 'config-roteador' && x.roteador === 'Z-1' && (x.campos || []).includes('acessoSenha'));
  assert.ok(z1, 'mudança no registro: quem, roteador, campos');
  assert.equal(z1.por, 'danilo'); assert.equal(z1.provedor, 'starnet');
  assert.ok(z1.mudou.includes('acessoSenha') && z1.mudou.some((x) => /^lanIp: 192\.168\.1\.1 -> 192\.168\.50\.1$/.test(x)));
  assert.ok(regs.some((x) => x.evento === 'config-lote') && regs.some((x) => x.evento === 'config-lote-fim') && regs.some((x) => x.evento === 'marca-situacao'));
  const tudo = [...respostas, ...logs, ...fs.readdirSync(pasta).filter((f) => !f.endsWith('.bin')).map((f) => fs.readFileSync(path.join(pasta, f), 'utf8'))].join('\n');
  for (const s of [SENHA_TELA, SENHA_PADRAO]) assert.ok(!tudo.includes(s), 'senha nunca em resposta, log, auditoria ou arquivo');
  console.log('ok  registro de acessos (quem, roteador, o que mudou) e senha em lugar nenhum');

  console.log = logOriginal;
  console.log('teste-config-roteador: OK');
  servidor.close(); nbiFalsa.close();
  fs.rmSync(pasta, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
