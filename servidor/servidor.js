'use strict';
/**
 * DMK ACS - painel de gerenciamento de roteadores (TR-069).
 *
 *   DMK Prisma / admin / cliente --> DMK ACS (este servidor) --NBI--> GenieACS --CWMP--> roteadores
 *
 * Quem entra e por onde:
 *   - Admin DMK ......... /admin/  usuário + senha + app autenticador (painel público)  -> /central/
 *                         ou pelo DMK Prisma (ticket assinado)                          -> /central/
 *   - Provedor .......... pelo DMK Prisma (ticket)                                      -> /provedor/
 *   - Cliente avulso .... /app/    usuário + senha (app instalável no celular)
 *
 * Organização do código:
 *   servidor.js ............ núcleo: configuração, HTTP, cookies, sessão, anti-CSRF, roteadores
 *   rotas/acesso.js ........ login do admin (primeiro acesso, senha, autenticador), sair
 *   rotas/central.js ....... painel do admin: provedores, clientes avulsos, segurança, conexão Prisma
 *   rotas/config.js ........ configuração dos roteadores (acesso, acesso remoto, rede local), padrões e lote
 *   rotas/provedor.js ...... módulo do provedor
 *   rotas/app.js ........... app do cliente avulso
 *   rotas/integracao.js .... API servidor-a-servidor do DMK Prisma (+ entrada da simulação)
 *   lib/ ................... GenieACS (nbi, scripts), segurança, contas, provedores, QR, sessão
 *
 * Configuração (variáveis de ambiente):
 *   DMK_ACS_PORTA (7580)  DMK_ACS_INTERFACE (127.0.0.1)  DMK_ACS_NBI (http://127.0.0.1:7557)
 *   DMK_ACS_DADOS (<raiz>/dados)  DMK_ACS_MODO ('producao' | 'simulacao')  DMK_ACS_ONLINE_MIN (11)
 *   DMK_ACS_MOLDURA (origens que podem embutir o painel; padrão 'self')
 *   DMK_ACS_PROXY=1 (atrás do nginx: confia no X-Real-IP / X-Forwarded-* vindos de 127.0.0.1)
 *   DMK_ACS_ORIGEM (de onde ler a versão oficial; padrão: main do GitHub. Só consulta: não muda o que é instalado)
 *   DMK_ACS_ENDERECO_AVULSOS (endereço base do ACS para clientes avulsos, ex. http://acs.dmk.com.br:7547)
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { criarNbi } = require('./lib/nbi');
const { criarArmazenamento, Erro400 } = require('./lib/armazenamento');
const { criarSessoes } = require('./lib/sessao');
const { criarContas, limiteDe } = require('./lib/contas');
const seg = require('./lib/seguranca');
const scripts = require('./lib/scripts-genieacs');
const inventarioGenie = require('./lib/inventario-genieacs');
const { criarRedesWifi } = require('./lib/redes-wifi');
const { criarAtualizacao } = require('./lib/atualizacao');

const RAIZ = path.resolve(__dirname, '..');
const VERSAO = (() => { try { return fs.readFileSync(path.join(RAIZ, 'VERSION'), 'utf8').trim(); } catch { return '0.0.0'; } })();
const CFG = {
  porta: Number(process.env.DMK_ACS_PORTA || 7580),
  interface: process.env.DMK_ACS_INTERFACE || '127.0.0.1',
  nbi: process.env.DMK_ACS_NBI || 'http://127.0.0.1:7557',
  dados: path.resolve(process.env.DMK_ACS_DADOS || path.join(RAIZ, 'dados')),
  simulacao: process.env.DMK_ACS_MODO === 'simulacao',
  onlineMin: Number(process.env.DMK_ACS_ONLINE_MIN || 11),
  moldura: process.env.DMK_ACS_MOLDURA || "'self'",
  proxy: process.env.DMK_ACS_PROXY === '1',
  enderecoAvulsos: process.env.DMK_ACS_ENDERECO_AVULSOS || '',
  origem: process.env.DMK_ACS_ORIGEM || 'https://raw.githubusercontent.com/89AE-5978/dmk-acs/main',
};
const PUBLICO = path.join(__dirname, 'publico');
fs.mkdirSync(CFG.dados, { recursive: true });

function log(m) { console.log(`${new Date().toISOString()} ${m}`); }

// ---------------------------------------------------------------- segredos guardados em <dados>
function lerOuCriar(nome, gerar) {
  const arq = path.join(CFG.dados, nome);
  try { return fs.readFileSync(arq, 'utf8').trim(); } catch { /* cria abaixo */ }
  const novo = gerar();
  fs.writeFileSync(arq, novo, { mode: 0o600 });
  return novo;
}
const lerSegredo = () => lerOuCriar('segredo-integracao.txt', () => crypto.randomBytes(32).toString('hex'));

const nbi = criarNbi(CFG.nbi);
const banco = criarArmazenamento(CFG.dados);
const contas = criarContas(CFG.dados);
const guarda = seg.criarGuarda(CFG.dados);
const sessoes = criarSessoes(lerSegredo());
const redesWifi = criarRedesWifi({ nbi, dados: CFG.dados, log });
// Andamento da atualização: pasta ao lado de dados/ (na VPS, /opt/dmk-acs/atualizacao), gravada só pelo root
const atualizacao = criarAtualizacao({ dados: CFG.dados, pasta: path.join(path.dirname(CFG.dados), 'atualizacao'), versao: VERSAO, origem: CFG.origem, log });
sessoes.aceitarGuardada(atualizacao.sessaoGuardada(), atualizacao.esquecerSessao);

// Primeiro acesso: enquanto não existe admin, só quem tem este código (no servidor) cria o primeiro.
// Impede que um estranho que ache o painel na internet crie a conta antes de você.
function codigoPrimeiroAcesso() {
  if (contas.temAdmin()) return null;
  return lerOuCriar('primeiro-acesso.txt', () => `${seg.aleatorio(4)}-${seg.aleatorio(4)}-${seg.aleatorio(4)}`);
}
codigoPrimeiroAcesso();   // já deixa o arquivo pronto ao carregar (enquanto não existe admin)

// ---------------------------------------------------------------- GenieACS: scripts do DMK
const estadoAcs = { scriptsOk: false, erro: '' };
async function instalarScriptsNoAcs() {
  try {
    // Básico do GenieACS: só cria o que falta (VPS nova); nunca sobrescreve
    for (const [nome, s] of Object.entries(scripts.BASE.provisions)) if (!(await nbi.existe('provisions', nome))) { await nbi.gravarProvision(nome, s); log(`GenieACS: provision básica "${nome}" criada.`); }
    for (const [nome, p] of Object.entries(scripts.BASE.presets)) if (!(await nbi.existe('presets', nome))) { await nbi.gravarPreset(nome, p); log(`GenieACS: preset básico "${nome}" criado.`); }
    // Básico ainda IGUAL ao original do GenieACS: troca pela versão do DMK (ex.: "inform" que perguntava
    // a raiz dos roteadores TR-098). Editado por alguém: fica como está.
    const canais = ['dmk'];
    for (const [nome, antigos] of Object.entries(scripts.BASE_ANTIGAS)) {
      const atual = await nbi.lerProvision(nome);
      if (antigos.some((a) => scripts.mesmoScript(a, atual))) {
        await nbi.gravarProvision(nome, scripts.BASE.provisions[nome]);
        canais.push(nome);
        log(`GenieACS: provision básica "${nome}" atualizada (só a árvore do modelo do roteador).`);
      }
    }
    // Do DMK: sempre regravados (versão nova do painel atualiza os scripts dentro do ACS)
    for (const [nome, s] of Object.entries(scripts.VIRTUAIS)) await nbi.gravarVirtual(nome, s);
    await nbi.gravarProvision('dmk', scripts.PROVISION);
    await nbi.gravarPreset('dmk', scripts.PRESET);
    // Inventário (somente leitura): provisions e presets próprios, cada um no seu canal
    for (const [nome, s] of Object.entries(inventarioGenie.PROVISIONS)) await nbi.gravarProvision(nome, s);
    for (const [nome, p] of Object.entries(inventarioGenie.PRESETS)) await nbi.gravarPreset(nome, p);
    // Falhas dos scripts antigos: sem isso o GenieACS pula o canal por minutos/horas (espera dobrando)
    const limpas = await nbi.limparFalhas(canais);
    if (limpas) log(`GenieACS: ${limpas} falha(s) antiga(s) dos canais ${canais.join(', ')} limpa(s); os roteadores rodam os scripts novos na próxima conexão.`);
    estadoAcs.scriptsOk = true; estadoAcs.erro = '';
    log('Scripts do DMK gravados no GenieACS.');
  } catch (e) {
    estadoAcs.scriptsOk = false; estadoAcs.erro = e.message;
    log('Aviso: ' + e.message + ' (tento de novo em 30 s)');
    setTimeout(instalarScriptsNoAcs, 30e3).unref();
  }
}

// ---------------------------------------------------------------- roteadores (comum a todos os painéis)
const PROJECAO = [
  '_id', '_lastInform', '_registered', '_tags',
  '_deviceId._Manufacturer', '_deviceId._ProductClass', '_deviceId._SerialNumber',
  'VirtualParameters.dmk_pppoe', 'VirtualParameters.dmk_wifi_ssid',
  'VirtualParameters.dmk_wan_ip', 'VirtualParameters.dmk_wan_mac', 'VirtualParameters.dmk_canal_24', 'VirtualParameters.dmk_canal_5',
  'InternetGatewayDevice.DeviceInfo.SoftwareVersion', 'Device.DeviceInfo.SoftwareVersion',
  'InternetGatewayDevice.DeviceInfo.UpTime', 'Device.DeviceInfo.UpTime',
  'InternetGatewayDevice.ManagementServer.ConnectionRequestURL', 'Device.ManagementServer.ConnectionRequestURL',
];

function valor(doc, caminho) {
  let n = doc;
  for (const parte of caminho.split('.')) { if (n == null) return ''; n = n[parte]; }
  if (n && typeof n === 'object' && '_value' in n) n = n._value;
  return n == null || typeof n === 'object' ? '' : String(n);
}

/**
 * Nome do cliente pelo login PPPoE (lista dos provedores). O DMK Prisma mantém isso pela integração
 * (PUT /api/integracao/provedores/:id/clientes), guardado por provedor em dados/clientes.json:
 *   { "porProvedor": { "starnet": { "joao.silva": "JOÃO DA SILVA" } } }
 * Entradas soltas no topo do arquivo (formato antigo/simulação) valem para todos.
 */
function lerArquivoClientes() {
  try { return JSON.parse(fs.readFileSync(path.join(CFG.dados, 'clientes.json'), 'utf8')) || {}; } catch { return {}; }
}
function lerClientes(provedor) {
  const d = lerArquivoClientes();
  const soltos = Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === 'string'));
  return provedor ? { ...soltos, ...((d.porProvedor || {})[provedor] || {}) } : soltos;
}
function gravarClientes(provedor, mapa) {
  const d = lerArquivoClientes();
  d.porProvedor = d.porProvedor || {};
  if (mapa) d.porProvedor[provedor] = mapa; else delete d.porProvedor[provedor];
  const arq = path.join(CFG.dados, 'clientes.json');
  fs.writeFileSync(arq + '.tmp', JSON.stringify(d), { mode: 0o600 });
  fs.renameSync(arq + '.tmp', arq);
}

/**
 * Vínculo FIXO roteador <-> cliente do provedor (dados/vinculos.json), criado quando o DMK Prisma acha o
 * roteador do cliente pelo login PPPoE, pelo MAC da WAN ou pelo IP (ou quando o provedor escolhe na mão):
 *   { "starnet": { "<id do roteador>": { cliente, pppoe, nome, por: "pppoe"|"mac"|"ip"|"manual", em } } }
 * Assim o roteador continua ligado ao cliente mesmo sem PPPoE (DHCP/IPoE) e quando o IP muda.
 */
function lerArquivoVinculos() {
  try { return JSON.parse(fs.readFileSync(path.join(CFG.dados, 'vinculos.json'), 'utf8')) || {}; } catch { return {}; }
}
const lerVinculos = (provedor) => (provedor && lerArquivoVinculos()[provedor]) || {};
function gravarVinculos(provedor, mapa) {
  const d = lerArquivoVinculos();
  if (mapa && Object.keys(mapa).length) d[provedor] = mapa; else delete d[provedor];
  const arq = path.join(CFG.dados, 'vinculos.json');
  fs.writeFileSync(arq + '.tmp', JSON.stringify(d), { mode: 0o600 });
  fs.renameSync(arq + '.tmp', arq);
}
/** MAC em AA:BB:CC:DD:EE:FF ('' se não for um MAC). */
function macNormal(v) {
  const s = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  return s.length === 12 && !/^0+$/.test(s) ? s.match(/../g).join(':') : '';
}

/** Quando o roteador ligou (UpTime lido + hora da leitura); '' sem o dado. */
function ligadoDesde(doc) {
  for (const raiz of ['InternetGatewayDevice', 'Device']) {
    const n = doc[raiz] && doc[raiz].DeviceInfo && doc[raiz].DeviceInfo.UpTime;
    const s = n && Number(n._value);
    if (s > 0 && n._timestamp) return new Date(new Date(n._timestamp).getTime() - s * 1000).toISOString();
  }
  return '';
}

function paraTela(doc, clientes = {}, vinculos = {}) {
  const ultimo = doc._lastInform ? new Date(doc._lastInform) : null;
  const cr = valor(doc, 'InternetGatewayDevice.ManagementServer.ConnectionRequestURL') || valor(doc, 'Device.ManagementServer.ConnectionRequestURL');
  let ip = '';
  try { ip = cr ? new URL(cr).hostname : ''; } catch { /* sem IP */ }
  const doRoteador = valor(doc, 'VirtualParameters.dmk_pppoe');
  const v = vinculos[doc._id];
  const pppoe = doRoteador || (v && v.pppoe) || '';
  const wanIp = valor(doc, 'VirtualParameters.dmk_wan_ip');
  return {
    id: doc._id,
    serial: valor(doc, '_deviceId._SerialNumber'),
    fabricante: valor(doc, '_deviceId._Manufacturer'),
    modelo: valor(doc, '_deviceId._ProductClass'),
    versao: valor(doc, 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') || valor(doc, 'Device.DeviceInfo.SoftwareVersion'),
    pppoe,
    cliente: (pppoe && clientes[pppoe]) || (v && v.nome) || '',
    vinculo: v ? { por: v.por, cliente: v.cliente } : doRoteador ? { por: 'pppoe', cliente: doRoteador } : null,
    mac: macNormal(valor(doc, 'VirtualParameters.dmk_wan_mac')),
    ssid: valor(doc, 'VirtualParameters.dmk_wifi_ssid'),
    ip: wanIp || ip,   // IP de internet do roteador (WAN); sem ele, o IP de onde o roteador fala com o ACS
    canal24: lerCanal(valor(doc, 'VirtualParameters.dmk_canal_24')),
    canal5: lerCanal(valor(doc, 'VirtualParameters.dmk_canal_5')),
    ligadoDesde: ligadoDesde(doc),
    registrado: doc._registered ? new Date(doc._registered).toISOString() : '',
    ultimoContato: ultimo ? ultimo.toISOString() : '',
    online: !!ultimo && Date.now() - ultimo.getTime() < CFG.onlineMin * 60e3,
  };
}

/**
 * Roteadores com redes principais marcadas (pelo dono): o "Wi-Fi" da tela passa a ser o nome da rede
 * principal (2,4 GHz; sem ela, a de 5 GHz), lido do roteador, em vez da primeira rede com nome.
 */
async function comPrincipais(lista, dono) {
  if (dono) await marcarPrincipais(lista.map((r) => ({ r, dono })));
  return lista;
}
/** O mesmo para roteadores de donos diferentes (lista da Central), numa consulta só. */
async function marcarPrincipais(pares) {
  const marc = new Map();
  for (const { r, dono } of pares) { const m = redesWifi.marcacao(dono, r.id, r.modelo); if (m) marc.set(r.id, m); }
  if (!marc.size) return;
  const campos = new Set();
  for (const m of marc.values()) for (const c of [m.r24, m.r5]) if (c) { campos.add(`${c}.SSID`); campos.add(`${c}.Enable`); }
  try {
    const docs = await nbi.dispositivos({ _id: { $in: [...marc.keys()] } }, ['_id', ...campos]);
    const porId = new Map(docs.map((d) => [d._id, d]));
    // true/false quando o roteador informou; null sem o dado (a tela só avisa com certeza)
    const ligada = (d, c) => { const v = c && d ? valor(d, `${c}.Enable`) : ''; return v === '' ? null : /^(true|1)$/i.test(v); };
    for (const { r } of pares) {
      const m = marc.get(r.id);
      if (!m) continue;
      const d = porId.get(r.id);
      r.redesPrincipais = m.origem;   // "roteador" ou "modelo"
      r.ssid24 = m.r24 && d ? valor(d, `${m.r24}.SSID`) : '';
      r.ssid5 = m.r5 && d ? valor(d, `${m.r5}.SSID`) : '';
      r.ligada24 = ligada(d, m.r24);
      r.ligada5 = ligada(d, m.r5);
      if (r.ssid24 || r.ssid5) r.ssid = r.ssid24 || r.ssid5;
    }
  } catch (e) { log(`Redes principais: leitura dos nomes falhou: ${e.message}`); }
}

/** Roteadores com a marca (tag) dada, prontos para a tela. */
async function roteadoresDaChave(chave, clientes = lerClientes(), vinculos = {}, dono = '') {
  if (!chave) return [];
  const docs = await nbi.dispositivos({ _tags: chave }, PROJECAO);
  return comPrincipais(docs.map((d) => paraTela(d, clientes, vinculos)), dono);
}

/**
 * Roteadores de um cliente avulso (1.13.0), do mais antigo para o mais novo (_registered = primeiro contato
 * com o ACS). Os primeiros, até o limite do cliente (1 a 5), ficam "liberados"; os que passam do limite
 * aparecem na Central como "acima do limite" e ficam fora do app até a Central aumentar o limite.
 */
async function roteadoresDoAvulso(c) {
  const lista = await roteadoresDaChave(chaveAvulso(c.codigo), {}, {}, `avulso:${c.codigo}`);
  lista.sort((a, b) => String(a.registrado).localeCompare(String(b.registrado)) || String(a.id).localeCompare(String(b.id)));
  const limite = limiteDe(c, lista.length);
  lista.forEach((r, i) => { r.posicao = i + 1; r.liberado = i < limite; });
  return { roteadores: lista, limite, total: lista.length };
}
/** Roteador do cliente avulso que o app pode usar: da conta dele e dentro do limite. */
async function roteadorLiberadoDoAvulso(c, id) {
  const rid = await roteadorDaChave(chaveAvulso(c.codigo), id);
  const { roteadores, limite } = await roteadoresDoAvulso(c);
  if (!roteadores.some((r) => r.id === rid && r.liberado)) throw Object.assign(new Error(`Este roteador passou do limite do seu cadastro (${limite} roteador${limite > 1 ? 'es' : ''}). Fale com a DMK para liberar.`), { status: 403 });
  return rid;
}

/** Confere que o roteador tem MESMO essa marca antes de qualquer comando. */
async function roteadorDaChave(chave, id) {
  const [doc] = chave ? await nbi.dispositivos({ _id: id, _tags: chave }, ['_id']) : [];
  if (!doc) throw Object.assign(new Error('Roteador não encontrado nesta conta.'), { status: 404 });
  return doc._id;
}

function validarWifi(ssid, senha) {
  ssid = String(ssid ?? '').trim();
  senha = String(senha ?? '');
  if (ssid.length < 1 || ssid.length > 32) throw new Erro400('O nome do Wi-Fi precisa ter de 1 a 32 caracteres.', 'ssid');
  if (!/^[\x20-\x7E]+$/.test(ssid)) throw new Erro400('Use no nome do Wi-Fi só letras sem acento, números e símbolos comuns.', 'ssid');
  if (senha && (senha.length < 8 || senha.length > 63)) throw new Erro400('A senha do Wi-Fi precisa ter de 8 a 63 caracteres.', 'senha');
  if (senha && !/^[\x20-\x7E]+$/.test(senha)) throw new Erro400('Use na senha só letras sem acento, números e símbolos comuns.', 'senha');
  return { ssid, senha };
}

// ---------------------------------------------------------------- canal do Wi-Fi
// Valor do parâmetro virtual: "auto|<atual>|<possíveis>" ou "<n>|<n>|<possíveis>"; "" = sem essa faixa.
const CANAIS_PADRAO = {
  24: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  5: [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 149, 153, 157, 161, 165],
};
function listaDeCanais(texto) {
  const r = [];
  for (const parte of String(texto || '').split(/[,\s]+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(parte);
    if (!m) continue;
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    for (let n = a; n <= b && r.length < 64; n++) r.push(n);
  }
  return [...new Set(r)].sort((x, y) => x - y);
}
function lerCanal(v) {
  if (!v) return null;
  // Logo depois de gravar o valor é só "auto" ou "<n>"; o formato completo volta na próxima leitura
  if (!String(v).includes('|')) return { auto: v === 'auto', canal: v === 'auto' ? null : Number(v) || null, possiveis: [] };
  const [cfg, atual, possiveis] = String(v).split('|');
  return { auto: cfg === 'auto', canal: Number(atual) || null, possiveis: listaDeCanais(possiveis) };
}
/** Confere o canal pedido: "auto" ou um canal que o roteador aceita (ou o padrão do Brasil para a faixa). */
function validarCanal(faixa, canal, atual) {
  faixa = String(faixa);
  if (!['24', '5'].includes(faixa)) throw new Erro400('Faixa inválida: use 24 (2,4 GHz) ou 5 (5 GHz).', 'faixa');
  if (String(canal) === 'auto') return 'auto';
  const n = Number(canal);
  const validos = (atual && atual.possiveis.length ? atual.possiveis : CANAIS_PADRAO[faixa]).filter((x) => (faixa === '5' ? x >= 36 : x <= 14));
  if (!Number.isInteger(n) || !validos.includes(n)) throw new Erro400(`Canal inválido para ${faixa === '5' ? '5' : '2,4'} GHz. Use: automático ou ${validos.join(', ')}.`, 'canal');
  return n;
}
async function canalAtual(id, faixa) {
  const [doc] = await nbi.dispositivos({ _id: id }, ['_id', `VirtualParameters.dmk_canal_${faixa}`]);
  return doc ? lerCanal(valor(doc, `VirtualParameters.dmk_canal_${faixa}`)) : null;
}
const trocarCanal = (id, faixa, canal) => nbi.tarefa(id, { name: 'setParameterValues', parameterValues: [[`VirtualParameters.dmk_canal_${faixa}`, String(canal), 'xsd:string']] });

/** Lê do roteador a lista de aparelhos conectados (sob pedido: é pesada) e devolve a lista guardada. */
async function lerAparelhos(id) {
  const situacao = await nbi.tarefa(id, { name: 'getParameterValues', parameterNames: ['VirtualParameters.dmk_aparelhos'] });
  const [doc] = await nbi.dispositivos({ _id: id }, ['_id', 'VirtualParameters.dmk_aparelhos']);
  const n = doc && doc.VirtualParameters && doc.VirtualParameters.dmk_aparelhos;
  let lista = [];
  try { lista = JSON.parse((n && n._value) || '[]'); } catch { lista = []; }
  const CONEXAO = { 24: 'Wi-Fi 2,4 GHz', 5: 'Wi-Fi 5 GHz', wifi: 'Wi-Fi', cabo: 'Cabo' };
  const aparelhos = (Array.isArray(lista) ? lista : []).map((a) => ({
    nome: String(a.n || ''), mac: String(a.m || '').toUpperCase(), ip: String(a.i || ''),
    conexao: CONEXAO[a.c] || 'Wi-Fi', wifi: a.c !== 'cabo',
  })).sort((a, b) => (b.wifi - a.wifi) || (!a.nome - !b.nome) || a.nome.localeCompare(b.nome) || a.ip.localeCompare(b.ip, 'en', { numeric: true }));   // Wi-Fi primeiro; sem nome no fim
  return { situacao, lidoEm: n && n._timestamp ? new Date(n._timestamp).toISOString() : '', aparelhos };
}

/**
 * Troca "o Wi-Fi" do roteador (app, DMK Prisma, painel). Com redes principais marcadas pelo dono, vai
 * só para elas (5 GHz igual ou com sufixo; padrão de nomes do provedor) e o comando é acompanhado
 * até a leitura confirmar. Sem marcação: como sempre (rede principal + as de mesmo nome).
 */
async function trocarWifi(id, { ssid, senha, habilitar = false }, { dono = '', por = '', padrao = null } = {}) {
  if (dono) {
    try {
      const c = await redesWifi.alterar({ dono, por, id, pedido: { principais: true, nome: ssid, senha, ...(habilitar ? { habilitada: true } : {}) }, padraoNome: padrao });
      return c.estado === 'aguardando' ? 'na-fila' : 'aplicado';
    } catch (e) {
      if (e.nada) return 'aplicado';   // já estava assim
      if (!e.semPrincipais) throw e;   // sem marcação nem regra: segue o comportamento antigo
    }
  }
  const valores = [['VirtualParameters.dmk_wifi_ssid', ssid, 'xsd:string']];
  if (senha) valores.push(['VirtualParameters.dmk_wifi_senha', senha, 'xsd:string']);
  return nbi.tarefa(id, { name: 'setParameterValues', parameterValues: valores });
}
const reiniciar = (id) => nbi.tarefa(id, { name: 'reboot' });
async function lerAgora(id, provedor) {
  const situacao = await nbi.tarefa(id, { name: 'getParameterValues', parameterNames: ['VirtualParameters.dmk_pppoe', 'VirtualParameters.dmk_wifi_ssid', 'VirtualParameters.dmk_wan_ip', 'VirtualParameters.dmk_wan_mac', 'VirtualParameters.dmk_canal_24', 'VirtualParameters.dmk_canal_5'] });
  const [doc] = await nbi.dispositivos({ _id: id }, PROJECAO);
  return { situacao, roteador: doc ? (await comPrincipais([paraTela(doc, lerClientes(provedor), lerVinculos(provedor))], provedor))[0] : null };
}

// Endereço do ACS de um cliente avulso: <base>/c/<CÓDIGO>
function enderecoAvulso(codigo) {
  const base = (contas.config().enderecoAvulsos || CFG.enderecoAvulsos || '').replace(/\/+$/, '');
  return base ? `${base}/c/${codigo}` : '';
}
const chaveAvulso = (codigo) => scripts.chaveDoEndereco(enderecoAvulso(codigo));
const chaveProvedor = (p) => scripts.chaveDoEndereco(p.enderecoAcs);

// ---------------------------------------------------------------- HTTP: respostas, arquivos, corpo
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SEGURANCA = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors ${CFG.moldura}; base-uri 'none'; form-action 'self'`,
};

const ehHttps = (req) => (CFG.proxy && req.headers['x-forwarded-proto'] === 'https') || !!req.socket.encrypted;
function cabecalhosSeguranca(req) {
  return ehHttps(req) ? { ...SEGURANCA, 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : SEGURANCA;
}

function enviar(res, status, corpo, cabecalhos = {}) {
  const dados = typeof corpo === 'string' || Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo);
  res.writeHead(status, {
    'Content-Type': typeof corpo === 'object' && !Buffer.isBuffer(corpo) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...cabecalhos,
  });
  res.end(dados);
}

/**
 * Endereço público completo (https://acs.dominio/ + prefixo do proxy), para as tags de compartilhamento
 * (og:url, og:image), que precisam de endereço absoluto. Host conferido: só letras, números, ponto, hífen e porta.
 */
function urlPublica(req) {
  const host = String((CFG.proxy && req.headers['x-forwarded-host']) || req.headers.host || '').split(',')[0].trim();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return baseDe(req);
  return `${ehHttps(req) ? 'https' : 'http'}://${host}${baseDe(req)}`;
}

function arquivo(req, res, nome) {
  const alvo = path.join(PUBLICO, nome);
  if (!alvo.startsWith(PUBLICO + path.sep)) return enviar(res, 404, 'Não encontrado');
  fs.readFile(alvo, (e, dados) => {
    if (e) return enviar(res, 404, 'Não encontrado');
    const ext = path.extname(alvo);
    if (ext === '.html') dados = Buffer.from(dados.toString('utf8').replaceAll('{{URL}}', urlPublica(req)));
    // Ícones e imagens mudam pouco: guardar 1 dia no navegador (o resto sempre confere com o servidor)
    const cache = ext === '.png' || ext === '.svg' ? 'public, max-age=86400' : 'no-cache';
    res.writeHead(200, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': cache, ...cabecalhosSeguranca(req) });
    res.end(dados);
  });
}

function lerCorpo(req, limite = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let tam = 0; const partes = [];
    req.on('data', (c) => { tam += c.length; if (tam > limite) { reject(new Erro400('Pedido grande demais.')); req.destroy(); } else partes.push(c); });
    req.on('end', () => {
      if (!partes.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8'))); } catch { reject(new Erro400('JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

/** IP real de quem pediu. Atrás do nginx (DMK_ACS_PROXY=1) confia no X-Real-IP só se veio da própria máquina. */
function ipDe(req) {
  const direto = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (CFG.proxy && (direto === '127.0.0.1' || direto === '::1')) {
    const real = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (real) return real;
  }
  return direto;
}

// ---------------------------------------------------------------- cookies e sessão
function cookie(req, nome) {
  const m = new RegExp(`(?:^|;\\s*)${nome}=([^;]+)`).exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
/** Caminho base do painel (atrás do proxy do DMK Prisma vem em X-Forwarded-Prefix, ex. /modulos/acs). */
const baseDe = (req) => `${CFG.proxy ? String(req.headers['x-forwarded-prefix'] || '').replace(/\/+$/, '') : ''}/`;
function definirCookie(req, nome, valor, { maxAge = null, sameSite = 'Strict' } = {}) {
  return `${nome}=${valor}; Path=${baseDe(req)}; HttpOnly; SameSite=${sameSite}${ehHttps(req) ? '; Secure' : ''}${maxAge != null ? `; Max-Age=${maxAge}` : ''}`;
}

function exigirSessao(req, papel, nomeCookie = 'dmkacs') {
  const s = sessoes.obter(cookie(req, nomeCookie));
  if (!s || s.papel !== papel) throw Object.assign(new Error('Sessão encerrada. Entre de novo.'), { status: 401 });
  return s;
}

// ---------------------------------------------------------------- roteador de URLs
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, padrao: new RegExp(`^${padrao}$`), fn });

/**
 * Anti-CSRF: pedido que altera algo (POST/PUT/DELETE) vindo de navegador precisa ter Origin igual
 * ao próprio painel. Pedido sem Origin (servidor-a-servidor, curl) passa: esses usam segredo.
 */
function origemConfere(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origem = req.headers.origin;
  if (!origem) return true;
  const host = (CFG.proxy && req.headers['x-forwarded-host']) || req.headers.host;
  try { return new URL(origem).host === host; } catch { return false; }
}

const ctx = {
  CFG, VERSAO, log, nbi, banco, contas, guarda, sessoes, seg, scripts, estadoAcs, Erro400,
  rota, enviar, arquivo, lerCorpo, ipDe, cookie, definirCookie, exigirSessao, lerSegredo, codigoPrimeiroAcesso,
  roteadoresDaChave, roteadorDaChave, roteadoresDoAvulso, roteadorLiberadoDoAvulso, validarWifi, trocarWifi, comPrincipais, marcarPrincipais, reiniciar, lerAgora, paraTela, lerClientes, gravarClientes, PROJECAO,
  lerVinculos, gravarVinculos, macNormal, valor,
  validarCanal, trocarCanal, lerAparelhos, canalAtual, redesWifi, atualizacao,
  enderecoAvulso, chaveAvulso, chaveProvedor,
};

// ---------------------------------------------------------------- páginas
rota('GET', '/', async (req, res) => (CFG.simulacao ? arquivo(req, res, 'simulacao.html') : res.writeHead(303, { Location: 'admin/' }).end()));
// Já com sessão de administrador, a tela de entrada leva direto ao painel; sem sessão, o painel leva à
// entrada (sem piscar a tela vazia). Endereços relativos: funcionam atrás de qualquer prefixo do proxy.
const temSessaoCentral = (req) => { const s = sessoes.obter(cookie(req, 'dmkacs')); return !!(s && s.papel === 'central'); };
rota('GET', '/admin/', async (req, res) => (temSessaoCentral(req)
  ? res.writeHead(303, { Location: '../central/', 'Cache-Control': 'no-store' }).end()
  : arquivo(req, res, 'admin.html')));
rota('GET', '/central/', async (req, res) => (temSessaoCentral(req)
  ? arquivo(req, res, 'central.html')
  : res.writeHead(303, { Location: '../admin/', 'Cache-Control': 'no-store' }).end()));
rota('GET', '/provedor/', async (req, res) => arquivo(req, res, 'provedor.html'));
rota('GET', '/app/', async (req, res) => arquivo(req, res, 'app.html'));
rota('GET', '/app/manifest.webmanifest', async (req, res) => arquivo(req, res, 'app-manifest.webmanifest'));
rota('GET', '/painel.webmanifest', async (req, res) => arquivo(req, res, 'painel-manifest.webmanifest'));
rota('GET', '/favicon.ico', async (req, res) => arquivo(req, res, 'assets/favicon-acs-32.png'));   // navegador que pede /favicon.ico
rota('GET', '/app/sw.js', async (req, res) => arquivo(req, res, 'app-sw.js'));
rota('GET', '/assets/([a-z0-9-]+\\.(?:css|js|svg|png))', async (req, res, m) => arquivo(req, res, 'assets/' + m[1]));
rota('GET', '/saude', async (req, res) => enviar(res, 200, { ok: true, versao: VERSAO, scriptsNoAcs: estadoAcs.scriptsOk, erroAcs: estadoAcs.erro || undefined }));

for (const m of ['acesso', 'central', 'provedor', 'config', 'app', 'inventario', 'integracao']) require(`./rotas/${m}`)(ctx);

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  try {
    if (!origemConfere(req)) return enviar(res, 403, { erro: 'Pedido de outra origem recusado.' });
    for (const r of rotas) {
      if (r.metodo !== req.method) continue;
      const m = r.padrao.exec(url.pathname);
      if (m) return await r.fn(req, res, m, url);
    }
    enviar(res, 404, { erro: 'Não encontrado.' });
  } catch (e) {
    const status = e.status || 500;
    if (e.detalhe) log(`ACS: falha em ${e.detalhe}`);
    if (status >= 500 && status !== 502 && status !== 504) log(`ERRO ${req.method} ${url.pathname}: ${e.stack || e.message}`);
    if (!res.headersSent) enviar(res, status, { erro: status >= 500 && !e.status ? 'Erro interno. Tente de novo.' : e.message, campo: e.campo, desativado: e.desativado || undefined, reiniciar: e.reiniciar || undefined, confirmar: e.confirmar || undefined, bloqueado: e.bloqueado || undefined, semAutenticador: e.semAutenticador || undefined });
  }
});

if (require.main === module) {
  servidor.listen(CFG.porta, CFG.interface, () => {
    log(`DMK ACS ${VERSAO} no ar em http://${CFG.interface}:${CFG.porta}/ (ACS NBI ${CFG.nbi}${CFG.simulacao ? ', MODO SIMULAÇÃO' : ''})`);
    const codigo = codigoPrimeiroAcesso();
    if (codigo) log(`PRIMEIRO ACESSO: abra /admin/ e use o código ${codigo} (também em ${path.join(CFG.dados, 'primeiro-acesso.txt')}).`);
    instalarScriptsNoAcs();
  });
}

module.exports = { servidor, CFG, instalarScriptsNoAcs };
