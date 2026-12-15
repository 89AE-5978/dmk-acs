'use strict';
/**
 * Versão do painel e atualização pedida na Central.
 *
 * O painel roda com usuário comum e NÃO atualiza nada: ele só lê a versão oficial no GitHub, cria o
 * arquivo <dados>/pedido-atualizacao e mostra o andamento. Quem atualiza é a unidade dmk-acs-atualizar
 * (root, vps/executar-pedido.sh), que ignora o conteúdo do pedido e só instala a versão oficial.
 * O andamento fica em <raiz>/atualizacao/ (pasta do root, o painel só lê):
 *   pronto ........ a unidade está ligada nesta VPS
 *   estado.json ... { situacao, etapa, de, para, inicio, fim, mensagem, atualizadoEm }
 */
const fs = require('node:fs');
const path = require('node:path');

const VERSAO_VALIDA = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const SITUACOES = ['andamento', 'concluida', 'sem-novidade', 'voltou', 'falhou'];
const ETAPAS = ['preparando', 'baixando', 'testando', 'copia', 'trocando', 'conferindo', 'voltando', 'voltou', 'fora'];
const SEM_GITHUB = 'Sem acesso ao GitHub agora: não dá para saber se existe versão nova. O restante do painel funciona normalmente. Tente de novo daqui a pouco.';

/** a < b: negativo; iguais: 0; a > b: positivo. */
function compararVersoes(a, b) {
  const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

const semMarcas = (t) => t.replace(/\*\*/g, '').replace(/`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

/**
 * Novidades do CHANGELOG.md: as versões depois da em uso até a disponível, em texto puro (a tela escreve
 * como texto). [{ versao, titulo, linhas: [{ tipo: 'texto' | 'grupo' | 'item', texto }] }]
 */
function lerNovidades(changelog, emUso, disponivel) {
  const r = [];
  for (const bloco of String(changelog).replace(/\r/g, '').split(/^## /m).slice(1)) {
    const [cabeca, ...resto] = bloco.split('\n');
    const m = /^(\d+\.\d+\.\d+)\s*(?:[—–-]\s*)?(.*)$/.exec(cabeca.trim());
    if (!m || compararVersoes(m[1], emUso) <= 0 || compararVersoes(m[1], disponivel) > 0) continue;
    const linhas = []; let atual = null;
    for (const l of resto) {
      if (!l.trim()) { atual = null; continue; }
      const grupo = /^\*\*([^*]+)\*\*:?$/.exec(l.trim());
      if (grupo) { linhas.push({ tipo: 'grupo', texto: grupo[1] }); atual = null; continue; }
      const item = /^- (.*)$/.exec(l);
      if (!item && !atual && linhas.length) { atual = { texto: '' }; continue; }   // "Verificado", "Pendente": não é novidade
      if (item || !atual) { atual = { tipo: item ? 'item' : 'texto', texto: item ? item[1] : l }; linhas.push(atual); } else atual.texto += ` ${l.trim()}`;
    }
    r.push({ versao: m[1], titulo: semMarcas(m[2]).slice(0, 160), linhas: linhas.slice(0, 30).map((x) => ({ tipo: x.tipo, texto: semMarcas(x.texto).slice(0, 500) })) });
    if (r.length >= 5) break;
  }
  return r;
}

function criarAtualizacao({ dados, pasta, versao, origem, log = () => {} }) {
  const pedido = path.join(dados, 'pedido-atualizacao');
  const arquivoSessao = path.join(dados, 'sessao-atualizacao.json');
  let cache = null;        // { ok, versao, novidades, em } ou { ok: false, em }
  let buscando = null;
  let semResposta = false; // o pedido foi feito e ninguém atendeu

  // ---------------------------------------------------------------- versão oficial no GitHub
  async function baixar(nome, limite) {
    const r = await fetch(`${origem}/${nome}`, { signal: AbortSignal.timeout(8000), redirect: 'error', headers: { 'User-Agent': 'dmk-acs', 'Cache-Control': 'no-cache' } });
    if (!r.ok) throw new Error(`${nome}: HTTP ${r.status}`);
    const t = await r.text();
    if (t.length > limite) throw new Error(`${nome}: arquivo grande demais`);
    return t;
  }
  async function buscar() {
    try {
      const nova = (await baixar('VERSION', 100)).trim();
      if (!VERSAO_VALIDA.test(nova)) throw new Error('VERSION inválido');
      let novidades = [];
      if (compararVersoes(nova, versao) > 0) {
        try { novidades = lerNovidades(await baixar('CHANGELOG.md', 1024 * 1024), versao, nova); } catch (e) { log(`Atualização: novidades não lidas: ${e.message}`); }
      }
      cache = { ok: true, versao: nova, novidades, em: Date.now() };
    } catch (e) {
      log(`Atualização: GitHub não respondeu: ${e.cause?.code || e.message}`);
      cache = { ok: false, em: Date.now() };
    }
  }
  /** Versão disponível. Guarda 30 min (2 min se falhou); forcar ("Verificar agora") respeita 10 s. */
  async function disponivel(forcar = false) {
    const idade = cache ? Date.now() - cache.em : Infinity;
    if (idade > (forcar ? 10e3 : cache?.ok ? 30 * 60e3 : 2 * 60e3) || idade < 0) {
      buscando ||= buscar().finally(() => { buscando = null; });
      await buscando;
    }
    const ok = cache.ok;
    return {
      ok, versao: ok ? cache.versao : '', nova: ok && compararVersoes(cache.versao, versao) > 0,
      novidades: ok ? cache.novidades : [], verificadoEm: new Date(cache.em).toISOString(), erro: ok ? '' : SEM_GITHUB,
    };
  }

  // ---------------------------------------------------------------- andamento
  const texto = (v, n) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, n);
  function lerEstado() {
    try {
      const e = JSON.parse(fs.readFileSync(path.join(pasta, 'estado.json'), 'utf8'));
      if (!SITUACOES.includes(e.situacao)) return null;
      const limpo = { situacao: e.situacao, etapa: ETAPAS.includes(e.etapa) ? e.etapa : '', mensagem: texto(e.mensagem, 300) };
      for (const k of ['de', 'para', 'inicio', 'fim', 'atualizadoEm']) limpo[k] = texto(e[k], 40);
      return limpo;
    } catch { return null; }
  }
  function idadeDoPedido() {
    try { return Date.now() - fs.lstatSync(pedido).mtimeMs; } catch { return null; }
  }
  function estado() {
    const pronto = fs.existsSync(path.join(pasta, 'pronto'));
    const e = lerEstado();
    const idade = idadeDoPedido();
    if (e && e.situacao === 'andamento') {
      // O executor tem 30 min; passou disso sem notícia, a VPS foi desligada no meio
      if (Date.now() - Date.parse(e.atualizadoEm) < 35 * 60e3) { semResposta = false; return { pronto, ...e }; }
      if (idade === null) return { pronto, ...e, situacao: 'falhou', mensagem: 'A atualização foi interrompida antes de terminar. Confira pelo terminal da VPS.' };
    }
    if (idade !== null) {
      if (idade < 60e3) return { pronto, situacao: 'pedido', etapa: 'preparando' };
      try { fs.rmSync(pedido, { recursive: true, force: true }); } catch { /* tenta de novo na próxima leitura */ }
      semResposta = true;   // cancela: um pedido esquecido não pode disparar uma atualização horas depois
    }
    if (semResposta) return { pronto, situacao: 'sem-resposta', mensagem: 'O atualizador da VPS não atendeu o pedido. Nada foi alterado. Atualize pelo terminal.' };
    return e ? { pronto, ...e } : { pronto, situacao: 'parado' };
  }

  /** Deixa o pedido para o executor. Sem parâmetro nenhum: o conteúdo é só um aviso para quem abrir o arquivo. */
  function pedir() {
    fs.writeFileSync(pedido, 'Pedido de atualização feito no painel (o conteúdo é ignorado).\n', { flag: 'wx', mode: 0o600 });
    semResposta = false;
  }

  // ---------------------------------------------------------------- sessão de quem pediu
  // A atualização reinicia o painel e as sessões ficam só na memória. Guarda a de quem pediu (o hash do
  // cookie, nunca o cookie) para a tela reconectar e mostrar o resultado sem novo login.
  function guardarSessao(s) { if (s) fs.writeFileSync(arquivoSessao, JSON.stringify(s), { mode: 0o600 }); }
  function esquecerSessao() { fs.rmSync(arquivoSessao, { force: true }); }
  function sessaoGuardada() { try { return JSON.parse(fs.readFileSync(arquivoSessao, 'utf8')); } catch { return null; } }

  return { disponivel, estado, pedir, guardarSessao, esquecerSessao, sessaoGuardada };
}

module.exports = { criarAtualizacao, compararVersoes, lerNovidades, SEM_GITHUB };
