'use strict';
/**
 * Configuração dos roteadores dos provedores pela Central (lib/config-roteador.js).
 *
 *   GET    /api/central/marcas                                   mapa por marca e modelo, com a situação
 *   PUT    /api/central/marcas/:id                               { situacao, codigo }  (ex.: "testada em roteador real")
 *   GET    /api/central/provedores/:p/roteadores/:id/config      campos, valores atuais (sem senha) e comandos
 *   POST   /api/central/provedores/:p/roteadores/:id/config/ler  pede ao roteador a leitura dos campos do mapa
 *   POST   /api/central/provedores/:p/roteadores/:id/config      { valores, confirmarLan?, confirmarRemoto?, codigo }
 *          (nos POST/PUT de mudança, previa: true só confere e devolve o que mudaria, sem código)
 *   GET    /api/central/provedores/:p/padroes                    padrões do provedor (sem senha)
 *   POST   /api/central/provedores/:p/padroes                    { nome, valores, codigo }
 *   PUT    /api/central/provedores/:p/padroes/:id                { nome, valores, codigo }  (senha vazia = manter)
 *   DELETE /api/central/provedores/:p/padroes/:id                { codigo }
 *   POST   /api/central/provedores/:p/padroes/:id/verificar      { roteadores }  (não envia nada)
 *   POST   /api/central/provedores/:p/padroes/:id/aplicar        { roteadores, confirmarLan?, confirmarRemoto?, codigo }
 *   GET    /api/central/provedores/:p/lotes/:lote                andamento do lote
 *
 * Toda mudança pede o código do app autenticador (só quem entrou com usuário, senha e autenticador)
 * e vai para o registro de acessos: quem, roteador, o que mudou, nunca valor de senha.
 * Isolamento: o roteador precisa ter a marca do endereço do provedor da URL; padrões e lotes são do
 * provedor da URL.
 */
const { criarConfigRoteador } = require('../lib/config-roteador');

module.exports = function rotasConfig(ctx) {
  const { rota, enviar, lerCorpo, exigirSessao, banco, guarda, log, CFG, nbi, Erro400, roteadorDaChave, chaveProvedor, exigirConfirmacao } = ctx;
  // DMK_ACS_ESPERA_LOTE_MS: quanto o lote espera o 1º roteador confirmar (padrão 90 s; os testes encurtam)
  const espera = Number(process.env.DMK_ACS_ESPERA_LOTE_MS) || undefined;
  const config = ctx.configRoteador || criarConfigRoteador({ nbi, dados: CFG.dados, log, esperaPrimeiroMs: espera, intervaloMs: espera ? Math.min(3000, espera / 4) : undefined });
  ctx.configRoteador = config;

  const central = (req) => exigirSessao(req, 'central');
  function provedor(m) {
    const p = banco.obter(m);
    if (!p) throw Object.assign(new Error('Provedor não encontrado.'), { status: 404 });
    return p;
  }
  /** Roteador do provedor (marca do endereço dele) ou 404. */
  const roteador = (p, id) => roteadorDaChave(chaveProvedor(p), decodeURIComponent(id));
  const semSenha = (mudancas) => mudancas.map((x) => (x.campo === 'acessoSenha' ? 'acessoSenha' : `${x.campo}: ${x.de ?? '-'} -> ${x.para}`));

  // ---------------------------------------------------------------- mapa por marca e modelo
  rota('GET', '/api/central/marcas', async (req, res) => { central(req); enviar(res, 200, config.listarMapa()); });
  rota('PUT', '/api/central/marcas/([a-z0-9-]+)', async (req, res, m) => {
    const s = central(req);
    const d = await lerCorpo(req);
    const conta = exigirConfirmacao(req, s, d.codigo);
    const x = config.marcarSituacao(m[1], String(d.situacao || ''), conta.usuario);
    guarda.registrar('marca-situacao', { por: conta.usuario, modelo: `${x.marca} ${x.modelo}`, situacao: x.situacao });
    log(`Central (${conta.usuario}): ${x.marca} ${x.modelo} -> ${x.rotuloSituacao}`);
    enviar(res, 200, x);
  });

  // ---------------------------------------------------------------- um roteador
  const BASE = '/api/central/provedores/([a-z0-9-]+)/roteadores/([^/]+)/config';
  rota('GET', BASE, async (req, res, m) => {
    central(req);
    const p = provedor(m[1]);
    enviar(res, 200, await config.lerConfig(p.id, await roteador(p, m[2])));
  });
  rota('POST', `${BASE}/ler`, async (req, res, m) => {
    central(req);
    const p = provedor(m[1]);
    const id = await roteador(p, m[2]);
    const r = await config.lerDoRoteador(id);
    enviar(res, 200, { ...r, ...(await config.lerConfig(p.id, id)) });
  });
  rota('POST', BASE, async (req, res, m) => {
    const s = central(req);
    const p = provedor(m[1]);
    const id = await roteador(p, m[2]);
    const d = await lerCorpo(req);
    if (!d.valores || typeof d.valores !== 'object') throw new Erro400('Nada para alterar.');
    const opcoes = { dono: p.id, id, valores: d.valores, confirmarLan: d.confirmarLan === true, confirmarRemoto: d.confirmarRemoto === true };
    // Erro de valor ou aviso pendente: antes de gastar o código do autenticador. previa: só confere.
    const mudancas = await config.conferirPedido(opcoes);
    if (d.previa === true) return enviar(res, 200, { previa: mudancas });
    const conta = exigirConfirmacao(req, s, d.codigo);
    let comando;
    try {
      comando = await config.alterar({ ...opcoes, por: conta.usuario });
    } catch (e) {
      if (e.comando) guarda.registrar('config-roteador', { por: conta.usuario, provedor: p.id, roteador: id, estado: 'erro' });
      throw e;
    }
    // Sem valor de senha: só o nome do campo
    guarda.registrar('config-roteador', { por: conta.usuario, provedor: p.id, roteador: id, campos: comando.campos, mudou: semSenha(comando.mudancas), estado: comando.estado });
    log(`Central (${conta.usuario}): configuração do roteador ${id} (provedor ${p.id}): ${comando.campos.join(', ')} (${comando.estado})`);
    enviar(res, 200, { comando, ...(await config.lerConfig(p.id, id)) });
  });

  // ---------------------------------------------------------------- padrões do provedor e lote
  const PAD = '/api/central/provedores/([a-z0-9-]+)/padroes';
  rota('GET', PAD, async (req, res, m) => { central(req); enviar(res, 200, config.listarPadroes(provedor(m[1]).id)); });
  rota('POST', PAD, async (req, res, m) => {
    const s = central(req);
    const p = provedor(m[1]);
    const d = await lerCorpo(req);
    config.gravarPadrao(p.id, '', { nome: d.nome, valores: d.valores, so: 'conferir' });
    if (d.previa === true) return enviar(res, 200, { previa: true });
    const conta = exigirConfirmacao(req, s, d.codigo);
    const x = config.gravarPadrao(p.id, conta.usuario, { nome: d.nome, valores: d.valores });
    guarda.registrar('config-padrao', { por: conta.usuario, provedor: p.id, padrao: x.nome, campos: [...Object.keys(x.valores), ...(x.temSenha ? ['acessoSenha'] : [])] });
    enviar(res, 201, x);
  });
  rota('PUT', `${PAD}/([a-f0-9]+)`, async (req, res, m) => {
    const s = central(req);
    const p = provedor(m[1]);
    const d = await lerCorpo(req);
    config.gravarPadrao(p.id, '', { id: m[2], nome: d.nome, valores: d.valores, so: 'conferir' });
    if (d.previa === true) return enviar(res, 200, { previa: true });
    const conta = exigirConfirmacao(req, s, d.codigo);
    const x = config.gravarPadrao(p.id, conta.usuario, { id: m[2], nome: d.nome, valores: d.valores });
    guarda.registrar('config-padrao', { por: conta.usuario, provedor: p.id, padrao: x.nome, campos: [...Object.keys(x.valores), ...(x.temSenha ? ['acessoSenha'] : [])] });
    enviar(res, 200, x);
  });
  rota('DELETE', `${PAD}/([a-f0-9]+)`, async (req, res, m) => {
    const s = central(req);
    const p = provedor(m[1]);
    const d = await lerCorpo(req);
    const conta = exigirConfirmacao(req, s, d.codigo);
    if (!config.removerPadrao(p.id, m[2])) return enviar(res, 404, { erro: 'Padrão não encontrado.' });
    guarda.registrar('config-padrao-removido', { por: conta.usuario, provedor: p.id });
    enviar(res, 200, { ok: true });
  });
  /** Só roteadores do provedor: um id de outro provedor derruba o pedido inteiro (404). */
  async function idsDoProvedor(p, lista) {
    if (!Array.isArray(lista) || !lista.length) throw new Erro400('Escolha pelo menos um roteador.', 'roteadores');
    const ids = [];
    for (const id of lista) ids.push(await roteadorDaChave(chaveProvedor(p), String(id)));
    return ids;
  }
  rota('POST', `${PAD}/([a-f0-9]+)/verificar`, async (req, res, m) => {
    central(req);
    const p = provedor(m[1]);
    const d = await lerCorpo(req);
    enviar(res, 200, await config.verificarPadrao(p.id, m[2], await idsDoProvedor(p, d.roteadores)));
  });
  rota('POST', `${PAD}/([a-f0-9]+)/aplicar`, async (req, res, m) => {
    const s = central(req);
    const p = provedor(m[1]);
    const d = await lerCorpo(req);
    const ids = await idsDoProvedor(p, d.roteadores);
    config.conferirLote({ dono: p.id, padraoId: m[2], ids, confirmarLan: d.confirmarLan === true, confirmarRemoto: d.confirmarRemoto === true });
    if (d.previa === true) return enviar(res, 200, { previa: true });
    const conta = exigirConfirmacao(req, s, d.codigo);
    const l = config.aplicarPadrao({
      dono: p.id, por: conta.usuario, padraoId: m[2], ids, confirmarLan: d.confirmarLan === true, confirmarRemoto: d.confirmarRemoto === true,
      aoTerminar: (x) => guarda.registrar('config-lote-fim', { por: conta.usuario, provedor: p.id, padrao: x.padrao, estado: x.estado, roteadores: x.itens.map((i) => `${i.roteador}: ${i.estado}`) }),
    });
    guarda.registrar('config-lote', { por: conta.usuario, provedor: p.id, padrao: l.padrao, roteadores: ids.length });
    log(`Central (${conta.usuario}): padrão "${l.padrao}" do provedor ${p.id} em ${ids.length} roteador(es) (lote ${l.id})`);
    enviar(res, 202, l);
  });
  rota('GET', '/api/central/provedores/([a-z0-9-]+)/lotes/([a-f0-9]+)', async (req, res, m) => {
    central(req);
    enviar(res, 200, config.lote(provedor(m[1]).id, m[2]));
  });
};
