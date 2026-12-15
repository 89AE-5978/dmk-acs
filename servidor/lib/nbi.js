'use strict';
/**
 * Cliente da API NBI do GenieACS (só na própria máquina: 127.0.0.1:7557).
 * Nada daqui fica exposto na internet: o painel é a única porta de entrada.
 */
const http = require('node:http');

// Códigos de falha TR-069 mais comuns, em português
const FALHAS = {
  9000: 'este modelo não aceita esse comando',
  9001: 'pedido negado pelo roteador',
  9002: 'erro interno do roteador',
  9003: 'o roteador não aceitou o pedido do ACS (Invalid arguments)',
  9004: 'o roteador está sem recursos para atender agora',
  9005: 'este modelo não tem esse campo (precisa de perfil para o modelo)',
  9006: 'tipo de valor recusado pelo roteador',
  9007: 'valor recusado pelo roteador',
  9008: 'campo somente leitura neste modelo',
};
// Falhas do próprio GenieACS (não é o roteador que recusou)
const FALHAS_ACS = {
  'timed out': 'o servidor demorou para processar. Tente de novo em instantes',
  too_many_commits: 'o ACS não conseguiu concluir a leitura/gravação (repetiu demais)',
  too_many_rpcs: 'o ACS não conseguiu concluir (pedidos demais na mesma conexão)',
  timeout: 'o roteador parou de responder no meio do comando',
};
// Nome do campo para o operador (fim do caminho TR-069 -> português)
const NOMES_CAMPOS = [
  [/(KeyPassphrase|PreSharedKey)$/, 'senha do Wi-Fi'], [/\.SSID$/, 'nome do Wi-Fi'],
  [/AutoChannelEnable$/, 'canal automático'], [/\.Channel$/, 'canal do Wi-Fi'],
];
/** Campos citados na falha do SetParameterValues (o roteador diz qual campo recusou e por quê). */
function camposDaFalha(f) {
  const lista = (f.detail && (f.detail.setParameterValuesFault || f.detail.SetParameterValuesFault)) || [];
  return (Array.isArray(lista) ? lista : [lista]).filter((x) => x && (x.parameterName || x.ParameterName)).map((x) => {
    const caminho = String(x.parameterName || x.ParameterName);
    const n = Number(x.faultCode || x.FaultCode);
    const nome = (NOMES_CAMPOS.find(([re]) => re.test(caminho)) || [null, caminho])[1];
    return { nome, senha: nome === 'senha do Wi-Fi', motivo: FALHAS[n] || x.faultString || x.FaultString || String(n) };
  });
}
function explicarFalha(f) {
  const codigo = String(f.code || '');
  const n = Number(codigo.replace(/^cwmp\./, ''));
  const campos = camposDaFalha(f);
  // Com o campo recusado, ele é a explicação (o 9003 do envelope só diz "argumentos inválidos")
  if (campos.length) {
    const dica = campos.some((c) => c.senha) ? ' Tente uma senha mais forte (letras maiúsculas, minúsculas e números).' : '';
    return `${campos.map((c) => `${c.nome}: ${c.motivo}`).join('; ')} (código ${n || codigo}).${dica}`;
  }
  return FALHAS[n] ? `${FALHAS[n]} (código ${n}).` : `${f.message || f.code}.`;
}
/** Falha do roteador (cwmp.*) ou do ACS (script, commits...): a frase para o operador muda. */
function fraseDaFalha(f) {
  const codigo = String(f.code || '');
  if (/^cwmp\./.test(codigo)) return `O roteador recusou o comando: ${explicarFalha(f)}`;
  // O texto técnico (em inglês) vai só para o log do painel, nunca para a tela
  const chave = Object.keys(FALHAS_ACS).find((k) => codigo.includes(k) || String(f.message || '').includes(k));
  return `O ACS não conseguiu concluir o comando: ${chave ? FALHAS_ACS[chave] : 'erro interno do servidor. Tente de novo; se continuar, avise a DMK'}.`;
}

function criarNbi(base) {
  const alvo = new URL(base);

  function pedir(metodo, caminho, corpo, { timeoutMs = 20000 } = {}) {
    return new Promise((resolve, reject) => {
      const dados = corpo == null ? null : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
      const req = http.request({
        hostname: alvo.hostname, port: alvo.port || 80, method: metodo, path: caminho,
        headers: dados ? { 'Content-Type': 'application/json', 'Content-Length': dados.length } : {},
      }, (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => {
          const texto = Buffer.concat(partes).toString('utf8');
          let json = null;
          try { json = texto ? JSON.parse(texto) : null; } catch { /* resposta em texto */ }
          resolve({ status: res.statusCode, json, texto });
        });
      });
      req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error('O ACS não respondeu a tempo.'), { status: 504 })));
      req.on('error', (e) => reject(e.status ? e : Object.assign(new Error(`ACS indisponível (${e.code || e.message}).`), { status: 502 })));
      if (dados) req.write(dados);
      req.end();
    });
  }

  async function exigirOk(resposta, oque) {
    if (resposta.status >= 200 && resposta.status < 300) return resposta;
    throw Object.assign(new Error(`${oque}: o ACS respondeu ${resposta.status}${resposta.texto ? ' - ' + resposta.texto.slice(0, 200) : ''}`), { status: 502 });
  }

  return {
    pedir,

    /** Lista dispositivos. query é um objeto (filtro do GenieACS); projecao, lista de campos. */
    async dispositivos(query, projecao) {
      const qs = new URLSearchParams({ query: JSON.stringify(query || {}) });
      if (projecao && projecao.length) qs.set('projection', projecao.join(','));
      const r = await exigirOk(await pedir('GET', `/devices/?${qs}`), 'Listar roteadores');
      return Array.isArray(r.json) ? r.json : [];
    },

    /**
     * Cria uma tarefa e pede para o roteador se conectar na hora.
     * Volta 'aplicado' (o roteador atendeu e fez) ou 'na-fila' (roteador não atendeu agora,
     * ex.: atrás de CGNAT; a tarefa roda sozinha no próximo contato dele, em até 5 min).
     */
    async tarefa(idDispositivo, tarefa) {
      return (await this.tarefaDetalhada(idDispositivo, tarefa)).situacao;
    },

    /**
     * Como tarefa(), mas devolve também o id da tarefa no GenieACS: { situacao, tarefa }.
     * HTTP 200 = o roteador atendeu e executou; 202 = tarefa AGENDADA (fica na fila até o roteador
     * buscar), não alteração concluída.
     */
    async tarefaDetalhada(idDispositivo, tarefa) {
      const caminho = `/devices/${encodeURIComponent(idDispositivo)}/tasks?connection_request&timeout=8000`;
      const r = await pedir('POST', caminho, tarefa, { timeoutMs: 30000 });
      const id = (r.json && r.json._id) || '';
      if (r.status === 200) return { situacao: 'aplicado', tarefa: id };
      if (r.status !== 202) { await exigirOk(r, 'Enviar comando ao roteador'); return { situacao: 'na-fila', tarefa: id }; }

      // 202 = não terminou. Pode ser roteador que não atendeu (fica na fila) OU roteador que
      // atendeu e RECUSOU o comando (falha gravada no canal da tarefa). No segundo caso o painel
      // avisa a recusa e limpa tarefa + falha, para o comando não ficar pendurado no ACS.
      const idTarefa = r.json && r.json._id;
      if (idTarefa) {
        const q = encodeURIComponent(JSON.stringify({ _id: `${idDispositivo}:task_${idTarefa}` }));
        const f = await pedir('GET', `/faults/?query=${q}`);
        const falha = Array.isArray(f.json) && f.json[0];
        if (falha) {
          await pedir('DELETE', `/tasks/${encodeURIComponent(idTarefa)}`);
          await pedir('DELETE', `/faults/${encodeURIComponent(falha._id)}`);
          throw Object.assign(new Error(fraseDaFalha(falha)), { status: 422, detalhe: `${idDispositivo}: ${falha.code || ''} ${falha.message || ''}`.trim() });
        }
      }
      return { situacao: 'na-fila', tarefa: id };
    },

    /** A tarefa ainda está na fila do GenieACS (o roteador não buscou ou não concluiu)? */
    async tarefaPendente(idTarefa) {
      const q = encodeURIComponent(JSON.stringify({ _id: idTarefa }));
      const r = await exigirOk(await pedir('GET', `/tasks/?query=${q}&projection=_id`), 'Consultar tarefa');
      return Array.isArray(r.json) && r.json.length > 0;
    },
    /** Falha gravada para a tarefa (roteador recusou): { _id, frase } ou null. */
    async falhaDaTarefa(idDispositivo, idTarefa) {
      const q = encodeURIComponent(JSON.stringify({ _id: `${idDispositivo}:task_${idTarefa}` }));
      const f = await pedir('GET', `/faults/?query=${q}`);
      const falha = Array.isArray(f.json) && f.json[0];
      return falha ? { _id: falha._id, frase: fraseDaFalha(falha) } : null;
    },
    /** Tira da fila a tarefa recusada e a falha dela (o comando não fica pendurado no ACS). */
    async descartarTarefa(idTarefa, idFalha) {
      await pedir('DELETE', `/tasks/${encodeURIComponent(idTarefa)}`);
      if (idFalha) await pedir('DELETE', `/faults/${encodeURIComponent(idFalha)}`);
    },

    /** Existe um registro com esse _id na coleção (provisions, presets...)? */
    async existe(colecao, id) {
      const q = encodeURIComponent(JSON.stringify({ _id: id }));
      const r = await exigirOk(await pedir('GET', `/${colecao}/?query=${q}`), `Consultar ${colecao}`);
      return Array.isArray(r.json) && r.json.length > 0;
    },

    /** Texto atual de uma provision ('' se não existe). */
    async lerProvision(nome) {
      const q = encodeURIComponent(JSON.stringify({ _id: nome }));
      const r = await exigirOk(await pedir('GET', `/provisions/?query=${q}`), `Consultar provision ${nome}`);
      return Array.isArray(r.json) && r.json[0] ? String(r.json[0].script || '') : '';
    },
    /**
     * Apaga as falhas guardadas nesses canais (ex.: "dmk"). Com falha guardada o GenieACS pula o
     * canal por 5 min, 10 min, 20 min... Depois de gravar scripts novos, a próxima conexão de cada
     * roteador já roda a versão nova. Volta quantas apagou.
     */
    async limparFalhas(canais) {
      const q = encodeURIComponent(JSON.stringify({ channel: { $in: canais } }));
      const r = await exigirOk(await pedir('GET', `/faults/?query=${q}&projection=_id`), 'Consultar falhas');
      const lista = Array.isArray(r.json) ? r.json : [];
      for (const f of lista) await pedir('DELETE', `/faults/${encodeURIComponent(f._id)}`);
      return lista.length;
    },
    async gravarProvision(nome, script) {
      await exigirOk(await pedir('PUT', `/provisions/${encodeURIComponent(nome)}`, script), `Gravar provision ${nome}`);
    },
    async gravarVirtual(nome, script) {
      await exigirOk(await pedir('PUT', `/virtual_parameters/${encodeURIComponent(nome)}`, script), `Gravar parâmetro ${nome}`);
    },
    async gravarPreset(nome, preset) {
      await exigirOk(await pedir('PUT', `/presets/${encodeURIComponent(nome)}`, preset), `Gravar preset ${nome}`);
    },
    async removerPreset(nome) { await pedir('DELETE', `/presets/${encodeURIComponent(nome)}`); },
    async removerProvision(nome) { await pedir('DELETE', `/provisions/${encodeURIComponent(nome)}`); },
    async removerVirtual(nome) { await pedir('DELETE', `/virtual_parameters/${encodeURIComponent(nome)}`); },
  };
}

module.exports = { criarNbi, explicarFalha, fraseDaFalha };
