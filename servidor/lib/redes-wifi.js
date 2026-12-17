'use strict';
/**
 * Redes Wi-Fi (SSIDs) de um roteador, uma a uma, pelo CAMINHO REAL do parâmetro no modelo dele:
 *   TR-098  InternetGatewayDevice.LANDevice.1.WLANConfiguration.N
 *   TR-181  Device.WiFi.SSID.N   (senha no Device.WiFi.AccessPoint cujo SSIDReference aponta para ele)
 *
 * - Lista TODAS as redes que o roteador informa (sem limite) com nome, estado, faixa (só quando o
 *   próprio roteador informa dados que a determinam) e o que dá para gravar (_writable do GenieACS).
 * - Nenhuma rede é escolhida por número nem por ter o mesmo nome de outra: só os caminhos pedidos,
 *   conferidos contra o que o roteador informou (um caminho inventado é recusado).
 * - Só os campos alterados vão para o roteador. Campo ausente ou somente leitura: o pedido é recusado
 *   com a explicação, e nada é enviado.
 * - Senha nunca volta em resposta nem vai para log ou para o arquivo de comandos.
 *
 * O acompanhamento (criada -> aguardando contato -> enviada -> confirmada | erro) fica em
 * <dados>/comandos-wifi.json, conferido no GenieACS (tarefa ainda na fila? falha gravada?) e
 * confirmado pela leitura posterior dos parâmetros do roteador.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const NomeSsid = require('../publico/assets/nome-ssid');

const RAIZ98 = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration';
const PROJECAO_REDES = [
  '_id', '_lastInform', '_deviceId._ProductClass', '_deviceId._Manufacturer',
  'InternetGatewayDevice.DeviceInfo.SoftwareVersion', 'Device.DeviceInfo.SoftwareVersion',
  RAIZ98, 'Device.WiFi.SSID', 'Device.WiFi.AccessPoint', 'Device.WiFi.Radio',
];
const CAMINHO_VALIDO = /^(InternetGatewayDevice\.LANDevice\.1\.WLANConfiguration|Device\.WiFi\.SSID)\.\d{1,4}$/;
const SENHAS_98 = ['KeyPassphrase', 'PreSharedKey.1.KeyPassphrase', 'PreSharedKey.1.PreSharedKey'];

// ---------------------------------------------------------------- leitura do documento do GenieACS
const no = (obj, caminho) => caminho.split('.').reduce((n, p) => (n == null ? n : n[p]), obj);
const temValor = (n) => !!n && typeof n === 'object' && '_value' in n;
const valorDe = (n) => (temValor(n) ? n._value : undefined);
const gravavel = (n) => !!n && n._writable !== false;   // sem a informação: o roteador decide (e o painel mostra a recusa)
const existe = (n) => !!n && typeof n === 'object' && ('_value' in n || '_writable' in n || '_type' in n);
const instancias = (obj) => Object.keys(obj || {}).filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b));
const booleano = (v) => (v === true || v === 'true' || v === 1 || v === '1' ? true : v === false || v === 'false' || v === 0 || v === '0' ? false : null);
const maisNovo = (...ts) => ts.filter(Boolean).map((t) => new Date(t).toISOString()).sort().pop() || '';

function modeloDe(doc) {
  if (no(doc, 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') || no(doc, 'InternetGatewayDevice.LANDevice')) return 'TR-098';
  if (no(doc, 'Device.DeviceInfo.SoftwareVersion') || no(doc, 'Device.WiFi')) return 'TR-181';
  return '';
}

/** Faixa pelos dados DA PRÓPRIA rede/rádio; '' quando o roteador não informa o suficiente. */
function faixaDosDados({ banda, canal, possiveis, padrao }) {
  const b = String(banda ?? '').toLowerCase();
  if (b) return /^6/.test(b) ? '6 GHz' : /^5/.test(b) ? '5 GHz' : /^2/.test(b) ? '2,4 GHz' : '';
  const nums = (String(possiveis ?? '').match(/\d+/g) || []).map(Number);
  if (nums.length) return nums.some((n) => n >= 36) ? '5 GHz' : '2,4 GHz';
  const c = Number(canal);
  if (c > 14) return '5 GHz';
  const p = String(padrao ?? '').toLowerCase();
  if (p) {
    if (/[bg]/.test(p)) return '2,4 GHz';
    if (/(^|[^a-z])a(c|x)?($|[^a-z])/.test(p)) return '5 GHz';
  }
  if (c >= 1 && c <= 14) return '2,4 GHz';
  return '';
}

function campo(n, caminho) { return existe(n) ? { caminho, gravavel: gravavel(n) } : null; }

/** Redes do documento, na ordem dos caminhos. Sem valores de senha. */
function redesDoDocumento(doc) {
  const modelo = modeloDe(doc);
  const redes = [];
  if (modelo === 'TR-098') {
    const base = no(doc, RAIZ98) || {};
    for (const n of instancias(base)) {
      const w = base[n];
      const caminho = `${RAIZ98}.${n}`;
      if (!existe(w.SSID)) continue;   // instância sem SSID (ex.: só rádio) não é rede editável
      const senhaChave = SENHAS_98.find((k) => existe(no(w, k)));
      redes.push({
        caminho, numero: Number(n), id: `WLAN ${n}`,
        nome: String(valorDe(w.SSID) ?? ''),
        habilitada: booleano(valorDe(w.Enable)),
        faixa: faixaDosDados({ canal: valorDe(w.Channel), possiveis: valorDe(w.PossibleChannels), padrao: valorDe(w.Standard), banda: valorDe(w.OperatingFrequencyBand) }),
        campos: {
          nome: campo(w.SSID, `${caminho}.SSID`),
          habilitada: campo(w.Enable, `${caminho}.Enable`),
          senha: senhaChave ? campo(no(w, senhaChave), `${caminho}.${senhaChave}`) : null,
        },
        lidoEm: maisNovo(w.SSID && w.SSID._timestamp, w.Enable && w.Enable._timestamp),
      });
    }
  } else if (modelo === 'TR-181') {
    const ssids = no(doc, 'Device.WiFi.SSID') || {};
    const aps = no(doc, 'Device.WiFi.AccessPoint') || {};
    const radios = no(doc, 'Device.WiFi.Radio') || {};
    const apDe = {};
    for (const a of instancias(aps)) {
      const ref = String(valorDe(aps[a].SSIDReference) ?? '').replace(/\.$/, '');
      if (ref && !apDe[ref]) apDe[ref] = a;
    }
    for (const n of instancias(ssids)) {
      const s = ssids[n];
      const caminho = `Device.WiFi.SSID.${n}`;
      if (!existe(s.SSID)) continue;
      const radio = String(valorDe(s.LowerLayers) ?? '').split(',')[0].trim().replace(/\.$/, '');
      const r = /^Device\.WiFi\.Radio\.(\d+)$/.exec(radio);
      const dr = r ? radios[r[1]] || {} : {};
      const a = apDe[caminho];
      const sec = a ? no(aps[a], 'Security') || {} : {};
      const senhaChave = ['KeyPassphrase', 'PreSharedKey'].find((k) => existe(sec[k]));
      redes.push({
        caminho, numero: Number(n), id: `SSID ${n}`,
        nome: String(valorDe(s.SSID) ?? ''),
        habilitada: booleano(valorDe(s.Enable)),
        faixa: r ? faixaDosDados({ banda: valorDe(dr.OperatingFrequencyBand), canal: valorDe(dr.Channel), possiveis: valorDe(dr.PossibleChannels), padrao: valorDe(dr.OperatingStandards) }) : '',
        campos: {
          nome: campo(s.SSID, `${caminho}.SSID`),
          habilitada: campo(s.Enable, `${caminho}.Enable`),
          senha: senhaChave ? campo(sec[senhaChave], `Device.WiFi.AccessPoint.${a}.Security.${senhaChave}`) : null,
        },
        lidoEm: maisNovo(s.SSID && s.SSID._timestamp, s.Enable && s.Enable._timestamp),
      });
    }
  }
  return { modelo, redes, lidoEm: maisNovo(...redes.map((x) => x.lidoEm)) };
}

// ---------------------------------------------------------------- validação e plano de alteração
class Erro400 extends Error { constructor(m, campo) { super(m); this.status = 400; this.campo = campo; } }

function validarSenha(senha) {
  if (senha.length < 8 || senha.length > 63) throw new Erro400('A senha do Wi-Fi precisa ter de 8 a 63 caracteres.', 'senha');
  if (!/^[\x20-\x7E]+$/.test(senha)) throw new Erro400('Use na senha só letras sem acento, números e símbolos comuns.', 'senha');
}

/**
 * pedido: { redes: [caminho...], nome?, senha?, habilitada? }  (campo ausente = não alterar; senha '' = manter)
 * Devolve { valores (para o setParameterValues), alvos (sem senha), nomeFinal }.
 */
function planejar(redesDoRoteador, pedido, padraoNome) {
  const caminhos = Array.isArray(pedido.redes) ? [...new Set(pedido.redes.map(String))] : [];
  if (!caminhos.length) throw new Erro400('Selecione pelo menos uma rede Wi-Fi.', 'redes');
  if (caminhos.length > 64) throw new Erro400('Rede demais no mesmo pedido.', 'redes');
  const porCaminho = new Map(redesDoRoteador.map((r) => [r.caminho, r]));
  const escolhidas = caminhos.map((c) => {
    if (!CAMINHO_VALIDO.test(c) || !porCaminho.has(c)) throw new Erro400('Uma das redes selecionadas não pertence a este roteador. Atualize a lista e tente de novo.', 'redes');
    return porCaminho.get(c);
  });

  let nomeFinal = null;
  if (pedido.nome != null && String(pedido.nome) !== '') {
    nomeFinal = NomeSsid.montarNome(String(pedido.nome), padraoNome);
    const erro = NomeSsid.erroDoNome(nomeFinal);
    if (erro) throw new Erro400(erro, 'nome');
  }
  const senha = pedido.senha == null ? '' : String(pedido.senha);
  if (senha) validarSenha(senha);
  let habilitada = null;
  if (pedido.habilitada === true || pedido.habilitada === false) habilitada = pedido.habilitada;
  else if (pedido.habilitada != null && pedido.habilitada !== '') throw new Erro400('Estado da rede inválido.', 'habilitada');

  return montarPlano(escolhidas.map((r) => ({ r, nome: nomeFinal, senha, habilitada })), { nomeFinal });
}

/** Valores e alvos de cada rede ({ r, nome|null, senha|'', habilitada|null }); recusa tudo se faltar campo. */
function montarPlano(itens, extra) {
  const faltas = [];
  const valores = [];
  const alvos = [];
  for (const { r, nome, senha, habilitada } of itens) {
    const quero = [];
    if (nome !== null && nome !== r.nome) quero.push(['nome', 'nome', nome, 'xsd:string']);
    if (habilitada !== null && habilitada !== r.habilitada) quero.push(['habilitada', 'estado (ligar/desligar)', habilitada, 'xsd:boolean']);
    if (senha) quero.push(['senha', 'senha', senha, 'xsd:string']);
    for (const [chave, rotulo, valor, tipo] of quero) {
      const c = r.campos[chave];
      if (!c) { faltas.push(`${r.id} (${r.nome || 'sem nome'}): este roteador não informa o campo de ${rotulo}`); continue; }
      if (!c.gravavel) { faltas.push(`${r.id} (${r.nome || 'sem nome'}): o campo de ${rotulo} é somente leitura neste roteador`); continue; }
      valores.push([c.caminho, valor, tipo]);
      alvos.push({ rede: r.caminho, id: r.id, campo: chave, caminho: c.caminho, esperado: chave === 'senha' ? null : valor });
    }
  }
  if (faltas.length) throw new Erro400(`Nada foi enviado. ${faltas.join('; ')}.`, 'redes');
  if (!valores.length) throw Object.assign(new Erro400('Nada para alterar: as redes selecionadas já estão assim.', 'redes'), { nada: true });
  return { valores, alvos, ...extra };
}

// ---------------------------------------------------------------- redes principais do roteador
// Marcadas pelo provedor na ficha: a rede de 2,4 GHz e a de 5 GHz que o app do cliente, o DMK Prisma
// e o painel usam quando alguém troca "o Wi-Fi". 5 GHz com o mesmo nome do 2,4 ("igual") ou com o
// nome + sufixo ("separada"); a senha é a mesma nas duas. Sem marcação: o comportamento de antes.
const MODOS_5 = ['igual', 'separada'];
const SUFIXO_PADRAO = '5G';

/** Confere e limpa a marcação contra as redes que o roteador informou. */
function validarPrincipais(redesDoRoteador, d) {
  d = d && typeof d === 'object' ? d : {};
  const porCaminho = new Map(redesDoRoteador.map((r) => [r.caminho, r]));
  const r24 = String(d.r24 || ''), r5 = String(d.r5 || '');
  for (const c of [r24, r5]) if (c && (!CAMINHO_VALIDO.test(c) || !porCaminho.has(c))) throw new Erro400('Essa rede não pertence a este roteador. Atualize a lista e tente de novo.', c === r24 ? 'r24' : 'r5');
  if (!r24 && !r5) throw new Erro400('Escolha pelo menos uma rede principal (2,4 GHz ou 5 GHz).', 'r24');
  if (r24 && r24 === r5) throw new Erro400('A rede de 2,4 GHz e a de 5 GHz precisam ser redes diferentes.', 'r5');
  const modo5 = MODOS_5.includes(d.modo5) ? d.modo5 : 'igual';
  const sufixo5 = String(d.sufixo5 ?? SUFIXO_PADRAO).trim().slice(0, 10) || SUFIXO_PADRAO;
  if (!/^[\x21-\x7E]+$/.test(sufixo5)) throw new Erro400('O sufixo do 5 GHz aceita só letras sem acento, números e símbolos comuns, sem espaço.', 'sufixo5');
  return { r24, r5, modo5, sufixo5 };
}

/** Nomes finais das redes principais a partir do nome digitado (padrão do provedor + sufixo do 5 GHz). */
function nomesPrincipais(marc, digitado, padraoNome) {
  const n24 = NomeSsid.montarNome(String(digitado), padraoNome);
  if (!marc.r5) return { n24, n5: null };
  if (marc.modo5 !== 'separada') return { n24, n5: n24 };
  const p = NomeSsid.normalizarConfig(padraoNome);
  const sep = p.ativo && p.separador ? p.separador : ' ';
  return { n24, n5: n24 + sep + marc.sufixo5 };
}

/** Plano para as redes principais: { nome?, senha?, habilitada? } vai só para as redes marcadas. */
function planejarPrincipais(redesDoRoteador, marc, pedido, padraoNome) {
  const porCaminho = new Map(redesDoRoteador.map((r) => [r.caminho, r]));
  const sumiu = [marc.r24, marc.r5].filter((c) => c && !porCaminho.has(c));
  if (sumiu.length) throw new Erro400('Uma das redes principais marcadas não aparece mais neste roteador. Marque de novo na aba Wi-Fi do roteador.', 'redes');
  let nomes = { n24: null, n5: null };
  if (pedido.nome != null && String(pedido.nome) !== '') {
    nomes = nomesPrincipais(marc, pedido.nome, padraoNome);
    for (const n of [nomes.n24, nomes.n5]) { const erro = n === null ? '' : NomeSsid.erroDoNome(n); if (erro) throw new Erro400(erro, 'nome'); }
  }
  const senha = pedido.senha == null ? '' : String(pedido.senha);
  if (senha) validarSenha(senha);
  let habilitada = null;
  if (pedido.habilitada === true || pedido.habilitada === false) habilitada = pedido.habilitada;
  else if (pedido.habilitada != null && pedido.habilitada !== '') throw new Erro400('Estado da rede inválido.', 'habilitada');
  const itens = [];
  if (marc.r24) itens.push({ r: porCaminho.get(marc.r24), nome: nomes.n24, senha, habilitada });
  if (marc.r5) itens.push({ r: porCaminho.get(marc.r5), nome: marc.r24 ? nomes.n5 : nomes.n24, senha, habilitada });
  const dois = marc.r24 && marc.r5 && nomes.n5 !== null && nomes.n5 !== nomes.n24;
  return montarPlano(itens, { nomeFinal: dois ? `${nomes.n24}" e "${nomes.n5}` : nomes.n24 });
}

// ---------------------------------------------------------------- comandos e acompanhamento
const ESTADOS = {
  criada: 'Tarefa criada',
  aguardando: 'Aguardando contato do roteador',
  enviada: 'Enviada; aguardando a leitura de confirmação',
  confirmada: 'Confirmada pela leitura do roteador',
  erro: 'Com erro',
};

function criarRedesWifi({ nbi, dados, log = () => {} }) {
  const arquivo = path.join(dados, 'comandos-wifi.json');
  const ler = () => { try { const d = JSON.parse(fs.readFileSync(arquivo, 'utf8')); return Array.isArray(d.comandos) ? d : { comandos: [] }; } catch { return { comandos: [] }; } };
  function gravar(d) {
    d.comandos = d.comandos.slice(-500);
    fs.writeFileSync(arquivo + '.tmp', JSON.stringify(d), { mode: 0o600 });
    fs.renameSync(arquivo + '.tmp', arquivo);
  }
  function salvarComando(c) {
    const d = ler();
    const i = d.comandos.findIndex((x) => x.id === c.id);
    if (i >= 0) d.comandos[i] = c; else d.comandos.push(c);
    // Por roteador, só os 20 mais recentes
    const doRoteador = d.comandos.filter((x) => x.dono === c.dono && x.roteador === c.roteador);
    const sobra = new Set(doRoteador.slice(0, Math.max(0, doRoteador.length - 20)).map((x) => x.id));
    d.comandos = d.comandos.filter((x) => !sobra.has(x.id));
    gravar(d);
  }

  // Redes principais: <dados>/redes-principais.json { [roteador]: { dono, r24, r5, modo5, sufixo5, por, em } }
  const arqPrincipais = path.join(dados, 'redes-principais.json');
  const lerTodasPrincipais = () => { try { const d = JSON.parse(fs.readFileSync(arqPrincipais, 'utf8')); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
  function gravarTodasPrincipais(d) {
    fs.writeFileSync(arqPrincipais + '.tmp', JSON.stringify(d), { mode: 0o600 });
    fs.renameSync(arqPrincipais + '.tmp', arqPrincipais);
  }
  /** Marcação do roteador para este dono (provedor ou avulso); de outro dono não vale. */
  function principais(dono, id) {
    const x = lerTodasPrincipais()[id];
    return x && x.dono === dono ? { r24: x.r24 || '', r5: x.r5 || '', modo5: x.modo5, sufixo5: x.sufixo5, por: x.por || '', em: x.em || '' } : null;
  }
  async function gravarPrincipais({ dono, por, id, dados: d }) {
    const doc = await documento(id);
    if (!doc) throw Object.assign(new Error('Roteador não encontrado nesta conta.'), { status: 404 });
    const { redes } = redesDoDocumento(doc);
    if (!redes.length) throw new Erro400('Ainda não há redes lidas deste roteador. Use "Atualizar lista" e aguarde o contato dele.', 'redes');
    const marc = validarPrincipais(redes, d);
    const todas = lerTodasPrincipais();
    todas[id] = { dono, ...marc, por, em: new Date().toISOString() };
    gravarTodasPrincipais(todas);
    return principais(dono, id);
  }
  // Regras por modelo (só clientes avulsos, cadastradas pela Central): <dados>/regras-wifi-avulsos.json
  // { [modelo]: { r24, r5, modo5, sufixo5, por, em } }. Valem para todo roteador avulso daquele modelo que
  // não tem marcação própria; a rede da regra que não existir no roteador faz a troca ser recusada.
  const arqRegras = path.join(dados, 'regras-wifi-avulsos.json');
  const lerRegras = () => { try { const d = JSON.parse(fs.readFileSync(arqRegras, 'utf8')); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
  function gravarRegras(d) {
    fs.writeFileSync(arqRegras + '.tmp', JSON.stringify(d), { mode: 0o600 });
    fs.renameSync(arqRegras + '.tmp', arqRegras);
  }
  const ehAvulso = (dono) => /^avulso:/.test(String(dono || ''));
  /** Marcação que vale para o roteador: a dele, senão (avulso) a regra do modelo; null = comportamento antigo. */
  function marcacao(dono, id, modelo) {
    const propria = principais(dono, id);
    if (propria) return { ...propria, origem: 'roteador' };
    const regra = ehAvulso(dono) && modelo ? lerRegras()[modelo] : null;
    return regra ? { r24: regra.r24 || '', r5: regra.r5 || '', modo5: regra.modo5, sufixo5: regra.sufixo5, por: regra.por || '', em: regra.em || '', origem: 'modelo', modelo } : null;
  }
  const listarRegras = () => Object.entries(lerRegras()).map(([modelo, x]) => ({ modelo, ...x })).sort((a, b) => a.modelo.localeCompare(b.modelo));
  function removerRegra(modelo) {
    const r = lerRegras();
    if (r[modelo]) { delete r[modelo]; gravarRegras(r); return true; }
    return false;
  }
  /** Avulso: grava como regra do modelo do roteador (conferida contra as redes DESTE roteador). */
  async function gravarRegraDoRoteador({ por, id, dados: d }) {
    const doc = await documento(id);
    if (!doc) throw Object.assign(new Error('Roteador não encontrado.'), { status: 404 });
    const modelo = String(no(doc, '_deviceId._ProductClass') || '');
    if (!modelo) throw new Erro400('O roteador não informou o modelo; marque só neste roteador.', 'redes');
    const { redes } = redesDoDocumento(doc);
    if (!redes.length) throw new Erro400('Ainda não há redes lidas deste roteador. Use "Atualizar lista" e aguarde o contato dele.', 'redes');
    const marc = validarPrincipais(redes, d);
    const r = lerRegras();
    r[modelo] = { ...marc, por, em: new Date().toISOString() };
    gravarRegras(r);
    return modelo;
  }
  function removerPrincipais(dono, id) {
    const todas = lerTodasPrincipais();
    if (todas[id] && todas[id].dono === dono) { delete todas[id]; gravarTodasPrincipais(todas); }
  }

  async function documento(id) {
    const [doc] = await nbi.dispositivos({ _id: id }, PROJECAO_REDES);
    return doc || null;
  }
  async function lerRedes(id) {
    const doc = await documento(id);
    const r = doc ? redesDoDocumento(doc) : { modelo: '', redes: [], lidoEm: '' };
    return { ...r, modeloRoteador: doc ? String(no(doc, '_deviceId._ProductClass') || '') : '', ultimoContato: doc && doc._lastInform ? new Date(doc._lastInform).toISOString() : '' };
  }

  /** Pede ao roteador a leitura de todas as redes (nomes, estados, campos e quais são graváveis). */
  async function atualizar(id) {
    const doc = await documento(id);
    const modelo = doc ? modeloDe(doc) : '';
    const objetos = modelo === 'TR-181' ? ['Device.WiFi.SSID.', 'Device.WiFi.AccessPoint.', 'Device.WiFi.Radio.'] : [RAIZ98 + '.'];
    let situacao = 'aplicado';
    for (const o of objetos) {
      const s = await nbi.tarefa(id, { name: 'refreshObject', objectName: o });
      if (s !== 'aplicado') situacao = s;
    }
    return situacao;
  }

  /** Confere um comando pendente no GenieACS e pela leitura dos parâmetros. Devolve o comando atualizado. */
  async function conferir(c, doc) {
    if (c.estado === 'confirmada' || c.estado === 'erro') return c;
    if (c.tarefa) {
      const naFila = await nbi.tarefaPendente(c.tarefa);
      if (naFila) {
        const falha = await nbi.falhaDaTarefa(c.roteador, c.tarefa);
        if (falha) {
          await nbi.descartarTarefa(c.tarefa, falha._id);
          return { ...c, estado: 'erro', mensagem: falha.frase, atualizadoEm: new Date().toISOString() };
        }
        return { ...c, estado: 'aguardando' };
      }
    }
    // A tarefa saiu da fila (o roteador aceitou). Confirma pela leitura posterior dos parâmetros.
    let lidos = 0, diferentes = [];
    const conferiveis = c.alvos.filter((a) => a.campo !== 'senha');
    for (const a of conferiveis) {
      const n = doc ? no(doc, a.caminho) : null;
      if (!n || !n._timestamp || new Date(n._timestamp) < new Date(c.criadoEm)) continue;
      lidos++;
      const atual = a.campo === 'habilitada' ? booleano(valorDe(n)) : String(valorDe(n) ?? '');
      if (atual !== a.esperado) diferentes.push(`${a.id}: ${a.campo === 'nome' ? `o roteador mostra "${atual}"` : `o roteador mostra ${atual ? 'ligada' : 'desligada'}`}`);
    }
    if (diferentes.length) return { ...c, estado: 'erro', mensagem: `O roteador aceitou, mas a leitura não confere: ${diferentes.join('; ')}.`, atualizadoEm: new Date().toISOString() };
    if (lidos === conferiveis.length) {
      return { ...c, estado: 'confirmada', mensagem: c.alvos.some((a) => a.campo === 'senha') ? 'Senha aceita pelo roteador (o roteador não devolve senha na leitura).' : '', atualizadoEm: new Date().toISOString() };
    }
    return { ...c, estado: 'enviada' };
  }

  async function comandos(dono, id) {
    const lista = ler().comandos.filter((c) => c.dono === dono && c.roteador === id);
    if (!lista.some((c) => !['confirmada', 'erro'].includes(c.estado))) return lista.reverse().map(paraTela);
    const doc = await documento(id);
    const novos = [];
    for (const c of lista) {
      let n = c;
      try { n = await conferir(c, doc); } catch (e) { log(`Wi-Fi: conferência do comando ${c.id} falhou: ${e.message}`); }
      // Senha aceita: uma leitura do campo troca, no banco do ACS, o valor enviado pelo que o roteador
      // devolve (vazio, pelo padrão TR-069). Só uma vez por comando; o valor nunca é exposto.
      if (n.estado === 'confirmada' && !n.senhaRelida && n.alvos.some((a) => a.campo === 'senha')) {
        n = { ...n, senhaRelida: true };
        nbi.tarefa(id, { name: 'getParameterValues', parameterNames: n.alvos.filter((a) => a.campo === 'senha').map((a) => a.caminho) }).catch(() => {});
      }
      if (n !== c && (n.estado !== c.estado || n.mensagem !== c.mensagem || n.senhaRelida !== c.senhaRelida)) salvarComando(n);
      novos.push(n);
    }
    return novos.reverse().map(paraTela);
  }

  function paraTela(c) {
    return {
      id: c.id, estado: c.estado, rotulo: ESTADOS[c.estado] || c.estado, mensagem: c.mensagem || '',
      criadoEm: c.criadoEm, atualizadoEm: c.atualizadoEm || c.criadoEm, por: c.por || '',
      redes: [...new Set(c.alvos.map((a) => a.id))],
      campos: [...new Set(c.alvos.map((a) => a.campo))],
      nomeFinal: c.nomeFinal || null,
    };
  }

  /**
   * Envia a alteração só para os caminhos escolhidos. HTTP 202 do GenieACS = tarefa agendada, não
   * alteração feita: o comando fica "aguardando" até o roteador buscar e a leitura confirmar.
   */
  async function alterar({ dono, por, id, pedido, padraoNome }) {
    const doc = await documento(id);
    if (!doc) throw Object.assign(new Error('Roteador não encontrado nesta conta.'), { status: 404 });
    // Sem marcação nem regra: avisa antes de qualquer outra conferência (quem chamou segue o caminho antigo)
    const marc = pedido && pedido.principais === true ? marcacao(dono, id, String(no(doc, '_deviceId._ProductClass') || '')) : null;
    if (pedido && pedido.principais === true && !marc) throw Object.assign(new Erro400('Este roteador ainda não tem redes principais marcadas.', 'redes'), { semPrincipais: true });
    const { redes } = redesDoDocumento(doc);
    if (!redes.length) throw new Erro400('Ainda não há redes lidas deste roteador. Use "Atualizar lista" e aguarde o contato dele.', 'redes');
    let plano;
    if (marc) {
      plano = planejarPrincipais(redes, marc, pedido, padraoNome);
    } else plano = planejar(redes, pedido, padraoNome);
    const comando = {
      id: crypto.randomBytes(8).toString('hex'), dono, roteador: id, por,
      criadoEm: new Date().toISOString(), estado: 'criada', mensagem: '',
      alvos: plano.alvos, nomeFinal: plano.nomeFinal,
    };
    salvarComando(comando);
    let r;
    try {
      r = await nbi.tarefaDetalhada(id, { name: 'setParameterValues', parameterValues: plano.valores });
    } catch (e) {
      const falha = { ...comando, estado: 'erro', mensagem: e.message, atualizadoEm: new Date().toISOString() };
      salvarComando(falha);
      e.comando = paraTela(falha);
      throw e;
    }
    comando.tarefa = r.tarefa || '';
    if (r.situacao === 'aplicado') {
      // O roteador atendeu na hora: lê de novo os campos alterados para confirmar (sem a senha).
      comando.estado = 'enviada';
      // A senha entra na leitura só para o ACS guardar o que o roteador devolve (vazio) no lugar dela.
      const ler = plano.alvos.map((a) => a.caminho);
      comando.senhaRelida = plano.alvos.some((a) => a.campo === 'senha');
      if (ler.length) { try { await nbi.tarefa(id, { name: 'getParameterValues', parameterNames: ler }); } catch (e) { log(`Wi-Fi: leitura de confirmação falhou: ${e.message}`); } }
      Object.assign(comando, await conferir({ ...comando, tarefa: '' }, await documento(id)));
    } else {
      comando.estado = 'aguardando';
    }
    salvarComando(comando);
    return paraTela(comando);
  }

  return { lerRedes, atualizar, alterar, comandos, principais, marcacao, gravarPrincipais, removerPrincipais, lerTodasPrincipais, listarRegras, removerRegra, gravarRegraDoRoteador, ESTADOS };
}

module.exports = { criarRedesWifi, redesDoDocumento, planejar, planejarPrincipais, validarPrincipais, nomesPrincipais, faixaDosDados, modeloDe, PROJECAO_REDES, CAMINHO_VALIDO, ESTADOS, Erro400,
  // leitura do documento do GenieACS (reaproveitada pela configuração do roteador)
  no, valorDe, booleano, existe, gravavel };
