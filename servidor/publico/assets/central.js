/* DMK ACS - painel do admin: Provedores, Clientes avulsos, Segurança e Conexão (DMK Prisma).
   Padrão de tela de seções do DMK Prisma: menu de seções + Pesquisar + Filtros na mesma linha,
   KPIs numa fileira, tela fixa (só a lista rola), ajuda em pop-up. */
'use strict';
(() => {
  const { $, esc, el, ic, Tema, avisar, api, dataHora, haQuanto, abrirJanela, confirmar, comoFunciona, criarLista, campo, erroNoCampo, botaoCarregando, copiar, vazioHtml, mascaraTelefone, telefoneBonito, seletor } = window.DMK;

  DMK.iconesDaPagina();
  Tema.iniciar($('[data-tema]'));
  $('[data-atualizar]').innerHTML = ic('atualizar');
  $('[data-ajuda]').innerHTML = ic('ajuda');
  $('[data-sair]').innerHTML = ic('sair');

  let resumo = null;
  const SECOES = [
    { id: 'provedores', rotulo: 'Provedores', icone: 'provedor', novo: 'Novo provedor', lista: true },
    { id: 'avulsos', rotulo: 'Clientes avulsos', icone: 'usuario', novo: 'Novo cliente', lista: true },
    { id: 'marcas', rotulo: 'Marcas', icone: 'chip' },
    { id: 'seguranca', rotulo: 'Segurança', icone: 'cadeado' },
    { id: 'conexao', rotulo: 'Conexão', icone: 'link' },
  ];
  let secao = 'provedores';
  try { secao = sessionStorage.getItem('dmkacs-secao') || secao; } catch { /* sem armazenamento */ }   // F5 mantém a seção

  // ------------------------------------------------------------ erros e sessão
  DMK.definirTratarErro((e) => tratarErro(e));
  function tratarErro(e) {
    if (e.status === 401) { location.href = '../admin/'; return; }
    avisar('Não deu certo', e.message, 'erro');
  }

  // ------------------------------------------------------------ barra: seções + pesquisa/filtros por lista
  const buscas = {};
  for (const s of SECOES.filter((x) => x.lista)) {
    const grupo = el(`<div class="grupo-busca oculto" data-busca-de="${s.id}"><label class="busca">${ic('pesquisar')}<input type="search" aria-label="Pesquisar"></label><button type="button" class="btn"></button></div>`);
    grupo.querySelector('input').placeholder = s.id === 'provedores' ? 'Pesquisar provedor, endereço…' : 'Pesquisar cliente, usuário, código…';
    $('[data-fixos]').append(grupo);
    buscas[s.id] = { input: grupo.querySelector('input'), filtros: grupo.querySelector('button'), grupo };
  }
  for (const s of SECOES) {
    const b = el(`<button type="button" class="secao-btn" role="tab" data-ir="${s.id}" title="${esc(s.rotulo)}">${ic(s.icone)}<span>${esc(s.rotulo)}</span></button>`);
    b.addEventListener('click', () => irPara(s.id));
    $('[data-secoes]').append(b);
  }

  function irPara(id) {
    secao = id;
    try { sessionStorage.setItem('dmkacs-secao', id); } catch { /* ignora */ }
    const s = SECOES.find((x) => x.id === id);
    document.querySelectorAll('[data-ir]').forEach((b) => b.classList.toggle('ativa', b.dataset.ir === id));
    document.querySelectorAll('[data-sec]').forEach((m) => m.classList.toggle('oculto', m.dataset.sec !== id));
    Object.entries(buscas).forEach(([k, v]) => v.grupo.classList.toggle('oculto', k !== id));
    $('[data-fixos]').classList.toggle('oculto', !s.lista);
    const novo = $('[data-novo]');
    novo.classList.toggle('oculto', !s.novo);
    if (s.novo) novo.innerHTML = `${ic('mais')}<span>${esc(s.novo)}</span>`;
    if (id === 'seguranca') desenharSeguranca();
    if (id === 'marcas') desenharMarcas();
    if (id === 'conexao') desenharConexao();
  }

  // ------------------------------------------------------------ KPIs
  function kpis() {
    const ps = resumo.provedores; const cs = resumo.avulsos;
    const total = ps.reduce((s, p) => s + p.total, 0) + cs.reduce((s, c) => s + c.total, 0) + resumo.semDono.total;
    const online = ps.reduce((s, p) => s + p.online, 0) + cs.reduce((s, c) => s + c.online, 0) + resumo.semDono.online;
    const itens = [
      ['provedor', 'Provedores ativos', `${ps.filter((p) => p.ativo).length}/${ps.length}`, ''],
      ['usuario', 'Clientes avulsos', cs.length, ''],
      ['roteador', 'Roteadores', total, ''],
      ['online', 'Online agora', online, 'ok'],
      ['alerta', 'Sem dono', resumo.semDono.total, resumo.semDono.total ? 'atencao' : ''],
    ];
    $('[data-kpis]').innerHTML = itens.map(([i, r, v, t]) => `<div class="kpi ${t}"><span class="chip-icone">${ic(i)}</span><div class="txt"><div class="rot reticencias">${r}</div><div class="val">${v}</div></div></div>`).join('');
    $('[data-kpis] .kpi:last-child').title = 'Roteadores que chegaram por um endereço que não é de nenhum provedor nem cliente avulso';
  }

  // ------------------------------------------------------------ listas
  const listaProvedores = criarLista({
    cartao: $('[data-sec="provedores"]'), busca: buscas.provedores.input, botaoFiltros: buscas.provedores.filtros,
    vazio: { titulo: 'Nenhum provedor ainda', texto: 'Cadastre o primeiro em "Novo provedor" ou libere pela Central do DMK Prisma.' },
    aoAbrir: (p) => fichaProvedor(p),
    colunas: [
      { id: 'nome', titulo: 'Provedor', largura: '26%', valor: (p) => p.nome, celula: (p) => `<div class="celula-dupla"><strong>${esc(p.nome)}</strong><small>${esc(p.id)}</small></div>` },
      { id: 'endereco', titulo: 'Endereço do ACS', inteiro: true, largura: '30%', valor: (p) => p.enderecoAcs, celula: (p) => `<span class="mono">${esc(p.enderecoAcs)}</span>` },
      { id: 'total', titulo: 'Roteadores', largura: '11%', num: true, valor: (p) => p.total },
      { id: 'online', titulo: 'Online', largura: '10%', num: true, valor: (p) => p.online },
      { id: 'situacao', titulo: 'Situação', largura: '12%', opcoes: ['Ativo', 'Desativado'], valor: (p) => (p.ativo ? 'Ativo' : 'Desativado'), celula: (p) => `<span class="selo ${p.ativo ? 'ok' : 'desl'}">${p.ativo ? 'Ativo' : 'Desativado'}</span>` },
      { id: 'atualizado', titulo: 'Alterado em', celular: false, largura: '11%', valor: (p) => p.atualizadoEm, celula: (p) => `<span class="fraco">${esc(dataHora(p.atualizadoEm))}</span>` },
    ],
  });

  const situacaoAvulso = (c) => (!c.ativo ? 'Desativado' : !c.roteador ? 'Aguardando roteador' : c.roteador.online ? 'Online' : 'Offline');
  const seloAvulso = (c) => { const s = situacaoAvulso(c); return `<span class="selo ${s === 'Online' ? 'ok' : s === 'Aguardando roteador' ? 'espera' : 'desl'}">${s}</span>`; };
  const listaAvulsos = criarLista({
    cartao: $('[data-sec="avulsos"]'), busca: buscas.avulsos.input, botaoFiltros: buscas.avulsos.filtros, chave: (c) => c.codigo,
    vazio: { titulo: 'Nenhum cliente avulso ainda', texto: 'Cadastre em "Novo cliente". Ele recebe um endereço de ACS próprio e o acesso ao app DMK Wi-Fi.' },
    aoAbrir: (c) => fichaAvulso(c),
    colunas: [
      { id: 'nome', titulo: 'Cliente', largura: '25%', valor: (c) => c.nome, celula: (c) => `<div class="celula-dupla"><strong>${esc(c.nome)}</strong><small>${esc(c.usuario)}</small></div>` },
      { id: 'codigo', titulo: 'Código', largura: '10%', valor: (c) => c.codigo, celula: (c) => `<span class="mono">${esc(c.codigo)}</span>` },
      // 1.13.0: até 5 roteadores por cliente; a lista mostra o 1º e quantos mais (e quantos passam do limite)
      { id: 'roteador', titulo: 'Roteador', largura: '18%', valor: (c) => (c.roteadores || []).map((r) => `${r.modelo} ${r.serial}`).join(' '), celula: (c) => (c.roteador ? `<div class="celula-dupla" title="${esc((c.roteadores || []).map((r) => `${r.modelo} ${r.serial}${r.liberado ? '' : ' (acima do limite)'}`).join('\n'))}"><span>${esc(c.roteador.modelo)}${c.total > 1 ? ` <span class="selo inv-neutro">+${c.total - 1}</span>` : ''}</span><small class="mono">${esc(c.roteador.serial)}${c.acimaDoLimite ? ` · <span class="txt-perigo">${c.acimaDoLimite} acima do limite</span>` : ''}</small></div>` : '<span class="fraco">—</span>') },
      { id: 'ssid', titulo: 'Wi-Fi', largura: '16%', valor: (c) => c.roteador?.ssid || '', celula: (c) => DMK.celulaWifi(c.roteador) },
      { id: 'telefone', titulo: 'Telefone', largura: '14%', valor: (c) => c.telefone, celula: (c) => `<span class="fraco">${esc(telefoneBonito(c.telefone) || '—')}</span>` },
      { id: 'situacao', titulo: 'Situação', largura: '17%', opcoes: ['Online', 'Offline', 'Aguardando roteador', 'Desativado'], valor: situacaoAvulso, celula: seloAvulso },
    ],
  });

  const versaoPainel = DMK.atualizacao.iniciar({ botao: $('[data-versao]'), pedirCodigo, tratarErro });

  async function carregar(manual = false) {
    if (versaoPainel.emAndamento()) return;   // o painel está reiniciando: a janela da atualização cuida da reconexão
    try {
      resumo = await api('GET', '../api/central/resumo');
      $('[data-usuario]').textContent = resumo.usuario || '';
      kpis();
      listaProvedores.definir(resumo.provedores);
      listaAvulsos.definir(resumo.avulsos);
      if (resumo.acs && !resumo.acs.scriptsOk && resumo.acs.erro) avisar('ACS ainda não respondeu', resumo.acs.erro, 'erro');
      if (manual) avisar('Atualizado');
    } catch (e) { tratarErro(e); }
  }

  function blocoConexao(endereco) {
    const cmd = `/tr069-client set enabled=yes acs-url=${endereco} periodic-inform-enabled=yes periodic-inform-interval=5m`;
    const b = el(`<div>
      <h4 class="secao">Endereço do ACS (URL)</h4>
      <div class="codigo"><code></code><button type="button" class="fantasma" aria-label="Copiar">${ic('copiar')}</button></div>
      <h4 class="secao">No roteador / ONU (uma vez só)</h4>
      <ol class="passos"><li>Abra TR-069 / ACS / Gerenciamento remoto.</li><li>Ligue o TR-069 e cole a URL acima em "ACS URL".</li><li>Inform periódico ligado, 300 segundos. Salve: em até 5 min o roteador aparece.</li></ol>
      <h4 class="secao">RB MikroTik (RouterOS 7, pacote tr069-client)</h4>
      <div class="codigo"><code></code><button type="button" class="fantasma" aria-label="Copiar">${ic('copiar')}</button></div></div>`);
    const [c1, c2] = b.querySelectorAll('code'); c1.textContent = endereco; c2.textContent = cmd;
    const [b1, b2] = b.querySelectorAll('button'); b1.addEventListener('click', () => copiar(endereco)); b2.addEventListener('click', () => copiar(cmd));
    return b;
  }

  // Inventário do roteador (somente leitura), com os dados de gerência que só o administrador vê.
  // Roteador de provedor (1.12.0): tudo pela Central — Wi-Fi, canal, aparelhos, Configurar (acesso à tela,
  // acesso remoto, rede local, PPPoE, DNS e hora), todos os parâmetros e reinício. Mudança pede o autenticador.
  function abrirInventario(r, p = null, aba = 'inv-internet') {
    if (!r) return;
    const base = p ? `../api/central/provedores/${p.id}/roteadores/${encodeURIComponent(r.id)}` : '';
    const inv = DMK.inventario.criar({ url: `../api/central/roteadores/${encodeURIComponent(r.id)}/inventario`, rodape: () => k.rodape, tratarErro, botoes: () => (p ? [botaoReiniciar()] : []) });
    const abas = [...inv.abas];
    if (p) {
      abas.unshift(
        { id: 'wifi', rotulo: 'Wi-Fi', icone: 'wifi', desenhar: (corpo) => DMK.EditorRedes.desenhar(corpo, { j: k, r, url: `${base}/redes`, aba: 'wifi', botoesRodape: () => [botaoReiniciar()], pedirCodigo, tratarErro }) },
        { id: 'canal', rotulo: 'Canal', icone: 'canal', desenhar: (corpo) => DMK.desenharCanal(corpo, k.rodape, r, `${base}/canal`, null, pedirCodigo) },
        { id: 'aparelhos', rotulo: 'Aparelhos', icone: 'aparelho', desenhar: (corpo) => DMK.desenharAparelhos(corpo, k.rodape, `${base}/aparelhos`) },
      );
      abas.push(
        { id: 'configurar', rotulo: 'Configurar', icone: 'chip', desenhar: (corpo) => DMK.ConfigRoteador.abaConfigurar(corpo, k, { url: `${base}/config`, pedirCodigo, tratarErro }) },
        { id: 'parametros', rotulo: 'Parâmetros', icone: 'pesquisar', desenhar: (corpo) => DMK.ConfigRoteador.abaParametros(corpo, k, { url: `${base}/parametros`, tratarErro }) },
      );
    }
    function botaoReiniciar() {
      const b = el(`<button type="button" class="btn perigo">${ic('reiniciar')}<span>Reiniciar</span></button>`);
      b.addEventListener('click', () => pedirCodigo('Reiniciar o roteador?', `A internet de ${r.cliente || 'este cliente'} cai por cerca de 1 a 2 minutos.`, 'Reiniciar agora', async (codigo, c) => {
        const { situacao } = await api('POST', `${base}/reiniciar`, { codigo });
        c.fechar();
        avisar(situacao === 'aplicado' ? 'Reinício enviado' : 'Na fila do roteador', situacao === 'aplicado' ? 'O roteador está reiniciando.' : 'Ele reinicia no próximo contato (até 5 minutos).');
      }));
      return b;
    }
    const k = abrirJanela({ tamanho: 'ficha', icone: 'roteador', titulo: r.cliente || r.pppoe || r.serial, sub: `${r.fabricante || ''} ${r.modelo || ''} · ${r.online ? 'online' : 'offline'}`, abas, rodape: ' ' });
    k.irPara(aba);
  }

  function miniLista(rs, vazio) {
    if (!rs.length) return vazioHtml(vazio[0], vazio[1]);
    return `<div class="mini-lista mini-cartoes"><table><thead><tr><th>Cliente / PPPoE</th><th>Roteador</th><th>Wi-Fi</th><th>Situação</th></tr></thead><tbody>
      ${rs.map((r) => `<tr class="linha-clicavel" data-roteador="${esc(r.id)}" tabindex="0" title="Ver o inventário do roteador"><td>${esc(r.cliente || r.pppoe || '—')}</td><td data-rotulo="Roteador">${esc(r.modelo)} <span class="mono fraco">${esc(r.serial)}</span></td><td data-rotulo="Wi-Fi">${DMK.celulaWifi(r)}</td><td><span class="selo ${r.online ? 'ok' : 'desl'}">${r.online ? 'Online' : 'Offline'}</span></td></tr>`).join('')}
      </tbody></table></div>`;
  }

  // ------------------------------------------------------------ ficha do provedor
  function fichaProvedor(p) {
    const novo = !p;
    const abas = [{ id: 'dados', rotulo: 'Dados', icone: 'provedor', desenhar: dados }];
    if (!novo) abas.push({ id: 'roteadores', rotulo: 'Roteadores', icone: 'roteador', desenhar: roteadores }, { id: 'padroes', rotulo: 'Padrões', icone: 'etiqueta', desenhar: (c) => DMK.ConfigRoteador.abaPadroes(c, j, { provedor: p, pedirCodigo, tratarErro }) }, { id: 'autenticador', rotulo: 'Autenticador', icone: 'cadeado', desenhar: (c) => DMK.ConfigRoteador.abaAutenticadorCentral(c, j, { provedor: p, pedirCodigo, tratarErro }) }, { id: 'conexao', rotulo: 'Como conectar', icone: 'link', desenhar: (c) => { j.rodape.innerHTML = ''; c.append(blocoConexao(p.enderecoAcs)); } });
    const j = abrirJanela({ icone: 'provedor', titulo: novo ? 'Novo provedor' : p.nome, sub: novo ? 'Com o módulo ativo, o provedor vê "ACS · Roteadores" no DMK Prisma.' : `${p.total} roteador(es) · ${p.online} online · ${p.ativo ? 'módulo ativo' : 'módulo desativado'}`, abas, rodape: ' ' });

    function dados(corpo) {
      const form = el('<form class="form" autocomplete="off"></form>');
      form.append(
        campo({ rotulo: 'Código', nome: 'id', valor: p?.id || '', somenteLeitura: !novo, placeholder: 'ex.: starnet', max: 40, ajuda: novo ? 'O mesmo código da empresa no DMK Prisma.' : 'Ligação com a empresa no DMK Prisma (não muda).' }),
        campo({ rotulo: 'Nome do provedor', nome: 'nome', valor: p?.nome || '', max: 80 }),
        campo({ rotulo: 'Endereço do ACS deste provedor', nome: 'enderecoAcs', valor: p?.enderecoAcs || '', inteiro: true, placeholder: 'acs.provedor.com.br', ajuda: 'Domínio do provedor apontando para a VPS. Os roteadores com este endereço aparecem só para ele. Sem porta, usa a 7547.' }),
      );
      form.querySelector('[name="nome"]').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });
      form.addEventListener('submit', (e) => { e.preventDefault(); salvar.click(); });
      corpo.append(form);
      j.rodape.innerHTML = '';
      if (!novo) {
        const excluir = el(`<button type="button" class="btn perigo">${ic('lixo')}<span>Excluir</span></button>`);
        excluir.addEventListener('click', async () => {
          if (!(await confirmar({ titulo: `Excluir ${p.nome}?`, texto: 'O provedor sai do DMK ACS e perde o módulo. Os roteadores não são alterados e voltam a aparecer se ele for cadastrado de novo com o mesmo endereço.', botao: 'Excluir provedor', perigo: true, icone: 'lixo' }))) return;
          try { await api('DELETE', `../api/central/provedores/${p.id}`); avisar('Provedor excluído'); j.fechar(); carregar(); } catch (e) { tratarErro(e); }
        });
        const alternar = el(`<button type="button" class="btn ${p.ativo ? 'perigo' : ''}">${ic('ligar')}<span>${p.ativo ? 'Desativar módulo' : 'Ativar módulo'}</span></button>`);
        alternar.addEventListener('click', async () => {
          if (p.ativo && !(await confirmar({ titulo: `Desativar o ACS de ${p.nome}?`, texto: 'O provedor deixa de ver o módulo e não manda mais comandos aos roteadores. Nada é apagado.', botao: 'Desativar', perigo: true }))) return;
          try { const r = await api('PUT', `../api/central/provedores/${p.id}`, { ativo: !p.ativo }); avisar(r.ativo ? 'Módulo ativado' : 'Módulo desativado', r.nome); j.fechar(); carregar(); } catch (e) { tratarErro(e); }
        });
        j.rodape.append(excluir, alternar);
      }
      const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>${novo ? 'Cadastrar e ativar' : 'Salvar'}</span></button>`);
      salvar.addEventListener('click', async () => {
        const d = Object.fromEntries(new FormData(form));
        botaoCarregando(salvar, true);
        try {
          const r = novo ? await api('POST', '../api/central/provedores', d) : await api('PUT', `../api/central/provedores/${p.id}`, { nome: d.nome, enderecoAcs: d.enderecoAcs });
          avisar(novo ? 'Provedor cadastrado' : 'Provedor salvo', r.nome); j.fechar(); carregar();
        } catch (e) { botaoCarregando(salvar, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
      });
      j.rodape.append(salvar);
      form.querySelector(novo ? '[name="id"]' : '[name="nome"]').focus();
    }
    async function roteadores(corpo) {
      j.rodape.innerHTML = '';
      corpo.innerHTML = DMK.carregandoHtml();
      try {
        const rs = await api('GET', `../api/central/provedores/${p.id}/roteadores`);
        corpo.innerHTML = `<p class="fraco">Clique num roteador para ver e mudar tudo: Wi-Fi, canal, aparelhos, Configurar (acesso, rede local, PPPoE, DNS e hora) e todos os parâmetros. Cada mudança pede o código do seu autenticador.</p>${miniLista(rs, ['Nenhum roteador ainda', 'Quando os roteadores apontarem para o endereço do provedor, aparecem aqui.'])}`;
        for (const tr of corpo.querySelectorAll('[data-roteador]')) {
          const abrir = () => abrirInventario(rs.find((x) => x.id === tr.dataset.roteador), p);
          tr.addEventListener('click', abrir);
          tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrir(); });
        }
      } catch (e) { if (DMK.fimDeSessao(e)) return tratarErro(e); DMK.falhaNaTela(corpo, e, () => roteadores(corpo)); }
    }
    j.irPara('dados');
  }

  // ------------------------------------------------------------ ficha do cliente avulso
  function formAvulso(c) {
    const form = el('<form class="form" autocomplete="off"></form>');
    const tel = campo({ rotulo: 'Celular (WhatsApp)', nome: 'telefone', valor: telefoneBonito(c?.telefone || ''), max: 16, placeholder: '(00) 00000-0000' });
    mascaraTelefone(tel.querySelector('input'));
    form.append(
      campo({ rotulo: 'Nome completo', nome: 'nome', valor: c?.nome || '', max: 80, inteiro: true }),
      tel,
      campo({ rotulo: 'E-mail', nome: 'email', valor: c?.email || '', max: 120, tipo: 'email' }),
      campo({ rotulo: 'Usuário do app', nome: 'usuario', valor: c?.usuario || '', max: 32, ajuda: 'Com isso o cliente entra no app DMK Wi-Fi.' }),
    );
    // 1.13.0: quantos roteadores o cliente pode ter (1 a 5). Os que passam do limite ficam fora do app.
    const limite = c ? c.limite || c.limiteRoteadores || 1 : 1;
    const rot = el('<div class="rotulo"><span>Roteadores do cliente</span><input type="hidden" name="limiteRoteadores"><small class="ajuda">De 1 a 5. O app mostra só os primeiros, até o limite.</small></div>');
    const oculto = rot.querySelector('input');
    oculto.value = String(limite);
    const sel = seletor([1, 2, 3, 4, 5].map((n) => ({ valor: String(n), rotulo: n === 1 ? '1 roteador' : `Até ${n} roteadores` })), String(limite), (v) => { oculto.value = v; });
    sel.el.setAttribute('aria-label', 'Roteadores do cliente');
    rot.querySelector('span').after(sel.el);
    form.append(rot);
    form.querySelector('[name="nome"]').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });
    form.querySelector('[name="usuario"]').addEventListener('input', (e) => { e.target.value = e.target.value.toLowerCase().replace(/\s/g, ''); });
    form.addEventListener('submit', (e) => e.preventDefault());
    return form;
  }

  function entregarAcesso({ titulo, nome, usuario, senha, endereco }) {
    const linkApp = new URL('../app/', location.href).href;
    const j = abrirJanela({ icone: 'ok', titulo, sub: nome, tamanho: 'medio', corpo: '<div></div>' });
    const corpo = j.corpo.firstChild;
    corpo.innerHTML = `<div class="aviso-caixa">${ic('cadeado')}<span>A senha provisória aparece só agora. O cliente troca por uma dele no primeiro acesso ao app.</span></div>
      <div class="dados dados-entrega">
        <div class="dado">${ic('usuario')}<div><small>Usuário</small><strong class="mono"></strong></div></div>
        <div class="dado">${ic('cadeado')}<div><small>Senha provisória</small><strong class="mono"></strong></div></div>
        <div class="dado inteiro">${ic('link')}<div><small>App DMK Wi-Fi (abrir no celular e "Adicionar à tela inicial")</small><strong class="mono"></strong></div></div>
      </div>`;
    const ss = corpo.querySelectorAll('strong'); ss[0].textContent = usuario; ss[1].textContent = senha; ss[2].textContent = linkApp;
    if (endereco) corpo.append(blocoConexao(endereco));
    const texto = `DMK Wi-Fi - acesso de ${nome}\nApp: ${linkApp}\nUsuário: ${usuario}\nSenha provisória: ${senha}\n(troque a senha no primeiro acesso)`;
    j.rodape.remove();
    const rod = el('<div class="modal-rodape"></div>');
    const cop = el(`<button type="button" class="btn primario">${ic('copiar')}<span>Copiar dados para enviar</span></button>`);
    cop.addEventListener('click', () => copiar(texto));
    rod.append(cop); j.el.querySelector('.modal').append(rod);
  }

  function fichaAvulso(c) {
    if (!c) return novoAvulso();
    const j = abrirJanela({
      icone: 'usuario', titulo: c.nome, sub: `Código ${c.codigo} · ${situacaoAvulso(c).toLowerCase()}`, tamanho: 'ficha',
      abas: [
        { id: 'roteador', rotulo: c.total > 1 ? 'Roteadores' : 'Roteador', icone: 'roteador', desenhar: roteador },
        { id: 'redes', rotulo: 'Redes Wi-Fi', icone: 'wifi', desenhar: (corpo) => comRoteador(corpo, (r, cx = corpo) => redesWifi(cx, r)) },
        { id: 'canal', rotulo: 'Canal', icone: 'canal', desenhar: (corpo) => comRoteador(corpo, (r, cx = corpo) => DMK.desenharCanal(cx, j.rodape, r, `${urlRot(r)}/canal`, carregar)) },
        { id: 'aparelhos', rotulo: 'Aparelhos', icone: 'aparelho', desenhar: (corpo) => comRoteador(corpo, (r, cx = corpo) => DMK.desenharAparelhos(cx, j.rodape, `${urlRot(r)}/aparelhos`)) },
        { id: 'configurar', rotulo: 'Configurar', icone: 'chip', desenhar: (corpo) => comRoteador(corpo, (r, cx = corpo) => DMK.ConfigRoteador.abaConfigurar(cx, j, { url: `${urlRot(r)}/config`, pedirCodigo, tratarErro })) },
        { id: 'parametros', rotulo: 'Parâmetros', icone: 'pesquisar', desenhar: (corpo) => comRoteador(corpo, (r, cx = corpo) => DMK.ConfigRoteador.abaParametros(cx, j, { url: `${urlRot(r)}/parametros`, tratarErro })) },
        { id: 'dados', rotulo: 'Dados', icone: 'usuario', desenhar: dados },
        { id: 'conexao', rotulo: 'Como conectar', icone: 'link', desenhar: (corpo) => { j.rodape.innerHTML = ''; corpo.append(blocoConexao(c.enderecoAcs)); } },
        { id: 'acesso', rotulo: 'Acesso ao app', icone: 'cadeado', desenhar: acesso },
      ],
      rodape: ' ',
    });

    const urlRot = (r) => `../api/central/avulsos/${c.codigo}/roteadores/${encodeURIComponent(r.id)}`;
    // 1.13.0: com mais de um roteador, todas as abas usam o roteador escolhido no seletor do topo
    let escolhido = '';
    const rotuloRot = (r) => `${r.posicao}. ${r.modelo} ${r.serial} · ${r.online ? 'online' : 'offline'}${r.liberado ? '' : ' · acima do limite'}`;
    /** Seletor do roteador (só com 2 ou mais) + aviso do que passa do limite. Devolve o roteador escolhido. */
    function topoRoteadores(corpo, rs, redesenhar) {
      const r = rs.find((x) => x.id === escolhido) || rs[0];
      escolhido = r.id;
      if (rs.length > 1) {
        const barra = el(`<div class="av-roteadores"><span class="fraco pequeno"></span></div>`);
        barra.querySelector('span').textContent = `${rs.length} roteadores · limite ${c.limite || c.limiteRoteadores || 1}`;
        const sel = seletor(rs.map((x) => ({ valor: x.id, rotulo: rotuloRot(x) })), r.id, (v) => { escolhido = v; redesenhar(); });
        sel.el.setAttribute('aria-label', 'Escolher o roteador');
        barra.append(sel.el);
        corpo.append(barra);
      }
      if (!r.liberado) corpo.append(el(`<div class="aviso-caixa atencao">${ic('alerta')}<span>Este roteador passou do limite do cliente: não aparece no app. Para liberar, aumente "Roteadores do cliente" na aba Dados.</span></div>`));
      return r;
    }
    // Abas que precisam do roteador do cliente: busca e, sem roteador ainda, mostra o aviso
    async function comRoteador(corpo, desenhar) {
      j.rodape.innerHTML = '';
      corpo.innerHTML = DMK.carregandoHtml();
      let rs;
      try { rs = await api('GET', `../api/central/avulsos/${c.codigo}/roteadores`); } catch (e) { if (DMK.fimDeSessao(e)) return tratarErro(e); return DMK.falhaNaTela(corpo, e, () => comRoteador(corpo, desenhar)); }
      if (!rs.length) { corpo.innerHTML = vazioHtml('Aguardando o roteador', 'Configure o roteador do cliente com o endereço da aba "Como conectar". Em até 5 minutos ele aparece aqui.'); return; }
      corpo.innerHTML = '';
      const r = topoRoteadores(corpo, rs, () => comRoteador(corpo, desenhar));
      if (rs.length < 2 && r.liberado) return desenhar(r);
      // O desenho da aba troca o conteúdo do corpo: ele vai numa caixa abaixo do seletor
      const caixa = el('<div class="av-roteador-aba"></div>');
      corpo.append(caixa);
      desenhar(r, caixa);
    }

    // Redes Wi-Fi: o mesmo editor do provedor (nome, senha, habilitar/desabilitar, várias redes de uma vez)
    // + redes principais deste roteador ou regra do modelo para todos os avulsos
    function redesWifi(corpo, r) {
      DMK.EditorRedes.desenhar(corpo, { j, r, url: `${urlRot(r)}/redes`, aba: 'redes', paraModelo: true, urlRegras: '../api/central/regras-wifi', quemMuda: 'O app do cliente muda', aoEnviar: carregar, tratarErro });
    }

    async function roteador(corpo) {
      j.rodape.innerHTML = '';
      corpo.innerHTML = DMK.carregandoHtml();
      let rs;
      try { rs = await api('GET', `../api/central/avulsos/${c.codigo}/roteadores`); } catch (e) { if (DMK.fimDeSessao(e)) return tratarErro(e); return DMK.falhaNaTela(corpo, e, () => roteador(corpo)); }
      if (!rs.length) {
        corpo.innerHTML = vazioHtml('Aguardando o roteador', 'Configure o roteador do cliente com o endereço da aba "Como conectar". Em até 5 minutos ele aparece aqui.');
        return;
      }
      corpo.innerHTML = '';
      const r = topoRoteadores(corpo, rs, () => roteador(corpo));
      corpo.insertAdjacentHTML('beforeend', `<div class="dados">
        <div class="dado">${ic('wifi')}<div><small>Wi-Fi</small><strong></strong></div></div>
        <div class="dado">${ic(r.online ? 'online' : 'offline')}<div><small>Situação</small><strong>${r.online ? 'Online' : 'Offline'} · ${esc(haQuanto(r.ultimoContato))}</strong></div></div>
        <div class="dado">${ic('roteador')}<div><small>Roteador</small><strong>${esc(r.fabricante)} ${esc(r.modelo)}</strong></div></div>
        <div class="dado">${ic('etiqueta')}<div><small>Serial</small><strong class="mono">${esc(r.serial)}</strong></div></div>
        <div class="dado">${ic('ip')}<div><small>IP de internet do roteador</small><strong class="mono">${esc(r.ip || '—')}</strong></div></div>
        <div class="dado">${ic('usuario')}<div><small>Login PPPoE</small><strong class="mono">${esc(r.pppoe || '—')}</strong></div></div></div>`);
      const nomes = r.ssid24 && r.ssid5 && r.ssid24 !== r.ssid5 ? `${r.ssid24} · ${r.ssid5}` : r.ssid || '—';
      corpo.querySelector('.dados strong').textContent = nomes;
      corpo.querySelector('.dados strong').title = nomes;
      const fora = [['2,4 GHz', r.ssid24, r.ligada24], ['5 GHz', r.ssid5, r.ligada5]].filter(([, , l]) => l === false);
      if (fora.length) {
        const a = el(`<div class="aviso-caixa atencao">${ic('alerta')}<span></span></div>`);
        a.querySelector('span').textContent = `${fora.map(([f, n]) => `${n || 'sem nome'} (${f})`).join(' e ')}: ${fora.length > 1 ? 'redes principais desabilitadas' : 'rede principal desabilitada'} no roteador. O cliente não enxerga ${fora.length > 1 ? 'essas redes' : 'essa rede'}. Resolva em "Trocar Wi-Fi".`;
        corpo.append(a);
      }
      const reiniciar = el(`<button type="button" class="btn perigo">${ic('reiniciar')}<span>Reiniciar</span></button>`);
      reiniciar.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: 'Reiniciar o roteador?', texto: `A internet de ${c.nome} cai por 1 a 2 minutos.`, botao: 'Reiniciar agora', perigo: true, icone: 'reiniciar' }))) return;
        try { const x = await api('POST', `../api/central/avulsos/${c.codigo}/roteadores/${encodeURIComponent(r.id)}/reiniciar`); avisar(x.situacao === 'aplicado' ? 'Reinício enviado' : 'Na fila do roteador'); } catch (e) { tratarErro(e); }
      });
      const trocar = el(`<button type="button" class="btn primario">${ic('wifi')}<span>Trocar Wi-Fi</span></button>`);
      trocar.addEventListener('click', () => j.irPara('redes'));
      j.rodape.append(reiniciar, trocar);
    }

    function dados(corpo) {
      const form = formAvulso(c);
      corpo.append(form);
      j.rodape.innerHTML = '';
      const excluir = el(`<button type="button" class="btn perigo">${ic('lixo')}<span>Excluir</span></button>`);
      excluir.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: `Excluir ${c.nome}?`, texto: 'O cliente perde o acesso ao app. O roteador continua apontando para o endereço dele, mas fica sem dono (aparece em "Sem dono").', botao: 'Excluir cliente', perigo: true, icone: 'lixo' }))) return;
        try { await api('DELETE', `../api/central/avulsos/${c.codigo}`); avisar('Cliente excluído'); j.fechar(); carregar(); } catch (e) { tratarErro(e); }
      });
      const alternar = el(`<button type="button" class="btn ${c.ativo ? 'perigo' : ''}">${ic('ligar')}<span>${c.ativo ? 'Desativar' : 'Ativar'}</span></button>`);
      alternar.addEventListener('click', async () => {
        if (c.ativo && !(await confirmar({ titulo: `Desativar ${c.nome}?`, texto: 'O cliente sai do app na hora e não consegue mais mudar o Wi-Fi. Nada é apagado.', botao: 'Desativar', perigo: true }))) return;
        try { const r = await api('PUT', `../api/central/avulsos/${c.codigo}`, { ativo: !c.ativo }); avisar(r.ativo ? 'Cliente ativado' : 'Cliente desativado', r.nome); j.fechar(); carregar(); } catch (e) { tratarErro(e); }
      });
      const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar</span></button>`);
      salvar.addEventListener('click', async () => {
        botaoCarregando(salvar, true);
        try { const r = await api('PUT', `../api/central/avulsos/${c.codigo}`, Object.fromEntries(new FormData(form))); avisar('Cliente salvo', r.nome); j.fechar(); carregar(); } catch (e) { botaoCarregando(salvar, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
      });
      j.rodape.append(excluir, alternar, salvar);
    }

    function acesso(corpo) {
      j.rodape.innerHTML = '';
      corpo.innerHTML = `<div class="dados">
        <div class="dado">${ic('usuario')}<div><small>Usuário do app</small><strong class="mono"></strong></div></div>
        <div class="dado">${ic('relogio')}<div><small>Último acesso</small><strong>${esc(c.ultimoAcesso ? dataHora(c.ultimoAcesso) : 'nunca entrou')}</strong></div></div>
        <div class="dado">${ic('cadeado')}<div><small>Senha</small><strong>${c.trocarSenha ? 'provisória (ainda não trocou)' : 'definida pelo cliente'}</strong></div></div>
        <div class="dado">${ic(c.bloqueado ? 'alerta' : 'ok')}<div><small>Bloqueio</small><strong>${c.bloqueado ? 'bloqueado por tentativas erradas' : 'livre'}</strong></div></div></div>
        <p class="fraco">Esqueceu a senha ou está bloqueado? Gere uma senha provisória nova: ela desbloqueia o acesso e o cliente troca no próximo login.</p>`;
      corpo.querySelector('strong').textContent = c.usuario;
      const nova = el(`<button type="button" class="btn primario">${ic('cadeado')}<span>Gerar senha provisória</span></button>`);
      nova.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: 'Gerar senha provisória?', texto: `A senha atual de ${c.nome} deixa de valer e ele sai do app até entrar com a nova.`, botao: 'Gerar' }))) return;
        try { const r = await api('POST', `../api/central/avulsos/${c.codigo}/nova-senha`); j.fechar(); entregarAcesso({ titulo: 'Senha provisória gerada', nome: c.nome, usuario: c.usuario, senha: r.senha }); carregar(); } catch (e) { tratarErro(e); }
      });
      j.rodape.append(nova);
    }

    j.irPara('roteador');
  }

  function novoAvulso() {
    if (!resumo.enderecoAvulsos) {
      avisar('Falta o endereço do ACS', 'Defina primeiro o endereço para clientes avulsos na seção Conexão.', 'erro');
      return irPara('conexao');
    }
    const j = abrirJanela({ icone: 'usuario', titulo: 'Novo cliente avulso', sub: 'Gerenciamento do roteador sem provedor: endereço de ACS próprio + app DMK Wi-Fi.', tamanho: 'medio', corpo: '<div></div>', rodape: ' ' });
    const form = formAvulso(null);
    j.corpo.firstChild.append(form);
    j.rodape.innerHTML = '';
    const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Cadastrar</span></button>`);
    salvar.addEventListener('click', async () => {
      botaoCarregando(salvar, true);
      try {
        const r = await api('POST', '../api/central/avulsos', Object.fromEntries(new FormData(form)));
        j.fechar(); carregar();
        entregarAcesso({ titulo: 'Cliente cadastrado', nome: r.cliente.nome, usuario: r.cliente.usuario, senha: r.senhaInicial, endereco: r.cliente.enderecoAcs });
      } catch (e) { botaoCarregando(salvar, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    j.rodape.append(salvar);
    form.querySelector('[name="nome"]').focus();
  }

  // ------------------------------------------------------------ pedir código do autenticador (ações sensíveis)
  function pedirCodigo(titulo, texto, botao, acao) {
    const j = abrirJanela({ icone: 'cadeado', titulo, tamanho: 'pequeno', corpo: '<div></div>', rodape: ' ' });
    const form = el('<form class="form" autocomplete="off"></form>');
    const c = campo({ rotulo: 'Código do app autenticador', nome: 'codigo', max: 6, placeholder: '000000', inteiro: true, ajuda: texto });
    const inp = c.querySelector('input'); inp.inputMode = 'numeric'; inp.classList.add('codigo-6');
    form.append(c);
    j.corpo.firstChild.append(form);
    j.rodape.innerHTML = '';
    const ok = el(`<button type="button" class="btn primario">${ic('ok')}<span></span></button>`);
    ok.querySelector('span').textContent = botao;
    ok.addEventListener('click', async () => {
      botaoCarregando(ok, true);
      try { await acao(inp.value, j); } catch (e) { botaoCarregando(ok, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); ok.click(); });
    j.rodape.append(ok);
    inp.focus();
  }

  // ------------------------------------------------------------ Segurança
  async function desenharSeguranca() {
    const alvo = $('[data-sec="seguranca"]');
    let d;
    try { d = await api('GET', '../api/central/seguranca'); } catch (e) { return tratarErro(e); }
    const evento = { entrada: 'Entrou', saida: 'Saiu', 'entrada-recusada': 'Entrada recusada', 'conta-bloqueada': 'Conta bloqueada', 'ip-bloqueado': 'IP bloqueado', 'ip-desbloqueado': 'IP desbloqueado', 'admin-criado': 'Admin criado', 'senha-alterada': 'Senha trocada', 'recuperacao-renovada': 'Códigos de recuperação novos', 'segredo-revelado': 'Segredo do Prisma visto', 'segredo-trocado': 'Segredo do Prisma trocado', 'app-entrada': 'Cliente entrou no app', 'app-entrada-recusada': 'App: entrada recusada', 'app-wifi': 'App: Wi-Fi trocado', 'app-reiniciar': 'App: reiniciou', 'wifi-alterado': 'Wi-Fi trocado', 'roteador-reiniciado': 'Roteador reiniciado', 'provedor-alterado': 'Provedor alterado', 'avulso-criado': 'Cliente avulso criado', 'avulso-nova-senha': 'Senha provisória gerada', 'primeiro-acesso-codigo-errado': 'Primeiro acesso: código errado', 'app-canal': 'App: canal trocado', 'atualizacao-pedida': 'Atualização do painel pedida', 'app-conta-bloqueada': 'App: conta bloqueada', 'app-senha-alterada': 'App: cliente trocou a senha', 'avulso-alterado': 'Cliente avulso alterado', 'avulso-excluido': 'Cliente avulso excluído', 'canal-alterado': 'Canal trocado', 'config-alterada': 'Configuração alterada', 'integracao-canal': 'Prisma: canal trocado', 'integracao-reiniciar': 'Prisma: reiniciou', 'integracao-wifi': 'Prisma: Wi-Fi trocado', 'padrao-ssid-alterado': 'Padrão de nome do Wi-Fi alterado', 'provedor-criado': 'Provedor criado', 'provedor-excluido': 'Provedor excluído', 'roteador-desvinculado': 'Roteador desvinculado', 'roteador-vinculado': 'Roteador vinculado', 'wifi-principais': 'Redes principais marcadas', 'wifi-principais-removidas': 'Redes principais removidas', 'wifi-redes-alteradas': 'Redes Wi-Fi alteradas', 'wifi-regra-modelo': 'Regra de Wi-Fi do modelo salva', 'wifi-regra-modelo-removida': 'Regra de Wi-Fi do modelo removida', 'config-roteador': 'Configuração do roteador alterada', 'config-padrao': 'Padrão de configuração salvo', 'config-padrao-removido': 'Padrão de configuração excluído', 'config-lote': 'Padrão aplicado em lote', 'config-lote-fim': 'Lote de configuração terminou', 'marca-situacao': 'Situação de marca/modelo alterada', 'provedor-ativacao-gerada': 'Código de ativação do provedor gerado', 'provedor-ativacao-errada': 'Provedor: código de ativação errado', 'provedor-autenticador-ativado': 'Autenticador do provedor ativado', 'provedor-autenticador-desligado': 'Autenticador do provedor desligado', 'provedor-autenticador-errado': 'Provedor: autenticador errado', 'provedor-autenticador-bloqueado': 'Provedor: confirmação bloqueada' };
    const conta = d.conta
      ? `<div class="dados">
          <div class="dado">${ic('usuario')}<div><small>Administrador</small><strong>${esc(d.conta.usuario)}</strong></div></div>
          <div class="dado">${ic('relogio')}<div><small>Último acesso</small><strong>${esc(dataHora(d.conta.ultimoAcesso))}</strong></div></div>
          <div class="dado">${ic('ok')}<div><small>App autenticador</small><strong>ativo</strong></div></div>
          <div class="dado">${ic(d.conta.codigosRestantes < 3 ? 'alerta' : 'cadeado')}<div><small>Códigos de recuperação</small><strong>${d.conta.codigosRestantes} restantes</strong></div></div></div>
         <div class="linha-botoes"><button type="button" class="btn" data-acao="senha">${ic('cadeado')}<span>Trocar senha</span></button><button type="button" class="btn" data-acao="recuperacao">${ic('atualizar')}<span>Novos códigos de recuperação</span></button></div>`
      : `<div class="aviso-caixa">${ic('alerta')}<span>Você entrou pelo DMK Prisma. Para mudar senha e códigos, entre pelo painel com usuário, senha e app autenticador.</span></div>`;
    // Tipo de cada evento: cor, ícone e filtro do registro
    const tipoEvento = (e) => (/recusada|bloqueado$|bloqueada|errado/.test(e) ? 'alerta'
      : /^(entrada|saida|app-entrada)$/.test(e) ? 'acesso'
      : /wifi|reinici|canal|vincul|ssid|config|marca/.test(e) ? 'roteador' : 'conta');
    const iconeTipo = { acesso: 'usuario', alerta: 'alerta', roteador: 'roteador', conta: 'cadeado' };
    const bloqueados = d.bloqueados.length
      ? `<ul class="seg-bloq">${d.bloqueados.map((b) => `<li><div><strong class="mono">${esc(b.ip)}</strong><small>até ${esc(dataHora(b.ate))} · ${esc(b.motivo)}</small></div><button type="button" class="btn" data-desbloquear="${esc(b.ip)}">Desbloquear</button></li>`).join('')}</ul>`
      : `<p class="seg-ok">${ic('ok')}<span>Nenhum IP bloqueado agora. Ninguém insistindo em senha errada.</span></p>`;
    alvo.innerHTML = `<div class="painel-rolagem seg-pagina"><div class="seg-grade">
      <div class="seg-col">
        <section class="seg-cartao"><h4 class="secao">Sua conta</h4>${conta}</section>
        <section class="seg-cartao"><h4 class="secao">IPs bloqueados agora${d.bloqueados.length ? ` · ${d.bloqueados.length}` : ''}</h4>${bloqueados}</section>
        <section class="seg-cartao"><h4 class="secao">Proteções ativas</h4>
          <ul class="lista-protecoes seg-protecoes">
            <li>${ic('cadeado')}Senha guardada criptografada (scrypt) e app autenticador na entrada.</li>
            <li>${ic('alerta')}5 erros seguidos bloqueiam a conta por 15 min (dobra a cada novo bloqueio, até 24 h).</li>
            <li>${ic('ip')}10 erros do mesmo IP em 15 min bloqueiam o IP por 1 h (reincidente: 24 h).</li>
            <li>${ic('relogio')}Sessão do painel cai com 30 min sem uso; pedidos de outros sites são recusados.</li>
          </ul></section>
      </div>
      <section class="seg-cartao seg-registro">
        <div class="seg-reg-topo"><h4 class="secao">Registro de acessos</h4><small class="fraco">os ${d.registros.length} mais recentes</small></div>
        <div class="ap-barra"><div class="ap-filtros" role="tablist"></div><label class="ap-busca"><input type="search" placeholder="Buscar evento, usuário ou IP" aria-label="Buscar no registro"></label></div>
        <ul class="seg-lista"></ul><p class="seg-rodape"></p>
      </section>
    </div></div>`;
    // Registro: linhas curtas, filtro por tipo e busca; só a lista rola
    const regs = d.registros.map((r) => {
      const tipo = tipoEvento(r.evento);
      const quem = [r.usuario || r.por || r.codigo, r.ip].filter(Boolean).join(' · ');
      const extra = [r.provedor && `provedor ${r.provedor}`, r.avulso && `avulso ${r.avulso}`, r.roteador, r.evento === 'atualizacao-pedida' && `${r.de} para ${r.para}`,
        r.padrao && `padrão ${r.padrao}`, r.modelo && `${r.modelo}${r.situacao ? `: ${r.situacao}` : ''}`, Array.isArray(r.mudou) && r.mudou.join(', '), r.estado && `(${r.estado})`, typeof r.roteadores === 'number' && `${r.roteadores} roteador(es)`].filter(Boolean).join(' · ');
      return { r, tipo, texto: evento[r.evento] || r.evento, quem, extra };
    });
    const filtroSeg = { tipo: 'todos', busca: '' };
    const barra = alvo.querySelector('.ap-barra');
    barra.querySelector('.ap-busca').prepend(el(ic('pesquisar')));
    const ul = alvo.querySelector('.seg-lista'), rod = alvo.querySelector('.seg-rodape');
    const rotTipos = [['todos', 'Todos'], ['acesso', 'Acessos'], ['alerta', 'Alertas'], ['roteador', 'Roteadores'], ['conta', 'Contas']];
    function listaSeg() {
      const q = filtroSeg.busca.trim().toLowerCase();
      const vis = regs.filter((x) => (filtroSeg.tipo === 'todos' || x.tipo === filtroSeg.tipo) && (!q || `${x.texto} ${x.quem} ${x.extra}`.toLowerCase().includes(q)));
      ul.innerHTML = '';
      for (const x of vis) {
        const li = el(`<li class="seg-item ${x.tipo}"><span class="seg-ico">${ic(iconeTipo[x.tipo])}</span><div><strong></strong><small class="mono"></small></div><span class="seg-quando"><b></b></span></li>`);
        li.querySelector('strong').textContent = x.texto;
        const s = li.querySelector('small');
        if (x.quem || x.extra) s.textContent = [x.quem, x.extra].filter(Boolean).join(' · '); else s.remove();
        li.querySelector('.seg-quando b').textContent = haQuanto(x.r.quando);
        li.querySelector('.seg-quando').append(dataHora(x.r.quando));
        li.title = `${dataHora(x.r.quando)} · ${x.texto}${x.quem ? ` · ${x.quem}` : ''}`;
        ul.append(li);
      }
      if (!vis.length) ul.append(el(`<li class="ap-nada">${regs.length ? 'Nada com esse filtro.' : 'Sem registros: as entradas e ações aparecem aqui.'}</li>`));
      rod.textContent = vis.length === regs.length ? `${regs.length} ${regs.length === 1 ? 'registro' : 'registros'}` : `${vis.length} de ${regs.length}`;
      barra.querySelectorAll('.ap-filtros button').forEach((b) => { const on = b.dataset.tipo === filtroSeg.tipo; b.classList.toggle('ativo', on); b.setAttribute('aria-selected', String(on)); });
    }
    for (const [k, rot] of rotTipos) {
      const n = k === 'todos' ? regs.length : regs.filter((x) => x.tipo === k).length;
      const b = el(`<button type="button" role="tab" data-tipo="${k}">${rot} <span>${n}</span></button>`);
      b.addEventListener('click', () => { filtroSeg.tipo = k; listaSeg(); });
      barra.querySelector('.ap-filtros').append(b);
    }
    barra.querySelector('input').addEventListener('input', (e) => { filtroSeg.busca = e.target.value; listaSeg(); });
    listaSeg();
    alvo.querySelectorAll('[data-desbloquear]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('POST', '../api/central/seguranca/desbloquear', { ip: b.dataset.desbloquear }); avisar('IP desbloqueado', b.dataset.desbloquear); desenharSeguranca(); } catch (e) { tratarErro(e); }
    }));
    alvo.querySelector('[data-acao="senha"]')?.addEventListener('click', trocarSenha);
    alvo.querySelector('[data-acao="recuperacao"]')?.addEventListener('click', () => pedirCodigo('Novos códigos de recuperação', 'Os códigos antigos deixam de valer.', 'Gerar', async (codigo, j) => {
      const r = await api('POST', '../api/central/seguranca/recuperacao', { codigo });
      j.fechar();
      const k = abrirJanela({ icone: 'cadeado', titulo: 'Códigos de recuperação', sub: 'Aparecem só agora. Guarde em lugar seguro.', tamanho: 'pequeno', corpo: `<div class="codigos-rec">${r.codigos.map((x) => `<code>${esc(x)}</code>`).join('')}</div>`, rodape: ' ' });
      k.rodape.innerHTML = '';
      const cp = el(`<button type="button" class="btn primario">${ic('copiar')}<span>Copiar todos</span></button>`);
      cp.addEventListener('click', () => copiar(r.codigos.join('\n')));
      k.rodape.append(cp);
      desenharSeguranca();
    }));
  }

  function trocarSenha() {
    const j = abrirJanela({ icone: 'cadeado', titulo: 'Trocar senha', sub: 'Depois de trocar, todas as sessões saem e você entra de novo.', tamanho: 'medio', corpo: '<div></div>', rodape: ' ' });
    const form = el('<form class="form" autocomplete="off"></form>');
    form.append(
      campo({ rotulo: 'Senha atual', nome: 'atual', tipo: 'password', max: 128, inteiro: true }),
      campo({ rotulo: 'Senha nova', nome: 'nova', tipo: 'password', max: 128, ajuda: 'Mínimo 10, misturando maiúsculas, minúsculas, números e símbolos.' }),
      campo({ rotulo: 'Confirmar senha nova', nome: 'confirmar', tipo: 'password', max: 128 }),
      campo({ rotulo: 'Código do app autenticador', nome: 'codigo', max: 6, placeholder: '000000' }),
    );
    form.querySelector('[name="codigo"]').inputMode = 'numeric';
    form.addEventListener('submit', (e) => e.preventDefault());
    j.corpo.firstChild.append(form);
    j.rodape.innerHTML = '';
    const ok = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Trocar senha</span></button>`);
    ok.addEventListener('click', async () => {
      botaoCarregando(ok, true);
      try { await api('POST', '../api/central/seguranca/senha', Object.fromEntries(new FormData(form))); avisar('Senha trocada', 'Entre de novo com a senha nova.'); setTimeout(() => { location.href = '../admin/'; }, 1500); } catch (e) { botaoCarregando(ok, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    j.rodape.append(ok);
  }

  // ------------------------------------------------------------ Marcas (mapa por marca e modelo)
  function desenharMarcas() {
    DMK.ConfigRoteador.secaoMarcas($('[data-sec="marcas"]'), { pedirCodigo, tratarErro, admin: !resumo || resumo.admin });
  }

  // ------------------------------------------------------------ Conexão
  async function desenharConexao() {
    const alvo = $('[data-sec="conexao"]');
    let d;
    try { d = await api('GET', '../api/central/integracao'); } catch (e) { return tratarErro(e); }
    alvo.innerHTML = `<div class="painel-rolagem">
      <h4 class="secao">Endereço do ACS para clientes avulsos</h4>
      <p class="fraco">Domínio da DMK apontando para a VPS (ex.: acs.dmksolutions.io). Cada cliente avulso recebe este endereço + /c/CÓDIGO. Mudar depois obriga a reconfigurar os roteadores dos clientes avulsos.</p>
      <form class="form" data-form-endereco autocomplete="off"></form>
      <div class="linha-botoes"><button type="button" class="btn primario" data-salvar-endereco>${ic('salvar')}<span>Salvar endereço</span></button></div>
      <h4 class="secao">DMK Prisma</h4>
      <p class="fraco">O DMK Prisma usa a chave de integração para liberar provedores e abrir os módulos. Ela fica guardada no servidor (${esc(d.arquivo)}).</p>
      <div class="dados">
        <div class="dado">${ic('cadeado')}<div><small>Chave de integração</small><strong class="mono">••••••••${esc(d.segredoFinal)}</strong></div></div>
        <div class="dado">${ic('link')}<div><small>Endereço interno do painel (para o Prisma)</small><strong class="mono">${esc(d.endereco)}</strong></div></div></div>
      <div class="linha-botoes"><button type="button" class="btn" data-revelar>${ic('olho')}<span>Mostrar chave</span></button><button type="button" class="btn perigo" data-trocar>${ic('atualizar')}<span>Gerar chave nova</span></button></div>
    </div>`;
    const form = alvo.querySelector('[data-form-endereco]');
    form.append(campo({ rotulo: 'Endereço base', nome: 'enderecoAvulsos', valor: resumo?.enderecoAvulsos || '', placeholder: 'acs.dmksolutions.io', inteiro: true }));
    form.addEventListener('submit', (e) => e.preventDefault());
    alvo.querySelector('[data-salvar-endereco]').addEventListener('click', async () => {
      try { const r = await api('PUT', '../api/central/config', Object.fromEntries(new FormData(form))); avisar('Endereço salvo', r.enderecoAvulsos); carregar(); } catch (e) { if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
    });
    const mostrarChave = (titulo, segredo) => {
      const k = abrirJanela({ icone: 'cadeado', titulo, sub: 'Cole na configuração do ACS no DMK Prisma. Não envie por chat.', tamanho: 'medio', corpo: `<div class="codigo"><code></code><button type="button" class="fantasma" aria-label="Copiar">${ic('copiar')}</button></div>` });
      k.corpo.querySelector('code').textContent = segredo;
      k.corpo.querySelector('button').addEventListener('click', () => copiar(segredo));
    };
    alvo.querySelector('[data-revelar]').addEventListener('click', () => pedirCodigo('Mostrar chave de integração', 'Confirme com o app autenticador.', 'Mostrar', async (codigo, j) => {
      const r = await api('POST', '../api/central/integracao/revelar', { codigo }); j.fechar(); mostrarChave('Chave de integração', r.segredo);
    }));
    alvo.querySelector('[data-trocar]').addEventListener('click', async () => {
      if (!(await confirmar({ titulo: 'Gerar chave nova?', texto: 'A chave atual para de valer na hora: o DMK Prisma só volta a abrir o módulo depois que você colar a chave nova nele.', botao: 'Gerar chave nova', perigo: true }))) return;
      pedirCodigo('Gerar chave nova', 'Confirme com o app autenticador.', 'Gerar', async (codigo, j) => {
        const r = await api('POST', '../api/central/integracao/novo', { codigo }); j.fechar(); mostrarChave('Chave nova de integração', r.segredo); desenharConexao();
      });
    });
  }

  // ------------------------------------------------------------ botões da barra
  $('[data-novo]').addEventListener('click', () => (secao === 'avulsos' ? novoAvulso() : fichaProvedor(null)));
  $('[data-atualizar]').addEventListener('click', () => { carregar(true); if (secao === 'marcas') desenharMarcas(); if (secao === 'seguranca') desenharSeguranca(); if (secao === 'conexao') desenharConexao(); });
  $('[data-sair]').addEventListener('click', async () => { try { await api('POST', '../api/acesso/sair'); } catch { /* sai mesmo assim */ } location.href = '../admin/'; });
  $('[data-ajuda]').addEventListener('click', () => comoFunciona('Como funciona o DMK ACS', `
    <ol class="passos">
      <li><strong>Provedores</strong>: cada um tem o seu endereço de ACS (ex.: acs.starnet.com.br) e só vê os roteadores configurados com ele. Ative ou desative o módulo de cada um.</li>
      <li><strong>Clientes avulsos</strong>: gerenciamento sem provedor. O cliente recebe um endereço com código próprio (…/c/CÓDIGO) e o app DMK Wi-Fi para trocar nome e senha do Wi-Fi.</li>
      <li><strong>Configurar roteador</strong>: no provedor, aba Roteadores, abra um roteador e use "Configurar" (usuário e senha da tela, acesso remoto, IP da rede local e DHCP). Em "Padrões", guarde uma configuração e aplique em vários: o primeiro confirma antes dos outros e o lote para no primeiro erro. Toda mudança pede o código do app autenticador.</li>
      <li><strong>Marcas</strong>: onde fica cada campo em cada marca e modelo. Modelo não testado fica bloqueado.</li>
      <li><strong>Segurança</strong>: sua conta, IPs bloqueados e o registro de acessos.</li>
      <li><strong>Conexão</strong>: endereço dos clientes avulsos e a chave de integração com o DMK Prisma.</li>
      <li><strong>Sem dono</strong>: roteadores que chegaram por um endereço que ninguém usa (configurados errado).</li>
      <li><strong>Versão</strong> (no topo): mostra a versão em uso e avisa quando sai uma nova. "Atualizar agora" pede o código do app autenticador, testa a versão nova antes de trocar e volta sozinho para a atual se ela não subir. Os roteadores não são alterados.</li>
    </ol>`));

  irPara(secao);
  // F5 com a seção Conexão aberta: o formulário nasce antes do resumo chegar; redesenha quando chega
  carregar().then(() => { if (secao === 'conexao') desenharConexao(); }).finally(() => DMK.pronto());
  setInterval(() => { if (!document.hidden && !document.querySelector('.fundo-modal')) carregar(); }, 30000);
})();
