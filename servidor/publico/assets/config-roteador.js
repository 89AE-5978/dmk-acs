/* DMK ACS - configuração do roteador pela Central e pelo painel do provedor (1.12.0): acesso à tela,
 * acesso remoto e rede local; padrões do provedor aplicados a um ou vários roteadores (o primeiro confere
 * antes dos outros); mapa de marcas (só Central); autenticador do provedor (ativação e situação).
 * Toda mudança: prévia no servidor (o que vai mudar), avisos (rede local, acesso remoto) e código do
 * app autenticador (do admin na Central, do provedor no painel dele). Senha nunca aparece: o campo de
 * senha fica sempre vazio ("em branco = manter"). */
'use strict';
(() => {
  const { el, esc, ic, avisar, api, campo, erroNoCampo, botaoCarregando, carregandoHtml, vazioHtml, falhaNaTela, fimDeSessao, dataHora, haQuanto, confirmar, abrirJanela, seletor, copiar } = window.DMK;
  const SELO = { criada: 'espera', aguardando: 'espera', enviada: 'espera', enviando: 'espera', pendente: 'inv-neutro', confirmada: 'ok', erro: 'desl', 'nao-enviado': 'inv-neutro', 'sem-mudanca': 'ok' };
  const SELO_MAPA = { 'nao-testada': 'desl', simulador: 'espera', real: 'ok' };
  const ROTULOS = {
    acessoUsuario: 'Usuário da tela', acessoSenha: 'Senha da tela', remotoLigado: 'Acesso remoto', remotoPorta: 'Porta remota',
    remotoOrigem: 'Origem liberada', lanIp: 'IP da rede local', lanMascara: 'Máscara', dhcpInicio: 'DHCP início', dhcpFim: 'DHCP fim',
    pppoeUsuario: 'Login PPPoE', pppoeSenha: 'Senha PPPoE', dnsLan: 'DNS', ntpServidor: 'Servidor de hora', fuso: 'Fuso',
    // 1.13.0
    dhcpConcessao: 'Concessão DHCP', wanVlan: 'VLAN', wanIpv6: 'IPv6', upnp: 'UPnP',
    wifi24Largura: 'Largura 2,4 GHz', wifi24Modo: 'Modo 2,4 GHz', wifi24Seguranca: 'Segurança 2,4 GHz', wifi24Visivel: 'Nome visível 2,4 GHz',
    wifi5Largura: 'Largura 5 GHz', wifi5Modo: 'Modo 5 GHz', wifi5Seguranca: 'Segurança 5 GHz', wifi5Visivel: 'Nome visível 5 GHz',
  };
  const GRUPOS = { acesso: ['Acesso à tela do roteador', 'cadeado'], remoto: ['Acesso remoto', 'ip'], lan: ['Rede local e DHCP', 'roteador'], wan: ['Internet (PPPoE e VLAN)', 'link'], wifi24: ['Wi-Fi 2,4 GHz (rede principal)', 'wifi'], wifi5: ['Wi-Fi 5 GHz (rede principal)', 'wifi'], servicos: ['DNS, hora e UPnP', 'relogio'] };
  // Opções dos campos "lista" (as mesmas do servidor; cada modelo aceita só as que o mapa dele traduz)
  const OPCOES = {
    largura24: [['20', '20 MHz'], ['40', '40 MHz'], ['auto', '20/40 MHz automática']],
    largura5: [['20', '20 MHz'], ['40', '40 MHz'], ['80', '80 MHz'], ['160', '160 MHz'], ['auto', 'Automática']],
    modo24: [['bgn', 'b/g/n (Wi-Fi 4)'], ['bgnax', 'b/g/n/ax (Wi-Fi 6)']],
    modo5: [['anac', 'a/n/ac (Wi-Fi 5)'], ['anacax', 'a/n/ac/ax (Wi-Fi 6)']],
    seguranca: [['wpa2', 'WPA2 (AES)'], ['wpa2-wpa3', 'WPA2/WPA3 (misto)'], ['wpa3', 'WPA3']],
  };
  const OPCOES_DE = { wifi24Largura: 'largura24', wifi5Largura: 'largura5', wifi24Modo: 'modo24', wifi5Modo: 'modo5', wifi24Seguranca: 'seguranca', wifi5Seguranca: 'seguranca' };
  const ehWifi = (id) => /^wifi(24|5)/.test(id);
  const SECRETOS = ['senha', 'senhaPppoe'];
  const DICAS = {
    acessoUsuario: 'Quem entra na tela do roteador.',
    acessoSenha: 'Forte: 10+ caracteres, 3 tipos (maiúsculas, minúsculas, números, símbolos). Em branco = manter.',
    remotoPorta: 'Não use a 7547 (é do TR-069).',
    remotoOrigem: 'IP, rede (/24) ou faixa (a-b). Vazio = qualquer origem.',
    lanIp: 'Mudar derruba os aparelhos do cliente até renovarem.',
    lanMascara: 'Ex.: 255.255.255.0',
    pppoeUsuario: 'Errado = cliente sem internet e roteador sem falar com o ACS.',
    pppoeSenha: 'A do cadastro do cliente. Em branco = manter.',
    dnsLan: 'Um ou dois IPs. Ex.: 8.8.8.8,1.1.1.1',
    ntpServidor: 'Ex.: a.st1.ntp.br',
    fuso: 'Ex.: -03:00 (Brasília)',
    dhcpConcessao: 'Em segundos. 86400 = 1 dia; 3600 = 1 hora.',
    wanVlan: 'A mesma da OLT ou do concentrador. Errada = sem internet.',
    upnp: 'Ligado: jogos e câmeras abrem portas sozinhos.',
    wanIpv6: 'O IPv4 continua; o IPv6 depende do provedor entregar.',
    wifi24Visivel: 'Desligado: o nome some da lista; o cliente digita à mão.',
    wifi5Visivel: 'Desligado: o nome some da lista; o cliente digita à mão.',
  };
  // Os mesmos campos do servidor (lib/config-roteador.js), para o formulário dos padrões
  const CATALOGO = [
    ['acessoUsuario', 'acesso', 'Usuário da tela do roteador', 'usuario'], ['acessoSenha', 'acesso', 'Senha da tela do roteador', 'senha'],
    ['remotoLigado', 'remoto', 'Acesso remoto', 'booleano'], ['remotoPorta', 'remoto', 'Porta do acesso remoto', 'porta'], ['remotoOrigem', 'remoto', 'Origem liberada', 'origem'],
    ['lanIp', 'lan', 'IP do roteador na rede local', 'ipv4'], ['lanMascara', 'lan', 'Máscara da rede local', 'mascara'],
    ['dhcpInicio', 'lan', 'DHCP: primeiro endereço', 'ipv4'], ['dhcpFim', 'lan', 'DHCP: último endereço', 'ipv4'], ['dhcpConcessao', 'lan', 'DHCP: tempo de concessão (segundos)', 'concessao'],
    // PPPoE e VLAN são de cada cliente: fora dos padrões
    ['wanIpv6', 'wan', 'IPv6 na internet', 'booleano'],
    ...['24', '5'].flatMap((f) => { const n = f === '24' ? '2,4 GHz' : '5 GHz'; return [[`wifi${f}Largura`, `wifi${f}`, `Largura do canal (${n})`, 'lista'], [`wifi${f}Modo`, `wifi${f}`, `Modo do Wi-Fi (${n})`, 'lista'], [`wifi${f}Seguranca`, `wifi${f}`, `Segurança (${n})`, 'lista'], [`wifi${f}Visivel`, `wifi${f}`, `Nome da rede visível (${n})`, 'booleano']]; }),
    ['dnsLan', 'servicos', 'DNS entregue aos aparelhos', 'dns'], ['ntpServidor', 'servicos', 'Servidor de hora (NTP)', 'host'], ['fuso', 'servicos', 'Fuso horário', 'fuso'], ['upnp', 'servicos', 'UPnP (portas abertas pelos aparelhos)', 'booleano'],
  ].map(([id, grupo, rotulo, tipo]) => ({ id, grupo, rotulo, tipo }));
  const tratarPadrao = (e) => avisar('Não deu certo', e.message, 'erro');
  const rotuloOpcao = (id, v) => ((OPCOES[OPCOES_DE[id]] || []).find(([k]) => k === v) || [])[1];
  const textoValor = (id, v) => (v === null || v === undefined || v === '' ? (id === 'remotoOrigem' ? 'qualquer' : '—') : v === true ? (/Visivel$/.test(id) ? 'visível' : 'ligado') : v === false ? (/Visivel$/.test(id) ? 'escondido' : 'desligado') : rotuloOpcao(id, v) || String(v));

  /**
   * Formulário dos campos (um bloco por grupo). campos: [{id, grupo, rotulo, tipo, mapeado, informado,
   * gravavel, valor}]. Vazio = não mudar. Devolve { el, valores(), limpar() }.
   */
  function formulario(campos, { padrao = false } = {}) {
    const raiz = el('<div class="cfg-grupos"></div>');
    const estados = {};
    const listas = {};
    for (const [g, [titulo, icone]] of Object.entries(GRUPOS)) {
      const doGrupo = campos.filter((c) => c.grupo === g);
      if (!doGrupo.length) continue;
      const bloco = el(`<section class="cfg-grupo"><h4 class="secao">${ic(icone)}<span></span></h4><form class="form cfg-form" autocomplete="off"></form></section>`);
      bloco.querySelector('h4 span').textContent = titulo;
      const form = bloco.querySelector('form');
      form.addEventListener('submit', (e) => e.preventDefault());
      for (const c of doGrupo) {
        const pode = padrao || (c.mapeado && c.gravavel);
        const atual = padrao ? '' : !c.mapeado ? 'Este modelo não tem esse campo no mapa.' : !c.informado ? 'Ainda não lido: use "Ler do roteador".' : !c.gravavel ? `Somente leitura · atual: ${textoValor(c.id, c.valor)}` : SECRETOS.includes(c.tipo) ? DICAS[c.id] : `Atual: ${textoValor(c.id, c.valor)}${DICAS[c.id] && ['pppoeUsuario', 'dnsLan', 'fuso'].includes(c.id) ? ` · ${DICAS[c.id]}` : ''}`;
        if (c.tipo === 'lista') {
          // Seletor: "Manter" + as opções que o modelo aceita (no padrão, todas)
          const r = el(`<div class="rotulo" data-campo="${c.id}"><span></span><div class="cfg-lista"></div><small class="ajuda"></small></div>`);
          r.querySelector('span').textContent = c.rotulo;
          r.querySelector('small').textContent = atual;
          estados[c.id] = '';
          const aceitas = padrao || !c.opcoes ? OPCOES[OPCOES_DE[c.id]] : OPCOES[OPCOES_DE[c.id]].filter(([k]) => c.opcoes.includes(k));
          const sel = seletor([{ valor: '', rotulo: padrao ? 'Não mexer' : 'Manter' }, ...aceitas.map(([valor, rotulo]) => ({ valor, rotulo }))], '', (v) => { estados[c.id] = v; });
          sel.el.disabled = !pode;
          sel.el.setAttribute('aria-label', c.rotulo);
          r.querySelector('.cfg-lista').append(sel.el);
          listas[c.id] = sel;
          form.append(r);
          continue;
        }
        if (c.tipo === 'booleano') {
          const r = el(`<div class="rotulo inteiro" data-campo="${c.id}"><span></span><div class="opcoes-estado" role="radiogroup"></div><small class="ajuda"></small></div>`);
          r.querySelector('span').textContent = c.rotulo;
          r.querySelector('small').textContent = atual;
          estados[c.id] = '';
          const bs = [['', padrao ? 'Não mexer' : 'Manter', 'ok'], ['ligar', 'Ligar', 'ligar'], ['desligar', 'Desligar', 'fechar']].map(([v, rot, i]) => {
            const b = el(`<button type="button" role="radio" data-estado="${v}">${ic(i)}<span>${rot}</span></button>`);
            b.disabled = !pode && v !== '';
            b.addEventListener('click', () => { estados[c.id] = v; for (const x of bs) { x.classList.toggle('ativo', x === b); x.setAttribute('aria-checked', String(x === b)); } });
            r.querySelector('.opcoes-estado').append(b);
            return b;
          });
          bs[0].classList.add('ativo');
          if (/Visivel$/.test(c.id)) { bs[1].querySelector('span').textContent = 'Mostrar'; bs[2].querySelector('span').textContent = 'Esconder'; }
          if (c.valor !== null && c.valor !== undefined && !padrao && c.id === 'remotoLigado') r.querySelector('small').textContent = `${atual}${c.valor ? ' — a tela fica exposta na internet' : ''}`;
          if (padrao && DICAS[c.id]) r.querySelector('small').textContent = DICAS[c.id];
          else if (!padrao && pode && DICAS[c.id] && c.id !== 'remotoLigado') r.querySelector('small').textContent = `${atual} · ${DICAS[c.id]}`;
          form.append(r);
          continue;
        }
        const ehSenha = SECRETOS.includes(c.tipo);
        const f = campo({ rotulo: c.rotulo, nome: c.id, tipo: ehSenha ? 'password' : 'text', max: c.tipo === 'senha' ? 32 : ehSenha || c.tipo === 'pppoe' ? 64 : 40, placeholder: padrao ? (ehSenha ? 'em branco = sem senha no padrão' : 'em branco = não mexer') : (pode ? (ehSenha ? 'manter a atual' : textoValor(c.id, c.valor)) : ''), ajuda: padrao ? (DICAS[c.id] || '') : atual });
        const inp = f.querySelector('input');
        inp.readOnly = !pode;
        if (['remotoPorta', 'dhcpConcessao', 'wanVlan'].includes(c.id)) inp.inputMode = 'numeric';
        if (['lanIp', 'lanMascara', 'dhcpInicio', 'dhcpFim'].includes(c.id)) inp.inputMode = 'decimal';
        if (['pppoeUsuario', 'ntpServidor', 'dnsLan'].includes(c.id)) { inp.autocapitalize = 'off'; inp.spellcheck = false; }
        if (ehSenha) {
          const olho = el(`<button type="button" class="btn ico" title="Mostrar senha">${ic('olho')}</button>`);
          const linha = el('<div class="com-botao"></div>');
          inp.replaceWith(linha); linha.append(inp, olho);
          olho.addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; });
          inp.autocomplete = 'new-password';
        }
        if (c.id === 'remotoOrigem' || c.tipo === 'senha') f.classList.add('inteiro');
        form.append(f);
      }
      raiz.append(bloco);
    }
    function valores() {
      const v = {};
      for (const c of campos) {
        if (c.tipo === 'booleano') { if (estados[c.id]) v[c.id] = estados[c.id] === 'ligar'; continue; }
        if (c.tipo === 'lista') { if (estados[c.id]) v[c.id] = estados[c.id]; continue; }
        const i = raiz.querySelector(`[name="${c.id}"]`);
        if (!i || i.readOnly) continue;
        const t = SECRETOS.includes(c.tipo) ? i.value : i.value.trim();
        if (t !== '') v[c.id] = ['porta', 'concessao', 'vlan'].includes(c.tipo) && /^\d+$/.test(t) ? Number(t) : t;
      }
      return v;
    }
    function definir(v) {   // padrão em edição: preenche (a senha nunca vem)
      for (const [k, x] of Object.entries(v || {})) {
        if (listas[k]) { listas[k].definir(x); estados[k] = x; continue; }
        const i = raiz.querySelector(`[name="${k}"]`);
        if (i) i.value = String(x);
        const r = raiz.querySelector(`[data-campo="${k}"]`);
        if (r) r.querySelector(`[data-estado="${x ? 'ligar' : 'desligar'}"]`)?.click();
      }
    }
    function erro(nome, msg) {
      const form = raiz.querySelector(`[name="${nome}"]`)?.closest('form') || raiz.querySelector(`[data-campo="${nome}"]`)?.closest('form');
      if (!form) return false;
      if (form.querySelector(`[name="${nome}"]`)) return erroNoCampo(form, nome, msg);
      avisar('Confira o campo', msg, 'erro');
      return true;
    }
    return { el: raiz, valores, definir, erro };
  }

  /** Avisos obrigatórios antes de mandar: IP da rede local e acesso remoto. Devolve as confirmações ou null. */
  async function avisos(v, { lote = false } = {}) {
    const r = {};
    if (v.lanIp || v.lanMascara) {
      if (!(await confirmar({ titulo: 'Mudar o IP da rede local?', texto: `${lote ? 'Em cada roteador, os' : 'Os'} aparelhos do cliente perdem a conexão até renovarem o endereço (ou reiniciarem). Quem abre a tela do roteador pelo IP antigo precisa usar o novo.`, botao: 'Entendi, mudar', perigo: true }))) return null;
      r.confirmarLan = true;
    }
    if (v.pppoeUsuario || v.pppoeSenha || v.wanVlan) {
      const oque = v.wanVlan ? (v.pppoeUsuario || v.pppoeSenha ? 'o PPPoE e a VLAN' : 'a VLAN da internet') : 'o PPPoE';
      if (!(await confirmar({ titulo: `Mudar ${oque}?`, texto: 'A internet do cliente cai na hora. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confira com o cadastro do cliente e a configuração da OLT.', botao: 'Entendi, mudar', perigo: true }))) return null;
      r.confirmarWan = true;
    }
    if (Object.keys(v).some(ehWifi)) {
      if (!(await confirmar({ titulo: 'Mudar o rádio do Wi-Fi?', texto: `${lote ? 'Em cada roteador, os' : 'Os'} aparelhos no Wi-Fi caem por alguns segundos. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar; com o nome escondido, o cliente precisa digitá-lo.`, botao: 'Entendi, mudar', perigo: true }))) return null;
      r.confirmarWifi = true;
    }
    if (v.remotoLigado === true) {
      if (!(await confirmar({ titulo: 'Ligar o acesso remoto?', texto: 'A tela do roteador fica exposta na internet. Use senha forte e, quando o modelo permitir, libere só a origem do provedor.', botao: 'Entendi, ligar', perigo: true }))) return null;
      r.confirmarRemoto = true;
    }
    return r;
  }

  const listaMudancas = (m) => m.map((x) => (!('para' in x) ? `${ROTULOS[x.campo]}: nova (não aparece)` : `${ROTULOS[x.campo]}: ${textoValor(x.campo, x.de)} → ${textoValor(x.campo, x.para)}`));

  // ------------------------------------------------------------ aba "Configurar" (um roteador)
  function abaConfigurar(corpo, j, { url, pedirCodigo, tratarErro = tratarPadrao, lado = 'central' }) {
    const provedor = lado === 'provedor';
    j.rodape.innerHTML = '';
    corpo.innerHTML = carregandoHtml('Lendo a configuração do roteador…');
    let temporizador = null;
    const anterior = j.aoFechar;
    j.aoFechar = () => { clearTimeout(temporizador); anterior?.(); };
    async function carregar(x) {
      let d = x;
      if (!d) { try { d = await api('GET', url); } catch (e) { if (fimDeSessao(e)) return tratarErro(e); return falhaNaTela(corpo, e, () => carregar()); } }
      if (!corpo.isConnected) return;
      desenhar(d);
    }
    function desenhar(d) {
      corpo.innerHTML = '';
      corpo.classList.add('cfg-aba');
      const m = d.mapa;
      const topo = el(`<div class="cfg-topo"><div class="cfg-modelo"><strong></strong><small class="fraco"></small></div><span class="selo"></span></div>`);
      const nomeModelo = d.roteador.nomeModelo && d.roteador.nomeModelo !== d.roteador.produto ? d.roteador.nomeModelo : d.roteador.produto;
      topo.querySelector('strong').textContent = `${d.roteador.fabricante} ${nomeModelo}`;
      topo.querySelector('small').textContent = [d.roteador.dadosModelo || 'modelo de dados não informado', d.roteador.hardware ? `hardware ${d.roteador.hardware}` : '', m ? `mapa ${m.marca} ${m.modelo}` : ''].filter(Boolean).join(' · ');
      const selo = topo.querySelector('.selo');
      selo.className = `selo ${m ? SELO_MAPA[m.situacao] : 'desl'}`;
      selo.textContent = m ? m.rotuloSituacao : 'Fora do mapa';
      corpo.append(topo);
      if (!m || !m.liberado) {
        const fim = provedor ? ' Fale com a DMK para incluir e testar este modelo.' : '';
        corpo.append(el(`<div class="aviso-caixa atencao">${ic('alerta')}<span>${!m ? `Este modelo ainda não está no mapa de marcas: o painel não sabe onde fica cada campo nele. Alteração bloqueada.${fim}` : `${esc(m.marca)} ${esc(m.modelo)} ainda não foi testado: alteração bloqueada.${provedor ? fim : ' Teste no laboratório e marque a situação em "Marcas".'}`}</span></div>`));
      } else if (m.situacao === 'simulador') {
        corpo.append(el(`<div class="aviso-caixa">${ic('alerta')}<span>${provedor ? 'Testado só no simulador. Aplique primeiro em um roteador de teste e confira na tela dele antes de usar em vários clientes.' : 'Testado só no simulador. Antes de usar em vários clientes, teste em um roteador real e marque "Testada em roteador real" em Marcas.'}</span></div>`));
      }
      const form = formulario(d.campos.filter((c) => c.mapeado || m));
      if (!m || !m.liberado) form.el.querySelectorAll('input').forEach((i) => { i.readOnly = true; });
      if (!m || !m.liberado) form.el.querySelectorAll('.opcoes-estado button').forEach((b) => { b.disabled = true; });
      corpo.append(form.el);
      if (d.senhaPeloPainel) corpo.append(el(`<p class="fraco pequeno cfg-nota">${ic('cadeado')}<span>Senha forte gravada pelo painel em ${esc(dataHora(d.senhaPeloPainel.em))}.</span></p>`));
      // Últimos comandos
      if (d.comandos.length) {
        const h = el('<div class="comandos-wifi"><h4 class="secao">Últimas mudanças</h4><ul class="lista-comandos"></ul></div>');
        for (const c of d.comandos.slice(0, 5)) {
          const li = el('<li><span class="selo"></span><div><strong></strong><small class="fraco"></small></div></li>');
          li.querySelector('.selo').className = `selo ${SELO[c.estado] || 'espera'}`;
          li.querySelector('.selo').textContent = c.rotulo;
          li.querySelector('strong').textContent = c.campos.map((k) => ROTULOS[k] || k).join(', ');
          const espera = c.estado === 'aguardando' ? 'O roteador ainda não buscou: recebe no próximo contato (até 5 min).' : c.estado === 'enviada' ? 'Recebido; a confirmação vem da próxima leitura.' : '';
          li.querySelector('small').textContent = [`${dataHora(c.criadoEm)}${c.por ? ` · ${c.por}` : ''}${c.lote ? ' · em lote' : ''}`, c.mensagem, espera].filter(Boolean).join(' · ');
          h.querySelector('ul').append(li);
        }
        corpo.append(h);
      }
      if (d.comandos.some((c) => ['criada', 'aguardando', 'enviada'].includes(c.estado))) { clearTimeout(temporizador); temporizador = setTimeout(() => { if (corpo.isConnected) carregar(); }, 8000); }

      j.rodape.innerHTML = '';
      const ler = el(`<button type="button" class="btn">${ic('atualizar')}<span>Ler do roteador</span></button>`);
      ler.disabled = !m;
      ler.addEventListener('click', async () => {
        botaoCarregando(ler, true);
        try { const x = await api('POST', `${url}/ler`); avisar(x.situacao === 'aplicado' ? 'Lido do roteador' : 'Leitura na fila', x.situacao === 'aplicado' ? (x.faltam.length ? 'Alguns campos não existem neste roteador.' : '') : 'O roteador responde no próximo contato (até 5 min).'); carregar(x); } catch (e) { botaoCarregando(ler, false); tratarErro(e); }
      });
      const aplicar = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Aplicar</span></button>`);
      aplicar.disabled = !m || !m.liberado;
      aplicar.addEventListener('click', async () => {
        const v = form.valores();
        if (!Object.keys(v).length) return avisar('Nada para aplicar', 'Preencha ou escolha o que mudar.', 'erro');
        const conf = await avisos(v);
        if (!conf) return;
        botaoCarregando(aplicar, true);
        let previa;
        try { previa = (await api('POST', url, { valores: v, ...conf, previa: true })).previa; } catch (e) {
          botaoCarregando(aplicar, false);
          if (!(e.campo && form.erro(e.campo, e.message))) tratarErro(e);
          return;
        }
        botaoCarregando(aplicar, false);
        pedirCodigo('Confirmar a mudança', `Vai mudar: ${listaMudancas(previa).join('; ')}.`, 'Aplicar', async (codigo, k) => {
          const x = await api('POST', url, { valores: v, ...conf, codigo });
          k.fechar();
          const c = x.comando;
          avisar(c.estado === 'confirmada' ? 'Aplicado e confirmado' : c.estado === 'aguardando' ? 'Na fila do roteador' : c.estado === 'erro' ? 'O roteador não confirmou' : 'Enviado', c.mensagem || (c.estado === 'aguardando' ? 'Ele recebe no próximo contato (até 5 minutos).' : ''), c.estado === 'erro' ? 'erro' : 'ok');
          desenhar(x);
        });
      });
      j.rodape.append(ler, aplicar);
    }
    carregar();
  }

  // ------------------------------------------------------------ aba "Padrões" do provedor
  function abaPadroes(corpo, j, { provedor, pedirCodigo, tratarErro = tratarPadrao, campos = CATALOGO, base = `../api/central/provedores/${provedor.id}` }) {
    j.rodape.innerHTML = '';
    corpo.innerHTML = carregandoHtml();
    async function carregar() {
      let lista;
      try { lista = await api('GET', `${base}/padroes`); } catch (e) { if (fimDeSessao(e)) return tratarErro(e); return falhaNaTela(corpo, e, carregar); }
      if (!corpo.isConnected) return;
      corpo.innerHTML = '';
      corpo.append(el(`<p class="fraco">Um padrão guarda a configuração que o provedor quer em todos os roteadores. Aplique em um ou em vários: o primeiro precisa confirmar antes de seguir, e o lote para no primeiro erro.</p>`));
      if (!lista.length) corpo.append(el(vazioHtml('Nenhum padrão ainda', 'Crie um em "Novo padrão": usuário e senha da tela, acesso remoto e rede local.')));
      else {
        const ul = el('<ul class="cfg-padroes"></ul>');
        for (const p of lista) {
          const li = el(`<li><div class="cfg-padrao-txt"><strong></strong><small class="fraco"></small></div><div class="cfg-padrao-botoes"></div></li>`);
          li.querySelector('strong').textContent = p.nome;
          const itens = [...Object.entries(p.valores).map(([k, v]) => `${ROTULOS[k]}: ${textoValor(k, v)}`), ...(p.temSenha ? ['Senha da tela: definida'] : [])];
          li.querySelector('small').textContent = `${itens.join(' · ')}${p.por ? ` · por ${p.por} em ${dataHora(p.em)}` : ''}`;
          li.querySelector('small').title = itens.join('\n');
          const editar = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Editar</span></button>`);
          const usar = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Aplicar</span></button>`);
          editar.addEventListener('click', () => editarPadrao(p));
          usar.addEventListener('click', () => aplicarPadrao(p));
          li.querySelector('.cfg-padrao-botoes').append(editar, usar);
          ul.append(li);
        }
        corpo.append(ul);
      }
      j.rodape.innerHTML = '';
      const novo = el(`<button type="button" class="btn primario">${ic('mais')}<span>Novo padrão</span></button>`);
      novo.addEventListener('click', () => editarPadrao(null));
      j.rodape.append(novo);
    }

    function editarPadrao(p) {
      const k = abrirJanela({ icone: 'etiqueta', titulo: p ? `Padrão: ${p.nome}` : 'Novo padrão', sub: `${provedor.nome} · em branco = o padrão não mexe nesse campo`, tamanho: 'ficha cfg-janela', corpo: '<div></div>', rodape: ' ' });
      const caixa = k.corpo.firstChild;
      const nomeF = el('<form class="form" autocomplete="off"></form>');
      nomeF.append(campo({ rotulo: 'Nome do padrão', nome: 'nome', valor: p ? p.nome : '', max: 40, inteiro: true, placeholder: 'ex.: Padrão fibra 2026' }));
      nomeF.addEventListener('submit', (e) => e.preventDefault());
      const form = formulario(campos.map((c) => ({ ...c, mapeado: true, informado: true, gravavel: true, valor: null })), { padrao: true });
      if (p) form.definir(p.valores);
      if (p && p.temSenha) form.el.querySelector('[name="acessoSenha"]').placeholder = 'definida · em branco = manter';
      caixa.append(nomeF, form.el);
      k.rodape.innerHTML = '';
      if (p) {
        const excluir = el(`<button type="button" class="btn perigo">${ic('lixo')}<span>Excluir</span></button>`);
        excluir.addEventListener('click', () => pedirCodigo('Excluir padrão', `O padrão "${p.nome}" some. Os roteadores não mudam.`, 'Excluir', async (codigo, c) => {
          await api('DELETE', `${base}/padroes/${p.id}`, { codigo }); c.fechar(); k.fechar(); avisar('Padrão excluído'); carregar();
        }));
        k.rodape.append(excluir);
      }
      const salvar = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar padrão</span></button>`);
      salvar.addEventListener('click', async () => {
        const corpoPedido = { nome: nomeF.querySelector('[name="nome"]').value, valores: form.valores() };
        const metodo = p ? 'PUT' : 'POST', alvo = p ? `${base}/padroes/${p.id}` : `${base}/padroes`;
        botaoCarregando(salvar, true);
        try { await api(metodo, alvo, { ...corpoPedido, previa: true }); } catch (e) {
          botaoCarregando(salvar, false);
          if (e.campo === 'nome') erroNoCampo(nomeF, 'nome', e.message); else if (!(e.campo && form.erro(e.campo, e.message))) tratarErro(e);
          return;
        }
        botaoCarregando(salvar, false);
        pedirCodigo('Salvar padrão', 'O padrão guarda a senha cifrada; ela não aparece de novo.', 'Salvar', async (codigo, c) => {
          await api(metodo, alvo, { ...corpoPedido, codigo }); c.fechar(); k.fechar(); avisar('Padrão salvo', corpoPedido.nome); carregar();
        });
      });
      k.rodape.append(salvar);
    }

    async function aplicarPadrao(p) {
      const k = abrirJanela({ icone: 'enviar', titulo: `Aplicar "${p.nome}"`, sub: `${provedor.nome} · escolha os roteadores; o primeiro da lista vai antes e precisa confirmar`, tamanho: 'ficha cfg-janela', corpo: carregandoHtml('Lendo os roteadores…'), rodape: ' ' });
      k.rodape.innerHTML = '';
      let rs;
      try { rs = await api('GET', `${base}/roteadores`); } catch (e) { return falhaNaTela(k.corpo, e, () => { k.fechar(); aplicarPadrao(p); }); }
      const marcados = new Set();
      const verif = new Map();
      k.corpo.innerHTML = '';
      const barra = el(`<div class="cfg-lote-barra"><label class="busca">${ic('pesquisar')}<input type="search" placeholder="Pesquisar cliente, modelo, serial…" aria-label="Pesquisar"></label><button type="button" class="btn" data-todos>${ic('ok')}<span>Marcar visíveis</span></button><button type="button" class="btn" data-verificar>${ic('atualizar')}<span>Verificar</span></button></div>`);
      const tabela = el('<div class="mini-lista mini-cartoes cfg-lote-lista"><table><thead><tr><th class="cfg-col-marca"></th><th>Cliente / PPPoE</th><th>Roteador</th><th>Situação</th><th>Pronto?</th></tr></thead><tbody></tbody></table></div>');
      const resumo = el('<p class="fraco pequeno cfg-lote-resumo"></p>');
      k.corpo.append(barra, tabela, resumo);
      const busca = barra.querySelector('input');
      const visiveis = () => rs.filter((r) => `${r.cliente} ${r.pppoe} ${r.modelo} ${r.fabricante} ${r.serial}`.toLowerCase().includes(busca.value.trim().toLowerCase()));
      function linhas() {
        const tb = tabela.querySelector('tbody');
        tb.innerHTML = '';
        const vis = visiveis();
        if (!vis.length) tb.append(el(`<tr><td colspan="5" class="fraco">${rs.length ? 'Nada com essa pesquisa.' : 'Nenhum roteador deste provedor.'}</td></tr>`));
        for (const r of vis) {
          const v = verif.get(r.id);
          const tr = el(`<tr class="linha-clicavel"><td class="cfg-col-marca"><input type="checkbox" aria-label="Escolher"></td><td></td><td data-rotulo="Roteador"></td><td data-rotulo="Situação"><span class="selo ${r.online ? 'ok' : 'desl'}">${r.online ? 'Online' : 'Offline'}</span></td><td data-rotulo="Pronto?"></td></tr>`);
          const cb = tr.querySelector('input');
          cb.checked = marcados.has(r.id);
          tr.children[1].textContent = r.cliente || r.pppoe || '—';
          tr.children[2].textContent = `${r.modelo} ${r.serial}`;
          const pronto = tr.children[4];
          if (v) { pronto.innerHTML = `<span class="selo ${v.pronto ? 'ok' : v.semMudanca ? 'inv-neutro' : 'desl'}">${v.pronto ? 'Pronto' : v.semMudanca ? 'Já está assim' : 'Não'}</span>`; if (!v.pronto) pronto.title = v.mensagem; }
          else pronto.innerHTML = '<span class="fraco">—</span>';
          const alternar = () => { if (marcados.has(r.id)) marcados.delete(r.id); else marcados.add(r.id); linhas(); };
          tr.addEventListener('click', (e) => { if (e.target !== cb) alternar(); });
          cb.addEventListener('change', alternar);
          tb.append(tr);
        }
        const ordem = [...marcados].map((id) => rs.find((r) => r.id === id)).filter(Boolean);
        resumo.textContent = ordem.length ? `${ordem.length} escolhido(s). Primeiro: ${ordem[0].cliente || ordem[0].pppoe || ordem[0].serial} (${ordem[0].online ? 'online' : 'offline: escolha um online para começar'}).` : 'Marque os roteadores. O primeiro marcado vai antes e precisa confirmar.';
        aplicar.disabled = !ordem.length;
      }
      busca.addEventListener('input', linhas);
      barra.querySelector('[data-todos]').addEventListener('click', () => { for (const r of visiveis()) marcados.add(r.id); linhas(); });
      const verificar = barra.querySelector('[data-verificar]');
      verificar.addEventListener('click', async () => {
        if (!marcados.size) return avisar('Marque os roteadores', 'A verificação olha só os escolhidos.', 'erro');
        botaoCarregando(verificar, true);
        try { for (const x of await api('POST', `${base}/padroes/${p.id}/verificar`, { roteadores: [...marcados] })) verif.set(x.roteador, x); linhas(); } catch (e) { tratarErro(e); } finally { botaoCarregando(verificar, false); }
      });
      const aplicar = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Aplicar nos escolhidos</span></button>`);
      aplicar.addEventListener('click', async () => {
        const ids = [...marcados];
        const valores = { ...p.valores };
        const conf = await avisos(valores, { lote: true });
        if (!conf) return;
        botaoCarregando(aplicar, true);
        try { await api('POST', `${base}/padroes/${p.id}/aplicar`, { roteadores: ids, ...conf, previa: true }); } catch (e) { botaoCarregando(aplicar, false); return tratarErro(e); }
        botaoCarregando(aplicar, false);
        pedirCodigo('Aplicar o padrão', `"${p.nome}" em ${ids.length} roteador(es). O primeiro confirma antes dos outros; para no primeiro erro.`, 'Aplicar', async (codigo, c) => {
          const l = await api('POST', `${base}/padroes/${p.id}/aplicar`, { roteadores: ids, ...conf, codigo });
          c.fechar();
          acompanhar(k, l, rs);
        });
      });
      k.rodape.append(aplicar);
      linhas();
    }

    function acompanhar(k, l, rs) {
      k.titulo(`Lote: ${l.padrao}`, 'Andamento por roteador. Pode fechar: o lote continua no servidor.');
      k.rodape.innerHTML = '';
      let t = null;
      const anterior = k.aoFechar;
      k.aoFechar = () => { clearTimeout(t); anterior?.(); };
      const nome = (id) => { const r = rs.find((x) => x.id === id); return r ? `${r.cliente || r.pppoe || r.serial} · ${r.modelo}` : id; };
      function desenhar(x) {
        k.corpo.innerHTML = '';
        const est = { andamento: ['espera', 'Em andamento'], concluido: ['ok', 'Concluído'], parado: ['desl', 'Parado'], interrompido: ['desl', 'Interrompido'] }[x.estado] || ['espera', x.estado];
        const topo = el(`<div class="cfg-topo"><div class="cfg-modelo"><strong></strong><small class="fraco"></small></div><span class="selo ${est[0]}">${est[1]}</span></div>`);
        topo.querySelector('strong').textContent = `${x.itens.filter((i) => ['confirmada', 'sem-mudanca'].includes(i.estado)).length} de ${x.itens.length} confirmados`;
        topo.querySelector('small').textContent = `${dataHora(x.criadoEm)} · ${x.por}`;
        k.corpo.append(topo);
        if (x.mensagem) { const a = el(`<div class="aviso-caixa atencao">${ic('alerta')}<span></span></div>`); a.querySelector('span').textContent = x.mensagem; k.corpo.append(a); }
        const ul = el('<ul class="lista-comandos cfg-lote-itens"></ul>');
        x.itens.forEach((i, n) => {
          const li = el('<li><span class="selo"></span><div><strong></strong><small class="fraco"></small></div></li>');
          li.querySelector('.selo').className = `selo ${SELO[i.estado] || 'espera'}`;
          li.querySelector('.selo').textContent = i.rotulo;
          li.querySelector('strong').textContent = `${n + 1}. ${nome(i.roteador)}`;
          li.querySelector('small').textContent = i.mensagem || (n === 0 && x.estado === 'andamento' && i.estado !== 'confirmada' ? 'Primeiro: esperando a confirmação antes de seguir.' : '');
          ul.append(li);
        });
        k.corpo.append(ul);
        if (x.estado === 'andamento') t = setTimeout(async () => { try { desenhar(await api('GET', `${base}/lotes/${x.id}`)); } catch (e) { tratarErro(e); } }, 1500);
      }
      desenhar(l);
    }
    carregar();
  }

  // ------------------------------------------------------------ seção "Marcas" (mapa por marca e modelo)
  async function secaoMarcas(alvo, { pedirCodigo, tratarErro = tratarPadrao, admin = true }) {
    let lista;
    try { lista = await api('GET', '../api/central/marcas'); } catch (e) { return tratarErro(e); }
    alvo.innerHTML = `<div class="painel-rolagem cfg-marcas">
      <p class="fraco">Onde fica cada campo em cada marca e modelo. Só modelos testados podem ser alterados pelo painel. "Testada no simulador" prova o fluxo; confirme os nomes num roteador real antes de usar em vários clientes.</p>
      <div class="mini-lista mini-cartoes"><table><thead><tr><th>Marca e modelo</th><th>Dados</th><th>Campos</th><th>Situação</th><th></th></tr></thead><tbody></tbody></table></div></div>`;
    const tb = alvo.querySelector('tbody');
    for (const m of lista) {
      const tr = el(`<tr><td><div class="celula-dupla"><strong></strong><small></small></div></td><td data-rotulo="Dados"></td><td data-rotulo="Campos" class="cfg-campos"></td><td data-rotulo="Situação"><span class="selo ${SELO_MAPA[m.situacao]}"></span></td><td class="cfg-col-acao"></td></tr>`);
      tr.querySelector('strong').textContent = `${m.marca} ${m.modelo}`;
      tr.querySelector('small').textContent = m.marcadoPor ? `marcado por ${m.marcadoPor} ${haQuanto(m.marcadoEm)}` : (m.notas[0] || '');
      tr.querySelector('small').title = m.notas.join('\n');
      tr.children[1].textContent = m.dados;
      tr.children[2].textContent = m.campos.map((c) => ROTULOS[c]).join(', ');
      tr.children[2].title = tr.children[2].textContent;
      tr.querySelector('.selo').textContent = m.rotuloSituacao;
      if (admin) {
        const b = el(`<button type="button" class="btn">${ic('etiqueta')}<span>Situação</span></button>`);
        b.addEventListener('click', () => mudarSituacao(m));
        tr.querySelector('.cfg-col-acao').append(b);
      }
      tb.append(tr);
    }
    function mudarSituacao(m) {
      let escolha = m.situacao;
      const k = abrirJanela({ icone: 'etiqueta', titulo: `${m.marca} ${m.modelo}`, sub: 'Situação do teste deste modelo', tamanho: 'pequeno', corpo: '<div class="form"></div>', rodape: ' ' });
      const rot = el('<label class="rotulo inteiro"><span>Situação</span></label>');
      const sel = seletor([{ valor: 'nao-testada', rotulo: 'Não testada (bloqueia alteração)' }, { valor: 'simulador', rotulo: 'Testada no simulador' }, { valor: 'real', rotulo: 'Testada em roteador real' }], escolha, (v) => { escolha = v; });
      rot.append(sel.el, el('<small class="ajuda">Marque "roteador real" só depois de aplicar e conferir num equipamento de verdade.</small>'));
      k.corpo.firstChild.append(rot);
      k.rodape.innerHTML = '';
      const ok = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar</span></button>`);
      ok.addEventListener('click', () => { k.fechar(); pedirCodigo('Mudar a situação', `${m.marca} ${m.modelo}: ${{ 'nao-testada': 'não testada', simulador: 'testada no simulador', real: 'testada em roteador real' }[escolha]}.`, 'Salvar', async (codigo, c) => {
        await api('PUT', `../api/central/marcas/${m.id}`, { situacao: escolha, codigo }); c.fechar(); avisar('Situação salva'); secaoMarcas(alvo, { pedirCodigo, tratarErro, admin });
      }); });
      k.rodape.append(ok);
    }
  }

  // ------------------------------------------------------------ autenticador do provedor (1.12.0)
  /** Janela do código de 6 dígitos. acao(codigo, janela) pode lançar erro com campo "codigo". */
  function janelaCodigo({ titulo, texto, botao, rotulo = 'Código do app autenticador', acao, tratarErro = tratarPadrao }) {
    const j = abrirJanela({ icone: 'cadeado', titulo, tamanho: 'pequeno', corpo: '<div></div>', rodape: ' ' });
    const form = el('<form class="form" autocomplete="off"></form>');
    const c = campo({ rotulo, nome: 'codigo', max: 6, placeholder: '000000', inteiro: true, ajuda: texto });
    const inp = c.querySelector('input'); inp.inputMode = 'numeric'; inp.classList.add('codigo-6'); inp.autocomplete = 'one-time-code';
    form.append(c);
    j.corpo.firstChild.append(form);
    j.rodape.innerHTML = '';
    const ok = el(`<button type="button" class="btn primario">${ic('ok')}<span></span></button>`);
    ok.querySelector('span').textContent = botao;
    ok.addEventListener('click', async () => {
      botaoCarregando(ok, true);
      try { await acao(inp.value, j); } catch (e) { botaoCarregando(ok, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e, j); }
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); ok.click(); });
    j.rodape.append(ok);
    inp.focus();
    return j;
  }

  /**
   * Painel do provedor: ativa o autenticador do provedor em 2 passos (código de ativação da DMK -> QR ->
   * 1º código do app). aoAtivar() é chamado depois de ligado.
   */
  function abrirAtivacao({ estado = null, tratarErro = tratarPadrao, aoAtivar = () => {} } = {}) {
    const j = abrirJanela({ icone: 'cadeado', titulo: 'Ativar o autenticador do provedor', sub: 'Uma vez só. Depois, cada mudança nos roteadores pede o código do app.', tamanho: 'medio', corpo: '<div></div>', rodape: ' ' });
    const caixa = j.corpo.firstChild;
    function passo1() {
      caixa.innerHTML = '';
      j.rodape.innerHTML = '';
      caixa.append(el(`<div class="aviso-caixa">${ic('cadeado')}<span>Para mudar a configuração dos roteadores pelo painel, o provedor usa um app autenticador (Google Authenticator, Authy ou outro). Peça à DMK o <strong>código de ativação</strong> (vale 24 horas e serve uma vez só).${estado && estado.ativacaoPendente ? ` Há um código válido até ${esc(dataHora(estado.ativacaoExpira))}.` : ''}</span></div>`));
      const form = el('<form class="form" autocomplete="off"></form>');
      const c = campo({ rotulo: 'Código de ativação', nome: 'ativacao', max: 14, placeholder: 'XXXX-XXXX-XXXX', inteiro: true });
      const inp = c.querySelector('input'); inp.autocapitalize = 'characters'; inp.spellcheck = false; inp.classList.add('mono');
      form.append(c);
      caixa.append(form);
      const ok = el(`<button type="button" class="btn primario">${ic('ok')}<span>Continuar</span></button>`);
      ok.addEventListener('click', async () => {
        botaoCarregando(ok, true);
        try { passo2(await api('POST', '../api/provedor/autenticador/iniciar', { ativacao: inp.value })); } catch (e) { botaoCarregando(ok, false); if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e); }
      });
      form.addEventListener('submit', (e) => { e.preventDefault(); ok.click(); });
      j.rodape.append(ok);
      inp.focus();
    }
    function passo2({ token, segredo, qr }) {
      caixa.innerHTML = '';
      j.rodape.innerHTML = '';
      const caixaQr = el(`<div class="qr-caixa"><img alt="QR Code do app autenticador"><div><small class="fraco">No app, toque em "+" e escaneie. Ou digite esta chave:</small>
        <div class="codigo"><code></code><button type="button" class="fantasma" aria-label="Copiar chave">${ic('copiar')}</button></div>
        <small class="fraco">Mais de uma pessoa pode escanear agora, cada uma no seu celular.</small></div></div>`);
      caixaQr.querySelector('img').src = qr;
      caixaQr.querySelector('code').textContent = segredo.replace(/(.{4})/g, '$1 ').trim();
      caixaQr.querySelector('button').addEventListener('click', () => copiar(segredo));
      const form = el('<form class="form" autocomplete="off"></form>');
      const c = campo({ rotulo: 'Código de 6 dígitos do app', nome: 'codigo', max: 6, placeholder: '000000', inteiro: true });
      const inp = c.querySelector('input'); inp.inputMode = 'numeric'; inp.classList.add('codigo-6'); inp.autocomplete = 'one-time-code';
      form.append(c);
      caixa.append(caixaQr, form);
      const ok = el(`<button type="button" class="btn primario">${ic('ok')}<span>Ativar</span></button>`);
      ok.addEventListener('click', async () => {
        botaoCarregando(ok, true);
        try {
          await api('POST', '../api/provedor/autenticador/concluir', { token, codigo: inp.value });
          j.fechar(); avisar('Autenticador ativado', 'A partir de agora, cada mudança pede o código do app.'); aoAtivar();
        } catch (e) {
          botaoCarregando(ok, false);
          if (e.campo === 'token' || e.campo === 'ativacao') { avisar('Comece de novo', e.message, 'erro'); passo1(); } else if (!(e.campo && erroNoCampo(form, e.campo, e.message))) tratarErro(e);
        }
      });
      form.addEventListener('submit', (e) => { e.preventDefault(); ok.click(); });
      j.rodape.append(ok);
      inp.focus();
    }
    passo1();
    return j;
  }

  /** Painel do provedor: pedirCodigo que usa o autenticador do provedor (e abre a ativação se faltar). */
  function pedirCodigoProvedor({ tratarErro = tratarPadrao } = {}) {
    return async function pedir(titulo, texto, botao, acao) {
      let est;
      try { est = await api('GET', '../api/provedor/autenticador'); } catch (e) { return tratarErro(e); }
      if (!est.ativo) return abrirAtivacao({ estado: est, tratarErro, aoAtivar: () => pedir(titulo, texto, botao, acao) });
      janelaCodigo({
        titulo, texto, botao, rotulo: 'Código do autenticador do provedor', acao,
        tratarErro: (e, j) => { if (e.semAutenticador) { j.fechar(); return abrirAtivacao({ tratarErro, aoAtivar: () => pedir(titulo, texto, botao, acao) }); } tratarErro(e); },
      });
    };
  }

  function dadosAutenticador(est) {
    const itens = [
      ['cadeado', 'Autenticador do provedor', est.ativo ? 'ativo' : 'não ativado'],
      ...(est.ativo ? [['relogio', 'Ativado em', `${dataHora(est.ativoEm)}${est.ativadoPor ? ` · ${est.ativadoPor}` : ''}`]] : []),
      ...(est.ativacaoPendente ? [['etiqueta', 'Código de ativação', `válido até ${dataHora(est.ativacaoExpira)}${est.ativacaoPor ? ` · gerado por ${est.ativacaoPor}` : ''}`]] : []),
      ...(est.bloqueadoAte ? [['alerta', 'Confirmação bloqueada', `até ${dataHora(est.bloqueadoAte)} (códigos errados)`]] : []),
    ];
    const d = el('<div class="dados"></div>');
    for (const [i, r, v] of itens) {
      const x = el(`<div class="dado">${ic(i)}<div><small></small><strong></strong></div></div>`);
      x.querySelector('small').textContent = r; x.querySelector('strong').textContent = v;
      d.append(x);
    }
    return d;
  }

  /** Painel do provedor: situação do autenticador, ativar e desligar. */
  function abaAutenticadorProvedor(corpo, j, { tratarErro = tratarPadrao } = {}) {
    j.rodape.innerHTML = '';
    corpo.innerHTML = carregandoHtml();
    async function carregar() {
      let est;
      try { est = await api('GET', '../api/provedor/autenticador'); } catch (e) { if (fimDeSessao(e)) return tratarErro(e); return falhaNaTela(corpo, e, carregar); }
      if (!corpo.isConnected) return;
      corpo.innerHTML = '';
      corpo.append(el(`<p class="fraco">Ver a configuração não pede nada. Para <strong>mudar</strong> um roteador ou um padrão, o painel pede o código do app autenticador do provedor: só quem tem o celular cadastrado muda. Cada mudança fica no registro da DMK com o nome de quem fez.</p>`), dadosAutenticador(est));
      j.rodape.innerHTML = '';
      if (!est.ativo) {
        const ativar = el(`<button type="button" class="btn primario">${ic('cadeado')}<span>Ativar</span></button>`);
        ativar.addEventListener('click', () => abrirAtivacao({ estado: est, tratarErro, aoAtivar: carregar }));
        j.rodape.append(ativar);
      } else {
        const desligar = el(`<button type="button" class="btn perigo">${ic('fechar')}<span>Desligar</span></button>`);
        desligar.addEventListener('click', () => janelaCodigo({
          titulo: 'Desligar o autenticador', texto: 'Ninguém muda roteadores pelo painel até ativar de novo (com um código novo da DMK).', botao: 'Desligar', rotulo: 'Código do autenticador do provedor', tratarErro,
          acao: async (codigo, k) => { await api('DELETE', '../api/provedor/autenticador', { codigo }); k.fechar(); avisar('Autenticador desligado'); carregar(); },
        }));
        j.rodape.append(desligar);
      }
    }
    carregar();
  }

  /** Central: autenticador de um provedor (gerar código de ativação e desligar), com o autenticador do admin. */
  function abaAutenticadorCentral(corpo, j, { provedor, pedirCodigo, tratarErro = tratarPadrao }) {
    const url = `../api/central/provedores/${provedor.id}/autenticador`;
    j.rodape.innerHTML = '';
    corpo.innerHTML = carregandoHtml();
    async function carregar() {
      let est;
      try { est = await api('GET', url); } catch (e) { if (fimDeSessao(e)) return tratarErro(e); return falhaNaTela(corpo, e, carregar); }
      if (!corpo.isConnected) return;
      corpo.innerHTML = '';
      corpo.append(el(`<p class="fraco">Para o provedor configurar roteadores pelo painel dele, gere um <strong>código de ativação</strong> e passe ao responsável. Ele cadastra o app autenticador do provedor com esse código (vale 24 horas, uma vez só). Depois, cada mudança pelo painel do provedor pede o código desse app.</p>`), dadosAutenticador(est));
      j.rodape.innerHTML = '';
      if (est.ativo || est.ativacaoPendente) {
        const desligar = el(`<button type="button" class="btn perigo">${ic('fechar')}<span>Desligar</span></button>`);
        desligar.addEventListener('click', () => pedirCodigo('Desligar o autenticador do provedor', `${provedor.nome} deixa de configurar roteadores pelo painel dele. O código de ativação pendente também deixa de valer.`, 'Desligar', async (codigo, k) => {
          await api('DELETE', url, { codigo }); k.fechar(); avisar('Autenticador do provedor desligado'); carregar();
        }));
        j.rodape.append(desligar);
      }
      const gerar = el(`<button type="button" class="btn primario">${ic('etiqueta')}<span>${est.ativo ? 'Novo código de ativação' : 'Gerar código de ativação'}</span></button>`);
      gerar.addEventListener('click', () => pedirCodigo('Código de ativação do provedor', est.ativo ? 'Com o código novo, o provedor cadastra outro celular e o app antigo deixa de valer.' : 'O código aparece uma vez só. Passe ao responsável do provedor.', 'Gerar', async (codigo, k) => {
        const x = await api('POST', `${url}/ativacao`, { codigo });
        k.fechar();
        mostrarAtivacao(x);
        carregar();
      }));
      j.rodape.append(gerar);
    }
    function mostrarAtivacao(x) {
      const k = abrirJanela({ icone: 'cadeado', titulo: 'Código de ativação', sub: `${provedor.nome} · vale até ${dataHora(x.ativacaoExpira)}, uma vez só`, tamanho: 'pequeno', corpo: '<div></div>', rodape: ' ' });
      const b = el(`<div><div class="codigo"><code class="mono"></code><button type="button" class="fantasma" aria-label="Copiar">${ic('copiar')}</button></div>
        <p class="fraco pequeno">Ele não aparece de novo. No painel do provedor: Configuração → Autenticador → Ativar.</p></div>`);
      b.querySelector('code').textContent = x.codigo;
      b.querySelector('button').addEventListener('click', () => copiar(x.codigo));
      k.corpo.firstChild.append(b);
      k.rodape.innerHTML = '';
      const ok = el(`<button type="button" class="btn primario">${ic('ok')}<span>Pronto</span></button>`);
      ok.addEventListener('click', () => k.fechar());
      k.rodape.append(ok);
    }
    carregar();
  }

  // ------------------------------------------------------------ aba "Parâmetros" (Central, só leitura)
  /** Tudo o que o roteador já informou ao ACS (senhas ocultas), com pesquisa. */
  function abaParametros(corpo, j, { url, tratarErro = tratarPadrao }) {
    j.rodape.innerHTML = '';
    corpo.innerHTML = carregandoHtml('Lendo os parâmetros do roteador…');
    const LIMITE = 400;
    async function carregar() {
      let d;
      try { d = await api('GET', url); } catch (e) { if (fimDeSessao(e)) return tratarErro(e); return falhaNaTela(corpo, e, carregar); }
      if (!corpo.isConnected) return;
      corpo.innerHTML = '';
      const barra = el(`<div class="cfg-lote-barra"><label class="busca">${ic('pesquisar')}<input type="search" placeholder="Pesquisar caminho ou valor (ex.: WANPPP, SSID, DNS)…" aria-label="Pesquisar parâmetro"></label><label class="marcar"><input type="checkbox"><span>Só os graváveis</span></label></div>`);
      const resumo = el('<p class="fraco pequeno cfg-lote-resumo"></p>');
      const tabela = el('<div class="mini-lista mini-cartoes cfg-param-lista"><table><thead><tr><th>Caminho</th><th>Valor</th><th>Gravável</th><th>Lido</th></tr></thead><tbody></tbody></table></div>');
      corpo.append(el(`<p class="fraco">Tudo o que este roteador já informou ao ACS, para conferir. Senhas e chaves aparecem como "(oculto)". Para mudar, use as abas Configurar e Wi-Fi.</p>`), barra, resumo, tabela);
      const busca = barra.querySelector('input[type="search"]'), soGrav = barra.querySelector('input[type="checkbox"]');
      function linhas() {
        const t = busca.value.trim().toLowerCase();
        const vis = d.parametros.filter((p) => (!soGrav.checked || p.gravavel) && (!t || p.caminho.toLowerCase().includes(t) || p.valor.toLowerCase().includes(t)));
        const tb = tabela.querySelector('tbody');
        tb.innerHTML = '';
        for (const p of vis.slice(0, LIMITE)) {
          const tr = el('<tr><td class="mono cfg-param-caminho"></td><td data-rotulo="Valor" class="mono"></td><td data-rotulo="Gravável"></td><td data-rotulo="Lido" class="fraco"></td></tr>');
          tr.children[0].textContent = p.caminho; tr.children[0].title = p.caminho;
          tr.children[1].textContent = p.valor === '' ? '—' : p.valor; tr.children[1].title = p.tipo;
          tr.children[2].textContent = p.gravavel ? 'sim' : 'não';
          tr.children[3].textContent = p.lidoEm ? haQuanto(p.lidoEm) : '—';
          tb.append(tr);
        }
        if (!vis.length) tb.append(el('<tr><td colspan="4" class="fraco">Nada com essa pesquisa.</td></tr>'));
        resumo.textContent = `${d.total} parâmetros${d.cortado ? ' (lista cortada)' : ''} · ${vis.length} com o filtro${vis.length > LIMITE ? `; mostrando os ${LIMITE} primeiros: refine a pesquisa` : ''}.`;
      }
      busca.addEventListener('input', linhas);
      soGrav.addEventListener('change', linhas);
      linhas();
    }
    carregar();
  }

  window.DMK.ConfigRoteador = { abaConfigurar, abaPadroes, secaoMarcas, formulario, abaParametros, janelaCodigo, abrirAtivacao, pedirCodigoProvedor, abaAutenticadorProvedor, abaAutenticadorCentral };
})();
