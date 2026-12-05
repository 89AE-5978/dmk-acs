/* DMK ACS - módulo do provedor: roteadores dos clientes dele, troca de Wi-Fi e reinício. */
'use strict';
(() => {
  const { $, esc, el, ic, Tema, avisar, api, haQuanto, dataHora, abrirJanela, confirmar, comoFunciona, criarLista, campo, erroNoCampo, botaoCarregando, copiar, vazioHtml, carregandoHtml } = window.DMK;
  const { DMKNomeSsid } = window;

  DMK.iconesDaPagina();
  Tema.iniciar($('[data-tema]'));
  $('[data-conectar]').innerHTML = `${ic('link')}<span>Conectar roteadores</span>`;
  $('[data-padrao]').innerHTML = `${ic('etiqueta')}<span>Padrão de nomes</span>`;
  $('[data-atualizar]').innerHTML = ic('atualizar');
  $('[data-ajuda]').innerHTML = ic('ajuda');

  let info = null;
  const RESULTADO = {
    aplicado: ['Enviado e aplicado', 'O roteador recebeu agora.'],
    'na-fila': ['Na fila do roteador', 'Ele não atendeu agora (desligado ou atrás de CGNAT). Recebe sozinho no próximo contato, em até 5 minutos.'],
  };
  const POR = { pppoe: 'login PPPoE', mac: 'MAC', ip: 'IP', manual: 'escolha manual' };

  const lista = criarLista({
    cartao: $('[data-lista]'),
    busca: $('[data-busca]'),
    botaoFiltros: $('[data-filtros]'),
    vazio: { titulo: 'Nenhum roteador conectado ainda', texto: 'Aponte os roteadores dos clientes para o seu endereço de ACS (botão "Conectar roteadores"). Eles aparecem aqui sozinhos.' },
    aoAbrir: (r) => abrirFicha(r),
    colunas: [
      { id: 'cliente', titulo: 'Cliente', largura: '23%', valor: (r) => r.cliente || r.pppoe, celula: (r) => `<div class="celula-dupla"><strong>${esc(r.cliente || 'Sem cliente vinculado')}</strong><small class="mono">${esc(r.pppoe || (r.vinculo ? 'vinculado por ' + POR[r.vinculo.por] : 'sem login PPPoE'))}</small></div>` },
      { id: 'ssid', titulo: 'Wi-Fi', largura: '17%', valor: (r) => r.ssid, celula: (r) => esc(r.ssid || '—') },
      { id: 'modelo', titulo: 'Roteador', largura: '17%', valor: (r) => `${r.fabricante} ${r.modelo}`, celula: (r) => `<div class="celula-dupla"><span>${esc(r.modelo || '—')}</span><small>${esc(r.fabricante)}</small></div>` },
      { id: 'serial', titulo: 'Serial', largura: '11%', valor: (r) => r.serial, celula: (r) => `<span class="mono">${esc(r.serial)}</span>` },
      { id: 'ip', titulo: 'IP', largura: '11%', valor: (r) => r.ip, celula: (r) => `<span class="mono">${esc(r.ip || '—')}</span>` },
      { id: 'contato', titulo: 'Último contato', largura: '10%', valor: (r) => r.ultimoContato, celula: (r) => `<span class="fraco" title="${esc(dataHora(r.ultimoContato))}">${esc(haQuanto(r.ultimoContato))}</span>` },
      { id: 'situacao', titulo: 'Situação', largura: '11%', opcoes: ['Online', 'Offline'], valor: (r) => (r.online ? 'Online' : 'Offline'), celula: (r) => `<span class="selo ${r.online ? 'ok' : 'desl'}">${r.online ? 'Online' : 'Offline'}</span>` },
    ],
  });

  function kpis(rs) {
    const on = rs.filter((r) => r.online).length;
    const sem = rs.filter((r) => !r.cliente).length;
    const itens = [
      ['roteador', 'Roteadores', rs.length, ''],
      ['online', 'Online', on, 'ok'],
      ['offline', 'Offline', rs.length - on, rs.length - on ? 'perigo' : ''],
      ['usuario', 'Sem cliente vinculado', sem, sem ? 'atencao' : ''],
    ];
    $('[data-kpis]').innerHTML = itens.map(([i, r, v, t]) => `<div class="kpi ${t}"><span class="chip-icone">${ic(i)}</span><div class="txt"><div class="rot reticencias">${r}</div><div class="val">${v}</div></div></div>`).join('');
  }

  function bloquear(titulo, texto, tipo) {
    document.querySelector('.app').replaceChildren(document.querySelector('.topo'), el(`<div class="bloqueio">${vazioHtml(titulo, texto, tipo)}</div>`));
  }

  DMK.definirTratarErro((e) => tratarErro(e));
  function tratarErro(e) {
    if (e.status === 401) return bloquear('Sessão encerrada', e.message, 'bloqueio');
    if (e.desativado) return bloquear('Módulo ACS desativado', e.message, 'bloqueio');
    avisar('Não deu certo', e.message, 'erro');
  }

  async function carregar(manual = false) {
    try {
      if (!info) {
        info = await api('GET', '../api/provedor/info');
        $('[data-titulo]').textContent = `${info.nome} · Roteadores`;
        $('[data-usuario]').textContent = info.usuario || '';
        document.title = `${info.nome} · Roteadores`;
      }
      const rs = await api('GET', '../api/provedor/roteadores');
      kpis(rs);
      lista.definir(rs);
      if (manual) avisar('Lista atualizada');
    } catch (e) { tratarErro(e); }
  }

  // ------------------------------------------------------------ ficha do roteador
  function abrirFicha(r) {
    // Inventário (somente leitura): Resumo, Internet/WAN, Equipamento, LAN e Diagnóstico
    const inv = DMK.inventario.criar({ url: `../api/provedor/roteadores/${encodeURIComponent(r.id)}/inventario`, rodape: () => j.rodape, botoes: () => [botaoReiniciar()], tratarErro });
    const j = abrirJanela({
      tamanho: 'ficha',
      icone: 'roteador', titulo: r.cliente || r.pppoe || r.serial,
      sub: `${r.modelo} · ${r.online ? 'online' : 'offline'} · último contato ${haQuanto(r.ultimoContato)}`,
      abas: [
        { id: 'wifi', rotulo: 'Wi-Fi', icone: 'wifi', desenhar: desenharWifi },
        { id: 'canal', rotulo: 'Canal', icone: 'canal', desenhar: (corpo) => DMK.desenharCanal(corpo, j.rodape, r, `../api/provedor/roteadores/${encodeURIComponent(r.id)}/canal`, carregar) },
        { id: 'aparelhos', rotulo: 'Aparelhos', icone: 'aparelho', desenhar: (corpo) => DMK.desenharAparelhos(corpo, j.rodape, `../api/provedor/roteadores/${encodeURIComponent(r.id)}/aparelhos`) },
        ...inv.abas,
        { id: 'roteador', rotulo: 'Roteador', icone: 'chip', desenhar: desenharRoteador },
      ],
      rodape: ' ',
    });

    // Redes Wi-Fi uma a uma: todas as redes que o roteador informa, escolhidas pelo caminho real.
    // Nenhuma rede entra sozinha na seleção (nem por ter o mesmo nome de outra).
    function desenharWifi(corpo) {
      const url = `../api/provedor/roteadores/${encodeURIComponent(r.id)}/redes`;
      const sel = new Set();
      let dados = null, temporizador = null;
      const ESTADO_SELO = { criada: 'espera', aguardando: 'espera', enviada: 'espera', confirmada: 'ok', erro: 'desl' };
      j.aoFechar = () => clearTimeout(temporizador);

      j.rodape.innerHTML = '';
      const enviar = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Enviar</span></button>`);
      j.rodape.append(botaoReiniciar(), enviar);

      const topo = el(`<div class="redes-topo"><div><strong>Redes Wi-Fi do roteador</strong><small class="fraco" data-lido></small></div></div>`);
      const atualizar = el(`<button type="button" class="btn">${ic('atualizar')}<span>Atualizar lista</span></button>`);
      // Atalho para o prefixo/padrão dos nomes (o mesmo do botão "Padrão de nomes" do topo da lista)
      const padrao = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Padrão de nomes</span></button>`);
      padrao.addEventListener('click', () => abrirPadrao(() => { if (j.abaAtual === 'wifi') j.irPara('wifi'); }));
      const botoesTopo = el('<div class="redes-topo-botoes"></div>');
      botoesTopo.append(padrao, atualizar);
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
      marcarPrincipaisBtn.addEventListener('click', () => abrirPrincipais(r, dados, (x) => {
        aplicar(x);
        sel.clear(); for (const c of caminhosPrincipais()) sel.add(c);
        seletorRede.definir(sel.size === 1 ? [...sel][0] : '');
        prepararFormulario();
      }));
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
          ? `2,4 GHz: ${p.r24 ? desc(p.r24) : 'nenhuma'} · 5 GHz: ${p.r5 ? `${desc(p.r5)}, ${p.modo5 === 'separada' ? `nome + "${p.sufixo5}"` : 'mesmo nome'}` : 'não usar'}. O app do cliente e o DMK Prisma mudam só estas.`
          : 'Nenhuma marcada: o app do cliente e o DMK Prisma mudam a primeira rede com nome e as de mesmo nome. Marque as redes certas deste roteador.';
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
          const ns = nomesDasPrincipais(dados.principais, t, dados.padrao);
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
          avisar(...(x.situacao === 'aplicado' ? ['Lista atualizada', 'Redes lidas do roteador agora.'] : RESULTADO['na-fila']));
        } catch (e) { tratarErro(e); } finally { botaoCarregando(atualizar, false); }
      });

      enviar.addEventListener('click', async () => {
        const xs = escolhidas();
        if (!xs.length) return avisar('Selecione uma rede', 'Escolha a rede a editar ou marque as redes na lista.', 'erro');
        const d = Object.fromEntries(new FormData(form));
        const principais = usandoPrincipais();
        const pedido = principais ? { principais: true } : { redes: xs.map((x) => x.caminho) };
        if (d.nome !== '') {
          const erro = principais ? nomesDasPrincipais(dados.principais, d.nome, dados.padrao).map((x) => DMKNomeSsid.erroDoNome(x.nome)).find(Boolean) : DMKNomeSsid.erroDoNome(nomeFinal());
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
          carregar();
        } catch (e) {
          if (!(e.campo && e.campo !== 'redes' && erroNoCampo(form, e.campo, e.message))) tratarErro(e);
          ler();
        } finally { botaoCarregando(enviar, false); }
      });

      ler();
    }

    function desenharRoteador(corpo) {
      const dado = (i, rot, v, mono = false) => `<div class="dado">${ic(i)}<div><small>${rot}</small><strong class="${mono ? 'mono' : ''}">${esc(v || '—')}</strong></div></div>`;
      corpo.innerHTML = `<div class="dados">
        ${dado('usuario', 'Cliente', r.cliente)}${dado('etiqueta', 'Login PPPoE', r.pppoe, true)}
        ${dado('chip', 'Fabricante', r.fabricante)}${dado('roteador', 'Modelo', r.modelo)}
        ${dado('etiqueta', 'Serial', r.serial, true)}${dado('chip', 'Versão do firmware', r.versao)}
        ${dado('ip', 'IP de internet do roteador', r.ip, true)}${dado('etiqueta', 'MAC da WAN', r.mac, true)}
        ${dado('link', 'Vínculo com o cliente', r.vinculo ? 'Por ' + POR[r.vinculo.por] : 'Sem vínculo')}${dado('relogio', 'Último contato', dataHora(r.ultimoContato))}
        </div>`;
      j.rodape.innerHTML = '';
      const atualizar = el(`<button type="button" class="btn">${ic('atualizar')}<span>Ler dados agora</span></button>`);
      atualizar.addEventListener('click', async () => {
        botaoCarregando(atualizar, true);
        try {
          const res = await api('POST', `../api/provedor/roteadores/${encodeURIComponent(r.id)}/atualizar`);
          if (res.roteador) Object.assign(r, res.roteador);
          avisar(...(res.situacao === 'aplicado' ? ['Dados lidos do roteador', 'Ficha atualizada.'] : RESULTADO['na-fila']));
          desenharRoteador(corpo);
          carregar();
        } catch (e) { botaoCarregando(atualizar, false); tratarErro(e); }
      });
      j.rodape.append(botaoReiniciar(), atualizar);
    }

    function botaoReiniciar() {
      const b = el(`<button type="button" class="btn perigo">${ic('reiniciar')}<span>Reiniciar</span></button>`);
      b.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: 'Reiniciar o roteador?', texto: `A internet de ${r.cliente || 'este cliente'} cai por cerca de 1 a 2 minutos enquanto o roteador reinicia.`, botao: 'Reiniciar agora', perigo: true, icone: 'reiniciar' }))) return;
        botaoCarregando(b, true);
        try {
          const { situacao } = await api('POST', `../api/provedor/roteadores/${encodeURIComponent(r.id)}/reiniciar`);
          avisar(...(situacao === 'aplicado' ? ['Reinício enviado', 'O roteador está reiniciando.'] : RESULTADO['na-fila']));
          j.fechar();
        } catch (e) { botaoCarregando(b, false); tratarErro(e); }
      });
      return b;
    }

    j.irPara('wifi');
  }

  function abrirConectar() {
    const cmd = info.mikrotik;
    const j = abrirJanela({ icone: 'link', titulo: 'Conectar roteadores ao ACS', sub: 'Configure seus roteadores com este endereço para eles aparecerem aqui.', tamanho: 'medio', corpo: `
      <h4 class="secao">Endereço do ACS (URL)</h4>
      <div class="codigo"><code>${esc(info.enderecoAcs)}</code><button type="button" class="fantasma" data-copiar="${esc(info.enderecoAcs)}" aria-label="Copiar">${ic('copiar')}</button></div>
      <h4 class="secao">Na ONU / roteador do cliente</h4>
      <ol class="passos">
        <li>Abra a configuração de <strong>TR-069 / ACS / Gerenciamento remoto</strong>.</li>
        <li>Ligue o TR-069 e cole a URL acima em "ACS URL".</li>
        <li>Ligue o "Inform periódico" com intervalo de <strong>300</strong> segundos.</li>
        <li>Salve. Em até 5 minutos o roteador aparece na lista.</li>
      </ol>
      <div class="aviso-caixa">${ic('wifi')}<span>Dica: configure em lote pelo provisionamento da OLT ou pelo perfil padrão das ONUs, com a mesma URL.</span></div>
      <h4 class="secao">RB MikroTik (RouterOS 7, pacote tr069-client)</h4>
      <div class="codigo"><code>${esc(cmd)}</code><button type="button" class="fantasma" data-copiar="${esc(cmd)}" aria-label="Copiar">${ic('copiar')}</button></div>` });
    j.corpo.querySelectorAll('[data-copiar]').forEach((b) => b.addEventListener('click', () => copiar(b.dataset.copiar)));
  }

  /** Nomes que as redes principais recebem (o servidor monta igual): [{ faixa, nome }]. */
  function nomesDasPrincipais(p, digitado, padrao) {
    const n24 = DMKNomeSsid.montarNome(String(digitado), padrao);
    const cfg = DMKNomeSsid.normalizarConfig(padrao);
    const n5 = p.modo5 === 'separada' ? n24 + (cfg.ativo && cfg.separador ? cfg.separador : ' ') + p.sufixo5 : n24;
    const r = [];
    if (p.r24) r.push({ faixa: '2,4 GHz', nome: n24 });
    if (p.r5) r.push({ faixa: '5 GHz', nome: p.r24 ? n5 : n24 });
    return r;
  }

  // Redes principais do roteador (2,4 e 5 GHz). Marcar não envia nada ao roteador.
  function abrirPrincipais(r, dados, aoSalvar) {
    const url = `../api/provedor/roteadores/${encodeURIComponent(r.id)}/redes/principais`;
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
    form.append(rot24, rot5, rotModo, sufixo, exemplo,
      el(`<div class="aviso-caixa inteiro">${ic('wifi')}<span>Quando o cliente (app) ou o DMK Prisma trocar o Wi-Fi deste roteador, só estas redes mudam, com o seu padrão de nomes. A senha vai igual para as duas. Marcar não envia nada ao roteador nem habilita rede desabilitada.</span></div>`));
    const pedido = () => ({ r24: est.r24, r5: est.r5, modo5: est.modo5, sufixo5: form.sufixo5.value.trim() || '5G' });
    function previa() {
      sufixo.classList.toggle('oculto', !(est.r5 && est.r24 && est.modo5 === 'separada'));
      rotModo.classList.toggle('oculto', !(est.r5 && est.r24));
      saida.classList.remove('oculto');
      const p = pedido();
      if (!p.r24 && !p.r5) { saida.textContent = 'Escolha pelo menos uma rede.'; return; }
      const ns = nomesDasPrincipais(p, form.exemplo.value, dados.padrao);
      const erro = ns.map((x) => DMKNomeSsid.erroDoNome(x.nome)).find(Boolean) || '';
      saida.textContent = `Fica: ${ns.map((x) => `${x.faixa} "${x.nome}"`).join(' · ')}${erro ? ` · ${erro}` : ''}`;
    }
    form.addEventListener('input', previa);
    form.addEventListener('submit', (e) => e.preventDefault());
    j.corpo.append(form);
    previa();
    j.rodape.innerHTML = '';
    if (dados.principais) {
      const remover = el(`<button type="button" class="btn perigo">${ic('lixo')}<span>Remover marcação</span></button>`);
      remover.addEventListener('click', async () => {
        botaoCarregando(remover, true);
        try { const x = await api('DELETE', url); avisar('Marcação removida', 'O app e o DMK Prisma voltam a usar a regra padrão neste roteador.'); j.fechar(); aoSalvar(x); }
        catch (e) { botaoCarregando(remover, false); tratarErro(e); }
      });
      j.rodape.append(remover);
    }
    const cancelar = el('<button type="button" class="btn">Cancelar</button>');
    cancelar.addEventListener('click', () => j.fechar());
    const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar</span></button>`);
    salvar.addEventListener('click', async () => {
      botaoCarregando(salvar, true);
      try { const x = await api('PUT', url, pedido()); avisar('Redes principais salvas', 'Nada foi enviado ao roteador. As próximas trocas de Wi-Fi vão só para estas redes.'); j.fechar(); aoSalvar(x); }
      catch (e) { botaoCarregando(salvar, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    j.rodape.append(cancelar, salvar);
  }

  // Padronização opcional dos nomes do Wi-Fi (por provedor). Gravar não renomeia nenhuma rede existente.
  async function abrirPadrao(aoSalvar) {
    let c;
    try { c = await api('GET', '../api/provedor/padrao-ssid'); } catch (e) { return tratarErro(e); }
    const N = DMKNomeSsid;
    const j = abrirJanela({ icone: 'etiqueta', titulo: 'Padrão de nomes do Wi-Fi', sub: 'Vale para os próximos nomes enviados pelo painel.', tamanho: 'medio', rodape: ' ' });
    const form = el('<form class="form" autocomplete="off"></form>');
    const ativo = el('<label class="marcar inteiro"><input type="checkbox" name="ativo"><span>Usar a padronização nos nomes enviados</span></label>');
    ativo.querySelector('input').checked = c.ativo;
    const prefixo = campo({ rotulo: 'Prefixo (opcional)', nome: 'prefixo', valor: c.prefixo, max: 32, placeholder: 'ex.: TEC' });
    const separador = campo({ rotulo: 'Separador', nome: 'separador', valor: c.separador, max: 4, placeholder: 'ex.: _' });
    let cap = c.capitalizacao;
    const capRot = el('<label class="rotulo inteiro"><span>Letras do nome</span></label>');
    const capSel = DMK.seletor(Object.entries(N.CAPITALIZACOES).map(([valor, rotulo]) => ({ valor, rotulo })), cap, (v) => { cap = v; previa(); });
    capRot.append(capSel.el);
    const noPrefixo = el('<label class="marcar inteiro"><input type="checkbox" name="capitalizarPrefixo"><span>Aplicar as letras também ao prefixo</span></label>');
    noPrefixo.querySelector('input').checked = c.capitalizarPrefixo;
    const exemplo = campo({ rotulo: 'Teste com um nome', nome: 'exemplo', valor: 'Marta Silva', max: 64, inteiro: true });
    const saida = exemplo.querySelector('small.ajuda');
    form.append(ativo, prefixo, separador, capRot, noPrefixo, exemplo,
      el(`<div class="aviso-caixa inteiro">${ic('wifi')}<span>Desligada, o nome vai exatamente como digitado. Ligada, o prefixo não se repete quando o nome já começa com ele. Mudar esta preferência não renomeia as redes que já existem.</span></div>`));
    const atual = () => ({ ativo: ativo.querySelector('input').checked, prefixo: form.prefixo.value, separador: form.separador.value, capitalizacao: cap, capitalizarPrefixo: noPrefixo.querySelector('input').checked });
    function previa() {
      const f = N.montarNome(form.exemplo.value, atual());
      const erro = N.erroDoNome(f);
      saida.classList.remove('oculto');
      saida.textContent = `Fica: "${f}" (${N.bytes(f)} de ${N.LIMITE_BYTES} bytes)${erro ? ` · ${erro}` : ''}`;
    }
    form.addEventListener('input', previa);
    form.addEventListener('change', previa);
    form.addEventListener('submit', (e) => e.preventDefault());
    j.corpo.append(form);
    previa();
    j.rodape.innerHTML = '';
    const cancelar = el('<button type="button" class="btn">Cancelar</button>');
    cancelar.addEventListener('click', () => j.fechar());
    const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar padrão</span></button>`);
    salvar.addEventListener('click', async () => {
      botaoCarregando(salvar, true);
      try { await api('PUT', '../api/provedor/padrao-ssid', atual()); avisar('Padrão salvo', 'Vale para os próximos nomes enviados. Nenhuma rede foi renomeada.'); j.fechar(); aoSalvar?.(); }
      catch (e) { botaoCarregando(salvar, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    j.rodape.append(cancelar, salvar);
  }

  $('[data-conectar]').addEventListener('click', () => info && abrirConectar());
  $('[data-padrao]').addEventListener('click', () => abrirPadrao());
  $('[data-atualizar]').addEventListener('click', () => carregar(true));
  $('[data-ajuda]').addEventListener('click', () => comoFunciona('Como funciona', `
    <ol class="passos">
      <li>Aqui aparecem só os roteadores configurados com o <strong>seu endereço de ACS</strong>.</li>
      <li>O cliente é reconhecido pelo <strong>login PPPoE</strong> que está no roteador. Sem PPPoE, o DMK Prisma liga o roteador ao cliente pelo <strong>MAC da WAN</strong> ou pelo <strong>IP</strong>, e o vínculo fica fixo.</li>
      <li>Clique num cliente para ver <strong>todas as redes Wi-Fi</strong> do roteador e trocar nome, senha ou estado só das redes que você escolher, ou reiniciar o roteador.</li>
      <li>Comando com <strong>Aguardando contato</strong> vai no próximo Inform periódico do roteador; <strong>Confirmada</strong> só aparece depois que a leitura do roteador mostra o valor novo.</li>
      <li><strong>Online</strong>: falou com o ACS nos últimos ${info?.onlineMin ?? 11} minutos. Comando para roteador que não atende na hora fica na fila e é aplicado no próximo contato.</li>
    </ol>`));

  Promise.resolve(carregar()).finally(() => DMK.pronto());
  setInterval(() => { if (!document.hidden && !document.querySelector('.fundo-modal')) carregar(); }, 30000);
})();
