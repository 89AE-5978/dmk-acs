/* DMK ACS - editor das redes Wi-Fi do roteador (uma a uma, pelo caminho real) e redes principais.
 * Usado pelo módulo do provedor (ficha do roteador) e pela Central (clientes avulsos).
 * PC: as redes à esquerda e a edição sempre visível à direita. Celular: a lista; tocar na rede abre a edição. */
'use strict';
(() => {
  const { el, ic, avisar, api, campo, erroNoCampo, botaoCarregando, carregandoHtml, vazioHtml, falhaNaTela, fimDeSessao, dataHora, haQuanto, confirmar } = window.DMK;
  const { DMKNomeSsid } = window;

  // Redes Wi-Fi uma a uma: todas as redes que o roteador informa, escolhidas pelo caminho real.
  // Nenhuma rede entra sozinha na seleção (nem por ter o mesmo nome de outra).
  function desenhar(corpo, o) {
    const { j, r, url } = o;
    corpo.innerHTML = '';   // tira o "carregando" de quem chamou
    corpo.classList.add('redes-aba');   // altura da janela: cada coluna rola por dentro
    const tratarErro = o.tratarErro || ((e) => avisar('Não deu certo', e.message, 'erro'));
    const sel = new Set();
    let dados = null, temporizador = null;
    const ESTADO_SELO = { criada: 'espera', aguardando: 'espera', enviada: 'espera', confirmada: 'ok', erro: 'desl' };
    j.aoFechar = () => clearTimeout(temporizador);

    j.rodape.innerHTML = '';
    const enviar = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Enviar</span></button>`);
    // Celular: a lista e a edição são duas telas; este botão abre a edição do que está marcado
    const abrirEdicao = el(`<button type="button" class="btn primario so-celular">${ic('wifi')}<span>Editar</span></button>`);
    j.rodape.append(...(o.botoesRodape ? o.botoesRodape() : []), abrirEdicao, enviar);

    const topo = el(`<div class="redes-topo"><div><strong>Redes Wi-Fi do roteador</strong><small class="fraco" data-lido></small></div></div>`);
    const atualizar = el(`<button type="button" class="btn">${ic('atualizar')}<span>Atualizar lista</span></button>`);
    // Atalho para o prefixo/padrão dos nomes (o mesmo do botão "Padrão de nomes" do topo da lista)
    const padrao = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Padrão de nomes</span></button>`);
    padrao.addEventListener('click', () => o.abrirPadrao(() => { if (j.abaAtual === o.aba) j.irPara(o.aba); }));
    const botoesTopo = el('<div class="redes-topo-botoes"></div>');
    if (o.abrirPadrao) botoesTopo.append(padrao);
    botoesTopo.append(atualizar);
    topo.append(botoesTopo);
    const tabela = el('<div class="tabela-redes" role="group" aria-label="Redes Wi-Fi"></div>');
    // Redes principais: as que o app do cliente, o DMK Prisma e este painel usam ao trocar "o Wi-Fi"
    const caixaPrincipais = el(`<div class="principais-caixa"><span class="principais-ico">${ic('wifi')}</span><div><strong>Redes principais</strong><small class="fraco" data-principais-txt></small></div><div class="principais-botoes"></div></div>`);
    const avisoPrincipais = el(`<p class="principais-aviso oculto">${ic('alerta')}<span></span></p>`);
    caixaPrincipais.append(avisoPrincipais);
    const usarPrincipaisBtn = el(`<button type="button" class="btn">${ic('ok')}<span>Editar as principais</span></button>`);
    const marcarPrincipaisBtn = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Marcar redes principais</span></button>`);
    caixaPrincipais.querySelector('.principais-botoes').append(usarPrincipaisBtn, marcarPrincipaisBtn);
    usarPrincipaisBtn.addEventListener('click', () => { sel.clear(); for (const c of caminhosPrincipais()) sel.add(c); prepararFormulario(); });
    marcarPrincipaisBtn.addEventListener('click', () => DMK.Principais.abrir({ url: `${url}/principais`, roteador: r, dados, paraModelo: !!o.paraModelo, urlRegras: o.urlRegras || '', aoSalvar: (x) => {
      aplicar(x);
      sel.clear(); for (const c of caminhosPrincipais()) sel.add(c);
      prepararFormulario();
    } }));
    const form = el('<form class="form" autocomplete="off"></form>');
    const nome = campo({ rotulo: 'Nome do Wi-Fi (SSID)', nome: 'nome', max: 64, placeholder: 'em branco: manter o nome', ajuda: '' });
    const previa = nome.querySelector('small.ajuda');
    const senha = campo({ rotulo: 'Nova senha', nome: 'senha', tipo: 'password', max: 63, placeholder: 'manter a atual', ajuda: 'Em branco, a senha atual continua.' });
    const olho = el(`<button type="button" class="btn ico" title="Mostrar senha">${ic('olho')}</button>`);
    const inp = senha.querySelector('input');
    const linha = el('<div class="com-botao"></div>');
    inp.replaceWith(linha); linha.append(inp, olho);
    olho.addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; });
    // Estado: as três opções à vista (antes ficavam escondidas num seletor)
    let estadoEscolhido = '';
    const estado = el('<div class="rotulo inteiro"><span>Estado da rede</span><div class="opcoes-estado" role="radiogroup" aria-label="Estado da rede"></div><small class="ajuda">Nome e senha novos não ligam uma rede desabilitada.</small></div>');
    const botoesEstado = [['', 'Manter', 'ok'], ['ligar', 'Habilitar', 'ligar'], ['desligar', 'Desabilitar', 'fechar']].map(([v, rot, icone]) => {
      const b = el(`<button type="button" role="radio" data-estado="${v}">${ic(icone)}<span>${rot}</span></button>`);
      b.addEventListener('click', () => definirEstado(v));
      estado.querySelector('.opcoes-estado').append(b);
      return b;
    });
    function definirEstado(v) {
      estadoEscolhido = v;
      for (const b of botoesEstado) { const on = b.dataset.estado === v; b.classList.toggle('ativo', on); b.setAttribute('aria-checked', String(on)); }
      if (dados) avisarDesligadas();
    }
    const faltas = el('<div class="aviso-caixa inteiro oculto"></div>');
    const desligadas = el(`<div class="aviso-caixa atencao inteiro oculto" role="status">${ic('alerta')}<span></span><button type="button" class="btn">Habilitar junto</button></div>`);
    desligadas.querySelector('button').addEventListener('click', () => definirEstado('ligar'));
    form.append(desligadas, nome, senha, estado, faltas);
    form.addEventListener('submit', (e) => { e.preventDefault(); enviar.click(); });
    const historico = el('<div class="comandos-wifi"></div>');
    const voltar = el(`<button type="button" class="btn ico so-celular" aria-label="Voltar para as redes" title="Voltar para as redes">${ic('esq')}</button>`);
    const editando = el('<div class="edicao-topo"><div><small>Editando</small><strong></strong></div></div>');
    editando.prepend(voltar);
    const esquerda = el('<section class="redes-lista"></section>');
    const direita = el('<section class="redes-edicao" aria-label="Editar rede"></section>');
    esquerda.append(topo, caixaPrincipais, tabela);
    direita.append(editando, form, historico);
    corpo.append(esquerda, direita);
    const mostrarEdicao = (sim) => { corpo.classList.toggle('editando', sim); j.rodape.classList.toggle('editando', sim); };
    mostrarEdicao(false);
    abrirEdicao.addEventListener('click', () => mostrarEdicao(true));
    voltar.addEventListener('click', () => mostrarEdicao(false));
    enviar.classList.add('btn-enviar-rede');
    enviar.disabled = abrirEdicao.disabled = true;
    const carregando = el(carregandoHtml('Lendo as redes do roteador…'));
    corpo.classList.add('lendo');
    corpo.prepend(carregando);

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
      caixaPrincipais.title = p ? `${o.quemMuda || 'O app do cliente e o DMK Prisma mudam'} só estas redes.` : '';
      usarPrincipaisBtn.classList.toggle('oculto', !p || usandoPrincipais());
      const fora = caminhosPrincipais().map(redeDe).filter((x) => x && x.habilitada === false);
      caixaPrincipais.classList.toggle('com-desligada', fora.length > 0);
      // Com as principais em edição, o mesmo aviso já está ao lado, com o botão de habilitar (PC)
      avisoPrincipais.classList.toggle('oculto', !fora.length);
      avisoPrincipais.classList.toggle('repetido', usandoPrincipais());
      avisoPrincipais.querySelector('span').textContent = fora.length ? `${fora.map((x) => `${x.id} (${x.nome || 'sem nome'})`).join(' e ')}: ${fora.length > 1 ? 'desabilitadas' : 'desabilitada'} no roteador. O cliente não vê ${fora.length > 1 ? 'essas redes' : 'essa rede'}. Habilite ou marque outra.` : '';
      txt.textContent = p
        ? `${p.origem === 'modelo' ? `Regra de todos os ${p.modelo}: ` : o.paraModelo ? 'Só deste roteador: ' : ''}2,4 GHz: ${p.r24 ? desc(p.r24) : 'nenhuma'} · 5 GHz: ${p.r5 ? `${desc(p.r5)}, ${p.modo5 === 'separada' ? `nome + "${p.sufixo5}"` : 'mesmo nome'}` : 'não usar'}.`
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
        const travado = ['nome', 'senha', 'habilitada'].filter((k) => !(x.campos[k] && x.campos[k].gravavel));
        const lin = el(`<div class="rede-linha"><label class="rede-marca" title="Marcar para editar junto com outras"><input type="checkbox"></label>
          <button type="button" class="rede-abrir"><span class="rede-nome"><strong></strong><small class="fraco"></small></span>
          <span class="selo ${x.habilitada === false ? 'desl' : x.habilitada ? 'ok' : 'espera'}">${x.habilitada === false ? 'Desabilitada' : x.habilitada ? 'Habilitada' : 'Sem informação'}</span></button></div>`);
        const cb = lin.querySelector('input');
        cb.checked = sel.has(x.caminho);
        cb.setAttribute('aria-label', `Marcar ${x.id} ${x.nome}`);
        cb.addEventListener('change', () => { if (cb.checked) sel.add(x.caminho); else sel.delete(x.caminho); prepararFormulario(); });
        // Tocar na rede: edita só ela (a caixa ao lado soma outras)
        lin.querySelector('.rede-abrir').addEventListener('click', () => { sel.clear(); sel.add(x.caminho); prepararFormulario(); mostrarEdicao(true); });
        lin.querySelector('.rede-abrir').title = `Editar ${x.id}`;
        lin.querySelector('strong').textContent = x.nome || '(sem nome)';
        lin.querySelector('small').textContent = `${x.id} · ${faixaTxt(x)}${travado.length ? ' · parte só leitura' : ''}`;
        const pr = dados.principais;
        if (pr && (pr.r24 === x.caminho || pr.r5 === x.caminho)) {
          const t = el(`<span class="tag-principal">${ic('ok')}<span>Principal</span></span>`);
          t.title = pr.r24 === x.caminho ? 'Rede principal de 2,4 GHz' : 'Rede principal de 5 GHz';
          lin.querySelector('strong').after(t);
        }
        lin.classList.toggle('marcada', cb.checked);
        tabela.append(lin);
      }
    }

    // Avisa já na tela o que as redes selecionadas não deixam alterar (o servidor confere de novo).
    function prepararFormulario() {
      const xs = escolhidas();
      const titulo = !xs.length ? 'Escolha uma rede na lista'
        : usandoPrincipais() ? `Redes principais: ${xs.map((x) => x.nome || x.id).join(' e ')}`
          : xs.length === 1 ? `${xs[0].nome || '(sem nome)'} · ${xs[0].id}` : `${xs.length} redes: ${xs.map((x) => x.id).join(', ')}`;
      editando.querySelector('strong').textContent = titulo;
      editando.title = titulo;
      abrirEdicao.querySelector('span').textContent = usandoPrincipais() ? 'Editar as principais' : xs.length > 1 ? `Editar ${xs.length} redes` : 'Editar';
      abrirEdicao.disabled = !xs.length;
      form.classList.toggle('sem-rede', !xs.length);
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
      avisarDesligadas();
    }
    // Rede selecionada que está desabilitada: trocar nome e senha não faz o cliente enxergar a rede
    function avisarDesligadas() {
      const fora = escolhidas().filter((x) => x.habilitada === false);
      desligadas.classList.toggle('oculto', !fora.length || estadoEscolhido !== '');
      desligadas.querySelector('button').classList.toggle('oculto', fora.some((x) => !(x.campos.habilitada && x.campos.habilitada.gravavel)));
      desligadas.querySelector('span').textContent = `${fora.map((x) => x.nome || x.id).join(' e ')}: ${fora.length > 1 ? 'redes desabilitadas' : 'rede desabilitada'}. Os aparelhos não enxergam ${fora.length > 1 ? 'essas redes' : 'essa rede'} até habilitar.`;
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
      carregando.remove();
      corpo.classList.remove('lendo');
      definirEstado(estadoEscolhido);
      for (const c of [...sel]) if (!redeDe(c)) sel.delete(c);
      // Ao abrir: já vêm selecionadas as redes principais (sem precisar marcar uma a uma)
      if (primeiraLeitura) { primeiraLeitura = false; if (!sel.size) for (const c of caminhosPrincipais()) if (redeDe(c)) sel.add(c); }
      desenharPrincipais();
      topo.querySelector('[data-lido]').textContent = `${dados.redes.length} ${dados.redes.length === 1 ? 'rede' : 'redes'} · ${dados.lidoEm ? `lido ${haQuanto(dados.lidoEm)}` : 'ainda não lidas'}`;
      topo.title = dados.lidoEm ? `Leitura de ${dataHora(dados.lidoEm)}` : '';
      prepararFormulario();
      desenharHistorico();
      clearTimeout(temporizador);
      // Comando pendente: confere sozinho a cada 15 s enquanto a ficha estiver aberta
      if (dados.comandos.some((c) => !['confirmada', 'erro'].includes(c.estado))) temporizador = setTimeout(() => { if (tabela.isConnected) ler(); }, 15000);
    }
    async function ler() {
      try { aplicar(await api('GET', url)); } catch (e) {
        if (dados || fimDeSessao(e)) return tratarErro(e);
        if (corpo.isConnected) falhaNaTela(corpo, e, () => j.irPara(o.aba));
      }
    }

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
      const depois = (x) => {
        form.reset(); definirEstado('');
        aplicar(x);
        const c = x.comando;
        avisar(c.rotulo, c.estado === 'aguardando' ? 'O roteador recebe no próximo contato (até 5 minutos).' : c.mensagem || 'Acompanhe em "Últimos comandos".', c.estado === 'erro' ? 'erro' : undefined);
        if (o.aoEnviar) o.aoEnviar();
      };
      // Central (1.12.0): roteador de provedor pede o código do autenticador do admin antes de enviar
      if (o.pedirCodigo) {
        return o.pedirCodigo('Confirmar o Wi-Fi', `Vai mudar ${[pedido.nome !== undefined && 'o nome', pedido.senha && 'a senha', pedido.habilitada !== undefined && 'o estado'].filter(Boolean).join(', ')} em ${principais ? 'redes principais' : `${xs.length} rede(s)`}.`, 'Aplicar', async (codigo, k) => {
          try { depois(await api('POST', url, { ...pedido, codigo })); k.fechar(); } catch (e) {
            if (e.campo === 'codigo') throw e;
            k.fechar();
            if (!(e.campo && e.campo !== 'redes' && erroNoCampo(form, e.campo, e.message))) tratarErro(e);
            ler();
          }
        });
      }
      botaoCarregando(enviar, true);
      try {
        depois(await api('POST', url, pedido));
      } catch (e) {
        if (!(e.campo && e.campo !== 'redes' && erroNoCampo(form, e.campo, e.message))) tratarErro(e);
        ler();
      } finally { botaoCarregando(enviar, false); }
    });

    ler();
  }

  DMK.EditorRedes = { desenhar };
})();
