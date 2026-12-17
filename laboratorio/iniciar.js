'use strict';
/**
 * Laboratório local do DMK ACS (dados fictícios).
 *
 *   MongoDB de teste (:27217) <- GenieACS 1.2 real (CWMP :7547, NBI :7557, tela técnica :7570)
 *   painel DMK ACS em modo simulação (:17580)  -> abre como o DMK Prisma abriria
 *   roteadores TR-069 simulados (cpe/perfis.js) falando CWMP com o GenieACS
 *   página do laboratório (:17590): roteadores simulados e o que cada um recebeu do ACS
 *
 *   cd laboratorio && npm install && node iniciar.js
 *   LAB_SEM_REGRAS=1   roteadores sem as manias do firmware (aceitam tudo que o padrão permite)
 *   LAB_DESLOCAMENTO=100  soma 100 a todas as portas (outro laboratório já no ar nesta máquina)
 */
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { Cpe } = require('./cpe/simulador');
const perfis = require('./cpe/perfis');

const AQUI = __dirname;
const DADOS = path.join(AQUI, 'dados');
const DESLOCA = Number(process.env.LAB_DESLOCAMENTO) || 0;
const PORTAS = Object.fromEntries(Object.entries({ mongo: 27217, cwmp: 7547, nbi: 7557, fs: 7567, ui: 7570, painel: 17580, lab: 17590 }).map(([k, v]) => [k, v + DESLOCA]));
const filhos = [];

function log(m) { console.log(`${new Date().toISOString().slice(11, 19)} [lab] ${m}`); }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function pedir(metodo, url, corpo, cab = {}) {
  return new Promise((ok, erro) => {
    const dados = corpo == null ? null : Buffer.from(JSON.stringify(corpo));
    const req = http.request(url, { method: metodo, headers: { ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {}), ...cab } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* texto */ } ok({ status: res.statusCode, json: j, texto: t }); });
    });
    req.on('error', erro); req.end(dados);
  });
}
async function aguardar(oque, fn, segundos = 60) {
  for (let i = 0; i < segundos * 2; i++) { try { if (await fn()) return; } catch { /* ainda não */ } await esperar(500); }
  throw new Error(`${oque} não subiu em ${segundos} s`);
}

function iniciarProcesso(nome, arquivo, env) {
  const saida = fs.createWriteStream(path.join(DADOS, `${nome}.log`), { flags: 'a' });
  const f = spawn(process.execPath, [arquivo], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  f.stdout.pipe(saida); f.stderr.pipe(saida);
  f.on('exit', (c) => log(`${nome} saiu (código ${c})`));
  filhos.push(f);
  return f;
}

(async () => {
  fs.mkdirSync(path.join(DADOS, 'painel'), { recursive: true });
  for (const f of fs.readdirSync(DADOS)) if (f.endsWith('.log') || f.endsWith('.yaml')) fs.rmSync(path.join(DADOS, f));

  // 1) MongoDB de teste (binário oficial baixado uma vez pelo mongodb-memory-server, cache do usuário)
  log('MongoDB de teste…');
  const { MongoMemoryServer } = require('mongodb-memory-server-core');
  const mongo = await MongoMemoryServer.create({ instance: { port: PORTAS.mongo, ip: '127.0.0.1' }, binary: { version: '7.0.14' } });
  const mongoUrl = `mongodb://127.0.0.1:${PORTAS.mongo}/genieacs`;

  // 2) GenieACS real (mesma versão 1.2 da VPS)
  const bin = path.join(AQUI, 'node_modules', 'genieacs', 'bin');
  const envAcs = {
    GENIEACS_MONGODB_CONNECTION_URL: mongoUrl, GENIEACS_EXT_DIR: path.join(DADOS, 'ext'),
    GENIEACS_CWMP_PORT: PORTAS.cwmp, GENIEACS_CWMP_INTERFACE: '127.0.0.1', GENIEACS_CWMP_WORKER_PROCESSES: 1,
    GENIEACS_NBI_PORT: PORTAS.nbi, GENIEACS_NBI_INTERFACE: '127.0.0.1', GENIEACS_NBI_WORKER_PROCESSES: 1,
    GENIEACS_FS_PORT: PORTAS.fs, GENIEACS_FS_INTERFACE: '127.0.0.1', GENIEACS_FS_WORKER_PROCESSES: 1, GENIEACS_FS_HOSTNAME: '127.0.0.1',
    GENIEACS_UI_PORT: PORTAS.ui, GENIEACS_UI_INTERFACE: '127.0.0.1', GENIEACS_UI_WORKER_PROCESSES: 1, GENIEACS_UI_JWT_SECRET: 'laboratorio-local-somente',
    GENIEACS_DEBUG_FILE: path.join(DADOS, 'genieacs-cwmp-debug.yaml'),
  };
  fs.mkdirSync(envAcs.GENIEACS_EXT_DIR, { recursive: true });
  log('GenieACS (cwmp, nbi, fs, ui)…');
  for (const s of ['cwmp', 'nbi', 'fs', 'ui']) iniciarProcesso(`genieacs-${s}`, path.join(bin, `genieacs-${s}`), envAcs);
  await aguardar('NBI do GenieACS', async () => (await pedir('GET', `http://127.0.0.1:${PORTAS.nbi}/devices/?query=%7B%7D`)).status === 200);

  // 3) Painel DMK ACS em modo simulação
  log('painel DMK ACS…');
  // LAB_PAINEL: outro servidor.js (ex.: versão anterior, para testar atualização e retorno)
  iniciarProcesso('painel', process.env.LAB_PAINEL || path.join(AQUI, '..', 'servidor', 'servidor.js'), {
    DMK_ACS_MODO: 'simulacao', DMK_ACS_PORTA: PORTAS.painel, DMK_ACS_NBI: `http://127.0.0.1:${PORTAS.nbi}`,
    DMK_ACS_DADOS: path.join(DADOS, 'painel'), DMK_ACS_ENDERECO_AVULSOS: `http://127.0.0.1:${PORTAS.cwmp}`, DMK_ACS_ONLINE_MIN: 11,
  });
  const painel = `http://127.0.0.1:${PORTAS.painel}`;
  await aguardar('painel com os scripts no GenieACS', async () => (await pedir('GET', `${painel}/saude`)).json?.scriptsNoAcs === true);

  // 4) Provedores e nomes de clientes, pela API de integração (como o DMK Prisma faz)
  const segredo = fs.readFileSync(path.join(DADOS, 'painel', 'segredo-integracao.txt'), 'utf8').trim();
  const B = { Authorization: `Bearer ${segredo}` };
  await pedir('PUT', `${painel}/api/integracao/provedores/starnet`, { nome: 'Starnet Fibra (fictício)', enderecoAcs: `http://127.0.0.1:${PORTAS.cwmp}/starnet` }, B);
  await pedir('PUT', `${painel}/api/integracao/provedores/exemplo`, { nome: 'Provedor Exemplo (fictício)', enderecoAcs: `http://127.0.0.1:${PORTAS.cwmp}/exemplo` }, B);
  await pedir('PUT', `${painel}/api/integracao/provedores/starnet/clientes`, { clientes: { 'starnet.carlos': 'CARLOS ALBERTO TESTE', 'starnet.joao': 'JOÃO DA SILVA TESTE', 'starnet.maria': 'MARIA DE SOUZA TESTE', 'starnet.pedro': 'PEDRO ALVES TESTE', 'starnet.lucas': 'LUCAS PEREIRA TESTE', 'starnet.rita': 'RITA GOMES TESTE', 'starnet.bruna': 'BRUNA COSTA TESTE', 'starnet.diego': 'DIEGO RAMOS TESTE' } }, B);
  await pedir('PUT', `${painel}/api/integracao/provedores/exemplo/clientes`, { clientes: { 'exemplo.ana': 'ANA PAULA TESTE', 'exemplo.bia': 'BEATRIZ LIMA TESTE' } }, B);

  // 5) Roteadores simulados
  const semRegras = process.env.LAB_SEM_REGRAS === '1';
  const acs = (p) => `http://127.0.0.1:${PORTAS.cwmp}/${p}`;
  const lista = [
    [perfis.w4300f({ acs: acs('starnet') }), 17001],
    [perfis.huawei({ acs: acs('starnet') }), 17002],
    [perfis.tr181({ acs: acs('exemplo') }), 17003],
    [perfis.zteH199a({ acs: acs('starnet') }), 17004],
    [perfis.tr181Completo({ acs: acs('exemplo') }), 17005],
    [perfis.tplinkEc220({ acs: acs('starnet') }), 17006],
    [perfis.archerC20({ acs: acs('starnet') }), 17007],
    [perfis.archerC50Isca({ acs: acs('starnet') }), 17008],
    [perfis.w6_1500({ acs: acs('starnet') }), 17009],
    [perfis.zteF6600p({ acs: acs('starnet') }), 17010],
  ];
  const cpes = lista.map(([perfil, portaBase]) => {
    const porta = portaBase + DESLOCA;
    if (semRegras) delete perfil.regras;
    const c = new Cpe(perfil, { acs: perfil.acs, portaCr: porta, intervaloMaxS: 60 });
    c.on('log', (l) => { if (l.tipo !== 'rpc') log(`${perfil.deviceId.ProductClass}: ${l.texto}`); });
    c.ligar();
    return c;
  });
  log(`roteadores simulados: ${cpes.map((c) => c.perfil.nome).join(' | ')}${semRegras ? ' (SEM as regras do firmware)' : ''}`);

  // 6) Página do laboratório
  const pagina = fs.readFileSync(path.join(AQUI, 'pagina.html'));
  http.createServer((req, res) => {
    if (req.url === '/api/cpes') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(cpes.map((c) => ({ ...c.resumo(), log: c.log.slice(-80) }))));
    }
    const m = /^\/api\/cpes\/(\d+)\/(inform|reiniciar)$/.exec(req.url);
    if (req.method === 'POST' && m && cpes[m[1]]) { cpes[m[1]].sessao(m[2] === 'inform' ? '2 PERIODIC' : '1 BOOT'); return res.end('{}'); }
    res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(pagina);
  }).listen(PORTAS.lab, '127.0.0.1');

  log(`PRONTO. Painel (simulação do Prisma): ${painel}/  ·  Laboratório: http://127.0.0.1:${PORTAS.lab}/  ·  GenieACS técnico: http://127.0.0.1:${PORTAS.ui}/`);

  const parar = async () => { for (const c of cpes) c.desligar(); for (const f of filhos) f.kill(); await mongo.stop(); process.exit(0); };
  process.on('SIGINT', parar); process.on('SIGTERM', parar);
})().catch((e) => { console.error(e); for (const f of filhos) f.kill(); process.exit(1); });
