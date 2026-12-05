'use strict';
/**
 * Inventário do roteador (somente leitura): equipamento, WANs, LAN, Wi-Fi, estado e coleta.
 *   Provedor ... /api/provedor/roteadores/:id/inventario          (só roteadores dele)
 *   Central .... /api/central/roteadores/:id/inventario           (qualquer roteador + dados de gerência)
 *   Prisma ..... /api/integracao/inventario (em rotas/integracao.js: acha o roteador do cliente)
 *
 * "Atualizar" pede ao roteador a leitura do que ele já informou (sem credenciais). Roteador que não
 * atende na hora: o pedido fica na fila e a tela mostra "aguardando o próximo contato".
 */
const fs = require('node:fs');
const path = require('node:path');
const { montarInventario, caminhosParaAtualizar } = require('../lib/inventario');
const { PROJECAO_INVENTARIO } = require('../lib/inventario-genieacs');

module.exports = function rotasInventario(ctx) {
  const { rota, enviar, exigirSessao, banco, nbi, CFG, log, chaveProvedor, roteadorDaChave } = ctx;

  // Pedidos de atualização em andamento: { [idRoteador]: { tarefa, desde } } (sem dado nenhum do roteador)
  const arquivo = path.join(CFG.dados, 'inventario-pendente.json');
  const lerPend = () => { try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {}; } catch { return {}; } };
  function gravarPend(p) {
    fs.writeFileSync(arquivo + '.tmp', JSON.stringify(p), { mode: 0o600 });
    fs.renameSync(arquivo + '.tmp', arquivo);
  }

  async function documento(id) {
    const [doc] = await nbi.dispositivos({ _id: id }, PROJECAO_INVENTARIO);
    if (!doc) throw Object.assign(new Error('Roteador não encontrado.'), { status: 404 });
    return doc;
  }
  /** Situação do último pedido de atualização (na fila? recusado?). Some quando o roteador já leu. */
  async function pendenteDe(id) {
    const p = lerPend();
    const x = p[id];
    if (!x) return null;
    let naFila = false;
    try { naFila = x.tarefa ? await nbi.tarefaPendente(x.tarefa) : false; } catch { return { desde: x.desde, texto: 'Atualização pedida; não consegui consultar a fila do ACS agora.' }; }
    if (naFila) {
      const falha = await nbi.falhaDaTarefa(id, x.tarefa).catch(() => null);
      if (falha) {
        await nbi.descartarTarefa(x.tarefa, falha._id).catch(() => {});
        delete p[id]; gravarPend(p);
        return { desde: x.desde, erro: falha.frase, texto: `A leitura pedida falhou: ${falha.frase}` };
      }
      return { desde: x.desde, texto: 'Atualização pedida: aguardando o próximo contato do roteador (Inform periódico).' };
    }
    delete p[id]; gravarPend(p);
    return null;
  }

  async function inventario(id, perfil) {
    const doc = await documento(id);
    return montarInventario(doc, { perfil, onlineMin: CFG.onlineMin, pendente: await pendenteDe(id) });
  }

  /** Pede a leitura agora. Sem nada coletado ainda: um pedido mínimo, que abre a sessão e roda a coleta automática. */
  async function atualizar(id, perfil) {
    const doc = await documento(id);
    let nomes = caminhosParaAtualizar(doc);
    if (!nomes.length) nomes = [doc.Device ? 'Device.DeviceInfo.SoftwareVersion' : 'InternetGatewayDevice.DeviceInfo.SoftwareVersion'];
    const r = await nbi.tarefaDetalhada(id, { name: 'getParameterValues', parameterNames: nomes });
    if (r.situacao !== 'aplicado' && r.tarefa) { const p = lerPend(); p[id] = { tarefa: r.tarefa, desde: new Date().toISOString() }; gravarPend(p); }
    log(`Inventário: leitura pedida ao roteador ${id} (${nomes.length} parâmetros, ${r.situacao})`);
    return {
      situacao: r.situacao,
      texto: r.situacao === 'aplicado' ? 'Dados lidos do roteador agora.' : 'O roteador não atendeu agora: a leitura fica na fila e acontece no próximo contato dele (até 5 min).',
      inventario: await inventario(id, perfil),
    };
  }

  // ---------------------------------------------------------------- provedor
  function provedorAtivo(req) {
    const s = exigirSessao(req, 'provedor');
    const p = banco.obter(s.provedor);
    if (!p) throw Object.assign(new Error('Provedor não cadastrado no DMK ACS.'), { status: 403, desativado: true });
    if (!p.ativo) throw Object.assign(new Error('O módulo ACS está desativado para este provedor. Fale com a DMK.'), { status: 403, desativado: true });
    return p;
  }
  rota('GET', '/api/provedor/roteadores/([^/]+)/inventario', async (req, res, m) => {
    const p = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    enviar(res, 200, await inventario(id, 'provedor'));
  });
  rota('POST', '/api/provedor/roteadores/([^/]+)/inventario/atualizar', async (req, res, m) => {
    const p = provedorAtivo(req);
    const id = await roteadorDaChave(chaveProvedor(p), decodeURIComponent(m[1]));
    enviar(res, 200, await atualizar(id, 'provedor'));
  });

  // ---------------------------------------------------------------- Central (administrador DMK)
  rota('GET', '/api/central/roteadores/([^/]+)/inventario', async (req, res, m) => {
    exigirSessao(req, 'central');
    enviar(res, 200, await inventario(decodeURIComponent(m[1]), 'central'));
  });
  rota('POST', '/api/central/roteadores/([^/]+)/inventario/atualizar', async (req, res, m) => {
    exigirSessao(req, 'central');
    enviar(res, 200, await atualizar(decodeURIComponent(m[1]), 'central'));
  });

  // Para a integração (rotas/integracao.js): mesmas funções, perfil "integracao"
  ctx.inventarioDo = (id) => inventario(id, 'integracao');
  ctx.atualizarInventarioDo = (id) => atualizar(id, 'integracao');
};
