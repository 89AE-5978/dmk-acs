'use strict';
/**
 * Integração com o DMK Prisma (servidor-a-servidor, "Authorization: Bearer <segredo>") e a
 * entrada por ticket (/entrar) que o Prisma usa para abrir a Central e o módulo do provedor.
 * Em modo simulação, /simulacao/* faz o papel do Prisma gerando os tickets.
 */
module.exports = function rotasIntegracao(ctx) {
  const { rota, enviar, lerCorpo, banco, sessoes, CFG, VERSAO, Erro400, definirCookie, chaveProvedor, nbi, validarWifi, trocarWifi, reiniciar, guarda, log,
    contas, estadoAcs, PROJECAO, paraTela, comPrincipais, lerClientes, gravarClientes, validarCanal, trocarCanal, lerAparelhos,
    lerVinculos, gravarVinculos, macNormal, valor, roteadorDaChave, lerAgora } = ctx;

  rota('GET', '/entrar', async (req, res, m, url) => {
    const d = sessoes.lerTicket(url.searchParams.get('ticket'));
    if (!d) return enviar(res, 401, 'Link de acesso inválido ou vencido. Abra o módulo de novo pelo DMK Prisma.');
    const token = sessoes.criar(d);
    res.writeHead(303, {
      Location: d.papel === 'central' ? 'central/' : 'provedor/',
      // Lax: a entrada vem de um redirecionamento do DMK Prisma
      'Set-Cookie': definirCookie(req, 'dmkacs', token, { sameSite: 'Lax' }),
      'Cache-Control': 'no-store',
    });
    res.end();
  });

  rota('POST', '/api/sair', async (req, res) => {   // mantido para o módulo aberto pelo Prisma
    enviar(res, 200, { ok: true }, { 'Set-Cookie': definirCookie(req, 'dmkacs', '', { maxAge: 0 }) });
  });

  function exigirIntegracao(req) {
    // A API de integração é só servidor-a-servidor: o Prisma chama 127.0.0.1 direto. Pedido que passou
    // pelo nginx do painel público (traz X-Real-IP / X-Forwarded-For) é recusado como se não existisse:
    // mesmo quem tiver a chave não usa a API pela internet.
    if (req.headers['x-real-ip'] || req.headers['x-forwarded-for']) throw Object.assign(new Error('Não encontrado.'), { status: 404 });
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m || !sessoes.segredoConfere(m[1])) throw Object.assign(new Error('Integração não autorizada.'), { status: 401 });
  }

  // Endereço base do CWMP (o mesmo dos clientes avulsos, ex.: http://acs.danilodss.com.br:7547).
  // Provedor criado pela integração sem endereço próprio recebe <base>/<id>.
  const enderecoBase = () => (contas.config().enderecoAvulsos || CFG.enderecoAvulsos || '').replace(/\/+$/, '');
  const ID_PROVEDOR = '([a-z0-9][a-z0-9-]{1,39})';

  /** Contagem de roteadores (total/online) por provedor, numa consulta só ao ACS. */
  async function contagens() {
    const docs = await nbi.dispositivos({}, ['_id', '_lastInform', '_tags']);
    const porChave = new Map();
    for (const d of docs) {
      const r = paraTela(d);
      for (const t of d._tags || []) { const c = porChave.get(t) || { roteadores: 0, online: 0 }; c.roteadores++; if (r.online) c.online++; porChave.set(t, c); }
    }
    return porChave;
  }
  const provedorPublico = (p, porChave) => ({
    id: p.id, nome: p.nome, ativo: p.ativo, enderecoAcs: p.enderecoAcs,
    ...(porChave ? porChave.get(chaveProvedor(p)) || { roteadores: 0, online: 0 } : {}),
    criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm,
  });
  function provedorAtivoDe(d) {
    const p = banco.obter(String(d.provedor || ''));
    if (!p) throw Object.assign(new Error('Provedor não cadastrado no ACS.'), { status: 404 });
    if (!p.ativo) throw Object.assign(new Error('Módulo ACS desativado para este provedor.'), { status: 403 });
    return p;
  }
  const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  /**
   * Quem é o cliente: { pppoe?, mac?, ip?, cliente?, nome? } (corpo JSON ou ?query). "cliente" é a chave
   * estável do cadastro no Prisma (ex.: contrato-12); sem ela vale o login PPPoE.
   */
  function quemE(o) {
    const g = (k) => String((o instanceof URLSearchParams ? o.get(k) : o[k]) ?? '').trim();
    const pppoe = g('pppoe').slice(0, 128), macBruto = g('mac'), ipBruto = g('ip');
    const mac = macNormal(macBruto);
    if (macBruto && !mac) throw new Erro400('MAC inválido: use AA:BB:CC:DD:EE:FF.', 'mac');
    if (ipBruto && !IPV4.test(ipBruto)) throw new Erro400('IP inválido: use um IPv4 (ex.: 100.64.1.20).', 'ip');
    const cliente = g('cliente').slice(0, 80) || pppoe;
    // Só "cliente" vale quando o roteador já está vinculado (acha pelo vínculo fixo)
    if (!cliente) throw new Erro400('Informe o login PPPoE, o MAC ou o IP do cliente.', 'pppoe');
    return { pppoe, mac, ip: ipBruto, cliente, nome: g('nome').replace(/\s+/g, ' ').slice(0, 120) };
  }
  function fixar(p, idRoteador, q, por) {
    const v = lerVinculos(p.id);
    for (const [id, x] of Object.entries(v)) if (x.cliente === q.cliente && id !== idRoteador) delete v[id];
    const antes = v[idRoteador];
    v[idRoteador] = { cliente: q.cliente, pppoe: q.pppoe, nome: q.nome || (antes && antes.cliente === q.cliente ? antes.nome : '') || '', por, em: new Date().toISOString() };
    gravarVinculos(p.id, v);
    if (!antes || antes.cliente !== q.cliente || antes.por !== por) {
      guarda.registrar('roteador-vinculado', { provedor: p.id, roteador: idRoteador, cliente: q.cliente, por });
      log(`Provedor ${p.id}: roteador ${idRoteador} vinculado ao cliente ${q.cliente} (por ${por})`);
    }
  }
  /**
   * Roteador do cliente do provedor. Ordem: vínculo fixo -> login PPPoE lido do roteador -> MAC da WAN ->
   * IP de internet (ou o IP de onde o roteador fala com o ACS). O que achar fica FIXO no cliente.
   * Roteador já ligado a outro cliente, ou com o PPPoE de outro login, nunca é pego por MAC/IP.
   */
  async function roteadorDoCliente(p, dados) {
    const q = quemE(dados), tag = chaveProvedor(p);
    const vinc = lerVinculos(p.id);
    const pppoeDe = (doc) => valor(doc, 'VirtualParameters.dmk_pppoe');
    const livre = (doc) => { const v = vinc[doc._id]; const r = pppoeDe(doc); return (!v || v.cliente === q.cliente) && (!r || r === q.pppoe); };
    const fixo = Object.entries(vinc).find(([, v]) => v.cliente === q.cliente);
    if (fixo) {
      const [doc] = await nbi.dispositivos({ _id: fixo[0], _tags: tag }, PROJECAO);
      // Continua valendo enquanto o roteador for do provedor e não estiver com o PPPoE de outro cliente
      if (doc && (!pppoeDe(doc) || pppoeDe(doc) === q.pppoe)) {
        if ((q.nome && q.nome !== fixo[1].nome) || (q.pppoe && q.pppoe !== fixo[1].pppoe)) fixar(p, doc._id, q, fixo[1].por);
        return doc;
      }
      delete vinc[fixo[0]]; gravarVinculos(p.id, vinc);
      log(`Provedor ${p.id}: vínculo do roteador ${fixo[0]} com ${q.cliente} desfeito (roteador saiu ou trocou de login)`);
    }
    const unico = (docs, por) => {
      // O login PPPoE lido do roteador manda: vale mesmo se o roteador estava ligado a outro cliente
      const ok = por === 'pppoe' ? docs.slice(0, 1) : docs.filter(livre);
      if (ok.length > 1) throw Object.assign(new Error(`Mais de um roteador deste provedor com esse ${por === 'mac' ? 'MAC' : 'IP'}. Vincule o roteador certo na mão.`), { status: 409 });
      if (ok.length === 1) { fixar(p, ok[0]._id, q, por); return ok[0]; }
      return null;
    };
    let doc = null;
    if (q.pppoe) doc = unico(await nbi.dispositivos({ _tags: tag, 'VirtualParameters.dmk_pppoe': q.pppoe }, PROJECAO), 'pppoe');
    if (!doc && q.mac) doc = unico(await nbi.dispositivos({ _tags: tag, 'VirtualParameters.dmk_wan_mac': q.mac }, PROJECAO), 'mac');
    if (!doc && q.ip) {
      let docs = await nbi.dispositivos({ _tags: tag, 'VirtualParameters.dmk_wan_ip': q.ip }, PROJECAO);
      if (!docs.length) docs = (await nbi.dispositivos({ _tags: tag }, PROJECAO)).filter((d) => !valor(d, 'VirtualParameters.dmk_wan_ip') && paraTela(d).ip === q.ip);
      doc = unico(docs, 'ip');
    }
    const por = [q.pppoe && 'esse login PPPoE', q.mac && 'esse MAC', q.ip && 'esse IP'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' ou $1');
    if (!doc) throw Object.assign(new Error(por ? `Nenhum roteador deste provedor com ${por}.` : 'Nenhum roteador vinculado a este cliente.'), { status: 404 });
    return doc;
  }
  const telaDo = (p, doc) => paraTela(doc, lerClientes(p.id), lerVinculos(p.id));

  // Situação do ACS e endereço base para montar os endereços dos provedores
  rota('GET', '/api/integracao/info', async (req, res) => {
    exigirIntegracao(req);
    enviar(res, 200, { versao: VERSAO, acs: estadoAcs, enderecoBase: enderecoBase(), onlineMin: CFG.onlineMin });
  });

  rota('GET', '/api/integracao/provedores', async (req, res) => {
    exigirIntegracao(req);
    const porChave = await contagens().catch(() => null);
    enviar(res, 200, banco.listar().map((p) => provedorPublico(p, porChave)));
  });
  rota('GET', `/api/integracao/provedores/${ID_PROVEDOR}`, async (req, res, m) => {
    exigirIntegracao(req);
    const p = banco.obter(m[1]);
    if (!p) return enviar(res, 404, { erro: 'Provedor não cadastrado no ACS.' });
    enviar(res, 200, provedorPublico(p, await contagens().catch(() => null)));
  });

  // Cria ou altera (mesmo pedido, pode repetir): { nome, ativo, enderecoAcs? }
  rota('PUT', `/api/integracao/provedores/${ID_PROVEDOR}`, async (req, res, m) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const existente = banco.obter(m[1]);
    let p;
    if (existente) {
      p = banco.alterar(m[1], { nome: d.nome, enderecoAcs: d.enderecoAcs || undefined, ativo: typeof d.ativo === 'boolean' ? d.ativo : undefined });
    } else {
      const base = enderecoBase();
      if (!d.enderecoAcs && !base) throw new Erro400('O ACS ainda não tem endereço base (painel > Conexão). Informe enderecoAcs.', 'enderecoAcs');
      p = banco.criar({ id: m[1], nome: d.nome, enderecoAcs: d.enderecoAcs || `${base}/${m[1]}`, ativo: d.ativo !== false });
    }
    guarda.registrar(existente ? 'provedor-alterado' : 'provedor-criado', { por: 'DMK Prisma', provedor: p.id, ativo: p.ativo });
    log(`DMK Prisma: provedor ${p.id} ${existente ? 'alterado' : 'criado'} (${p.ativo ? 'ativo' : 'desativado'}, ${p.enderecoAcs})`);
    enviar(res, existente ? 200 : 201, provedorPublico(p, null));
  });
  // Empresa excluída no Prisma: tira o provedor do ACS (os roteadores continuam no ACS, sem dono)
  rota('DELETE', `/api/integracao/provedores/${ID_PROVEDOR}`, async (req, res, m) => {
    exigirIntegracao(req);
    const ok = banco.remover(m[1]);
    if (ok) { gravarClientes(m[1], null); gravarVinculos(m[1], null); ctx.autenticadorProvedor?.desligar(m[1]); guarda.registrar('provedor-excluido', { por: 'DMK Prisma', provedor: m[1] }); }
    enviar(res, ok ? 200 : 404, ok ? { ok } : { erro: 'Provedor não cadastrado no ACS.' });
  });
  // Nomes dos clientes na lista do provedor: { clientes: { "login.pppoe": "NOME", ... } } (substitui a lista)
  rota('PUT', `/api/integracao/provedores/${ID_PROVEDOR}/clientes`, async (req, res, m) => {
    exigirIntegracao(req);
    if (!banco.obter(m[1])) return enviar(res, 404, { erro: 'Provedor não cadastrado no ACS.' });
    const d = await lerCorpo(req, 5 * 1024 * 1024);
    if (!d.clientes || typeof d.clientes !== 'object' || Array.isArray(d.clientes)) throw new Erro400('Envie clientes como { "login.pppoe": "NOME" }.', 'clientes');
    const mapa = {};
    for (const [login, nome] of Object.entries(d.clientes)) {
      const l = String(login).trim().slice(0, 128), n = String(nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
      if (l && n) mapa[l] = n;
    }
    gravarClientes(m[1], mapa);
    enviar(res, 200, { ok: true, clientes: Object.keys(mapa).length });
  });

  // Roteadores do provedor (para escolher na mão o roteador de um cliente): lista com o vínculo de cada um
  rota('GET', `/api/integracao/provedores/${ID_PROVEDOR}/roteadores`, async (req, res, m) => {
    exigirIntegracao(req);
    const p = provedorAtivoDe({ provedor: m[1] });
    const docs = await nbi.dispositivos({ _tags: chaveProvedor(p) }, PROJECAO);
    enviar(res, 200, await comPrincipais(docs.slice(0, 5000).map((d) => telaDo(p, d)), p.id));
  });
  // Vínculo na mão: { provedor, roteador (id), cliente, pppoe?, nome? }. Recusa roteador já ligado a outro
  // cliente ou com o login PPPoE de outro cliente (desvincule antes).
  rota('POST', '/api/integracao/vincular', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const p = provedorAtivoDe(d);
    const pppoe = String(d.pppoe || '').trim().slice(0, 128);
    const q = { pppoe, cliente: String(d.cliente || '').trim().slice(0, 80) || pppoe, nome: String(d.nome || '').trim().replace(/\s+/g, ' ').slice(0, 120) };
    if (!q.cliente) throw new Erro400('Informe o cliente.', 'cliente');
    const [doc] = await nbi.dispositivos({ _id: String(d.roteador || ''), _tags: chaveProvedor(p) }, PROJECAO);
    if (!doc) throw Object.assign(new Error('Roteador não encontrado neste provedor.'), { status: 404 });
    const outro = lerVinculos(p.id)[doc._id];
    if (outro && outro.cliente !== q.cliente) throw Object.assign(new Error('Este roteador já está vinculado a outro cliente. Desvincule antes.'), { status: 409 });
    const doRoteador = valor(doc, 'VirtualParameters.dmk_pppoe');
    if (doRoteador && doRoteador !== q.pppoe) throw Object.assign(new Error(`Este roteador está com o login PPPoE ${doRoteador}, de outro cliente.`), { status: 409 });
    fixar(p, doc._id, q, 'manual');
    enviar(res, 200, telaDo(p, doc));
  });
  // Desfaz o vínculo fixo do cliente: { provedor, cliente }
  rota('POST', '/api/integracao/desvincular', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const p = provedorAtivoDe(d);
    const cliente = String(d.cliente || d.pppoe || '').trim();
    if (!cliente) throw new Erro400('Informe o cliente.', 'cliente');
    const v = lerVinculos(p.id);
    const ids = Object.keys(v).filter((id) => v[id].cliente === cliente);
    for (const id of ids) delete v[id];
    if (ids.length) { gravarVinculos(p.id, v); guarda.registrar('roteador-desvinculado', { provedor: p.id, cliente, roteadores: ids }); log(`Provedor ${p.id}: vínculo do cliente ${cliente} desfeito`); }
    enviar(res, 200, { ok: true, desfeitos: ids.length });
  });

  // Roteador do assinante (central do assinante / robô): ?provedor=starnet&pppoe=joao.silva
  // (ou &mac=AA:BB:..&ip=100.64.1.2&cliente=contrato-12&nome=NOME: acha pelo PPPoE, MAC ou IP e fixa o vínculo)
  rota('GET', '/api/integracao/roteador', async (req, res, m, url) => {
    exigirIntegracao(req);
    const p = provedorAtivoDe({ provedor: url.searchParams.get('provedor') });
    const doc = await roteadorDoCliente(p, url.searchParams);
    enviar(res, 200, (await comPrincipais([telaDo(p, doc)], p.id))[0]);
  });
  // Inventário do roteador do cliente (somente leitura, sem credenciais nem dados de gerência):
  // ?provedor=starnet&pppoe=joao.silva (ou mac/ip/cliente, como em /roteador)
  rota('GET', '/api/integracao/inventario', async (req, res, m, url) => {
    exigirIntegracao(req);
    const p = provedorAtivoDe({ provedor: url.searchParams.get('provedor') });
    const doc = await roteadorDoCliente(p, url.searchParams);
    enviar(res, 200, await ctx.inventarioDo(doc._id));
  });
  // Pede ao roteador a leitura do inventário agora: { provedor, pppoe|mac|ip|cliente } -> { situacao, texto, inventario }
  rota('POST', '/api/integracao/inventario/atualizar', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const p = provedorAtivoDe(d);
    const doc = await roteadorDoCliente(p, d);
    enviar(res, 200, await ctx.atualizarInventarioDo(doc._id));
  });
  // Canal do Wi-Fi: { provedor, pppoe, faixa: "24" | "5", canal: "auto" | número }
  rota('POST', '/api/integracao/canal', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const p = provedorAtivoDe(d);
    const doc = await roteadorDoCliente(p, d);
    const atual = paraTela(doc)[String(d.faixa) === '5' ? 'canal5' : 'canal24'];
    const canal = validarCanal(d.faixa, d.canal, atual);
    guarda.registrar('integracao-canal', { provedor: p.id, roteador: doc._id, faixa: String(d.faixa), canal });
    enviar(res, 200, { situacao: await trocarCanal(doc._id, String(d.faixa), canal) });
  });
  // Aparelhos conectados (lê do roteador na hora): ?provedor=starnet&pppoe=joao.silva
  rota('GET', '/api/integracao/aparelhos', async (req, res, m, url) => {
    exigirIntegracao(req);
    const p = provedorAtivoDe({ provedor: url.searchParams.get('provedor') });
    const doc = await roteadorDoCliente(p, url.searchParams);
    enviar(res, 200, await lerAparelhos(doc._id));
  });
  rota('POST', '/api/integracao/reiniciar', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const p = provedorAtivoDe(d);
    const doc = await roteadorDoCliente(p, d);
    guarda.registrar('integracao-reiniciar', { provedor: p.id, roteador: doc._id });
    enviar(res, 200, { situacao: await reiniciar(doc._id) });
  });
  // Sincronizar agora (DMK Prisma): chama o roteador do provedor (connection request) e relê os dados.
  // Vale também para roteador sem cliente. Sem resposta: 'na-fila' e ele sincroniza no próximo aviso.
  rota('POST', `/api/integracao/provedores/${ID_PROVEDOR}/roteadores/([^/]+)/atualizar`, async (req, res, m) => {
    exigirIntegracao(req);
    const p = provedorAtivoDe({ provedor: m[1] });
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[2]));
    guarda.registrar('integracao-sincronizar', { provedor: p.id, roteador: id });
    const r = await lerAgora(id, p.id);
    enviar(res, 200, { situacao: r.situacao });
  });
  rota('POST', '/api/integracao/ticket', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    if (d.papel !== 'central' && d.papel !== 'provedor') throw new Erro400('papel deve ser central ou provedor.');
    if (d.papel === 'provedor' && !banco.obter(d.provedor)?.ativo) return enviar(res, 403, { erro: 'Módulo ACS desativado para este provedor.' });
    enviar(res, 200, { caminho: 'entrar?ticket=' + encodeURIComponent(sessoes.gerarTicket({ papel: d.papel, provedor: d.provedor, nome: d.nome })) });
  });
  // Central do assinante / robô de atendimento: troca o Wi-Fi do cliente do provedor pelo login PPPoE.
  // { provedor, pppoe, ssid, senha? }  (senha vazia: troca só o nome)
  rota('POST', '/api/integracao/wifi', async (req, res) => {
    exigirIntegracao(req);
    const d = await lerCorpo(req);
    const p = provedorAtivoDe(d);
    const doc = await roteadorDoCliente(p, d);
    const wifi = validarWifi(d.ssid, d.senha);
    guarda.registrar('integracao-wifi', { provedor: p.id, roteador: doc._id });
    enviar(res, 200, { situacao: await trocarWifi(doc._id, wifi, { dono: p.id, por: 'DMK Prisma', padrao: banco.padraoSsid(p.id) }) });
  });

  if (CFG.simulacao) {
    rota('POST', '/simulacao/entrar', async (req, res) => {
      const d = await lerCorpo(req);
      const papel = d.papel === 'provedor' ? 'provedor' : 'central';
      const ticket = sessoes.gerarTicket({ papel, provedor: papel === 'provedor' ? String(d.provedor || '') : undefined, nome: papel === 'central' ? 'DMK Prisma (simulação)' : 'Operador (simulação)' });
      enviar(res, 200, { caminho: 'entrar?ticket=' + encodeURIComponent(ticket) });
    });
    rota('GET', '/simulacao/provedores', async (req, res) => enviar(res, 200, banco.listar().map((p) => ({ id: p.id, nome: p.nome, ativo: p.ativo }))));
  }
};
