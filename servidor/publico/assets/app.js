/* DMK Wi-Fi - app do cliente avulso: entra com usuário e senha, troca nome/senha do Wi-Fi e reinicia. */
'use strict';
(() => {
  const { $, esc, el, ic, Tema, avisar, api, haQuanto, dataHora, carregandoHtml, abrirJanela, confirmar, campo, erroNoCampo, botaoCarregando, vazioHtml, falhaNaTela, fimDeSessao } = window.DMK;
  DMK.iconesDaPagina();
  Tema.iniciar($('[data-tema]'));
  const conteudo = $('[data-conteudo]');
  const menu = $('[data-menu]');
  menu.innerHTML = ic('menu');
  let eu = null;

  // Instalável: registra o service worker (abre mesmo com internet ruim)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  function senhaComOlho(opcoes) {
    const r = campo({ tipo: 'password', ...opcoes });
    const inp = r.querySelector('input');
    const olho = el(`<button type="button" class="btn ico" title="Mostrar senha" tabindex="-1">${ic('olho')}</button>`);
    const linha = el('<div class="com-botao"></div>');
    inp.replaceWith(linha); linha.append(inp, olho);
    olho.addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; });
    return r;
  }

  DMK.definirTratarErro((e) => tratarErro(e));
  // O cliente não precisa saber o que é ACS: fala do roteador e do que fazer
  const paraCliente = (m) => (/^O ACS |^ACS |o ACS respondeu/.test(m) ? 'Não conseguimos falar com o seu roteador agora. Tente de novo em instantes.' : m);
  function tratarErro(e, form) {
    if (e.status === 401) return telaEntrar();
    if (e.desativado) { semAbas(); conteudo.innerHTML = vazioHtml('Acesso desativado', e.message, 'bloqueio'); menu.classList.add('oculto'); return; }
    if (!(form && e.campo && erroNoCampo(form, e.campo, e.message))) avisar('Não deu certo', paraCliente(e.message), 'erro');
  }

  // ---------------------------------------------------------------- entrar
  function telaEntrar() {
    semAbas();
    menu.classList.add('oculto');
    $('[data-sub]').textContent = 'Seu Wi-Fi na palma da mão';
    conteudo.innerHTML = '';
    const caixa = el(`<div class="cartao-entrada cartao-app"><div class="entrada-marca"><span class="chip-icone grande">${ic('wifi')}</span><div><h1>Entrar</h1><p>Use o usuário e a senha que a DMK enviou.</p></div></div></div>`);
    const f = el('<form class="form-entrada" autocomplete="on" novalidate></form>');
    f.append(campo({ rotulo: 'Usuário', nome: 'usuario', max: 32 }), senhaComOlho({ rotulo: 'Senha', nome: 'senha', max: 128 }));
    f.querySelector('[name="usuario"]').autocomplete = 'username';
    f.querySelector('[name="usuario"]').autocapitalize = 'none';
    f.querySelector('[name="senha"]').autocomplete = 'current-password';
    const b = el(`<button type="submit" class="btn primario largo">${ic('cadeado')}<span>Entrar</span></button>`);
    f.append(b, el('<p class="fraco pequeno">Esqueceu a senha? Fale com a DMK: ela gera uma senha provisória nova.</p>'));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (b.disabled) return;   // já enviando: ignora o 2º envio
      botaoCarregando(b, true);
      try {
        const d = Object.fromEntries(new FormData(f));
        await api('POST', '../api/app/entrar', { usuario: d.usuario, senha: d.senha });
        carregar();
      } catch (err) { botaoCarregando(b, false); avisar('Não deu certo', err.message, 'erro'); }
    });
    caixa.append(f);
    conteudo.append(caixa);
    f.querySelector('input').focus();
  }

  // ---------------------------------------------------------------- trocar a própria senha
  function trocarSenha(obrigatoria = false) {
    const j = abrirJanela({ icone: 'cadeado', titulo: obrigatoria ? 'Crie a sua senha' : 'Trocar minha senha', tamanho: 'pequeno', corpo: '<div></div>', rodape: ' ', fixa: obrigatoria });
    if (obrigatoria) j.corpo.firstChild.append(el(`<div class="aviso-caixa">${ic('cadeado')}<span>A senha que você recebeu é provisória. Crie uma só sua para continuar.</span></div>`));
    const f = el('<form class="form" autocomplete="off"></form>');
    f.append(
      senhaComOlho({ rotulo: obrigatoria ? 'Senha provisória' : 'Senha atual', nome: 'atual', max: 128, inteiro: true }),
      senhaComOlho({ rotulo: 'Senha nova', nome: 'nova', max: 128, inteiro: true, ajuda: 'Mínimo 8, misturando letras maiúsculas, minúsculas, números ou símbolos.' }),
      senhaComOlho({ rotulo: 'Confirmar senha nova', nome: 'confirmar', max: 128, inteiro: true }),
    );
    f.addEventListener('submit', (e) => e.preventDefault());
    j.corpo.firstChild.append(f);
    j.rodape.innerHTML = '';
    const ok = el(`<button type="button" class="btn primario">${ic('salvar')}<span>Salvar senha</span></button>`);
    ok.addEventListener('click', async () => {
      botaoCarregando(ok, true);
      try { await api('POST', '../api/app/senha', Object.fromEntries(new FormData(f))); avisar('Senha salva', 'Use a senha nova nas próximas entradas.'); j.fechar(); carregar(); } catch (e) { botaoCarregando(ok, false); tratarErro(e, f); }
    });
    j.rodape.append(ok);
    f.querySelector('input').focus();
  }

  // ---------------------------------------------------------------- início: o roteador
  async function carregar() {
    try { eu = await api('GET', '../api/app/eu'); } catch (e) { return tratarErro(e); }
    menu.classList.remove('oculto');
    $('[data-sub]').textContent = eu.nome;
    desenhar();
    if (eu.trocarSenha) trocarSenha(true);
  }

  // Quanto tempo ligado, a partir da hora em que ligou: "3 dias e 4 h", "5 h 20 min", "12 min"
  function tempoLigado(desde) {
    if (!desde) return '';
    let s = Math.max(0, (Date.now() - new Date(desde).getTime()) / 1000);
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60);
    if (d) return `${d} ${d === 1 ? 'dia' : 'dias'}${h ? ` e ${h} h` : ''}`;
    if (h) return `${h} h${m ? ` ${m} min` : ''}`;
    return `${m} min`;
  }
  const textoCanal = (c) => (!c ? '' : c.auto ? `Automático${c.canal ? ` (canal ${c.canal})` : ''}` : `Canal ${c.canal || '—'}`);

  // Aparelhos: lidos do roteador quando o app abre (e no botão), guardados para os redesenhos a cada 30 s
  const aparelhos = new Map();   // id do roteador -> { carregando, x, erro, filtro, busca, fechada }
  // Ícone pelo nome que o aparelho informa (só a figura; a conexão vem do roteador)
  function tipoAparelho(a) {
    const n = (a.nome || '').toLowerCase();
    if (/iphone|ipad|android|galaxy|redmi|xiaomi|poco|moto|samsung|sm-|huawei|realme|oppo|vivo|pixel|celular|phone|tablet/.test(n)) return 'aparelho';
    if (/tv|roku|chromecast|fire|bravia|tcl|xbox|playstation|ps[45]|tvbox|appletv/.test(n)) return 'tv';
    if (/note|laptop|desktop|\bpc\b|pc-|macbook|imac|windows|dell|lenovo|acer|asus|positivo/.test(n)) return 'notebook';
    if (/esp|tuya|alexa|echo|lampada|lâmpada|camera|câmera|cam|sonoff|shelly|iot|tomada|smart/.test(n)) return 'chip';
    return a.wifi ? 'aparelho' : 'cabo';
  }

  // Menu do rodapé (celular e tablet): uma seção por vez. No PC as três ficam lado a lado.
  const app = $('[data-app]');
  let aba = 'wifi';
  let atualId = '';   // roteador mostrado (cliente com mais de um)
  const abas = el(`<nav class="abas-app oculto" aria-label="Seções">
    <button type="button" data-aba="wifi">${ic('wifi')}<span>Wi-Fi</span></button>
    <button type="button" data-aba="aparelhos">${ic('aparelho')}<span>Aparelhos</span><b class="abas-conta oculto"></b></button>
    <button type="button" data-aba="roteador">${ic('roteador')}<span>Roteador</span></button></nav>`);
  app.append(abas);
  for (const b of abas.querySelectorAll('button')) b.addEventListener('click', () => irPara(b.dataset.aba));
  function irPara(a) {
    aba = a;
    for (const b of abas.querySelectorAll('button')) { const on = b.dataset.aba === a; b.classList.toggle('ativo', on); b.setAttribute('aria-current', on ? 'page' : 'false'); }
    const p = conteudo.querySelector('.painel-app');
    if (p) p.dataset.aba = a;
    const r = roteadorAtual();
    if (a === 'aparelhos' && r && r.online) lerAparelhos(r);
  }
  function semAbas() { abas.classList.add('oculto'); app.classList.remove('com-abas'); }
  const roteadorAtual = () => (eu && eu.roteadores.length ? eu.roteadores.find((r) => r.id === atualId) || eu.roteadores[0] : null);

  async function lerAparelhos(r, forcar = false) {
    const st = aparelhos.get(r.id) || { filtro: 'todos' };
    if (st.carregando || (st.x && !forcar)) return;
    st.carregando = true; st.erro = '';
    aparelhos.set(r.id, st);
    desenharAparelhosDe(r);
    try { st.x = await api('POST', `../api/app/roteadores/${encodeURIComponent(r.id)}/aparelhos`); }
    catch (e) {
      if (fimDeSessao(e)) { st.carregando = false; return tratarErro(e); }
      st.erro = paraCliente(e.message);
    }
    st.carregando = false;
    desenharAparelhosDe(r);
  }
  function desenharAparelhosDe(r) {
    const caixa = conteudo.querySelector(`[data-aparelhos-de="${CSS.escape(r.id)}"]`);
    if (!caixa) return;
    const st = aparelhos.get(r.id) || { filtro: 'todos' };
    aparelhos.set(r.id, st);
    const corpo = caixa.querySelector('.ap-corpo');
    const botao = caixa.querySelector('[data-ler]');
    botao.disabled = !!st.carregando;
    botao.classList.toggle('girando', !!st.carregando);
    caixa.classList.toggle('fechada', !!st.fechada);
    const recolher = caixa.querySelector('[data-recolher]');
    recolher.title = st.fechada ? 'Mostrar a lista' : 'Fechar a lista';
    recolher.setAttribute('aria-expanded', String(!st.fechada));
    // Quantos estão conectados: no cartão do Wi-Fi e no menu do rodapé
    const n = st.x ? st.x.aparelhos.length : null;
    for (const s of conteudo.querySelectorAll('[data-conta-aparelhos]')) s.textContent = n === null ? (st.carregando ? '…' : '—') : String(n);
    const conta = abas.querySelector('.abas-conta');
    conta.textContent = n > 99 ? '99+' : String(n);
    conta.classList.toggle('oculto', !n);
    corpo.innerHTML = '';
    if (st.carregando && !st.x) { corpo.innerHTML = carregandoHtml('Perguntando ao roteador quem está conectado…'); return; }
    if (st.erro && !st.x) { falhaNaTela(corpo, { message: st.erro }, () => lerAparelhos(r, true)); return; }
    if (!st.x) { if (!r.online) corpo.append(el(vazioHtml('Roteador sem contato', 'A lista aparece quando o roteador voltar a falar com a DMK.'))); return; }
    const x = st.x;
    if (x.situacao !== 'aplicado') corpo.append(el(`<div class="aviso-caixa ap-aviso">${ic('relogio')}<span>O roteador não respondeu agora. ${x.lidoEm ? `Mostrando a última leitura (${esc(dataHora(x.lidoEm))}).` : 'A lista chega no próximo contato dele (até 5 minutos).'}</span></div>`));
    const lista = x.aparelhos;
    const qt = { todos: lista.length, wifi: lista.filter((a) => a.wifi).length, cabo: lista.filter((a) => !a.wifi).length };
    const g24 = lista.filter((a) => a.conexao === 'Wi-Fi 2,4 GHz').length, g5 = lista.filter((a) => a.conexao === 'Wi-Fi 5 GHz').length;
    // Faixa só quando o roteador informa (senão "no Wi-Fi")
    const blocos = [[qt.todos, qt.todos === 1 ? 'aparelho' : 'aparelhos']];
    if (g24 || g5) blocos.push([g24, '2,4 GHz'], [g5, '5 GHz']); else blocos.push([qt.wifi, 'no Wi-Fi']);
    blocos.push([qt.cabo, 'no cabo']);
    corpo.append(el(`<div class="ap-resumo blocos-${blocos.length}">${blocos.map(([v, t]) => `<div><strong>${v}</strong><small>${t}</small></div>`).join('')}</div>`));
    if (!lista.length) { corpo.append(el(vazioHtml('Nenhum aparelho conectado', 'O roteador não informou nenhum aparelho ligado a ele agora.'))); return; }
    // Barra: filtro (Todos / Wi-Fi / Cabo) + busca por nome, IP ou MAC
    const barra = el('<div class="ap-barra"><div class="ap-filtros" role="tablist"></div><label class="ap-busca"><input type="search" placeholder="Buscar nome, IP ou MAC" aria-label="Buscar aparelho"></label></div>');
    barra.querySelector('.ap-busca').prepend(el(ic('pesquisar')));
    for (const [k, rot] of [['todos', 'Todos'], ['wifi', 'Wi-Fi'], ['cabo', 'Cabo']]) {
      const b = el(`<button type="button" role="tab" aria-selected="${st.filtro === k}" class="${st.filtro === k ? 'ativo' : ''}">${rot} <span>${qt[k]}</span></button>`);
      b.addEventListener('click', () => { st.filtro = k; desenharAparelhosDe(r); });
      barra.querySelector('.ap-filtros').append(b);
    }
    const busca = barra.querySelector('input');
    busca.value = st.busca || '';
    corpo.append(barra);
    const ul = el('<ul class="ap-lista"></ul>');
    const rodape = el('<p class="ap-rodape"></p>');
    function desenharLista() {
      const q = (st.busca || '').trim().toLowerCase();
      const vis = lista.filter((y) => (st.filtro === 'todos' || (st.filtro === 'wifi' ? y.wifi : !y.wifi))
        && (!q || [y.nome, y.ip, y.mac].some((v) => String(v || '').toLowerCase().includes(q))));
      ul.innerHTML = '';
      for (const a of vis) {
        const li = el(`<li class="ap-item"><span class="ap-ico ${a.wifi ? '' : 'cabo'}">${ic(tipoAparelho(a))}</span>
          <div class="ap-texto"><strong></strong><small class="mono"></small></div>
          <span class="ap-chip ${a.wifi ? '' : 'cabo'}"></span></li>`);
        li.querySelector('strong').textContent = a.nome || 'Aparelho sem nome';
        li.querySelector('small').textContent = [a.ip, a.mac].filter(Boolean).join(' · ');
        li.querySelector('.ap-chip').textContent = a.conexao.replace('Wi-Fi ', '');
        li.querySelector('.ap-chip').title = a.conexao;
        ul.append(li);
      }
      if (!vis.length) ul.append(el('<li class="ap-nada">Nenhum aparelho com esse filtro.</li>'));
      rodape.textContent = `${vis.length === lista.length ? `${lista.length} ${lista.length === 1 ? 'aparelho' : 'aparelhos'}` : `${vis.length} de ${lista.length}`}${x.lidoEm ? ` · lido ${haQuanto(x.lidoEm)}` : ''}`;
    }
    busca.addEventListener('input', () => { st.busca = busca.value; desenharLista(); });
    desenharLista();
    corpo.append(ul, rodape);
  }

  // Cartão do Wi-Fi: nomes, canais, senha (protegida), números e ações
  function cartaoWifi(r) {
    const doisNomes = r.ssid24 && r.ssid5 && r.ssid24 !== r.ssid5;
    const c = el(`<section class="pa pa-wifi ${r.online ? 'on' : 'off'}">
      <div class="wf-topo"><span class="wf-icone">${ic('wifi')}</span>
        <div class="wf-titulo"><small>${doisNomes ? 'Suas redes Wi-Fi' : 'Seu Wi-Fi'}</small>
        <span class="selo ${r.online ? 'ok' : 'desl'}">${r.online ? 'Conectado' : 'Sem contato'} · ${esc(haQuanto(r.ultimoContato))}</span></div></div>
      <div class="wf-redes"></div>
      <div class="wf-numeros">
        <button type="button" class="wf-num" data-ir-aparelhos title="Ver os aparelhos"><strong data-conta-aparelhos>—</strong><small>aparelhos conectados</small></button>
        <div class="wf-num"><strong></strong><small>ligado há</small></div></div>
      <div class="acoes-roteador">
        <button type="button" class="btn primario" data-wifi>${ic('wifi')}<span>Trocar Wi-Fi</span></button>
        <button type="button" class="btn" data-canal>${ic('canal')}<span>Canal</span></button>
        <button type="button" class="btn" data-reiniciar>${ic('reiniciar')}<span>Reiniciar</span></button>
      </div></section>`);
    const redes = c.querySelector('.wf-redes');
    const linha = (faixa, nome, sub, neutra = false) => {
      const l = el(`<div class="wf-rede"><div><span class="faixa ${neutra ? 'neutra' : ''}"></span><strong></strong><small></small></div></div>`);
      l.querySelector('.faixa').textContent = faixa; l.querySelector('strong').textContent = nome || '—';
      const s = l.querySelector('small');
      if (sub) s.textContent = sub; else s.remove();
      redes.append(l);
      return l;
    };
    const c24 = textoCanal(r.canal24), c5 = textoCanal(r.canal5);
    // Rede desligada no roteador: o nome aparece, mas os aparelhos não a encontram
    const FORA = 'Não aparece para os aparelhos';
    const redeDoApp = (faixa, nome, canal, ligada) => {
      const l = linha(faixa, nome, ligada === false ? FORA : canal);
      if (ligada === false) { l.classList.add('desligada'); l.append(el('<span class="selo desl">Desligada</span>')); }
    };
    if (doisNomes) {
      redeDoApp('2,4 GHz', r.ssid24, c24, r.ligada24);
      redeDoApp('5 GHz', r.ssid5, c5, r.ligada5);
    } else if (r.ligada24 === false || r.ligada5 === false) {
      if (r.ssid24) redeDoApp('2,4 GHz', r.ssid24, c24, r.ligada24);
      if (r.ssid5) redeDoApp('5 GHz', r.ssid5, c5, r.ligada5);
    } else {
      const ambas = (r.ssid24 && r.ssid5) || (!r.redesPrincipais && c24 && c5);
      linha(ambas ? '2,4 e 5 GHz · mesmo nome' : 'Nome da rede', r.ssid, [c24 && `2,4 GHz: ${c24}`, c5 && `5 GHz: ${c5}`].filter(Boolean).join(' · '));
    }
    // A senha atual não é lida do roteador (segurança): só dá para criar uma nova
    const senha = linha('Senha do Wi-Fi', '••••••••', 'Protegida por segurança', true);
    senha.querySelector('strong').classList.add('pontos');
    const trocar = el(`<button type="button" class="btn">${ic('cadeado')}<span>Trocar</span></button>`);
    trocar.addEventListener('click', () => trocarWifi(r));
    senha.append(trocar);
    c.querySelector('.wf-num:last-child strong').textContent = tempoLigado(r.ligadoDesde) || '—';
    c.querySelector('[data-ir-aparelhos]').addEventListener('click', () => {
      irPara('aparelhos');
      const st = aparelhos.get(r.id);
      if (st && st.fechada) { st.fechada = false; desenharAparelhosDe(r); }
      conteudo.querySelector('.pa-aparelhos')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    c.querySelector('[data-wifi]').addEventListener('click', () => trocarWifi(r));
    c.querySelector('[data-reiniciar]').addEventListener('click', () => reiniciar(r));
    c.querySelector('[data-canal]').addEventListener('click', () => {
      const j = abrirJanela({ icone: 'canal', titulo: 'Canal do Wi-Fi', sub: 'Para melhorar o sinal perto de outras redes', tamanho: 'pequeno', rodape: ' ' });
      DMK.desenharCanal(j.corpo, j.rodape, r, `../api/app/roteadores/${encodeURIComponent(r.id)}/canal`, () => { j.fechar(); carregar(); });
    });
    if (!r.online) c.append(el(`<div class="aviso-caixa">${ic('relogio')}<span>O roteador pode estar desligado. O que você mudar é aplicado assim que ele voltar.</span></div>`));
    return c;
  }

  // Seu roteador: os dados que ele informou
  function cartaoRoteador(r) {
    const s = el('<section class="pa pa-roteador"><h3>Seu roteador</h3><div class="info-grade"></div></section>');
    const itens = [
      ['roteador', 'Modelo', `${r.fabricante || ''} ${r.modelo || ''}`.trim()],
      [r.online ? 'online' : 'offline', 'Situação', r.online ? 'Conectado' : 'Sem contato'],
      ['relogio', 'Último contato', r.ultimoContato ? haQuanto(r.ultimoContato) : ''],
      ['ligar', 'Ligado há', tempoLigado(r.ligadoDesde)],
      ['ip', 'IP de internet', r.ip],
      ['etiqueta', 'MAC do roteador', r.mac],
      ['canal', 'Canal 2,4 GHz', textoCanal(r.canal24)],
      ['canal', 'Canal 5 GHz', textoCanal(r.canal5)],
      ['chip', 'Versão do sistema', r.versao],
      ['etiqueta', 'Número de série', r.serial],
    ].filter(([, , v]) => v);
    for (const [i, rot, v] of itens) {
      const d = el(`<div class="info-item">${ic(i)}<div><small></small><strong></strong></div></div>`);
      d.querySelector('small').textContent = rot; d.querySelector('strong').textContent = v; d.title = `${rot}: ${v}`;
      s.querySelector('.info-grade').append(d);
    }
    // Celular: atalhos no fim da aba (no PC as ações ficam no cartão do Wi-Fi)
    const acoes = el(`<div class="acoes-roteador rt-acoes"><button type="button" class="btn" data-atualizar>${ic('atualizar')}<span>Atualizar dados</span></button>
      <button type="button" class="btn" data-reiniciar>${ic('reiniciar')}<span>Reiniciar roteador</span></button></div>`);
    acoes.querySelector('[data-atualizar]').addEventListener('click', () => { carregar(); lerAparelhos(r, true); });
    acoes.querySelector('[data-reiniciar]').addEventListener('click', () => reiniciar(r));
    s.append(acoes);
    return s;
  }

  // Aparelhos conectados: lista que rola por dentro e pode ser fechada
  function cartaoAparelhos(r) {
    const ap = el(`<section class="pa pa-aparelhos" data-aparelhos-de=""><div class="ap-topo"><div><h3>Aparelhos conectados</h3><small>Quem está usando a sua internet agora</small></div>
      <div class="ap-botoes"><button type="button" class="btn ico" data-ler title="Ler de novo">${ic('atualizar')}</button>
      <button type="button" class="btn ico" data-recolher>${ic('abaixo')}</button></div></div><div class="ap-corpo"></div></section>`);
    ap.dataset.aparelhosDe = r.id;
    ap.querySelector('[data-ler]').addEventListener('click', () => lerAparelhos(r, true));
    ap.querySelector('[data-recolher]').addEventListener('click', () => {
      const st = aparelhos.get(r.id) || { filtro: 'todos' };
      st.fechada = !st.fechada; aparelhos.set(r.id, st);
      desenharAparelhosDe(r);
    });
    return ap;
  }

  function desenhar() {
    const rolou = conteudo.querySelector('.ap-lista')?.scrollTop || 0;
    conteudo.innerHTML = '';
    const r = roteadorAtual();
    if (!r) {
      semAbas();
      conteudo.innerHTML = vazioHtml('Seu roteador ainda não apareceu', 'A DMK está configurando o seu roteador. Assim que ele se conectar, ele aparece aqui (em até 5 minutos).');
      return;
    }
    atualId = r.id;
    app.classList.add('com-abas');
    abas.classList.remove('oculto');
    const painel = el('<div class="painel-app"><div class="pa-grade"></div></div>');
    if (eu.roteadores.length > 1) {
      const escolha = el('<div class="pa-escolha" role="tablist" aria-label="Seus roteadores"></div>');
      for (const x of eu.roteadores) {
        const b = el(`<button type="button" role="tab" class="${x.id === r.id ? 'ativo' : ''}" aria-selected="${x.id === r.id}">${ic(x.online ? 'online' : 'offline')}<span></span></button>`);
        b.querySelector('span').textContent = x.ssid || x.modelo || x.serial || 'Roteador';
        b.addEventListener('click', () => { atualId = x.id; desenhar(); });
        escolha.append(b);
      }
      painel.prepend(escolha);
    }
    painel.querySelector('.pa-grade').append(cartaoWifi(r), cartaoRoteador(r), cartaoAparelhos(r));
    conteudo.append(painel);
    desenharAparelhosDe(r);
    const ul = conteudo.querySelector('.ap-lista');
    if (ul) ul.scrollTop = rolou;
    irPara(aba);
    if (r.online) lerAparelhos(r);
    // Redesenho a cada 30 s: sem repetir a animação de entrada
    requestAnimationFrame(() => setTimeout(() => conteudo.classList.add('ja-desenhado'), 600));
  }

  const RESULTADO = {
    aplicado: ['Pronto!', 'O roteador já recebeu. Conecte seus aparelhos de novo com o nome e a senha novos.'],
    'na-fila': ['Vai chegar em instantes', 'O roteador recebe no próximo contato (até 5 minutos).'],
  };

  function trocarWifi(r) {
    const j = abrirJanela({ icone: 'wifi', titulo: 'Trocar Wi-Fi', sub: 'Nome e senha da sua rede', tamanho: 'pequeno', corpo: '<div></div>', rodape: ' ' });
    const f = el('<form class="form" autocomplete="off"></form>');
    f.append(
      campo({ rotulo: 'Nome do Wi-Fi', nome: 'ssid', valor: r.ssid, max: 32, inteiro: true }),
      senhaComOlho({ rotulo: 'Senha nova do Wi-Fi', nome: 'senha', max: 63, inteiro: true, placeholder: 'mínimo 8 caracteres', ajuda: 'Deixe em branco para trocar só o nome.' }),
    );
    // Rede desligada: oferece ligar junto. Já vem marcado quando não há nenhuma outra ligada.
    const fora = [['2,4 GHz', r.ssid24, r.ligada24], ['5 GHz', r.ssid5, r.ligada5]].filter(([, , l]) => l === false);
    const temLigada = r.ligada24 === true || r.ligada5 === true;
    if (fora.length) {
      const caixa = el(`<div class="aviso-caixa atencao inteiro">${ic('alerta')}<div><span></span><label class="marcar"><input type="checkbox"><span></span></label></div></div>`);
      const [texto, rotulo] = caixa.querySelectorAll('span');
      texto.textContent = `${fora.length > 1 ? 'Suas redes estão desligadas' : `A rede ${fora[0][0]} está desligada`}: sem ligar, seus aparelhos não vão encontrar ${fora.length > 1 ? 'o Wi-Fi' : 'essa rede'}.`;
      rotulo.textContent = fora.length > 1 ? 'Ligar as redes também' : `Ligar a rede ${fora[0][0]} também`;
      caixa.querySelector('input').checked = !temLigada;
      f.append(caixa);
    }
    f.addEventListener('submit', (e) => { e.preventDefault(); ok.click(); });
    j.corpo.firstChild.append(f);
    j.rodape.innerHTML = '';
    const ok = el(`<button type="button" class="btn primario">${ic('enviar')}<span>Salvar no roteador</span></button>`);
    ok.addEventListener('click', async () => {
      const d = Object.fromEntries(new FormData(f));
      if (!d.ssid.trim()) return erroNoCampo(f, 'ssid', 'Digite o nome do Wi-Fi.');
      if (d.senha && d.senha.length < 8) return erroNoCampo(f, 'senha', 'A senha precisa ter pelo menos 8 caracteres.');
      botaoCarregando(ok, true);
      try { const x = await api('POST', `../api/app/roteadores/${encodeURIComponent(r.id)}/wifi`, { ssid: d.ssid.trim(), senha: d.senha, habilitar: !!f.querySelector('.marcar input')?.checked }); avisar(...RESULTADO[x.situacao]); j.fechar(); carregar(); } catch (e) { botaoCarregando(ok, false); tratarErro(e, f); }
    });
    j.rodape.append(ok);
  }

  async function reiniciar(r) {
    if (!(await confirmar({ titulo: 'Reiniciar o roteador?', texto: 'Sua internet cai por 1 a 2 minutos e volta sozinha.', botao: 'Reiniciar', icone: 'reiniciar' }))) return;
    try { const x = await api('POST', `../api/app/roteadores/${encodeURIComponent(r.id)}/reiniciar`); avisar(x.situacao === 'aplicado' ? 'Reiniciando…' : RESULTADO['na-fila'][0], x.situacao === 'aplicado' ? 'Em 1 a 2 minutos a internet volta.' : RESULTADO['na-fila'][1]); } catch (e) { tratarErro(e); }
  }

  // Menu do topo (seletor padrão do sistema, sem menu nativo)
  menu.addEventListener('click', () => DMK.abrirMenu(menu, [{ valor: 'senha', rotulo: 'Trocar minha senha' }, { valor: 'sair', rotulo: 'Sair' }], null, async (v) => {
    if (v === 'senha') return trocarSenha();
    try { await api('POST', '../api/app/sair'); } catch { /* sai mesmo assim */ }
    telaEntrar();
  }));

  Promise.resolve(carregar()).finally(() => DMK.pronto());
  setInterval(() => { if (!document.hidden && eu && !document.querySelector('.fundo-modal') && !document.activeElement?.closest?.('.ap-busca')) carregar(); }, 30000);
})();
