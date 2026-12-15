'use strict';
/**
 * Teste da VERSÃO e da ATUALIZAÇÃO PELO PAINEL (GitHub e executor da VPS imitados, sem rede):
 *   node testes/teste-atualizacao.js
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const relogioReal = Date.now;
let deslocamento = 0;
Date.now = () => relogioReal() + deslocamento;
const avancar = (seg) => { deslocamento += seg * 1000; };

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'dmkacs-atual-'));
const dados = path.join(raiz, 'dados'); const pasta = path.join(raiz, 'atualizacao');
const pedido = path.join(dados, 'pedido-atualizacao');
fs.mkdirSync(dados);
// O relógio do teste anda à mão: o arquivo do pedido nasce com a hora dele
const gravarReal = fs.writeFileSync;
fs.writeFileSync = (arq, ...resto) => { gravarReal(arq, ...resto); if (arq === pedido) fs.utimesSync(arq, Date.now() / 1000, Date.now() / 1000); };
const EM_USO = fs.readFileSync(path.join(__dirname, '..', 'VERSION'), 'utf8').trim();
const NOVA = `${Number(EM_USO.split('.')[0]) + 1}.0.0`;

// "GitHub": VERSION e CHANGELOG.md
const github = { versao: NOVA, changelog: '', fora: false, pedidos: 0 };
const srvGithub = http.createServer((req, res) => {
  github.pedidos++;
  if (github.fora) { res.statusCode = 503; return res.end('fora'); }
  if (req.url === '/VERSION') return res.end(`${github.versao}\n`);
  if (req.url === '/CHANGELOG.md') return res.end(github.changelog);
  res.statusCode = 404; res.end();
});

(async () => {
  await new Promise((r) => srvGithub.listen(0, '127.0.0.1', r));
  for (const k of Object.keys(process.env)) if (k.startsWith('DMK_ACS_')) delete process.env[k];
  Object.assign(process.env, { DMK_ACS_NBI: 'http://127.0.0.1:9', DMK_ACS_DADOS: dados, DMK_ACS_MODO: 'producao', DMK_ACS_PROXY: '1', DMK_ACS_ORIGEM: `http://127.0.0.1:${srvGithub.address().port}` });
  const seg = require('../servidor/lib/seguranca');
  const { lerNovidades, compararVersoes } = require('../servidor/lib/atualizacao');

  // 1) Novidades: só as versões entre a em uso e a disponível, em texto puro
  const md = '# Histórico\n\n## 3.0.0 — futura\n- não mostrar\n\n## 2.10.0 — telas (01/01/2027)\nResumo.\n\n**Painel**\n- Item **forte** com `código`\n  que continua [aqui](http://x).\n- <script>alert(1)</script>\n\n**Verificado**: testes.\nmais texto\n\n## 2.9.0\n- B\n\n## 2.2.0 — em uso\n- não mostrar\n';
  const n = lerNovidades(md, '2.2.0', '2.10.0');
  assert.deepEqual(n.map((x) => x.versao), ['2.10.0', '2.9.0'], '2.10 é maior que 2.9; a em uso e a futura ficam fora');
  assert.equal(n[0].titulo, 'telas (01/01/2027)');
  assert.deepEqual(n[0].linhas, [
    { tipo: 'texto', texto: 'Resumo.' }, { tipo: 'grupo', texto: 'Painel' },
    { tipo: 'item', texto: 'Item forte com código que continua aqui.' }, { tipo: 'item', texto: '<script>alert(1)</script>' },
  ]);
  assert.ok(compararVersoes('1.10.0', '1.9.0') > 0 && compararVersoes('1.9.0', '1.9.0') === 0);
  console.log('ok  novidades lidas do histórico de versões');

  // Painel: pode ser "reiniciado" (módulo carregado de novo com a mesma pasta de dados)
  let servidor; let base;
  async function ligar() {
    if (servidor) { servidor.closeAllConnections?.(); servidor.close(); }
    delete require.cache[require.resolve('../servidor/servidor')];
    ({ servidor } = require('../servidor/servidor'));
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${servidor.address().port}`;
  }
  await ligar();
  function navegador(ip) {
    const ck = {};
    const nav = async (metodo, caminho, corpo, cab = {}) => {
      const cookies = Object.entries(ck).map(([k, v]) => `${k}=${v}`).join('; ');
      const r = await fetch(base + caminho, { method: metodo, redirect: 'manual', headers: { ...(ip ? { 'X-Real-IP': ip } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(cookies ? { Cookie: cookies } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
      for (const sc of r.headers.getSetCookie?.() || []) { const [kv] = sc.split(';'); const [k, v] = kv.split('='); if (v) ck[k] = v; else delete ck[k]; }
      let json = null; try { json = await r.json(); } catch { /* sem json */ }
      return { status: r.status, json };
    };
    nav.cookies = ck;
    return nav;
  }
  const API = '/api/central/atualizacao';
  const executor = (e) => { fs.writeFileSync(path.join(pasta, 'estado.json'), JSON.stringify({ atualizadoEm: new Date(Date.now()).toISOString(), ...e })); };

  // Administrador com autenticador
  const adm = navegador('10.0.0.1');
  const senha = 'Rio#Verde-2026x';
  let r = await adm('POST', '/api/acesso/primeiro/iniciar', { codigo: fs.readFileSync(path.join(dados, 'primeiro-acesso.txt'), 'utf8').trim(), usuario: 'danilo', senha, confirmar: senha });
  const segredo = r.json.segredo;
  const codigo = () => { avancar(30); return seg.codigoTotp(segredo, seg.passoAtual()); };
  await adm('POST', '/api/acesso/primeiro/concluir', { token: r.json.token, codigo: codigo() });
  async function entrar(nav) {
    const a = await nav('POST', '/api/acesso/entrar', { usuario: 'danilo', senha });
    assert.equal((await nav('POST', '/api/acesso/autenticador', { desafio: a.json.desafio, codigo: codigo() })).status, 200);
  }
  await entrar(adm);

  // 2) Permissões: sem sessão, provedor, cliente avulso e sessão vinda do Prisma
  const interno = { Authorization: `Bearer ${fs.readFileSync(path.join(dados, 'segredo-integracao.txt'), 'utf8').trim()}` };
  const semSessao = navegador('10.0.0.2');
  for (const c of [API, `${API}/andamento`]) assert.equal((await semSessao('GET', c)).status, 401);
  assert.equal((await semSessao('POST', API, { codigo: codigo() })).status, 401);
  const prisma = navegador(null);
  await prisma('PUT', '/api/integracao/provedores/starnet', { nome: 'STARNET', enderecoAcs: 'http://acs.starnet.com.br:7547' }, interno);
  const provedor = navegador(null);
  r = await prisma('POST', '/api/integracao/ticket', { papel: 'provedor', provedor: 'starnet', nome: 'P' }, interno);
  await provedor('GET', `/${r.json.caminho}`);
  assert.equal((await provedor('GET', '/api/provedor/padrao-ssid')).status, 200, 'sessão de provedor válida');
  assert.equal((await provedor('GET', API)).status, 401, 'provedor não vê a versão');
  assert.equal((await provedor('POST', API, { codigo: codigo() })).status, 401);
  const central = navegador(null);
  r = await prisma('POST', '/api/integracao/ticket', { papel: 'central', nome: 'Prisma' }, interno);
  await central('GET', `/${r.json.caminho}`);
  r = await central('GET', API);
  assert.equal(r.status, 200); assert.equal(r.json.admin, false);
  fs.mkdirSync(pasta); fs.writeFileSync(path.join(pasta, 'pronto'), '1\n');
  assert.equal((await central('POST', API, { codigo: codigo() })).status, 403, 'sessão do Prisma não atualiza');
  r = await adm('POST', API, { codigo: codigo() }, { Origin: 'https://site-malicioso.com' });
  assert.equal(r.status, 403, 'pedido de outro site');
  assert.ok(!fs.existsSync(pedido));
  console.log('ok  só o administrador com login próprio pede a atualização');

  // 3) Versões na tela
  github.changelog = `# H\n\n## ${NOVA} — nova\n- Novidade A\n\n## ${EM_USO} — em uso\n- velha\n`;
  avancar(31 * 60 - 1); await adm('GET', API);   // mantém a sessão viva e vence o cache
  avancar(10); r = await adm('GET', API);
  if (r.status === 401) { await entrar(adm); r = await adm('GET', API); }
  assert.equal(r.json.emUso, EM_USO); assert.equal(r.json.disponivel.versao, NOVA); assert.equal(r.json.disponivel.nova, true);
  assert.deepEqual(r.json.disponivel.novidades, [{ versao: NOVA, titulo: 'nova', linhas: [{ tipo: 'item', texto: 'Novidade A' }] }]);
  assert.equal(r.json.estado.situacao, 'parado'); assert.equal(r.json.estado.pronto, true);
  const antes = github.pedidos;
  await adm('GET', API); await adm('GET', `${API}?verificar=1`);
  assert.equal(github.pedidos, antes, 'cache: não pergunta ao GitHub a cada tela, nem com "Verificar agora" repetido');
  console.log('ok  versão em uso, disponível e novidades');

  // 4) Sem GitHub: avisa e o resto funciona
  github.fora = true; avancar(11);
  r = await adm('GET', `${API}?verificar=1`);
  assert.equal(r.status, 200); assert.equal(r.json.disponivel.ok, false); assert.equal(r.json.disponivel.nova, false);
  assert.match(r.json.disponivel.erro, /Sem acesso ao GitHub/); assert.equal(r.json.emUso, EM_USO);
  r = await adm('POST', API, { codigo: codigo() });
  assert.equal(r.status, 502); assert.ok(!fs.existsSync(pedido));
  assert.equal((await adm('GET', '/api/central/seguranca')).status, 200);
  github.fora = false;
  github.versao = '<b>1</b>'; avancar(11);
  assert.equal((await adm('GET', `${API}?verificar=1`)).json.disponivel.ok, false, 'VERSION estranho é recusado');
  for (const v of [EM_USO, '0.1.0']) {
    github.versao = v; avancar(11);
    assert.equal((await adm('GET', `${API}?verificar=1`)).json.disponivel.nova, false);
    assert.equal((await adm('POST', API, { codigo: codigo() })).status, 409, 'igual ou mais antiga: nada a pedir');
  }
  github.versao = NOVA; avancar(11); await adm('GET', `${API}?verificar=1`);
  console.log('ok  sem GitHub a tela avisa; igual ou mais antiga não atualiza');

  // 5) Autenticador: vazio, errado e reusado não pedem nada
  for (const c of [undefined, '', '000000x', '12345']) {
    r = await adm('POST', API, { codigo: c });
    assert.equal(r.status, 400); assert.equal(r.json.campo, 'codigo');
  }
  const usado = codigo();
  assert.equal((await adm('POST', '/api/central/integracao/revelar', { codigo: usado })).status, 200);
  assert.equal((await adm('POST', API, { codigo: usado })).status, 400, 'código já usado');
  assert.ok(!fs.existsSync(pedido));
  fs.rmSync(path.join(pasta, 'pronto'));
  r = await adm('POST', API, { codigo: codigo() });
  assert.equal(r.status, 409); assert.match(r.json.erro, /terminal/, 'VPS sem a unidade: explica');
  fs.writeFileSync(path.join(pasta, 'pronto'), '1\n');
  console.log('ok  autenticador obrigatório; VPS sem a unidade não aceita');

  // 6) Pedido: nada do que veio da web entra no arquivo; duplicado é recusado; auditoria
  r = await adm('POST', API, { codigo: codigo(), versao: 'v1.0.0', ramo: 'malicioso', comando: '; rm -rf /', voltar: true });
  assert.equal(r.status, 202); assert.equal(r.json.para, NOVA); assert.equal(r.json.estado.situacao, 'pedido');
  const conteudo = fs.readFileSync(pedido, 'utf8');
  assert.ok(!/malicioso|rm -rf|1\.0\.0|danilo/.test(conteudo), 'pedido sem parâmetro');
  r = await adm('POST', API, { codigo: codigo() });
  assert.equal(r.status, 409, 'pedido duplicado'); assert.equal(fs.readFileSync(pedido, 'utf8'), conteudo);
  const aud = fs.readFileSync(path.join(dados, 'auditoria.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.evento === 'atualizacao-pedida');
  assert.equal(aud.length, 1); assert.equal(aud[0].por, 'danilo'); assert.equal(aud[0].ip, '10.0.0.1'); assert.equal(aud[0].de, EM_USO); assert.equal(aud[0].para, NOVA);
  console.log('ok  pedido sem parâmetros, sem duplicar e com auditoria');

  // 7) Andamento e reinício do painel: a tela de quem pediu reconecta sozinha; outro cookie, não
  executor({ situacao: 'andamento', etapa: 'testando', de: EM_USO }); fs.rmSync(pedido);
  r = await adm('GET', `${API}/andamento`);
  assert.equal(r.json.estado.etapa, 'testando');
  assert.equal((await adm('POST', API, { codigo: codigo() })).status, 409, 'já em andamento');
  const guardada = fs.readFileSync(path.join(dados, 'sessao-atualizacao.json'), 'utf8');
  assert.ok(!guardada.includes(adm.cookies.dmkacs), 'o cookie não fica no disco, só o hash');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dados, 'sessao-atualizacao.json')).mode & 0o777, 0o600);
  await ligar();
  const intruso = navegador('10.0.0.7'); intruso.cookies.dmkacs = JSON.parse(guardada).hash;
  assert.equal((await intruso('GET', `${API}/andamento`)).status, 401, 'o hash não serve de cookie');
  executor({ situacao: 'concluida', etapa: 'conferindo', de: EM_USO, para: NOVA, fim: new Date(Date.now()).toISOString() });
  r = await adm('GET', `${API}/andamento`);
  assert.equal(r.status, 200, 'sessão de quem pediu continua depois do reinício'); assert.equal(r.json.estado.situacao, 'concluida');
  assert.equal((await central('GET', `${API}/andamento`)).status, 401, 'as outras sessões caem, como sempre');
  assert.ok(!fs.existsSync(path.join(dados, 'sessao-atualizacao.json')), 'vale uma vez só');
  console.log('ok  andamento, resultado e reconexão depois do reinício');

  // 8) Sair antes do reinício: a sessão guardada não volta
  executor({ situacao: 'falhou', etapa: 'testando', mensagem: 'x\u0000y' });
  assert.equal((await adm('POST', API, { codigo: codigo() })).status, 202, 'depois do fim aceita outro pedido');
  const cookieVelho = adm.cookies.dmkacs;
  await adm('POST', '/api/acesso/sair'); await ligar();
  intruso.cookies.dmkacs = cookieVelho;
  assert.equal((await intruso('GET', `${API}/andamento`)).status, 401);
  await entrar(adm);

  // 9) Ninguém atendeu em 1 min: cancela o pedido (não dispara horas depois) e explica
  avancar(61);
  r = await adm('GET', `${API}/andamento`);
  assert.equal(r.json.estado.situacao, 'sem-resposta'); assert.ok(!fs.existsSync(pedido));
  // VPS desligada no meio: não fica "em andamento" para sempre
  executor({ situacao: 'andamento', etapa: 'testando', de: EM_USO });
  fs.writeFileSync(path.join(pasta, 'estado.json'), fs.readFileSync(path.join(pasta, 'estado.json'), 'utf8').replace(/"atualizadoEm":"[^"]*"/, `"atualizadoEm":"${new Date(Date.now() - 36 * 60e3).toISOString()}"`));
  r = await adm('GET', `${API}/andamento`);
  assert.equal(r.json.estado.situacao, 'falhou'); assert.match(r.json.estado.mensagem, /interrompida/);
  fs.writeFileSync(path.join(pasta, 'estado.json'), '{quebrado');
  assert.equal((await adm('GET', `${API}/andamento`)).json.estado.situacao, 'sem-resposta', 'estado ilegível não derruba a tela');
  console.log('ok  sem resposta, interrompida e estado ilegível');

  console.log('teste-atualizacao: OK (todos os passos)');
  servidor.close(); srvGithub.close();
  fs.rmSync(raiz, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
