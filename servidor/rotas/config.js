'use strict';
/**
 * Configuração dos roteadores dos provedores (lib/config-roteador.js), pela Central e, desde a 1.12.0,
 * pelo painel do provedor. As mesmas rotas existem nos dois lados:
 *
 *   Central:  /api/central/provedores/:p/...      (admin; mudança com o autenticador do ADMIN)
 *   Provedor: /api/provedor/...                   (sessão do Prisma; mudança com o autenticador DO PROVEDOR)
 *
 *   GET    .../roteadores/:id/config              campos, valores atuais (sem senha) e comandos
 *   POST   .../roteadores/:id/config/ler          pede ao roteador a leitura dos campos do mapa
 *   POST   .../roteadores/:id/config              { valores, confirmarLan?, confirmarRemoto?, codigo }
 *          (nos POST/PUT de mudança, previa: true só confere e devolve o que mudaria, sem código)
 *   GET    .../padroes                            padrões do provedor (sem senha)
 *   POST   .../padroes                            { nome, valores, codigo }
 *   PUT    .../padroes/:id                        { nome, valores, codigo }  (senha vazia = manter)
 *   DELETE .../padroes/:id                        { codigo }
 *   POST   .../padroes/:id/verificar              { roteadores }  (não envia nada)
 *   POST   .../padroes/:id/aplicar                { roteadores, confirmarLan?, confirmarRemoto?, codigo }
 *   GET    .../lotes/:lote                        andamento do lote
 *
 * Só na Central:
 *   GET    /api/central/marcas                    mapa por marca e modelo, com a situação
 *   PUT    /api/central/marcas/:id                { situacao, codigo }
 *   GET    /api/central/provedores/:p/autenticador              situação do autenticador do provedor
 *   POST   /api/central/provedores/:p/autenticador/ativacao     { codigo } -> código de ativação (uma vez)
 *   DELETE /api/central/provedores/:p/autenticador              { codigo } desliga
 * Só no provedor:
 *   GET    /api/provedor/autenticador                           situação (sem segredo)
 *   POST   /api/provedor/autenticador/iniciar                   { ativacao } -> QR do app autenticador
 *   POST   /api/provedor/autenticador/concluir                  { token, codigo } -> ligado
 *   DELETE /api/provedor/autenticador                           { codigo } o provedor desliga o dele
 *
 * Toda mudança vai para o registro de acessos (quem, por onde, roteador, o que mudou; nunca valor de
 * senha). Isolamento: o roteador precisa ter a marca do endereço do provedor; padrões e lotes são dele.
 * No painel do provedor, o provedor vem SEMPRE da sessão (nunca da URL) e precisa estar ativo.
 */
const { criarConfigRoteador } = require('../lib/config-roteador');
const { criarAutenticadorProvedor } = require('../lib/autenticador-provedor');
const qr = require('../lib/qr');

module.exports = function rotasConfig(ctx) {
  const { rota, enviar, lerCorpo, exigirSessao, banco, guarda, log, CFG, nbi, Erro400, roteadorDaChave, chaveProvedor, exigirConfirmacao, provedorAtivo, ipDe, seg } = ctx;
  // DMK_ACS_ESPERA_LOTE_MS: quanto o lote espera o 1º roteador confirmar (padrão 90 s; os testes encurtam)
  const espera = Number(process.env.DMK_ACS_ESPERA_LOTE_MS) || undefined;
  const config = ctx.configRoteador || criarConfigRoteador({ nbi, dados: CFG.dados, log, esperaPrimeiroMs: espera, intervaloMs: espera ? Math.min(3000, espera / 4) : undefined });
  ctx.configRoteador = config;
  const autProv = ctx.autenticadorProvedor || criarAutenticadorProvedor(CFG.dados);
  ctx.autenticadorProvedor = autProv;

  const central = (req) => exigirSessao(req, 'central');
  function provedorDaUrl(m) {
    const p = banco.obter(m);
    if (!p) throw Object.assign(new Error('Provedor não encontrado.'), { status: 404 });
    return p;
  }
  const semSenha = (mudancas) => mudancas.map((x) => (x.campo === 'acessoSenha' ? 'acessoSenha' : `${x.campo}: ${x.de ?? '-'} -> ${x.para}`));

  // ---------------------------------------------------------------- quem entra e quem confirma
  /** Central: provedor da URL; confirma com o autenticador do admin. */
  const LADO_CENTRAL = {
    prefixo: '/api/central/provedores/([a-z0-9-]+)',
    via: 'central',
    entrar: (req, m) => ({ s: central(req), p: provedorDaUrl(m) }),
    confirmar: (req, s, p, codigo) => exigirConfirmacao(req, s, codigo).usuario,
  };
  /**
   * Provedor: o "()" vazio deixa os grupos da URL na mesma posição da Central (m[1] sempre o provedor).
   * O provedor vem da sessão; confirma com o autenticador DO PROVEDOR.
   */
  const LADO_PROVEDOR = {
    prefixo: '/api/provedor()',
    via: 'provedor',
    entrar: (req) => provedorAtivo(req),
    confirmar: (req, s, p, codigo) => confirmarProvedor(req, s, p, codigo),
  };
  function confirmarProvedor(req, s, p, codigo) {
    const ip = ipDe(req);
    guarda.conferirIp(ip);
    const r = autProv.conferir(p.id, codigo);
    if (r.erro === 'inativo') throw Object.assign(new Error('Para configurar roteadores, ative antes o autenticador do provedor (peça o código de ativação à DMK).'), { status: 403, semAutenticador: true });
    if (r.erro === 'bloqueado') throw Object.assign(new Error(`Confirmação bloqueada por segurança depois de vários códigos errados. Tente em ${Math.ceil((r.ate - Date.now()) / 60e3)} min.`), { status: 429 });
    if (r.erro === 'errado') {
      guarda.falhaIp(ip, 'autenticador do provedor errado');
      guarda.registrar('provedor-autenticador-errado', { provedor: p.id, por: s.nome || '', ip });
      if (r.bloqueou) guarda.registrar('provedor-autenticador-bloqueado', { provedor: p.id, ip, ate: new Date(r.ate).toISOString() });
      throw new Erro400('Código do autenticador inválido.', 'codigo');
    }
    return `${s.nome || 'Operador'} (provedor ${p.id})`;
  }

  function montar(lado) {
    const { prefixo, via, entrar, confirmar } = lado;
    /** Roteador do provedor (marca do endereço dele) ou 404. */
    const roteador = (p, id) => roteadorDaChave(chaveProvedor(p), decodeURIComponent(id));
    const prefLog = (por) => `${via === 'central' ? 'Central' : 'Provedor'} (${por})`;

    // ------------------------------------------------ um roteador
    const BASE = `${prefixo}/roteadores/([^/]+)/config`;
    rota('GET', BASE, async (req, res, m) => {
      const { p } = entrar(req, m[1]);
      enviar(res, 200, await config.lerConfig(p.id, await roteador(p, m[2])));
    });
    rota('POST', `${BASE}/ler`, async (req, res, m) => {
      const { p } = entrar(req, m[1]);
      const id = await roteador(p, m[2]);
      const r = await config.lerDoRoteador(id);
      enviar(res, 200, { ...r, ...(await config.lerConfig(p.id, id)) });
    });
    rota('POST', BASE, async (req, res, m) => {
      const { s, p } = entrar(req, m[1]);
      const id = await roteador(p, m[2]);
      const d = await lerCorpo(req);
      if (!d.valores || typeof d.valores !== 'object') throw new Erro400('Nada para alterar.');
      const opcoes = { dono: p.id, id, valores: d.valores, confirmarLan: d.confirmarLan === true, confirmarRemoto: d.confirmarRemoto === true };
      // Erro de valor ou aviso pendente: antes de gastar o código do autenticador. previa: só confere.
      const mudancas = await config.conferirPedido(opcoes);
      if (d.previa === true) return enviar(res, 200, { previa: mudancas });
      const por = confirmar(req, s, p, d.codigo);
      let comando;
      try {
        comando = await config.alterar({ ...opcoes, por });
      } catch (e) {
        if (e.comando) guarda.registrar('config-roteador', { por, via, provedor: p.id, roteador: id, estado: 'erro' });
        throw e;
      }
      // Sem valor de senha: só o nome do campo
      guarda.registrar('config-roteador', { por, via, provedor: p.id, roteador: id, campos: comando.campos, mudou: semSenha(comando.mudancas), estado: comando.estado });
      log(`${prefLog(por)}: configuração do roteador ${id} (provedor ${p.id}): ${comando.campos.join(', ')} (${comando.estado})`);
      enviar(res, 200, { comando, ...(await config.lerConfig(p.id, id)) });
    });

    // ------------------------------------------------ padrões do provedor e lote
    const PAD = `${prefixo}/padroes`;
    const camposPadrao = (x) => [...Object.keys(x.valores), ...(x.temSenha ? ['acessoSenha'] : [])];
    rota('GET', PAD, async (req, res, m) => { const { p } = entrar(req, m[1]); enviar(res, 200, config.listarPadroes(p.id)); });
    rota('POST', PAD, async (req, res, m) => {
      const { s, p } = entrar(req, m[1]);
      const d = await lerCorpo(req);
      config.gravarPadrao(p.id, '', { nome: d.nome, valores: d.valores, so: 'conferir' });
      if (d.previa === true) return enviar(res, 200, { previa: true });
      const por = confirmar(req, s, p, d.codigo);
      const x = config.gravarPadrao(p.id, por, { nome: d.nome, valores: d.valores });
      guarda.registrar('config-padrao', { por, via, provedor: p.id, padrao: x.nome, campos: camposPadrao(x) });
      enviar(res, 201, x);
    });
    rota('PUT', `${PAD}/([a-f0-9]+)`, async (req, res, m) => {
      const { s, p } = entrar(req, m[1]);
      const d = await lerCorpo(req);
      config.gravarPadrao(p.id, '', { id: m[2], nome: d.nome, valores: d.valores, so: 'conferir' });
      if (d.previa === true) return enviar(res, 200, { previa: true });
      const por = confirmar(req, s, p, d.codigo);
      const x = config.gravarPadrao(p.id, por, { id: m[2], nome: d.nome, valores: d.valores });
      guarda.registrar('config-padrao', { por, via, provedor: p.id, padrao: x.nome, campos: camposPadrao(x) });
      enviar(res, 200, x);
    });
    rota('DELETE', `${PAD}/([a-f0-9]+)`, async (req, res, m) => {
      const { s, p } = entrar(req, m[1]);
      const d = await lerCorpo(req);
      if (!config.listarPadroes(p.id).some((x) => x.id === m[2])) return enviar(res, 404, { erro: 'Padrão não encontrado.' });
      const por = confirmar(req, s, p, d.codigo);
      config.removerPadrao(p.id, m[2]);
      guarda.registrar('config-padrao-removido', { por, via, provedor: p.id });
      enviar(res, 200, { ok: true });
    });
    /** Só roteadores do provedor: um id de outro provedor derruba o pedido inteiro (404). */
    async function idsDoProvedor(p, lista) {
      if (!Array.isArray(lista) || !lista.length) throw new Erro400('Escolha pelo menos um roteador.', 'roteadores');
      if (lista.length > 500) throw new Erro400('No máximo 500 roteadores por lote.', 'roteadores');
      const ids = [];
      for (const id of lista) ids.push(await roteadorDaChave(chaveProvedor(p), String(id)));
      return ids;
    }
    rota('POST', `${PAD}/([a-f0-9]+)/verificar`, async (req, res, m) => {
      const { p } = entrar(req, m[1]);
      const d = await lerCorpo(req);
      enviar(res, 200, await config.verificarPadrao(p.id, m[2], await idsDoProvedor(p, d.roteadores)));
    });
    rota('POST', `${PAD}/([a-f0-9]+)/aplicar`, async (req, res, m) => {
      const { s, p } = entrar(req, m[1]);
      const d = await lerCorpo(req);
      const ids = await idsDoProvedor(p, d.roteadores);
      config.conferirLote({ dono: p.id, padraoId: m[2], ids, confirmarLan: d.confirmarLan === true, confirmarRemoto: d.confirmarRemoto === true });
      if (d.previa === true) return enviar(res, 200, { previa: true });
      const por = confirmar(req, s, p, d.codigo);
      const l = config.aplicarPadrao({
        dono: p.id, por, padraoId: m[2], ids, confirmarLan: d.confirmarLan === true, confirmarRemoto: d.confirmarRemoto === true,
        aoTerminar: (x) => guarda.registrar('config-lote-fim', { por, via, provedor: p.id, padrao: x.padrao, estado: x.estado, roteadores: x.itens.map((i) => `${i.roteador}: ${i.estado}`) }),
      });
      guarda.registrar('config-lote', { por, via, provedor: p.id, padrao: l.padrao, roteadores: ids.length });
      log(`${prefLog(por)}: padrão "${l.padrao}" do provedor ${p.id} em ${ids.length} roteador(es) (lote ${l.id})`);
      enviar(res, 202, l);
    });
    rota('GET', `${prefixo}/lotes/([a-f0-9]+)`, async (req, res, m) => {
      const { p } = entrar(req, m[1]);
      enviar(res, 200, config.lote(p.id, m[2]));
    });
  }
  montar(LADO_CENTRAL);
  montar(LADO_PROVEDOR);

  // ---------------------------------------------------------------- mapa por marca e modelo (só Central)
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

  // ---------------------------------------------------------------- autenticador do provedor: Central
  const AUT = '/api/central/provedores/([a-z0-9-]+)/autenticador';
  rota('GET', AUT, async (req, res, m) => { central(req); enviar(res, 200, autProv.estado(provedorDaUrl(m[1]).id)); });
  rota('POST', `${AUT}/ativacao`, async (req, res, m) => {
    const s = central(req);
    const p = provedorDaUrl(m[1]);
    const d = await lerCorpo(req);
    const conta = exigirConfirmacao(req, s, d.codigo);
    const a = autProv.gerarAtivacao(p.id, conta.usuario);
    guarda.registrar('provedor-ativacao-gerada', { por: conta.usuario, provedor: p.id, expira: a.expira });
    log(`Central (${conta.usuario}): código de ativação do autenticador do provedor ${p.id} gerado (vale até ${a.expira})`);
    enviar(res, 200, { ...autProv.estado(p.id), codigo: a.codigo });
  });
  rota('DELETE', AUT, async (req, res, m) => {
    const s = central(req);
    const p = provedorDaUrl(m[1]);
    const d = await lerCorpo(req);
    const conta = exigirConfirmacao(req, s, d.codigo);
    autProv.desligar(p.id);
    guarda.registrar('provedor-autenticador-desligado', { por: conta.usuario, via: 'central', provedor: p.id });
    log(`Central (${conta.usuario}): autenticador do provedor ${p.id} desligado`);
    enviar(res, 200, autProv.estado(p.id));
  });

  // ---------------------------------------------------------------- autenticador do provedor: o próprio provedor
  rota('GET', '/api/provedor/autenticador', async (req, res) => { const { p } = provedorAtivo(req); enviar(res, 200, autProv.estado(p.id)); });
  rota('POST', '/api/provedor/autenticador/iniciar', async (req, res) => {
    const { s, p } = provedorAtivo(req);
    const ip = ipDe(req);
    guarda.conferirIp(ip);
    const d = await lerCorpo(req);
    let r;
    try { r = autProv.iniciarCadastro(p.id, d.ativacao); } catch (e) {
      if (e.falha) { guarda.falhaIp(ip, 'código de ativação do provedor errado'); guarda.registrar('provedor-ativacao-errada', { provedor: p.id, por: s.nome || '', ip }); }
      throw e;
    }
    const uri = seg.uriTotp(r.segredo, `${p.id}`, 'DMK ACS provedor');
    enviar(res, 200, { token: r.token, segredo: r.segredo, qr: 'data:image/svg+xml;base64,' + Buffer.from(qr.svg(uri, 5)).toString('base64') });
  });
  rota('POST', '/api/provedor/autenticador/concluir', async (req, res) => {
    const { s, p } = provedorAtivo(req);
    const ip = ipDe(req);
    guarda.conferirIp(ip);
    const d = await lerCorpo(req);
    try { autProv.concluirCadastro(p.id, d.token, d.codigo, s.nome || ''); } catch (e) { if (e.falha) guarda.falhaIp(ip, 'autenticador errado no cadastro do provedor'); throw e; }
    guarda.registrar('provedor-autenticador-ativado', { provedor: p.id, por: s.nome || '', ip });
    log(`Provedor ${p.id} (${s.nome || '-'}): autenticador do provedor ativado`);
    enviar(res, 200, autProv.estado(p.id));
  });
  rota('DELETE', '/api/provedor/autenticador', async (req, res) => {
    const { s, p } = provedorAtivo(req);
    const d = await lerCorpo(req);
    const por = confirmarProvedor(req, s, p, d.codigo);
    autProv.desligar(p.id);
    guarda.registrar('provedor-autenticador-desligado', { por, via: 'provedor', provedor: p.id });
    enviar(res, 200, autProv.estado(p.id));
  });
};
