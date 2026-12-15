/* DMK ACS - versão do painel e "Atualizar agora" (Central, botão no topo).
   O painel só pede a atualização; quem faz é a unidade dmk-acs-atualizar da VPS. Durante a troca o painel
   reinicia: a tela insiste até ele voltar e mostra o resultado. */
'use strict';
(() => {
  const { esc, el, ic, api, abrirJanela, confirmar, botaoCarregando, copiar, dataHora, carregandoHtml } = window.DMK;
  const URL_API = '../api/central/atualizacao';
  const COMANDO = 'bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh';
  const CHAVE = 'dmkacs-atualizando';   // esta aba pediu ou acompanha: depois de um novo login, mostra o resultado
  const PASSOS = [
    ['Baixar a versão nova', ['preparando', 'baixando']],
    ['Testar antes de trocar', ['testando']],
    ['Guardar a cópia de segurança', ['copia']],
    ['Trocar e reiniciar o painel', ['trocando']],
    ['Conferir se o painel subiu', ['conferindo']],
  ];
  const marcar = (v) => { try { if (v) sessionStorage.setItem(CHAVE, '1'); else sessionStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ } };
  const marcado = () => { try { return sessionStorage.getItem(CHAVE) === '1'; } catch { return false; } };
  const ocupado = (e) => e && (e.situacao === 'pedido' || e.situacao === 'andamento');

  function iniciar({ botao, pedirCodigo, tratarErro }) {
    let d = null;           // { emUso, admin, disponivel, estado }
    let janela = null;
    let acompanhando = false;
    let semPainel = false;  // o painel está reiniciando

    const temNova = () => !!(d && d.disponivel.nova && d.disponivel.versao !== d.emUso);
    function desenharBotao() {
      const nova = temNova();
      botao.classList.toggle('primario', !!nova && !acompanhando);
      botao.innerHTML = acompanhando ? '<span class="spinner mini"></span><span>Atualizando…</span>'
        : nova ? `${ic('atualizar')}<span class="so-pc">Atualização disponível</span><span class="so-celular">Atualizar</span>`
          : d ? `<span>v${esc(d.emUso)}</span>` : '<span>Versão</span>';
      botao.title = nova ? `Versão ${d.disponivel.versao} disponível (em uso: ${d.emUso})` : 'Versão do painel';
    }

    async function ler(verificar = false) {
      d = await api('GET', `${URL_API}${verificar ? '?verificar=1' : ''}`);
      if (ocupado(d.estado)) acompanhar();
      desenharBotao();
    }

    // ------------------------------------------------------------ janela
    function abrir() {
      if (janela) return;
      janela = abrirJanela({ icone: 'atualizar', titulo: 'Versão do painel', tamanho: 'medio', corpo: '<div></div>', rodape: ' ' });
      janela.aoFechar = () => { janela = null; };
      if (d) desenhar(); else tentar(false);
    }
    async function tentar(verificar) {
      if (!janela) return;
      janela.corpo.innerHTML = carregandoHtml('Verificando a versão…'); janela.rodape.innerHTML = '';
      try { await ler(verificar); } catch (e) {
        if (DMK.fimDeSessao(e)) return tratarErro(e);
        if (janela) DMK.falhaNaTela(janela.corpo, e, () => tentar(verificar));
        return;
      }
      desenhar();
    }
    function desenhar() {
      if (!janela || !d) return;
      janela.corpo.innerHTML = ''; janela.rodape.innerHTML = '';
      if (acompanhando) desenharAndamento(); else desenharVersao();
    }
    const aviso = (icone, texto, atencao = false) => { const a = el(`<div class="aviso-caixa at-bloco ${atencao ? 'atencao' : ''}">${ic(icone)}<span></span></div>`); a.querySelector('span').textContent = texto; return a; };
    function peloTerminal(texto) {
      const b = el(`<div class="at-bloco"><p></p><div class="codigo"><code></code><button type="button" class="fantasma" aria-label="Copiar">${ic('copiar')}</button></div></div>`);
      b.querySelector('p').textContent = texto; b.querySelector('code').textContent = COMANDO;
      b.querySelector('button').addEventListener('click', () => copiar(COMANDO));
      return b;
    }

    function desenharVersao() {
      const { corpo, rodape } = janela; const x = { ...d.disponivel, nova: temNova() }; const e = d.estado;
      janela.titulo('Versão do painel');
      corpo.append(el(`<div class="dados">
        <div class="dado">${ic('etiqueta')}<div><small>Em uso</small><strong>${esc(d.emUso)}</strong></div></div>
        <div class="dado">${ic(x.ok ? (x.nova ? 'atualizar' : 'ok') : 'offline')}<div><small>Disponível</small><strong>${x.ok ? esc(x.versao) : 'sem acesso ao GitHub'}</strong></div></div></div>`));
      if (!x.ok) corpo.append(aviso('alerta', x.erro, true));
      else if (x.nova) corpo.append(aviso('atualizar', 'Atualização disponível. Provedores, clientes, contas e o banco do ACS são mantidos; os roteadores não são alterados.'));
      else corpo.append(aviso('ok', `O painel está na versão mais nova. Verificado em ${dataHora(x.verificadoEm)}.`));

      if (!e.pronto) corpo.append(peloTerminal('Para atualizar por aqui, ligue uma vez a atualização pelo painel: rode este comando na VPS, como root.'));
      else if (x.nova && !d.admin) corpo.append(aviso('cadeado', 'Você entrou pelo DMK Prisma. Para atualizar, entre pelo painel com usuário, senha e app autenticador.'));
      if (e.fim) {
        const r = { concluida: `concluída (${e.de} para ${e.para})`, 'sem-novidade': 'sem versão nova', voltou: `a nova não subiu e o painel voltou para a ${e.para}`, falhou: 'não foi feita' }[e.situacao];
        if (r) corpo.append(el(`<p class="fraco at-bloco">Última atualização pelo painel, em ${esc(dataHora(e.fim))}: ${esc(r)}.</p>`));
      }
      if (x.nova && x.novidades.length) {
        corpo.append(el('<h4 class="secao">O que muda</h4>'));
        for (const n of x.novidades) {
          const t = el('<p class="at-nota-titulo"></p>'); t.textContent = n.titulo ? `${n.versao}: ${n.titulo}` : n.versao; corpo.append(t);
          let ul = null;
          for (const l of n.linhas) {
            if (l.tipo === 'item') { if (!ul) { ul = el('<ul class="at-notas"></ul>'); corpo.append(ul); } const li = el('<li></li>'); li.textContent = l.texto; ul.append(li); continue; }
            ul = null;
            const p = el(`<p class="${l.tipo === 'grupo' ? 'at-nota-grupo' : 'fraco'}"></p>`); p.textContent = l.texto; corpo.append(p);
          }
        }
      }
      const verificar = el(`<button type="button" class="btn">${ic('pesquisar')}<span>Verificar agora</span></button>`);
      verificar.addEventListener('click', () => tentar(true));
      rodape.append(verificar);
      if (x.nova && d.admin && e.pronto) {
        const b = el(`<button type="button" class="btn primario">${ic('atualizar')}<span>Atualizar agora</span></button>`);
        b.addEventListener('click', pedir);
        rodape.append(b);
      }
    }

    async function pedir() {
      const versao = d.disponivel.versao;
      if (!(await confirmar({ titulo: `Atualizar para a ${versao}?`, texto: 'O painel testa a versão nova antes de trocar e fica fora do ar por alguns segundos. O Wi-Fi e a internet dos clientes não são afetados. Se a versão nova não subir, ele volta sozinho para a atual.', botao: 'Continuar', icone: 'atualizar' }))) return;
      pedirCodigo(`Atualizar para a ${versao}`, 'Confirme com o app autenticador.', 'Atualizar agora', async (codigo, j) => {
        const r = await api('POST', URL_API, { codigo });
        j.fechar();
        d.estado = r.estado;
        acompanhar(); abrir(); desenhar();
      });
    }

    // ------------------------------------------------------------ andamento
    function acompanhar() {
      if (acompanhando) return;
      acompanhando = true; semPainel = false; marcar(true); desenharBotao();
      const volta = async () => {
        try {
          const r = await api('GET', `${URL_API}/andamento`);
          semPainel = false;
          d.estado = r.estado;
          if (!ocupado(r.estado)) { acompanhando = false; marcar(false); d.emUso = r.emUso; desenharBotao(); abrir(); desenharResultado(); return; }
        } catch (e) {
          if (DMK.fimDeSessao(e)) { acompanhando = false; return tratarErro(e); }   // depois do login o resultado aparece
          semPainel = true;
        }
        desenhar();
        setTimeout(volta, 2000);
      };
      setTimeout(volta, 1000);
    }

    function desenharAndamento() {
      const e = d.estado; const voltando = ['voltando', 'voltou', 'fora'].includes(e.etapa);
      janela.titulo('Atualizando o painel');
      const atual = voltando ? PASSOS.length : Math.max(0, PASSOS.findIndex(([, et]) => et.includes(e.etapa)));
      const { corpo } = janela;
      corpo.append(semPainel ? aviso('reiniciar', 'O painel está reiniciando. Reconectando sozinho…')
        : voltando ? aviso('alerta', 'A versão nova não subiu. Voltando para a anterior…', true)
          : aviso('relogio', 'Costuma levar de 1 a 3 minutos. Pode fechar esta janela: a atualização continua na VPS.'));
      const ol = el('<ol class="at-passos" role="status" aria-live="polite"></ol>');
      PASSOS.forEach(([rotulo], i) => {
        const classe = i < atual ? (voltando && i >= 3 ? '' : 'feito') : i === atual ? 'agora' : '';
        ol.append(el(`<li class="${classe}"><span class="at-marca">${classe === 'feito' ? ic('ok') : classe === 'agora' ? '<span class="spinner mini"></span>' : '<span class="at-ponto"></span>'}</span><span>${rotulo}</span></li>`));
      });
      corpo.append(ol);
    }

    function desenharResultado() {
      const e = d.estado; const { corpo, rodape } = janela;
      corpo.innerHTML = ''; rodape.innerHTML = '';
      const recarregar = el(`<button type="button" class="btn primario">${ic('atualizar')}<span>Recarregar o painel</span></button>`);
      recarregar.addEventListener('click', () => { botaoCarregando(recarregar, true); location.reload(); });
      if (e.situacao === 'concluida') {
        janela.titulo('Atualização concluída');
        corpo.append(aviso('ok', `O painel agora está na versão ${e.para} (antes, ${e.de}). Recarregue para usar as telas novas.`));
      } else if (e.situacao === 'voltou') {
        janela.titulo('A atualização não deu certo');
        corpo.append(aviso('alerta', e.etapa === 'fora' ? `A versão nova não subiu. O painel foi devolvido para a ${e.de}, mas demorou a responder. Confira se tudo abre.` : `A versão nova não subiu e o painel voltou sozinho para a ${e.de}. Está tudo como antes; nenhum dado foi perdido.`, true),
          el('<p class="fraco at-bloco">O motivo está no registro da VPS: journalctl -u dmk-acs-atualizar -n 80</p>'));
      } else if (e.situacao === 'sem-novidade') {
        janela.titulo('Nada para atualizar');
        corpo.append(aviso('ok', `O painel já estava na versão mais nova (${d.emUso}).`));
      } else {
        janela.titulo('A atualização não foi feita');
        corpo.append(aviso('alerta', e.mensagem || 'A atualização parou antes de trocar o painel. Nada foi alterado.', true));
        corpo.append(peloTerminal('Você pode tentar de novo por aqui ou atualizar pelo terminal da VPS, como root:'));
      }
      rodape.append(recarregar);
    }

    botao.addEventListener('click', () => { if (janela) janela.fechar(); abrir(); });
    desenharBotao();
    // Primeira leitura: sem avisar erro (o botão continua abrindo a janela, que explica)
    ler().then(() => { if (!acompanhando && marcado()) { marcar(false); if (d.estado.situacao !== 'parado') { abrir(); desenharResultado(); } } }).catch(() => {});
    setInterval(() => { if (!document.hidden && !acompanhando && !janela) ler().catch(() => {}); }, 30 * 60e3);

    return { emAndamento: () => acompanhando };
  }

  DMK.atualizacao = { iniciar };
})();
