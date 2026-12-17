'use strict';
/**
 * Autenticador do provedor (1.12.0): o painel do provedor (aberto pelo DMK Prisma, sem senha nem
 * autenticador próprios) passa a configurar roteadores com um app autenticador DO PROVEDOR.
 *
 * Por que assim: o ticket do Prisma prova "quem é o provedor", mas qualquer pessoa com acesso ao Prisma
 * (ou uma sessão roubada) poderia mudar a senha da tela ou a rede local de todos os roteadores. Cada
 * mudança passa a exigir um código de 6 dígitos de um celular cadastrado pelo provedor. O cadastro
 * precisa de um CÓDIGO DE ATIVAÇÃO que só a DMK gera na Central (admin com autenticador). Assim:
 *   - a DMK decide quais provedores configuram (liga e desliga);
 *   - só quem tem o celular cadastrado muda um roteador (sessão do Prisma sozinha não basta);
 *   - um código de ativação vazado não serve depois de usado ou depois de 24 h.
 *
 * Arquivo <dados>/autenticadores-provedor.json (permissão 600). O código de ativação fica só em hash.
 * Erros seguidos bloqueiam a confirmação do provedor (5 erros: 15 min, depois dobra, até 24 h).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const seg = require('./seguranca');

const VALIDADE_ATIVACAO_MS = 24 * 3600e3;
const VALIDADE_CADASTRO_MS = 10 * 60e3;
const hash = (t) => crypto.createHash('sha256').update(String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const igual = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function criarAutenticadorProvedor(dados) {
  const arquivo = path.join(dados, 'autenticadores-provedor.json');
  const ler = () => { try { const d = JSON.parse(fs.readFileSync(arquivo, 'utf8')); return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
  const gravar = (d) => { fs.writeFileSync(arquivo + '.tmp', JSON.stringify(d), { mode: 0o600 }); fs.renameSync(arquivo + '.tmp', arquivo); };
  const mudar = (fn) => { const d = ler(); const r = fn(d); gravar(d); return r; };
  const cadastros = new Map();   // token -> { provedor, segredo, ativacao, expira } (só memória, 10 min)

  /** Para a tela: nunca devolve segredo nem código. */
  function estado(provedor, agora = Date.now()) {
    const x = ler()[provedor] || {};
    const pend = x.ativacao && x.ativacao.expira > agora ? x.ativacao : null;
    return {
      ativo: !!x.segredo,
      ativoEm: x.ativoEm || '', ativadoPor: x.ativadoPor || '',
      ativacaoPendente: !!pend, ativacaoExpira: pend ? new Date(pend.expira).toISOString() : '', ativacaoPor: pend ? pend.por : '',
      bloqueadoAte: x.bloqueadoAte > agora ? new Date(x.bloqueadoAte).toISOString() : '',
    };
  }

  /** Central (admin com autenticador): gera o código de ativação. Mostrado uma vez; guardado em hash. */
  function gerarAtivacao(provedor, por) {
    const codigo = `${seg.aleatorio(4)}-${seg.aleatorio(4)}-${seg.aleatorio(4)}`;
    const expira = Date.now() + VALIDADE_ATIVACAO_MS;
    mudar((d) => { d[provedor] = { ...(d[provedor] || {}), ativacao: { hash: hash(codigo), expira, por, em: new Date().toISOString() } }; });
    return { codigo, expira: new Date(expira).toISOString() };
  }

  /** Central ou o próprio provedor: desliga (apaga o segredo e a ativação pendente). */
  function desligar(provedor) {
    return mudar((d) => { const tinha = !!(d[provedor] && (d[provedor].segredo || d[provedor].ativacao)); delete d[provedor]; return tinha; });
  }

  /** Provedor, passo 1: código de ativação certo -> segredo novo (QR). Nada é gravado ainda. */
  function iniciarCadastro(provedor, codigoAtivacao) {
    const x = ler()[provedor] || {};
    const a = x.ativacao;
    if (!a || a.expira < Date.now()) throw Object.assign(new Error('Não há código de ativação válido para este provedor. Peça um novo à DMK (vale 24 horas).'), { status: 400, campo: 'ativacao', falha: !!String(codigoAtivacao || '').trim() });
    if (!igual(hash(codigoAtivacao), a.hash)) throw Object.assign(new Error('Código de ativação errado. Confira com a DMK (formato XXXX-XXXX-XXXX).'), { status: 400, campo: 'ativacao', falha: true });
    const token = crypto.randomBytes(24).toString('base64url');
    const segredo = seg.novoSegredoTotp();
    cadastros.set(token, { provedor, segredo, ativacao: a.hash, expira: Date.now() + VALIDADE_CADASTRO_MS });
    return { token, segredo };
  }

  /** Provedor, passo 2: confirma o 1º código do app. Gasta o código de ativação e liga. */
  function concluirCadastro(provedor, token, codigo, por) {
    const c = cadastros.get(String(token || ''));
    if (!c || c.provedor !== provedor || c.expira < Date.now()) throw Object.assign(new Error('O cadastro expirou (10 min). Comece de novo com o código de ativação.'), { status: 400, campo: 'token' });
    const passo = seg.conferirTotp(c.segredo, codigo);
    if (passo === null) throw Object.assign(new Error('Código do autenticador não confere. Veja se o horário do celular está certo.'), { status: 400, campo: 'codigo', falha: true });
    return mudar((d) => {
      const x = d[provedor] || {};
      // A ativação pode ter sido trocada ou desligada pela Central no meio do cadastro
      if (!x.ativacao || x.ativacao.hash !== c.ativacao || x.ativacao.expira < Date.now()) throw Object.assign(new Error('O código de ativação deixou de valer no meio do cadastro. Peça um novo à DMK.'), { status: 400, campo: 'ativacao' });
      d[provedor] = { segredo: c.segredo, ultimoPasso: passo, ativoEm: new Date().toISOString(), ativadoPor: por, falhas: 0, bloqueadoAte: 0, nivelBloqueio: 0 };
      cadastros.delete(String(token));
      return true;
    });
  }

  /**
   * Confere o código numa mudança. Devolve { ok: true } ou { erro: 'inativo' | 'bloqueado' | 'errado', ate? }.
   * Código errado conta para o bloqueio; código certo zera a contagem e não vale de novo.
   */
  function conferir(provedor, codigo, agora = Date.now()) {
    return mudar((d) => {
      const x = d[provedor];
      if (!x || !x.segredo) return { erro: 'inativo' };
      if (x.bloqueadoAte > agora) return { erro: 'bloqueado', ate: x.bloqueadoAte };
      const passo = seg.conferirTotp(x.segredo, codigo, x.ultimoPasso ?? -1, agora);
      if (passo === null) {
        const bloqueou = seg.falhaConta(x, agora);
        return { erro: 'errado', bloqueou, ate: x.bloqueadoAte };
      }
      x.ultimoPasso = passo; x.falhas = 0; x.bloqueadoAte = 0; x.nivelBloqueio = 0;
      return { ok: true };
    });
  }

  setInterval(() => { const agora = Date.now(); for (const [k, v] of cadastros) if (v.expira < agora) cadastros.delete(k); }, 60e3).unref();
  return { estado, gerarAtivacao, desligar, iniciarCadastro, concluirCadastro, conferir };
}

module.exports = { criarAutenticadorProvedor };
