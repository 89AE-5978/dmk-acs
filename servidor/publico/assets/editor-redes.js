/* DMK ACS - editor das redes Wi-Fi do roteador (uma a uma, pelo caminho real) e redes principais.
 * Usado pelo módulo do provedor (ficha do roteador) e pela Central (clientes avulsos). */
'use strict';
(() => {
  const { el, ic, avisar, api, campo, erroNoCampo, botaoCarregando, carregandoHtml, vazioHtml, dataHora, haQuanto, confirmar } = window.DMK;
  const { DMKNomeSsid } = window;

  // Redes Wi-Fi uma a uma: todas as redes que o roteador informa, escolhidas pelo caminho real.
  // Nenhuma rede entra sozinha na seleção (nem por ter o mesmo nome de outra).
  function desenhar(corpo, o) {
    const { j, r, url } = o;
    corpo.innerHTML = '';   // tira o "carregando" de quem chamou
    const tratarErro = o.tratarErro || ((e) => avisar('Não deu certo', e.message, 'erro'));
    const sel = new Set();
    let dados = null, temporizador = null;
    const ESTADO_SELO = { criada: 'espera', aguardando: 'espera', enviada: 'espera', confirmada: 'ok', erro: 'desl' };
    j.aoFechar = () => clearTimeout(temporizador);

    j.rodape.innerHTML = '';
    const enviar = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Enviar</span></button>`);
    j.rodape.append(...(o.botoesRodape ? o.botoesRodape() : []), enviar);

    const topo = el(`<div class="redes-topo"><div><strong>Redes Wi-Fi do roteador</strong><small class="fraco" data-lido></small></div></div>`);
    const atualizar = el(`<button type="button" class="btn">${ic('atualizar')}<span>Atualizar lista</span></button>`);
    // Atalho para o prefixo/padrão dos nomes (o mesmo do botão "Padrão de nomes" do topo da lista)
    const padrao = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Padrão de nomes</span></button>`);
    padrao.addEventListener('click', () => o.abrirPadrao(() => { if (j.abaAtual === o.aba) j.irPara(o.aba); }));
    const botoesTopo = el('<div class="redes-topo-botoes"></div>');
    if (o.abrirPadrao) botoesTopo.append(padrao);
    botoesTopo.append(atualizar);
    topo.append(botoesTopo);
    const escolha = el('<label class="rotulo inteiro"><span>Rede a editar</span></label>');
    const seletorRede = DMK.seletor([], '', (v) => { sel.clear(); if (v) sel.add(v); desenharTabela(); prepararFormulario(); });
    escolha.append(seletorRede.el, el('<small class="ajuda">Para aplicar a mesma alteração em outras redes, marque cada uma na lista.</small>'));
    const tabela = el('<div class="tabela-redes" role="group" aria-label="Redes Wi-Fi"></div>');
    // Redes principais: as que o app do cliente, o DMK Prisma e este painel usam ao trocar "o Wi-Fi"
    const caixaPrincipais = el(`<div class="principais-caixa"><span class="principais-ico">${ic('wifi')}</span><div><strong>Redes principais</strong><small class="fraco" data-principais-txt></small></div><div class="principais-botoes"></div></div>`);
    const usarPrincipaisBtn = el(`<button type="button" class="btn">${ic('ok')}<span>Selecionar principais</span></button>`);
    const marcarPrincipaisBtn = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Marcar redes principais</span></button>`);
    caixaPrincipais.querySelector('.principais-botoes').append(usarPrincipaisBtn, marcarPrincipaisBtn);
    usarPrincipaisBtn.addEventListener('click', () => { sel.clear(); for (const c of caminhosPrincipais()) sel.add(c); seletorRede.definir(sel.size === 1 ? [...sel][0] : ''); prepararFormulario(); });
    marcarPrincipaisBtn.addEventListener('click', () => DMK.Principais.abrir({ url: `${url}/principais`, roteador: r, dados, paraModelo: !!o.paraModelo, urlRegras: o.urlRegras || '', aoSalvar: (x) => {
      aplicar(x);
      sel.clear(); for (const c of caminhosPrincipais()) sel.add(c);
      seletorRede.definir(sel.size === 1 ? [...sel][0] : '');
      prepararFormulario();
    } }));
    const form = el('<form class="form" autocomplete="off"></form>');
    const nome = campo({ rotulo: 'Nome do Wi-Fi (SSID)', nome: 'nome', max: 64, placeholder: 'em branco: manter o nome', ajuda: '' });
    const previa = nome.querySelector('small.ajuda');
    const senha = campo({ rotulo: 'Nova senha', nome: 'senha', tipo: 'password', max: 63, placeholder: 'em branco: manter a senha', ajuda: 'Em branco, a senha atual continua.' });
    const olho = el(`<button type="button" class="btn ico" title="Mostrar senha">${ic('olho')}</button>`);
    const inp = senha.querySelector('input');
    const linha = el('<div class="com-botao"></div>');
    inp.replaceWith(linha); linha.append(inp, olho);
    olho.addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; });
    let estadoEscolhido = '';
    const estado = el('<label class="rotulo"><span>Estado da rede</span></label>');
    const seletorEstado = DMK.seletor([{ valor: '', rotulo: 'Manter como está' }, { valor: 'ligar', rotulo: 'Habilitada' }, { valor: 'desligar', rotulo: 'Desabilitada' }], '', (v) => { estadoEscolhido = v; });
    estado.append(seletorEstado.el, el('<small class="ajuda">Selecionar uma rede não a habilita.</small>'));
    const faltas = el('<div class="aviso-caixa inteiro oculto"></div>');
    form.append(escolha, nome, senha, estado, faltas);
    form.addEventListener('submit', (e) => { e.preventDefault(); enviar.click(); });
    const historico = el('<div class="comandos-wifi"></div>');
    corpo.append(topo, caixaPrincipais, tabela, form, historico);
    corpo.insertBefore(el(carregandoHtml('Lendo as redes do roteador…')), tabela);

    const redeDe = (c) => dados.redes.find((x) => x.caminho === c);
    const escolhidas = () => dados.redes.filter((x) => sel.has(x.caminho));
    const faixaTxt = (x) => x.faixa || 'faixa não informada';
    let primeiraLeitura = true;
    const caminhosPrincipais = () => (dados && dados.principais ? [dados.principais.r24, dados.principais.r5].filter(Boolean) : []);
    // A seleção é exatamente a das redes principais: o envio usa a regra delas (5 GHz igual ou com sufixo)
    const usandoPrincipais = () => { const p = caminhosPrincipais(); return p.length > 0 && p.length === sel.size && p.every((c) => sel.has(c)); };
    function desenharPrincipais() {
      const p = dados.principais;
      const txt = caixaPrincipais.querySelector('[data-principais-txt]');
      const desc = (c) => { const x = redeDe(c); return x ? `${x.id} (${x.nome || 'sem nome'})` : 'rede que não aparece mais'; };
      caixaPrincipais.classList.toggle('definidas', !!p);
      marcarPrincipaisBtn.querySelector('span').textContent = p ? 'Alterar' : 'Marcar redes principais';
      usarPrincipaisBtn.classList.toggle('oculto', !p || usandoPrincipais());
      txt.textContent = p
        ? `${p.origem === 'modelo' ? `Regra de todos os ${p.modelo}: ` : o.paraModelo ? 'Só deste roteador: ' : ''}2,4 GHz: ${p.r24 ? desc(p.r24) : 'nenhuma'} · 5 GHz: ${p.r5 ? `${desc(p.r5)}, ${p.modo5 === 'separada' ? `nome + "${p.sufixo5}"` : 'mesmo nome'}` : 'não usar'}. ${o.quemMuda || 'O app do cliente e o DMK Prisma mudam'} só estas.`
        : `Nenhuma marcada: ${(o.quemMuda || 'O app do cliente e o DMK Prisma mudam').replace(/^O/, 'o')} a primeira rede com nome e as de mesmo nome. Marque as redes certas ${o.paraModelo ? '(para este roteador ou para todos do mesmo modelo)' : 'deste roteador'}.`;
    }

    function nomeFinal() {
      const t = nome.querySelector('input').value;
      return t === '' ? '' : DMKNomeSsid.montarNome(t, dados.padrao);
    }
    function atualizarPrevia() {
      const t = nome.querySelector('input').value;
      previa.classList.remove('oculto');
      if (t === '') { previa.textContent = sel.size === 1 ? 'Em branco: o nome atual continua.' : 'Em branco: cada rede mantém o nome dela.'; return; }
      if (usandoPrincipais()) {
        const ns = DMK.Principais.nomes(dados.principais, t, dados.padrao);
        const erro = ns.map((x) => DMKNomeSsid.erroDoNome(x.nome)).find(Boolean) || '';
        previa.textContent = `Nome final: ${ns.map((x) => `${x.faixa} "${x.nome}"`).join(' · ')}${erro ? ` · ${erro}` : ''}${dados.padrao.ativo ? ' · padronização do provedor ligada' : ''}`;
        previa.classList.toggle('erro-texto', !!erro);
        return;
      }
      const f = nomeFinal();
      const erro = DMKNomeSsid.erroDoNome(f);
      previa.textContent = `Nome final: "${f}" (${DMKNomeSsid.bytes(f)} de ${DMKNomeSsid.LIMITE_BYTES} bytes)${erro ? ` · ${erro}` : ''}${dados.padrao.ativo ? ' · padronização do provedor ligada' : ''}`;
      previa.classList.toggle('erro-texto', !!erro);
    }
    nome.querySelector('input').addEventListener('input', atualizarPrevia);

    function desenharTabela() {
      tabela.innerHTML = '';
      if (!dados.redes.length) {
        tabela.append(el(vazioHtml('Nenhuma rede lida ainda', 'Use "Atualizar lista". Se o roteador não atender agora, as redes chegam no próximo contato dele (até 5 minutos).')));
        return;
      }
      for (const x of dados.redes) {
        const pode = ['nome', 'senha', 'habilitada'].map((k) => [k, x.campos[k]]);
        const lin = el(`<label class="rede-linha"><input type="checkbox"><span class="rede-id mono"></span>
          <span class="rede-nome"><strong></strong><small class="fraco"></small></span>
          <span class="selo ${x.habilitada === false ? 'desl' : x.habilitada ? 'ok' : 'espera'}">${x.habilitada === false ? 'Desabilitada' : x.habilitada ? 'Habilitada' : 'Estado não informado'}</span>
          <span class="rede-campos"></span></label>`);
        const cb = lin.querySelector('input');
        cb.checked = sel.has(x.caminho);
        cb.setAttribute('aria-label', `Selecionar ${x.id} ${x.nome}`);
        cb.addEventListener('change', () => { if (cb.checked) sel.add(x.caminho); else sel.delete(x.caminho); seletorRede.definir(sel.size === 1 ? [...sel][0] : ''); prepararFormulario(); });
        lin.querySelector('.rede-id').textContent = x.id;
        lin.querySelector('.rede-id').title = x.caminho;
        lin.querySelector('strong').textContent = x.nome || '(sem nome)';
        lin.querySelector('small').textContent = faixaTxt(x);
        const pr = dados.principais;
        if (pr && (pr.r24 === x.caminho || pr.r5 === x.caminho)) {
          const t = el(`<span class="tag-principal">${ic('ok')}<span></span></span>`);
          t.querySelector('span').textContent = pr.r24 === x.caminho ? 'Principal 2,4 GHz' : 'Principal 5 GHz';
          lin.querySelector('.rede-nome').append(t);
        }
        lin.querySelector('.rede-campos').textContent = pode.filter(([, c]) => c && c.gravavel).length === 3 ? 'Nome, senha e estado editáveis'
          : pode.map(([k, c]) => `${{ nome: 'Nome', senha: 'Senha', habilitada: 'Estado' }[k]}: ${!c ? 'não informado' : c.gravavel ? 'editável' : 'somente leitura'}`).join(' · ');
        lin.classList.toggle('marcada', cb.checked);
        tabela.append(lin);
      }
    }

    // Avisa já na tela o que as redes selecionadas não deixam alterar (o servidor confere de novo).
    function prepararFormulario() {
      const xs = escolhidas();
      if (dados) {
        seletorRede.opcoes([{ valor: '', rotulo: usandoPrincipais() ? 'Redes principais' : sel.size > 1 ? `${sel.size} redes marcadas` : 'Escolha uma rede' }, ...dados.redes.map((r2) => ({ valor: r2.caminho, rotulo: `${r2.id} · ${r2.nome || '(sem nome)'} · ${faixaTxt(r2)}` }))]);
        seletorRede.definir(sel.size === 1 ? [...sel][0] : '');
      }
      enviar.querySelector('span').textContent = usandoPrincipais() ? 'Enviar para as principais' : xs.length > 1 ? `Enviar para ${xs.length} redes` : 'Enviar';
      if (dados) desenharPrincipais();
      enviar.disabled = !xs.length;
      nome.querySelector('input').placeholder = xs.length === 1 ? `em branco: manter "${xs[0].nome}"` : 'em branco: manter os nomes';
      const avisos = [];
      for (const x of xs) for (const [k, rot] of [['nome', 'nome'], ['senha', 'senha'], ['habilitada', 'estado']]) {
        const c = x.campos[k];
        if (!c) avisos.push(`${x.id}: não informa o campo de ${rot}`);
        else if (!c.gravavel) avisos.push(`${x.id}: ${rot} somente leitura`);
      }
      faltas.classList.toggle('oculto', !avisos.length);
      faltas.innerHTML = `${ic('alerta')}<span></span>`;
      faltas.querySelector('span').textContent = `Neste roteador: ${avisos.join('; ')}. Pedido que use esses campos é recusado sem enviar nada.`;
      desenharTabela();
      atualizarPrevia();
    }

    function desenharHistorico() {
      historico.innerHTML = '';
      if (!dados.comandos.length) return;
      historico.append(el('<h4 class="secao">Últimos comandos</h4>'));
      const ul = el('<ul class="lista-comandos"></ul>');
      for (const c of dados.comandos.slice(0, 8)) {
        const li = el(`<li><span class="selo ${ESTADO_SELO[c.estado] || 'espera'}"></span><div><strong></strong><small class="fraco"></small></div></li>`);
        li.querySelector('.selo').textContent = c.rotulo;
        li.querySelector('strong').textContent = `${c.redes.join(', ')}: ${c.campos.map((k) => ({ nome: 'nome', senha: 'senha', habilitada: 'estado' }[k])).join(', ')}${c.nomeFinal ? ` → "${c.nomeFinal}"` : ''}`;
        const espera = c.estado === 'aguardando' ? 'O roteador ainda não buscou o comando: ele recebe no próximo Inform periódico (até 5 minutos) ou quando atender ao chamado do ACS.' : c.estado === 'enviada' ? 'O roteador recebeu; a confirmação vem da próxima leitura dos dados dele.' : '';
        li.querySelector('small').textContent = [`${dataHora(c.criadoEm)}${c.por ? ` · ${c.por}` : ''}`, c.mensagem, espera].filter(Boolean).join(' · ');
        ul.append(li);
      }
      historico.append(ul);
    }

    function aplicar(x) {
      dados = x;
      corpo.querySelector('.carregando')?.remove();
      for (const c of [...sel]) if (!redeDe(c)) sel.delete(c);
      // Ao abrir: já vêm selecionadas as redes principais (sem precisar marcar uma a uma)
      if (primeiraLeitura) { primeiraLeitura = false; if (!sel.size) for (const c of caminhosPrincipais()) if (redeDe(c)) sel.add(c); }
      desenharPrincipais();
      topo.querySelector('[data-lido]').textContent = `${dados.modelo ? `${dados.modelo} · ` : ''}${dados.redes.length} ${dados.redes.length === 1 ? 'rede' : 'redes'} · dados de ${dados.lidoEm ? `${dataHora(dados.lidoEm)} (${haQuanto(dados.lidoEm)})` : 'ainda não lidos'}`;
      prepararFormulario();
      desenharHistorico();
      clearTimeout(temporizador);
      // Comando pendente: confere sozinho a cada 15 s enquanto a ficha estiver aberta
      if (dados.comandos.some((c) => !['confirmada', 'erro'].includes(c.estado))) temporizador = setTimeout(() => { if (tabela.isConnected) ler(); }, 15000);
    }
    async function ler() { try { aplicar(await api('GET', url)); } catch (e) { tratarErro(e); } }

    atualizar.addEventListener('click', async () => {
      botaoCarregando(atualizar, true);
      try {
        const x = await api('POST', `${url}/atualizar`);
        aplicar(x);
        avisar(...(x.situacao === 'aplicado' ? ['Lista atualizada', 'Redes lidas do roteador agora.'] : ['Na fila do roteador', 'As redes chegam no próximo contato (até 5 minutos).']));
      } catch (e) { tratarErro(e); } finally { botaoCarregando(atualizar, false); }
    });

    enviar.addEventListener('click', async () => {
      const xs = escolhidas();
      if (!xs.length) return avisar('Selecione uma rede', 'Escolha a rede a editar ou marque as redes na lista.', 'erro');
      const d = Object.fromEntries(new FormData(form));
      const principais = usandoPrincipais();
      const pedido = principais ? { principais: true } : { redes: xs.map((x) => x.caminho) };
      if (d.nome !== '') {
        const erro = principais ? DMK.Principais.nomes(dados.principais, d.nome, dados.padrao).map((x) => DMKNomeSsid.erroDoNome(x.nome)).find(Boolean) : DMKNomeSsid.erroDoNome(nomeFinal());
        if (erro) return erroNoCampo(form, 'nome', erro);
        pedido.nome = d.nome;
      }
      if (d.senha) {
        if (d.senha.length < 8) return erroNoCampo(form, 'senha', 'A senha precisa ter pelo menos 8 caracteres.');
        pedido.senha = d.senha;
      }
      if (estadoEscolhido) pedido.habilitada = estadoEscolhido === 'ligar';
      if (!('nome' in pedido) && !('senha' in pedido) && !('habilitada' in pedido)) return avisar('Nada para alterar', 'Preencha o nome, a senha ou o estado.', 'erro');
      if (!principais && xs.length > 1 && !(await confirmar({ titulo: `Aplicar em ${xs.length} redes?`, texto: `A mesma alteração vai para: ${xs.map((x) => `${x.id} (${x.nome || 'sem nome'})`).join(', ')}.`, botao: 'Aplicar', icone: 'wifi' }))) return;
      botaoCarregando(enviar, true);
      try {
        const x = await api('POST', url, pedido);
        form.reset(); seletorEstado.definir(''); estadoEscolhido = '';
        aplicar(x);
        const c = x.comando;
        avisar(c.rotulo, c.estado === 'aguardando' ? 'O roteador recebe no próximo contato (até 5 minutos).' : c.mensagem || 'Acompanhe abaixo.', c.estado === 'erro' ? 'erro' : undefined);
        if (o.aoEnviar) o.aoEnviar();
      } catch (e) {
        if (!(e.campo && e.campo !== 'redes' && erroNoCampo(form, e.campo, e.message))) tratarErro(e);
        ler();
      } finally { botaoCarregando(enviar, false); }
    });

    ler();
  }

  DMK.EditorRedes = { desenhar };
})();
