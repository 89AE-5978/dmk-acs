'use strict';
/**
 * Módulo do provedor (/provedor/), aberto pelo DMK Prisma com ticket.
 * O provedor só vê e só comanda roteadores com a marca do endereço DELE; com o módulo
 * desativado pela Central, tudo é recusado na hora.
 */
module.exports = function rotasProvedor(ctx) {
  const { rota, enviar, lerCorpo, exigirSessao, banco, guarda, log, CFG, VERSAO, roteadoresDaChave, roteadorDaChave, validarWifi, trocarWifi, reiniciar, lerAgora, chaveProvedor, lerClientes, lerVinculos, validarCanal, trocarCanal, lerAparelhos, canalAtual, redesWifi } = ctx;

  function provedorAtivo(req) {
    const s = exigirSessao(req, 'provedor');
    const p = banco.obter(s.provedor);
    if (!p) throw Object.assign(new Error('Provedor não cadastrado no DMK ACS.'), { status: 403, desativado: true });
    if (!p.ativo) throw Object.assign(new Error('O módulo ACS está desativado para este provedor. Fale com a DMK.'), { status: 403, desativado: true });
    return { s, p };
  }
  ctx.provedorAtivo = provedorAtivo;   // também para a configuração dos roteadores (rotas/config.js)

  rota('GET', '/api/provedor/info', async (req, res) => {
    const { s, p } = provedorAtivo(req);
    enviar(res, 200, {
      id: p.id, nome: p.nome, usuario: s.nome, versao: VERSAO, onlineMin: CFG.onlineMin,
      enderecoAcs: p.enderecoAcs,
      mikrotik: `/tr069-client set enabled=yes acs-url=${p.enderecoAcs} periodic-inform-enabled=yes periodic-inform-interval=5m`,
    });
  });
  rota('GET', '/api/provedor/roteadores', async (req, res) => {
    const { p } = provedorAtivo(req);
    enviar(res, 200, await roteadoresDaChave(chaveProvedor(p), lerClientes(p.id), lerVinculos(p.id), p.id));
  });
  rota('POST', '/api/provedor/roteadores/([^/]+)/wifi', async (req, res, m) => {
    const { s, p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    const corpo = await lerCorpo(req);
    const dados = validarWifi(corpo.ssid, corpo.senha);
    log(`Provedor ${p.id} (${s.nome}): Wi-Fi do roteador ${id} -> "${dados.ssid}"${dados.senha ? ' + senha nova' : ''}`);
    guarda.registrar('wifi-alterado', { por: s.nome, provedor: p.id, roteador: id });
    enviar(res, 200, { situacao: await trocarWifi(id, dados, { dono: p.id, por: s.nome, padrao: banco.padraoSsid(p.id) }) });
  });
  rota('POST', '/api/provedor/roteadores/([^/]+)/reiniciar', async (req, res, m) => {
    const { s, p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    guarda.registrar('roteador-reiniciado', { por: s.nome, provedor: p.id, roteador: id });
    enviar(res, 200, { situacao: await reiniciar(id) });
  });
  // Canal do Wi-Fi: { faixa: "24" | "5", canal: "auto" | número }
  rota('POST', '/api/provedor/roteadores/([^/]+)/canal', async (req, res, m) => {
    const { s, p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    const d = await lerCorpo(req);
    const canal = validarCanal(d.faixa, d.canal, await canalAtual(id, String(d.faixa)));
    log(`Provedor ${p.id} (${s.nome}): canal ${d.faixa === '5' ? '5' : '2,4'} GHz do roteador ${id} -> ${canal}`);
    guarda.registrar('canal-alterado', { por: s.nome, provedor: p.id, roteador: id, faixa: String(d.faixa), canal });
    enviar(res, 200, { situacao: await trocarCanal(id, String(d.faixa), canal) });
  });
  rota('POST', '/api/provedor/roteadores/([^/]+)/aparelhos', async (req, res, m) => {
    const { p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    enviar(res, 200, await lerAparelhos(id));
  });
  // ---------------------------------------------------------- redes Wi-Fi uma a uma (pelo caminho real)
  // Lista todas as redes do roteador, os comandos recentes e a padronização de nomes do provedor.
  async function telaDasRedes(p, id) {
    return { ...(await redesWifi.lerRedes(id)), comandos: await redesWifi.comandos(p.id, id), padrao: banco.padraoSsid(p.id), principais: redesWifi.principais(p.id, id) };
  }
  rota('GET', '/api/provedor/roteadores/([^/]+)/redes', async (req, res, m) => {
    const { p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    enviar(res, 200, await telaDasRedes(p, id));
  });
  // Pede ao roteador a leitura de todas as redes agora (na fila se ele não atender).
  rota('POST', '/api/provedor/roteadores/([^/]+)/redes/atualizar', async (req, res, m) => {
    const { p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    const situacao = await redesWifi.atualizar(id);
    enviar(res, 200, { situacao, ...(await telaDasRedes(p, id)) });
  });
  // { redes: [caminho...], nome?, senha?, habilitada? }: só os campos enviados, só nas redes escolhidas.
  rota('POST', '/api/provedor/roteadores/([^/]+)/redes', async (req, res, m) => {
    const { s, p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    const corpo = await lerCorpo(req);
    const comando = await redesWifi.alterar({ dono: p.id, por: s.nome, id, pedido: corpo, padraoNome: banco.padraoSsid(p.id) });
    // Sem senha e sem o nome digitado no log: só o que foi pedido e onde
    log(`Provedor ${p.id} (${s.nome}): Wi-Fi do roteador ${id}, redes ${comando.redes.join(', ')}: ${comando.campos.join(', ')} (${comando.estado})`);
    guarda.registrar('wifi-redes-alteradas', { por: s.nome, provedor: p.id, roteador: id, redes: comando.redes, campos: comando.campos });
    enviar(res, 200, { comando, ...(await telaDasRedes(p, id)) });
  });
  // Redes principais do roteador: { r24, r5, modo5: "igual" | "separada", sufixo5 }. Não envia nada ao roteador.
  rota('PUT', '/api/provedor/roteadores/([^/]+)/redes/principais', async (req, res, m) => {
    const { s, p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    const marc = await redesWifi.gravarPrincipais({ dono: p.id, por: s.nome, id, dados: await lerCorpo(req) });
    log(`Provedor ${p.id} (${s.nome}): redes principais do roteador ${id}: 2,4 ${marc.r24 || '-'} / 5 ${marc.r5 || '-'} (${marc.modo5})`);
    guarda.registrar('wifi-principais', { por: s.nome, provedor: p.id, roteador: id, r24: marc.r24, r5: marc.r5, modo5: marc.modo5 });
    enviar(res, 200, await telaDasRedes(p, id));
  });
  rota('DELETE', '/api/provedor/roteadores/([^/]+)/redes/principais', async (req, res, m) => {
    const { s, p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    redesWifi.removerPrincipais(p.id, id);
    guarda.registrar('wifi-principais-removidas', { por: s.nome, provedor: p.id, roteador: id });
    enviar(res, 200, await telaDasRedes(p, id));
  });
  // Padronização opcional dos nomes (por provedor). Gravar a preferência não renomeia rede nenhuma.
  rota('GET', '/api/provedor/padrao-ssid', async (req, res) => {
    const { p } = provedorAtivo(req);
    enviar(res, 200, banco.padraoSsid(p.id));
  });
  rota('PUT', '/api/provedor/padrao-ssid', async (req, res) => {
    const { s, p } = provedorAtivo(req);
    const c = banco.gravarPadraoSsid(p.id, await lerCorpo(req));
    guarda.registrar('padrao-ssid-alterado', { por: s.nome, provedor: p.id, ativo: c.ativo });
    enviar(res, 200, c);
  });
  rota('POST', '/api/provedor/roteadores/([^/]+)/atualizar', async (req, res, m) => {
    const { p } = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    enviar(res, 200, await lerAgora(id, p.id));
  });
};
