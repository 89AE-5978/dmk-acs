'use strict';
/**
 * 1.12.0: configuração do roteador pelo painel do provedor (autenticador do provedor) e reconhecimento
 * do TP-Link Archer C20 v5 (ProductClass "IGD" genérico). GenieACS IMITADO, dados fictícios, sem rede:
 *   node testes/teste-config-provedor.js
 *
 * Cenários: Archer C20 v5 reconhecido por fabricante + modelo + hardware, sem confundir com outro "IGD"
 * (outro TP-Link, outra marca, outra versão, modelo não informado); provedor sem autenticador não muda
 * nada; ativação só pela Central (admin com autenticador; a Central aberta pelo Prisma não gera);
 * código de ativação errado, vencido e gasto; código do autenticador errado, ausente e reusado; bloqueio
 * depois de vários erros; Central configura tudo (PPPoE com aviso, DNS, hora, Wi-Fi, reinício, parâmetros sem
 * senha, cliente avulso); isolamento (roteador, padrão e lote de outro provedor; provedor só da sessão);
 * provedor desativado; registro de acessos com quem e por onde; senha nunca em resposta, log ou arquivo.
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
const SENHA_TELA = 'Tela#Archer-2026';
const SENHA_PADRAO = 'Padrao#Prov-88';
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dmkacs-provcfg-'));
const antigo = new Date(relogioReal() - 3600e3).toISOString();

// ------------------------------------------------------------------ 0) reconhecimento (sem servidor)
const { acharMapa } = require('../servidor/lib/mapa-marcas');
const archer = { fabricante: 'TP-Link', produto: 'IGD', nomeModelo: 'Archer C20', hardware: 'Archer C20 v5 00000005', dados: 'TR-098' };
assert.equal(acharMapa(archer)?.id, 'tplink-archer-c20-v5', 'Archer C20 v5 real reconhecido');
assert.equal(acharMapa({ ...archer, fabricante: 'TP-LINK' })?.id, 'tplink-archer-c20-v5', 'fabricante sem diferenciar maiúsculas');
assert.equal(acharMapa({ ...archer, nomeModelo: 'Archer C50', hardware: 'Archer C50 v4 00000004' }), null, 'outro TP-Link "IGD" fica fora');
assert.equal(acharMapa({ ...archer, hardware: 'Archer C20 v4 00000004' }), null, 'outra versão de hardware fica fora');
assert.equal(acharMapa({ ...archer, hardware: 'Archer C20 v50' }), null, 'v50 não é v5');
assert.equal(acharMapa({ ...archer, fabricante: 'Marca Qualquer' }), null, 'outra marca "IGD" fica fora');
assert.equal(acharMapa({ ...archer, nomeModelo: '' }), null, 'sem o nome do modelo: não arrisca');
assert.equal(acharMapa({ ...archer, hardware: '' }), null, 'sem o hardware: não arrisca');
assert.equal(acharMapa({ fabricante: 'TP-Link', produto: 'IGD', dados: 'TR-098' }), null, 'só ProductClass IGD não basta');
assert.equal(acharMapa({ ...archer, dados: 'TR-181' }), null, 'modelo de dados diferente');
assert.equal(acharMapa('ZTE', 'H199A', 'TR-098')?.id, 'zte-h199a', 'forma antiga continua valendo');
console.log('ok  reconhecimento do Archer C20 v5 sem confundir com outro "IGD"');

// ------------------------------------------------------------------ roteadores fictícios
const SECRETO = /Password$|AdminPassword$|AdminPwd$/;
const SENHA_PPP = 'ppp#Cliente-551';
function montar(id, tag, fab, prod, plano) {
  const doc = { _id: id, _lastInform: new Date().toISOString(), _tags: [tag], _deviceId: { _Manufacturer: fab, _ProductClass: prod, _SerialNumber: id } };
  for (const [k, v] of Object.entries(plano)) {
    const partes = k.split('.');
    let n = doc;
    for (const p of partes.slice(0, -1)) n = n[p] ||= {};
    n[partes.at(-1)] = { _value: v, _type: typeof v === 'boolean' ? 'xsd:boolean' : typeof v === 'number' ? 'xsd:unsignedInt' : 'xsd:string', _writable: !/DeviceInfo/.test(k), _timestamp: antigo };
  }
  return doc;
}
const LAN = 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement';
const UI = 'InternetGatewayDevice.UserInterface';
const DI = 'InternetGatewayDevice.DeviceInfo';
const PPP = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1';
const tp = (id, tag, { modelo = 'Archer C20', hw = 'Archer C20 v5 00000005', fab = 'TP-Link', semModelo = false } = {}) => montar(id, tag, fab, 'IGD', {
  [`${DI}.SoftwareVersion`]: '3.16.0 0.9.1 v6038.0 Build 190617 Rel.36175n', [`${DI}.HardwareVersion`]: hw, ...(semModelo ? {} : { [`${DI}.ModelName`]: modelo }),
  'InternetGatewayDevice.X_TP_UserCfg.AdminName': 'admin', 'InternetGatewayDevice.X_TP_UserCfg.AdminPwd': '',
  [`${UI}.RemoteAccess.Enable`]: false, [`${UI}.RemoteAccess.Port`]: 80, [`${UI}.RemoteAccess.X_TP_StartIP`]: '0.0.0.0', [`${UI}.RemoteAccess.X_TP_EndIP`]: '0.0.0.0',
  [`${LAN}.IPInterface.1.IPInterfaceIPAddress`]: '192.168.0.1', [`${LAN}.IPInterface.1.IPInterfaceSubnetMask`]: '255.255.255.0',
  [`${LAN}.MinAddress`]: '192.168.0.100', [`${LAN}.MaxAddress`]: '192.168.0.199', [`${LAN}.DNSServers`]: '192.168.0.1',
  [`${PPP}.Username`]: `cliente.${id.toLowerCase()}`, [`${PPP}.Password`]: '',
  'InternetGatewayDevice.Time.NTPServer1': 'pool.ntp.org', 'InternetGatewayDevice.Time.LocalTimeZone': '-03:00',
});
const ST = 'dmk_127_0_0_1_starnet', EX = 'dmk_127_0_0_1_exemplo';
const DISP = [
  tp('A-1', ST), tp('A-2', ST), tp('A-SEM', ST, { semModelo: true }),
  tp('C50', ST, { modelo: 'Archer C50', hw: 'Archer C50 v4 00000004' }), tp('OUTRA', ST, { fab: 'Marca Qualquer', modelo: 'Archer C20' }),
  tp('A-EX', EX),
];
const porId = (id) => DISP.find((d) => d._id === id);
const tarefas = [];
const noDe = (d, k) => k.split('.').reduce((n, p) => n?.[p], d);
const valorDe = (d, k) => { const n = noDe(d, k); return n && typeof n === 'object' && '_value' in n ? n._value : n; };
function casa(d, q) {
  return Object.entries(q).every(([k, v]) => {
    if (k === '_tags') return d._tags.includes(v);
    if (v && typeof v === 'object' && v.$in) return v.$in.includes(valorDe(d, k));
    return String(valorDe(d, k)) === String(v);
  });
}
let nTarefa = 0;
const nbiFalsa = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => { corpo += c; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'PUT' || req.method === 'DELETE') return res.end();
    if (req.method === 'GET' && u.pathname === '/devices/') return res.end(JSON.stringify(DISP.filter((d) => casa(d, JSON.parse(u.searchParams.get('query') || '{}')))));
    if (req.method === 'GET') return res.end('[]');
    const m = /^\/devices\/([^/]+)\/tasks$/.exec(u.pathname);
    if (req.method === 'POST' && m) {
      const id = decodeURIComponent(m[1]);
      const t = JSON.parse(corpo);
      tarefas.push({ id, ...t });
      const d = porId(id);
      const agora = new Date().toISOString();
      if (t.name === 'setParameterValues') for (const [k, v] of t.parameterValues) { const n = noDe(d, k); n._value = n._type === 'xsd:boolean' ? v === 'true' : n._type === 'xsd:unsignedInt' ? Number(v) : v; }
      // A-SEM: o Inform não trouxe o nome do modelo; ele só aparece quando o painel pede a leitura
      if (t.name === 'getParameterValues' && id === 'A-SEM' && t.parameterNames.includes(`${DI}.ModelName`)) d.InternetGatewayDevice.DeviceInfo.ModelName = { _value: 'Archer C20', _type: 'xsd:string', _writable: false };
      if (t.name === 'getParameterValues') for (const k of t.parameterNames) { const n = noDe(d, k); if (n) { n._timestamp = agora; if (SECRETO.test(k)) n._value = ''; } }
      return res.end(JSON.stringify({ _id: `t${++nTarefa}` }));
    }
    res.statusCode = 404; res.end();
  });
});

(async () => {
  await new Promise((r) => nbiFalsa.listen(0, '127.0.0.1', r));
  for (const k of Object.keys(process.env)) if (k.startsWith('DMK_ACS_')) delete process.env[k];
  Object.assign(process.env, { DMK_ACS_NBI: `http://127.0.0.1:${nbiFalsa.address().port}`, DMK_ACS_DADOS: pasta, DMK_ACS_MODO: 'simulacao', DMK_ACS_PROXY: '1', DMK_ACS_ESPERA_LOTE_MS: '400', DMK_ACS_ENDERECO_AVULSOS: 'http://127.0.0.1:7547' });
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
    return async (metodo, caminho, corpo) => {
      const cookies = Object.entries(ck).map(([k, v]) => `${k}=${v}`).join('; ');
      const r = await fetch(base + caminho, { method: metodo, redirect: 'manual', headers: { 'X-Real-IP': ip, ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(cookies ? { Cookie: cookies } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
      for (const sc of r.headers.getSetCookie?.() || []) { const [kv] = sc.split(';'); const [k, v] = kv.split('='); if (v) ck[k] = v; else delete ck[k]; }
      const texto = await r.text();
      respostas.push(texto);
      let json = null; try { json = JSON.parse(texto); } catch { /* sem json */ }
      return { status: r.status, json };
    };
  }
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------ admin e provedores
  const adm = navegador('10.0.0.1');
  const codigoPA = fs.readFileSync(path.join(pasta, 'primeiro-acesso.txt'), 'utf8').trim();
  let r = await adm('POST', '/api/acesso/primeiro/iniciar', { codigo: codigoPA, usuario: 'danilo', senha: SENHA_ADMIN, confirmar: SENHA_ADMIN });
  const segAdmin = r.json.segredo;
  r = await adm('POST', '/api/acesso/primeiro/concluir', { token: r.json.token, codigo: seg.codigoTotp(segAdmin, seg.passoAtual()) });
  avancar(30);
  const a = await adm('POST', '/api/acesso/entrar', { usuario: 'danilo', senha: SENHA_ADMIN });
  r = await adm('POST', '/api/acesso/autenticador', { desafio: a.json.desafio, codigo: seg.codigoTotp(segAdmin, seg.passoAtual()) });
  assert.equal(r.status, 200);
  const codAdmin = () => { avancar(30); return seg.codigoTotp(segAdmin, seg.passoAtual()); };
  for (const id of ['starnet', 'exemplo']) assert.equal((await adm('POST', '/api/central/provedores', { id, nome: id, enderecoAcs: `http://127.0.0.1:7547/${id}` })).status, 201);

  async function entrarProvedor(id, ip) {
    const n = navegador(ip);
    const t = await n('POST', '/simulacao/entrar', { papel: 'provedor', provedor: id });
    await n('GET', '/' + t.json.caminho);
    return n;
  }
  const st = await entrarProvedor('starnet', '10.0.1.1');
  const ex = await entrarProvedor('exemplo', '10.0.1.2');
  const URL_P = (id) => `/api/provedor/roteadores/${encodeURIComponent(id)}/config`;
  const campo = (x, id) => x.campos.find((c) => c.id === id);

  // ------------------------------------------------ 1) Archer C20 no painel do provedor (leitura)
  r = await st('GET', URL_P('A-1'));
  assert.equal(r.status, 200);
  assert.equal(r.json.mapa.id, 'tplink-archer-c20-v5');
  assert.equal(r.json.roteador.nomeModelo, 'Archer C20'); assert.equal(r.json.roteador.hardware, 'Archer C20 v5 00000005');
  assert.equal(r.json.mapa.situacao, 'simulador'); assert.equal(r.json.mapa.liberado, true);
  assert.equal(campo(r.json, 'remotoOrigem').valor, '', 'origem 0.0.0.0 = qualquer');
  assert.deepEqual(r.json.campos.filter((c) => c.mapeado).map((c) => c.id), ['acessoUsuario', 'acessoSenha', 'remotoLigado', 'remotoPorta', 'remotoOrigem', 'lanIp', 'lanMascara', 'dhcpInicio', 'dhcpFim', 'dhcpConcessao', 'pppoeUsuario', 'pppoeSenha', 'wifi24Largura', 'wifi24Seguranca', 'wifi24Visivel', 'wifi5Largura', 'wifi5Seguranca', 'wifi5Visivel', 'dnsLan', 'ntpServidor', 'fuso', 'upnp'], 'todos os campos configuráveis (1.13.0: concessão, rádios e UPnP)');
  assert.equal(campo(r.json, 'pppoeUsuario').valor, 'cliente.a-1'); assert.equal(campo(r.json, 'fuso').valor, '-03:00'); assert.equal(campo(r.json, 'pppoeSenha').valor, null, 'senha PPPoE nunca volta');
  for (const id of ['C50', 'OUTRA']) {
    r = await st('GET', URL_P(id));
    assert.equal(r.json.mapa, null, `${id}: outro "IGD" fora do mapa`);
    r = await st('POST', URL_P(id), { valores: { remotoLigado: false }, previa: true });
    assert.equal(r.status, 409); assert.match(r.json.erro, /não está no mapa/);
  }
  // Sem o nome do modelo: fora do mapa; "Ler do roteador" lê o modelo e então reconhece
  r = await st('GET', URL_P('A-SEM'));
  assert.equal(r.json.mapa, null);
  r = await st('POST', `${URL_P('A-SEM')}/ler`);
  assert.equal(r.status, 200, r.json && r.json.erro);
  assert.ok(tarefas.some((t) => t.id === 'A-SEM' && t.name === 'getParameterValues' && t.parameterNames.includes(`${DI}.ModelName`)), 'lê modelo e hardware antes');
  assert.equal(r.json.mapa.id, 'tplink-archer-c20-v5');
  console.log('ok  Archer C20 v5 no painel do provedor (todos os campos; outro "IGD" bloqueado; modelo lido antes)');

  // ------------------------------------------------ 2) sem autenticador do provedor: nada muda
  const sets = () => tarefas.filter((x) => x.name === 'setParameterValues').length;
  let antes = sets();
  r = await st('POST', URL_P('A-1'), { valores: { acessoUsuario: 'suporte' }, previa: true });
  assert.equal(r.status, 200, 'a prévia funciona (não envia nada)');
  r = await st('POST', URL_P('A-1'), { valores: { acessoUsuario: 'suporte' }, codigo: '123456' });
  assert.equal(r.status, 403); assert.equal(r.json.semAutenticador, true);
  r = await st('POST', '/api/provedor/padroes', { nome: 'Padrão X', valores: { acessoUsuario: 'x1x' }, codigo: '123456' });
  assert.equal(r.status, 403);
  assert.equal(sets(), antes, 'nada enviado sem autenticador');
  assert.equal((await st('GET', '/api/provedor/autenticador')).json.ativo, false);
  console.log('ok  provedor sem autenticador: vê e confere, mas não muda nada');

  // ------------------------------------------------ 3) ativação: só a Central, com o autenticador do admin
  assert.equal((await st('POST', '/api/central/provedores/starnet/autenticador/ativacao', { codigo: '123456' })).status, 401, 'provedor não gera ativação');
  const prisma = navegador('10.0.0.3');
  const tc = await prisma('POST', '/simulacao/entrar', { papel: 'central' });
  await prisma('GET', '/' + tc.json.caminho);
  assert.equal((await prisma('POST', '/api/central/provedores/starnet/autenticador/ativacao', { codigo: codAdmin() })).status, 403, 'Central pelo Prisma (sem autenticador) não gera');
  r = await adm('POST', '/api/central/provedores/starnet/autenticador/ativacao', { codigo: '000000' });
  assert.equal(r.json.campo, 'codigo');
  r = await adm('POST', '/api/central/provedores/starnet/autenticador/ativacao', { codigo: codAdmin() });
  assert.equal(r.status, 200); assert.match(r.json.codigo, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const ativacao = r.json.codigo;
  assert.equal((await adm('GET', '/api/central/provedores/starnet/autenticador')).json.ativacaoPendente, true);
  assert.ok(!JSON.stringify((await adm('GET', '/api/central/provedores/starnet/autenticador')).json).includes(ativacao), 'código de ativação aparece uma vez só');
  assert.ok(!fs.readFileSync(path.join(pasta, 'autenticadores-provedor.json'), 'utf8').includes(ativacao), 'guardado só em hash');
  // Cadastro: ativação errada, ativação de outro provedor, código do app errado
  r = await st('POST', '/api/provedor/autenticador/iniciar', { ativacao: 'AAAA-BBBB-CCCC' });
  assert.equal(r.json.campo, 'ativacao');
  r = await ex('POST', '/api/provedor/autenticador/iniciar', { ativacao });
  assert.equal(r.status, 400, 'ativação de um provedor não serve para outro');
  r = await st('POST', '/api/provedor/autenticador/iniciar', { ativacao: ativacao.toLowerCase() });
  assert.equal(r.status, 200); assert.match(r.json.qr, /^data:image\/svg\+xml;base64,/);
  const segProv = r.json.segredo;
  r = await st('POST', '/api/provedor/autenticador/concluir', { token: r.json.token, codigo: '000000' });
  assert.equal(r.json.campo, 'codigo');
  r = await st('POST', '/api/provedor/autenticador/iniciar', { ativacao });
  const tok = r.json.token;
  const segProv2 = r.json.segredo;
  assert.notEqual(segProv2, segProv);
  assert.equal((await ex('POST', '/api/provedor/autenticador/concluir', { token: tok, codigo: seg.codigoTotp(segProv2, seg.passoAtual()) })).status, 400, 'cadastro de outro provedor não conclui');
  r = await st('POST', '/api/provedor/autenticador/concluir', { token: tok, codigo: seg.codigoTotp(segProv2, seg.passoAtual()) });
  assert.equal(r.status, 200); assert.equal(r.json.ativo, true); assert.equal(r.json.ativacaoPendente, false);
  r = await st('POST', '/api/provedor/autenticador/iniciar', { ativacao });
  assert.equal(r.status, 400, 'código de ativação gasto não vale de novo');
  assert.equal((await ex('GET', '/api/provedor/autenticador')).json.ativo, false, 'o outro provedor continua sem');
  let ultimoPasso = seg.passoAtual();
  const codProv = () => { avancar(30); ultimoPasso = seg.passoAtual(); return seg.codigoTotp(segProv2, ultimoPasso); };
  console.log('ok  ativação pela Central (admin com autenticador), uma vez só, por provedor; cadastro com QR');

  // ------------------------------------------------ 4) mudança pelo provedor com o autenticador dele
  antes = sets();
  r = await st('POST', URL_P('A-1'), { valores: { acessoUsuario: 'suporte' }, codigo: seg.codigoTotp(segAdmin, seg.passoAtual() + 5) });
  assert.equal(r.json.campo, 'codigo', 'código errado');
  r = await st('POST', URL_P('A-1'), { valores: { acessoUsuario: 'suporte' } });
  assert.equal(r.json.campo, 'codigo', 'sem código');
  assert.equal(sets(), antes);
  const c1 = codProv();
  r = await st('POST', URL_P('A-1'), {
    valores: { acessoUsuario: 'suporte', acessoSenha: SENHA_TELA, remotoLigado: true, remotoPorta: 8443, remotoOrigem: '200.10.20.0/24', lanIp: '192.168.50.1', dhcpInicio: '192.168.50.10', dhcpFim: '192.168.50.100' },
    confirmarLan: true, confirmarRemoto: true, codigo: c1,
  });
  assert.equal(r.status, 200, r.json && r.json.erro);
  assert.equal(r.json.comando.estado, 'confirmada');
  assert.match(r.json.comando.por, /\(provedor starnet\)$/, 'quem fez: operador do provedor');
  assert.equal(valorDe(porId('A-1'), 'InternetGatewayDevice.X_TP_UserCfg.AdminName'), 'suporte');
  assert.equal(valorDe(porId('A-1'), `${UI}.RemoteAccess.X_TP_EndIP`), '200.10.20.255');
  assert.equal(valorDe(porId('A-1'), `${LAN}.IPInterface.1.IPInterfaceIPAddress`), '192.168.50.1');
  r = await st('POST', URL_P('A-1'), { valores: { acessoUsuario: 'outro1' }, codigo: c1 });
  assert.equal(r.json.campo, 'codigo', 'o mesmo código não vale duas vezes');
  // A Central vê a mudança feita pelo provedor
  r = await adm('GET', `/api/central/provedores/starnet/roteadores/A-1/config`);
  assert.ok(r.json.comandos.some((c) => /provedor starnet/.test(c.por)));
  console.log('ok  provedor configura com o autenticador dele (errado, ausente e reusado recusados)');

  // ------------------------------------------------ 5) isolamento
  assert.equal((await st('GET', URL_P('A-EX'))).status, 404, 'roteador de outro provedor');
  assert.equal((await st('POST', URL_P('A-EX'), { valores: { acessoUsuario: 'x1x' }, codigo: codProv() })).status, 404);
  assert.equal((await ex('GET', URL_P('A-1'))).status, 404);
  assert.equal((await st('GET', '/api/central/provedores/exemplo/roteadores/A-EX/config')).status, 401, 'provedor não usa rotas da Central');
  assert.equal((await st('GET', '/api/central/marcas')).status, 401, 'situação das marcas é só da Central');
  console.log('ok  isolamento: o provedor vem da sessão; roteador de outro provedor não aparece nem recebe');

  // ------------------------------------------------ 6) padrões e lote pelo provedor
  r = await st('POST', '/api/provedor/padroes', { nome: 'Padrão Archer', valores: { acessoSenha: SENHA_PADRAO, remotoLigado: true, remotoPorta: 8443 }, previa: true });
  assert.equal(r.status, 200);
  r = await st('POST', '/api/provedor/padroes', { nome: 'Padrão Archer', valores: { acessoSenha: SENHA_PADRAO, remotoLigado: true, remotoPorta: 8443 }, codigo: codProv() });
  assert.equal(r.status, 201); assert.equal(r.json.temSenha, true);
  const pad = r.json;
  assert.equal((await adm('GET', '/api/central/provedores/starnet/padroes')).json.length, 1, 'a Central vê o padrão do provedor');
  assert.equal((await ex('GET', '/api/provedor/padroes')).json.length, 0, 'o outro provedor não vê');
  assert.equal((await ex('POST', `/api/provedor/padroes/${pad.id}/verificar`, { roteadores: ['A-EX'] })).status, 404, 'padrão de outro provedor');
  assert.equal((await ex('DELETE', `/api/provedor/padroes/${pad.id}`, { codigo: '123456' })).status, 404);
  r = await st('POST', `/api/provedor/padroes/${pad.id}/verificar`, { roteadores: ['A-2', 'A-EX'] });
  assert.equal(r.status, 404, 'roteador de outro provedor no lote derruba o pedido');
  r = await st('POST', `/api/provedor/padroes/${pad.id}/verificar`, { roteadores: ['A-2', 'C50'] });
  assert.deepEqual(r.json.map((x) => x.pronto), [true, false]);
  r = await st('POST', `/api/provedor/padroes/${pad.id}/aplicar`, { roteadores: ['A-2'], previa: true });
  assert.equal(r.json.confirmar, 'remoto', 'aviso do acesso remoto');
  r = await st('POST', `/api/provedor/padroes/${pad.id}/aplicar`, { roteadores: ['A-2', 'C50'], confirmarRemoto: true, codigo: codProv() });
  assert.equal(r.status, 202);
  let l;
  for (let i = 0; i < 100; i++) { l = (await st('GET', `/api/provedor/lotes/${r.json.id}`)).json; if (l.estado !== 'andamento') break; await esperar(50); }
  assert.equal(l.estado, 'parado'); assert.deepEqual(l.itens.map((i) => i.estado), ['confirmada', 'erro']);
  assert.equal((await ex('GET', `/api/provedor/lotes/${r.json.id}`)).status, 404, 'lote de outro provedor');
  assert.equal(valorDe(porId('A-2'), `${UI}.RemoteAccess.Port`), 8443);
  console.log('ok  padrões e lote pelo provedor (isolados; para no modelo fora do mapa)');

  // ------------------------------------------------ 9) Central (administrador geral): ver e configurar tudo
  {
    const RT = '/api/central/provedores/starnet/roteadores/A-2';
    const cfg = (corpo) => adm('POST', `${RT}/config`, corpo);
    r = await cfg({ valores: { pppoeUsuario: 'cliente.novo' }, previa: true });
    assert.equal(r.json.confirmar, 'wan', 'mudar o login PPPoE pede o aviso');
    r = await cfg({ valores: { pppoeSenha: SENHA_PPP }, previa: true });
    assert.equal(r.json.confirmar, 'wan', 'mudar a senha PPPoE pede o aviso');
    for (const [k, v] of [['dnsLan', '8.8.8.8,1.1.1.1,9.9.9.9'], ['dnsLan', 'dns.google'], ['fuso', 'Brasília'], ['fuso', '-03:15'], ['ntpServidor', 'ntp br'], ['pppoeUsuario', 'com espaço']]) {
      r = await cfg({ valores: { [k]: v }, confirmarWan: true, previa: true });
      assert.equal(r.json.campo, k, `${k}="${v}" recusado`);
    }
    antes = sets();
    r = await cfg({ valores: { dnsLan: '8.8.8.8; 1.1.1.1', ntpServidor: 'A.ST1.NTP.BR', fuso: '-4:00', pppoeSenha: SENHA_PPP }, confirmarWan: true, codigo: '000000' });
    assert.equal(r.json.campo, 'codigo'); assert.equal(sets(), antes, 'nada enviado sem o código');
    r = await cfg({ valores: { dnsLan: '8.8.8.8; 1.1.1.1', ntpServidor: 'A.ST1.NTP.BR', fuso: '-4:00', pppoeSenha: SENHA_PPP }, confirmarWan: true, codigo: codAdmin() });
    assert.equal(r.status, 200, r.json && r.json.erro); assert.equal(r.json.comando.estado, 'confirmada');
    assert.equal(valorDe(porId('A-2'), `${LAN}.DNSServers`), '8.8.8.8,1.1.1.1');
    assert.equal(valorDe(porId('A-2'), 'InternetGatewayDevice.Time.NTPServer1'), 'a.st1.ntp.br');
    assert.equal(valorDe(porId('A-2'), 'InternetGatewayDevice.Time.LocalTimeZone'), '-04:00');
    assert.equal(campo(r.json, 'pppoeSenha').valor, null);
    // PPPoE é de cada cliente: fica fora dos padrões
    r = await adm('POST', '/api/central/provedores/starnet/padroes', { nome: 'Com PPPoE', valores: { pppoeUsuario: 'todos' }, previa: true });
    assert.equal(r.json.campo, 'pppoeUsuario');
    r = await adm('POST', '/api/central/provedores/starnet/padroes', { nome: 'DNS e hora', valores: { dnsLan: '1.1.1.1', ntpServidor: 'a.st1.ntp.br', fuso: '-03:00' }, codigo: codAdmin() });
    assert.equal(r.status, 201, 'DNS e hora entram em padrão');
    // Wi-Fi, canal e reinício do roteador do provedor pela Central: só com o autenticador do admin
    assert.equal((await adm('GET', `${RT}/redes`)).status, 200);
    r = await adm('POST', `${RT}/redes`, { redes: ['InternetGatewayDevice.LANDevice.1.WLANConfiguration.1'], nome: 'NOVA' });
    assert.equal(r.json.campo, 'codigo', 'Wi-Fi pela Central pede o código');
    r = await adm('POST', `${RT}/reiniciar`, {});
    assert.equal(r.json.campo, 'codigo', 'reinício pela Central pede o código');
    antes = tarefas.filter((t) => t.name === 'reboot').length;
    r = await adm('POST', `${RT}/reiniciar`, { codigo: codAdmin() });
    assert.equal(r.status, 200); assert.equal(tarefas.filter((t) => t.name === 'reboot').length, antes + 1);
    assert.equal((await prisma('POST', `${RT}/reiniciar`, { codigo: codAdmin() })).status, 403, 'Central aberta pelo Prisma só vê');
    assert.equal((await adm('GET', '/api/central/provedores/exemplo/roteadores/A-2/parametros')).status, 404, 'provedor errado na URL');
    // Todos os parâmetros, sem senha
    r = await adm('GET', `${RT}/parametros`);
    assert.equal(r.status, 200);
    const par = (c) => r.json.parametros.find((x) => x.caminho === c);
    assert.equal(par(`${DI}.HardwareVersion`).valor, 'Archer C20 v5 00000005');
    assert.equal(par('InternetGatewayDevice.X_TP_UserCfg.AdminPwd').oculto, true);
    assert.equal(par(`${PPP}.Password`).oculto, true);
    assert.ok(r.json.parametros.filter((x) => x.oculto).every((x) => ['', '(oculto)'].includes(x.valor)), 'senha nunca aparece');
    assert.equal((await st('GET', `${RT}/parametros`)).status, 401, 'parâmetros: só a Central');
    assert.equal((await prisma('GET', `${RT}/parametros`)).status, 200, 'Central pelo Prisma vê');
    // Cliente avulso: Configurar e Parâmetros também pela Central
    r = await adm('POST', '/api/central/avulsos', { nome: 'Cliente Avulso Teste', usuario: 'avulso.teste' });
    assert.equal(r.status, 201, r.json && r.json.erro);
    const cod = r.json.cliente.codigo;
    DISP.push(tp('AV-1', require('../servidor/lib/scripts-genieacs').chaveDoEndereco(`http://127.0.0.1:7547/c/${cod}`)));
    const AV = `/api/central/avulsos/${cod}/roteadores/AV-1`;
    r = await adm('GET', `${AV}/config`);
    assert.equal(r.status, 200); assert.equal(r.json.mapa.id, 'tplink-archer-c20-v5');
    r = await adm('POST', `${AV}/config`, { valores: { fuso: '-03:00', ntpServidor: 'b.st1.ntp.br' } });
    assert.equal(r.json.campo, 'codigo');
    r = await adm('POST', `${AV}/config`, { valores: { ntpServidor: 'b.st1.ntp.br' }, codigo: codAdmin() });
    assert.equal(r.json.comando.estado, 'confirmada');
    assert.equal((await adm('GET', `/api/central/avulsos/${cod}/roteadores/A-1/config`)).status, 404, 'roteador de provedor não serve como avulso');
    assert.equal((await adm('GET', `${AV}/parametros`)).status, 200);
    assert.equal((await adm('GET', `/api/central/provedores/starnet/roteadores/AV-1/config`)).status, 404, 'avulso não serve como roteador do provedor');
    r = await adm('GET', '/api/central/seguranca');
    const ppp = r.json.registros.find((x) => x.evento === 'config-roteador' && x.roteador === 'A-2' && (x.campos || []).includes('pppoeSenha'));
    assert.ok(ppp && ppp.mudou.includes('pppoeSenha') && ppp.mudou.some((x) => /^fuso: -03:00 -> -04:00$/.test(x)), 'registro: senha PPPoE só pelo nome');
    assert.ok(r.json.registros.some((x) => x.evento === 'config-roteador' && x.avulso === cod), 'registro do avulso');
    console.log('ok  Central vê e configura tudo (PPPoE com aviso, DNS, hora, Wi-Fi, reinício, parâmetros sem senha, avulso)');
  }

  // ------------------------------------------------ 7) bloqueio depois de vários erros
  // Outra sessão, outro IP: o IP de antes já juntou erros de propósito (o bloqueio por IP vem com 10)
  const st2 = await entrarProvedor('starnet', '10.0.1.9');
  antes = sets();
  for (let i = 0; i < 5; i++) await st2('POST', URL_P('A-1'), { valores: { acessoUsuario: 'trava1' }, codigo: '000000' });
  r = await st2('POST', URL_P('A-1'), { valores: { acessoUsuario: 'trava1' }, codigo: codProv() });
  assert.equal(r.status, 429, 'cinco erros bloqueiam a confirmação'); assert.match(r.json.erro, /Confirmação bloqueada/);
  assert.equal(sets(), antes);
  assert.ok((await adm('GET', '/api/central/provedores/starnet/autenticador')).json.bloqueadoAte);
  avancar(16 * 60);
  r = await st2('POST', URL_P('A-1'), { valores: { acessoUsuario: 'trava1' }, codigo: codProv() });
  assert.equal(r.status, 200, 'depois do prazo volta a funcionar');
  console.log('ok  bloqueio da confirmação depois de 5 códigos errados (e volta depois do prazo)');

  // ------------------------------------------------ 8) desligar, provedor desativado e excluído
  r = await adm('DELETE', '/api/central/provedores/starnet/autenticador', { codigo: codAdmin() });
  assert.equal(r.json.ativo, false);
  r = await st2('POST', URL_P('A-1'), { valores: { acessoUsuario: 'depois' }, codigo: codProv() });
  assert.equal(r.status, 403, 'desligado pela Central: provedor não muda mais');
  await adm('PUT', '/api/central/provedores/starnet', { ativo: false });
  assert.equal((await st2('GET', URL_P('A-1'))).status, 403, 'provedor desativado não vê nada');
  assert.equal((await st2('GET', '/api/provedor/padroes')).status, 403);
  await adm('PUT', '/api/central/provedores/starnet', { ativo: true });
  r = await adm('POST', '/api/central/provedores/exemplo/autenticador/ativacao', { codigo: codAdmin() });
  assert.equal(r.status, 200);
  await adm('DELETE', '/api/central/provedores/exemplo');
  assert.ok(!('exemplo' in JSON.parse(fs.readFileSync(path.join(pasta, 'autenticadores-provedor.json'), 'utf8'))), 'provedor excluído leva o autenticador junto');
  console.log('ok  desligar pela Central; provedor desativado bloqueado; excluído sem autenticador');

  // ------------------------------------------------ 10) registro de acessos e segredos
  r = await adm('GET', '/api/central/seguranca');
  const regs = r.json.registros;
  const mud = regs.find((x) => x.evento === 'config-roteador' && x.via === 'provedor' && x.roteador === 'A-1' && (x.campos || []).includes('acessoSenha'));
  assert.ok(mud, 'mudança do provedor no registro');
  assert.equal(mud.provedor, 'starnet'); assert.match(mud.por, /provedor starnet/);
  for (const ev of ['provedor-ativacao-gerada', 'provedor-autenticador-ativado', 'provedor-autenticador-errado', 'provedor-autenticador-bloqueado', 'provedor-autenticador-desligado', 'provedor-ativacao-errada', 'config-padrao', 'config-lote']) assert.ok(regs.some((x) => x.evento === ev), `registro: ${ev}`);
  const arquivos = fs.readdirSync(pasta).filter((f) => !f.endsWith('.bin') && f !== 'autenticadores-provedor.json').map((f) => fs.readFileSync(path.join(pasta, f), 'utf8'));
  const tudo = [...respostas, ...logs, ...arquivos].join('\n');
  for (const s of [SENHA_TELA, SENHA_PADRAO, SENHA_PPP]) assert.ok(!tudo.includes(s), 'senha nunca em resposta, log ou arquivo');
  assert.ok(![...logs, ...arquivos].join('\n').includes(segProv2), 'segredo do autenticador fora de log e de outros arquivos');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(pasta, 'autenticadores-provedor.json')).mode & 0o777, 0o600, 'arquivo do autenticador com permissão 600');
  console.log('ok  registro de acessos (quem, por onde, o quê) e nenhum segredo em resposta, log ou arquivo');

  console.log = logOriginal;
  console.log('teste-config-provedor: OK');
  servidor.close(); nbiFalsa.close();
  fs.rmSync(pasta, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
