/* DMK ACS - módulo do provedor: roteadores dos clientes dele, troca de Wi-Fi e reinício; desde a 1.12.0,
 * configuração do roteador (aba Configurar), padrões e lote, confirmados pelo autenticador do provedor. */
'use strict';
(() => {
  const { $, esc, el, ic, Tema, avisar, api, haQuanto, dataHora, abrirJanela, confirmar, comoFunciona, criarLista, campo, erroNoCampo, botaoCarregando, copiar, vazioHtml, carregandoHtml } = window.DMK;
  const { DMKNomeSsid } = window;

  DMK.iconesDaPagina();
  Tema.iniciar($('[data-tema]'));
  $('[data-conectar]').innerHTML = `${ic('link')}<span class="so-pc">Conectar roteadores</span><span class="so-celular">Conectar</span>`;
  $('[data-padrao]').innerHTML = `${ic('etiqueta')}<span class="so-pc">Padrão de nomes</span><span class="so-celular">Nomes</span>`;
  $('[data-config]').innerHTML = `${ic('chip')}<span class="so-pc">Configuração</span><span class="so-celular">Configurar</span>`;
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
      { id: 'ssid', titulo: 'Wi-Fi', largura: '17%', valor: (r) => r.ssid, celula: (r) => DMK.celulaWifi(r) },
      { id: 'modelo', titulo: 'Roteador', largura: '17%', valor: (r) => `${r.fabricante} ${r.modelo}`, celula: (r) => `<div class="celula-dupla"><span>${esc(r.modelo || '—')}</span><small>${esc(r.fabricante)}</small></div>` },
      { id: 'serial', titulo: 'Serial', celular: false, largura: '11%', valor: (r) => r.serial, celula: (r) => `<span class="mono">${esc(r.serial)}</span>` },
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
    const urlRot = `../api/provedor/roteadores/${encodeURIComponent(r.id)}`;
    // Inventário (somente leitura): Internet, Equipamento (com o cliente e o vínculo) e Rede local
    const inv = DMK.inventario.criar({
      url: `${urlRot}/inventario`, rodape: () => j.rodape, botoes: () => [botaoReiniciar()], tratarErro,
      topoEquipamento: () => [
        ['usuario', 'Cliente', r.cliente], ['etiqueta', 'Login PPPoE', r.pppoe, true], ['link', 'Vínculo com o cliente', r.vinculo ? 'Por ' + POR[r.vinculo.por] : 'Sem vínculo'],
        ['ip', 'IP de internet do roteador', r.ip, true], ['etiqueta', 'MAC da WAN', r.mac, true], ['relogio', 'Último contato', dataHora(r.ultimoContato)],
      ],
      // Com o roteador atendendo, lê também o que a lista mostra (login PPPoE, Wi-Fi, IP, MAC e canais)
      aoAtualizar: async (situacao) => {
        if (situacao !== 'aplicado') return;
        const res = await api('POST', `${urlRot}/atualizar`);
        if (res.roteador) Object.assign(r, res.roteador);
        carregar();
      },
    });
    const j = abrirJanela({
      tamanho: 'ficha',
      icone: 'roteador', titulo: r.cliente || r.pppoe || r.serial,
      sub: `${r.modelo} · ${r.online ? 'online' : 'offline'} · último contato ${haQuanto(r.ultimoContato)}`,
      abas: [
        { id: 'wifi', rotulo: 'Wi-Fi', icone: 'wifi', desenhar: desenharWifi },
        { id: 'canal', rotulo: 'Canal', icone: 'canal', desenhar: (corpo) => DMK.desenharCanal(corpo, j.rodape, r, `${urlRot}/canal`, carregar) },
        { id: 'aparelhos', rotulo: 'Aparelhos', icone: 'aparelho', desenhar: (corpo) => DMK.desenharAparelhos(corpo, j.rodape, `${urlRot}/aparelhos`) },
        ...inv.abas,
        { id: 'configurar', rotulo: 'Configurar', icone: 'chip', desenhar: (corpo) => DMK.ConfigRoteador.abaConfigurar(corpo, j, { url: `${urlRot}/config`, pedirCodigo, tratarErro, lado: 'provedor' }) },
      ],
      rodape: ' ',
    });

    // Redes Wi-Fi uma a uma (editor compartilhado com a Central: editor-redes.js)
    function desenharWifi(corpo) {
      DMK.EditorRedes.desenhar(corpo, { j, r, url: `${urlRot}/redes`, aba: 'wifi', botoesRodape: () => [botaoReiniciar()], abrirPadrao, aoEnviar: carregar, tratarErro });
    }

    function botaoReiniciar() {
      const b = el(`<button type="button" class="btn perigo">${ic('reiniciar')}<span>Reiniciar</span></button>`);
      b.addEventListener('click', async () => {
        if (!(await confirmar({ titulo: 'Reiniciar o roteador?', texto: `A internet de ${r.cliente || 'este cliente'} cai por cerca de 1 a 2 minutos enquanto o roteador reinicia.`, botao: 'Reiniciar agora', perigo: true, icone: 'reiniciar' }))) return;
        botaoCarregando(b, true);
        try {
          const { situacao } = await api('POST', `${urlRot}/reiniciar`);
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

  // Configuração dos roteadores: padrões (um ou vários roteadores) e o autenticador do provedor
  const pedirCodigo = DMK.ConfigRoteador.pedirCodigoProvedor({ tratarErro });
  function abrirConfiguracao(aba = 'padroes') {
    const k = abrirJanela({
      icone: 'chip', titulo: 'Configuração dos roteadores', sub: 'Padrões para um ou vários roteadores. Mudança pede o código do autenticador do provedor.',
      abas: [
        { id: 'padroes', rotulo: 'Padrões', icone: 'etiqueta', desenhar: (c) => DMK.ConfigRoteador.abaPadroes(c, k, { provedor: { id: info.id, nome: info.nome }, base: '../api/provedor', pedirCodigo, tratarErro }) },
        { id: 'autenticador', rotulo: 'Autenticador', icone: 'cadeado', desenhar: (c) => DMK.ConfigRoteador.abaAutenticadorProvedor(c, k, { tratarErro }) },
      ],
      rodape: ' ',
    });
    k.irPara(aba);
  }
  $('[data-config]').addEventListener('click', () => info && abrirConfiguracao());
  $('[data-conectar]').addEventListener('click', () => info && abrirConectar());
  $('[data-padrao]').addEventListener('click', () => abrirPadrao());
  $('[data-atualizar]').addEventListener('click', () => carregar(true));
  $('[data-ajuda]').addEventListener('click', () => comoFunciona('Como funciona', `
    <ol class="passos">
      <li>Aqui aparecem só os roteadores configurados com o <strong>seu endereço de ACS</strong>.</li>
      <li>O cliente é reconhecido pelo <strong>login PPPoE</strong> que está no roteador. Sem PPPoE, o DMK Prisma liga o roteador ao cliente pelo <strong>MAC da WAN</strong> ou pelo <strong>IP</strong>, e o vínculo fica fixo.</li>
      <li>Clique num cliente para ver <strong>todas as redes Wi-Fi</strong> do roteador e trocar nome, senha ou estado só das redes que você escolher, ou reiniciar o roteador.</li>
      <li>Na aba <strong>Configurar</strong> da ficha: usuário e senha da tela do roteador, acesso remoto e rede local. Em <strong>Configuração</strong>: padrões para vários roteadores. Toda mudança pede o código do <strong>autenticador do provedor</strong> (ativado uma vez com o código da DMK).</li>
      <li>Comando com <strong>Aguardando contato</strong> vai no próximo Inform periódico do roteador; <strong>Confirmada</strong> só aparece depois que a leitura do roteador mostra o valor novo.</li>
      <li><strong>Online</strong>: falou com o ACS nos últimos ${info?.onlineMin ?? 11} minutos. Comando para roteador que não atende na hora fica na fila e é aplicado no próximo contato.</li>
    </ol>`));

  Promise.resolve(carregar()).finally(() => DMK.pronto());
  setInterval(() => { if (!document.hidden && !document.querySelector('.fundo-modal')) carregar(); }, 30000);
})();
