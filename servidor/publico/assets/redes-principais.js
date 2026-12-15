/* DMK ACS - redes principais do roteador (2,4 e 5 GHz): janela de marcação e nomes finais.
 * Usado pelo módulo do provedor e pela Central (clientes avulsos). */
'use strict';
(() => {
  const { el, ic, avisar, api, abrirJanela, campo, erroNoCampo, botaoCarregando } = window.DMK;
  const { DMKNomeSsid } = window;
  const tratarErro = (e) => avisar('Não deu certo', e.message, 'erro');

  /** Nomes que as redes principais recebem (o servidor monta igual): [{ faixa, nome }]. */
  function nomes(p, digitado, padrao) {
    const n24 = DMKNomeSsid.montarNome(String(digitado), padrao);
    const cfg = DMKNomeSsid.normalizarConfig(padrao);
    const n5 = p.modo5 === 'separada' ? n24 + (cfg.ativo && cfg.separador ? cfg.separador : ' ') + p.sufixo5 : n24;
    const r = [];
    if (p.r24) r.push({ faixa: '2,4 GHz', nome: n24 });
    if (p.r5) r.push({ faixa: '5 GHz', nome: p.r24 ? n5 : n24 });
    return r;
  }

  // Redes principais do roteador (2,4 e 5 GHz). Marcar não envia nada ao roteador.
  // paraModelo (Central, clientes avulsos): opção de gravar como regra de todos os roteadores do modelo.
  function abrir({ url, roteador: r, dados, aoSalvar, paraModelo = false, urlRegras = '' }) {
    const modelo = dados.modeloRoteador || r.modelo || '';
    const atual = dados.principais || { r24: '', r5: '', modo5: 'igual', sufixo5: '5G' };
    const est = { r24: atual.r24, r5: atual.r5, modo5: atual.modo5 || 'igual' };
    const j = abrirJanela({ icone: 'wifi', titulo: 'Redes principais do roteador', sub: `${r.modelo || 'Roteador'} · ${r.serial || r.id}`, tamanho: 'medio', rodape: ' ' });
    const form = el('<form class="form" autocomplete="off"></form>');
    const opcoes = (vazio) => [{ valor: '', rotulo: vazio }, ...dados.redes.map((x) => ({ valor: x.caminho, rotulo: `${x.id} · ${x.nome || '(sem nome)'} · ${x.faixa || 'faixa não informada'}${x.habilitada === false ? ' · desabilitada' : ''}` }))];
    const rot24 = el('<label class="rotulo inteiro"><span>Rede principal 2,4 GHz</span></label>');
    rot24.append(DMK.seletor(opcoes('Nenhuma'), est.r24, (v) => { est.r24 = v; previa(); }).el);
    const rot5 = el('<label class="rotulo inteiro"><span>Rede principal 5 GHz</span></label>');
    rot5.append(DMK.seletor(opcoes('Não usar 5 GHz'), est.r5, (v) => { est.r5 = v; previa(); }).el);
    const rotModo = el('<label class="rotulo"><span>Nome do 5 GHz</span></label>');
    rotModo.append(DMK.seletor([{ valor: 'igual', rotulo: 'Unificada: mesmo nome do 2,4 GHz' }, { valor: 'separada', rotulo: 'Separada: nome + sufixo' }], est.modo5, (v) => { est.modo5 = v; previa(); }).el);
    const sufixo = campo({ rotulo: 'Sufixo do 5 GHz', nome: 'sufixo5', valor: atual.sufixo5 || '5G', max: 10, placeholder: '5G' });
    const exemplo = campo({ rotulo: 'Teste com um nome', nome: 'exemplo', valor: 'MARIA', max: 32, inteiro: true });
    const saida = exemplo.querySelector('small.ajuda');
    // Rede principal desabilitada: o cliente trocaria o nome e a senha de um Wi-Fi que ninguém enxerga
    const desligadas = el(`<div class="aviso-caixa atencao inteiro oculto" role="status">${ic('alerta')}<div><span></span><label class="marcar"><input type="checkbox"><span>Habilitar agora neste roteador, ao salvar</span></label></div></div>`);
    const habilitar = desligadas.querySelector('input');
    const redesFora = () => [est.r24, est.r5].map((c) => c && dados.redes.find((x) => x.caminho === c)).filter((x) => x && x.habilitada === false);
    const podeHabilitar = () => redesFora().every((x) => x.campos.habilitada && x.campos.habilitada.gravavel);
    function avisarDesligadas() {
      const fora = redesFora();
      desligadas.classList.toggle('oculto', !fora.length);
      desligadas.querySelector('.marcar').classList.toggle('oculto', !podeHabilitar());
      desligadas.querySelector('span').textContent = `${fora.map((x) => `${x.id} (${x.nome || 'sem nome'})`).join(' e ')}: ${fora.length > 1 ? 'redes desabilitadas' : 'rede desabilitada'}. O cliente vai trocar o nome e a senha, mas não vai enxergar ${fora.length > 1 ? 'essas redes' : 'essa rede'}.`;
    }
    form.append(rot24, rot5, desligadas, rotModo, sufixo, exemplo);
    let todos = null;
    if (paraModelo && modelo) {
      todos = el('<label class="marcar inteiro destaque-modelo"><input type="checkbox"><span></span></label>');
      todos.querySelector('span').textContent = `Usar para TODOS os roteadores ${modelo} dos clientes avulsos`;
      todos.querySelector('input').checked = !dados.principais || dados.principais.origem === 'modelo';
      form.append(todos, el(`<small class="ajuda inteiro">Marcado: vira a regra do modelo (vale para os roteadores ${modelo} de hoje e os que chegarem). Desmarcado: só este roteador.</small>`));
    }
    form.append(el(`<div class="aviso-caixa inteiro">${ic('wifi')}<span>${paraModelo ? 'Quando o cliente trocar o Wi-Fi pelo app DMK Wi-Fi' : 'Quando o cliente ou o DMK Prisma trocar o Wi-Fi deste roteador'}, só estas redes mudam${paraModelo ? '' : ', com o seu padrão de nomes'}. A senha vai igual para as duas. Marcar não envia nada ao roteador.</span></div>`));
    const pedido = () => ({ r24: est.r24, r5: est.r5, modo5: est.modo5, sufixo5: form.sufixo5.value.trim() || '5G', ...(todos ? { paraModelo: todos.querySelector('input').checked } : {}) });
    function previa() {
      avisarDesligadas();
      sufixo.classList.toggle('oculto', !(est.r5 && est.r24 && est.modo5 === 'separada'));
      rotModo.classList.toggle('oculto', !(est.r5 && est.r24));
      saida.classList.remove('oculto');
      const p = pedido();
      if (!p.r24 && !p.r5) { saida.textContent = 'Escolha pelo menos uma rede.'; return; }
      const ns = nomes(p, form.exemplo.value, dados.padrao);
      const erro = ns.map((x) => DMKNomeSsid.erroDoNome(x.nome)).find(Boolean) || '';
      saida.textContent = `Fica: ${ns.map((x) => `${x.faixa} "${x.nome}"`).join(' · ')}${erro ? ` · ${erro}` : ''}`;
    }
    form.addEventListener('input', previa);
    form.addEventListener('submit', (e) => e.preventDefault());
    j.corpo.append(form);
    previa();
    j.rodape.innerHTML = '';
    if (dados.principais) {
      const daRegra = dados.principais.origem === 'modelo';
      const remover = el(`<button type="button" class="btn perigo">${ic('lixo')}<span>${daRegra ? `Remover regra do ${modelo}` : 'Remover marcação'}</span></button>`);
      remover.addEventListener('click', async () => {
        if (daRegra && !(await DMK.confirmar({ titulo: `Remover a regra do ${modelo}?`, texto: `Todos os roteadores ${modelo} dos clientes avulsos sem marcação própria voltam a trocar a primeira rede com nome. Nada é enviado aos roteadores.`, botao: 'Remover regra', perigo: true, icone: 'lixo' }))) return;
        botaoCarregando(remover, true);
        try {
          if (daRegra) await api('DELETE', `${urlRegras}/${encodeURIComponent(modelo)}`);
          const x = daRegra ? await api('GET', url.replace(/\/principais$/, '')) : await api('DELETE', url);
          avisar(daRegra ? 'Regra removida' : 'Marcação removida', 'A troca de Wi-Fi volta à regra padrão. Nada foi enviado ao roteador.'); j.fechar(); aoSalvar(x);
        } catch (e) { botaoCarregando(remover, false); tratarErro(e); }
      });
      j.rodape.append(remover);
    }
    const cancelar = el('<button type="button" class="btn">Cancelar</button>');
    cancelar.addEventListener('click', () => j.fechar());
    const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar</span></button>`);
    salvar.addEventListener('click', async () => {
      botaoCarregando(salvar, true);
      try {
        const p = pedido();
        const ligar = habilitar.checked && podeHabilitar() ? redesFora().map((x) => x.caminho) : [];
        let x = await api('PUT', url, p);
        if (ligar.length) {
          // A marcação já foi salva: se o roteador recusar, avisa e mantém a marcação
          try { x = await api('POST', url.replace(/\/principais$/, ''), { redes: ligar, habilitada: true }); } catch (e) { j.fechar(); aoSalvar(x); return avisar('Marcação salva, mas a rede não foi habilitada', e.message, 'erro'); }
          avisar('Redes principais salvas', x.comando.estado === 'aguardando' ? 'O pedido para habilitar chega ao roteador no próximo contato (até 5 minutos).' : 'Pedido para habilitar enviado. Acompanhe em "Últimos comandos".');
          j.fechar(); return aoSalvar(x);
        }
        avisar(p.paraModelo ? `Regra do ${modelo} salva` : 'Redes principais salvas', p.paraModelo ? `Vale para todos os roteadores ${modelo} dos clientes avulsos. Nada foi enviado aos roteadores.` : 'Nada foi enviado ao roteador. As próximas trocas de Wi-Fi vão só para estas redes.'); j.fechar(); aoSalvar(x);
      }
      catch (e) { botaoCarregando(salvar, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    j.rodape.append(cancelar, salvar);
  }


  DMK.Principais = { nomes, abrir };
})();
