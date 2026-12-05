/* DMK ACS - inventário do roteador (somente leitura): abas Resumo, Internet/WAN, Equipamento, LAN e
 * Diagnóstico. Usa os mesmos componentes do painel (dados, mini-lista, selo, seletor). Cada valor sem
 * dado mostra o motivo ("Não informado pelo equipamento", "Ainda não coletado"...). */
'use strict';
(() => {
  const { esc, el, ic, api, avisar, dataHora, haQuanto, carregandoHtml, botaoCarregando, seletor } = window.DMK;

  const SIT = {
    'nao-informado': 'Não informado pelo equipamento',
    'nao-coletado': 'Ainda não coletado (aguardando o próximo contato)',
  };
  const temV = (c) => c && c.v !== null && c.v !== undefined && c.v !== '';
  function duracao(seg) {
    const s = Number(seg); if (!Number.isFinite(s)) return String(seg);
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
  }
  function bytes(n) {
    const v = Number(n); if (!Number.isFinite(v)) return String(n);
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, x = v;
    while (x >= 1024 && i < u.length - 1) { x /= 1024; i++; }
    return `${x.toLocaleString('pt-BR', { maximumFractionDigits: i ? 1 : 0 })} ${u[i]}`;
  }
  /** HTML do valor de um campo do inventário, com o motivo quando não há dado e o aviso de dado velho. */
  function valor(c, { fmt = (x) => String(x), mono = false } = {}) {
    if (!c) return `<span class="fraco">${esc(SIT['nao-informado'])}</span>`;
    if (!temV(c)) return `<span class="fraco">${esc(SIT[c.sit] || SIT['nao-informado'])}</span>`;
    const t = Array.isArray(c.v) ? c.v.join(', ') : fmt(c.v);
    const velho = c.sit === 'desatualizado' ? ` <small class="inv-velho" title="Lido ${esc(dataHora(c.lidoEm))}">lido ${esc(haQuanto(c.lidoEm))}</small>` : '';
    return `<span class="${mono ? 'mono' : ''}" title="${esc(c.origem ? `Origem: ${c.origem}${c.lidoEm ? ` · lido ${dataHora(c.lidoEm)}` : ''}` : '')}">${esc(t)}</span>${velho}`;
  }
  const dado = (icone, rotulo, html, inteiro = false) => `<div class="dado${inteiro ? ' inteiro' : ''}">${ic(icone)}<div><small>${esc(rotulo)}</small><strong class="inv-valor">${html}</strong></div></div>`;
  const simNao = (x) => (x === true || x === 'true' || x === 1 || x === '1' ? 'Sim' : x === false || x === 'false' || x === 0 || x === '0' ? 'Não' : String(x));
  const velocidade = (x) => (/^\d+$/.test(String(x)) ? (Number(x) > 100000 ? `${Math.round(Number(x) / 1e6)} Mbps` : `${x} Mbps`) : String(x));
  function selo(v, sim, nao, semDado = 'Sem informação') {
    if (v === true) return `<span class="selo ok">${esc(sim)}</span>`;
    if (v === false) return `<span class="selo desl">${esc(nao)}</span>`;
    return `<span class="selo inv-neutro">${esc(semDado)}</span>`;
  }
  function tabela(cab, linhas, vazio) {
    if (!linhas.length) return `<p class="fraco">${esc(vazio)}</p>`;
    return `<div class="mini-lista inv-tabela"><table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function vlanTxt(vl) {
    if (!vl) return `<span class="fraco">${esc(SIT['nao-informado'])}</span>`;
    return vl.situacao === 'com-vlan' ? esc(vl.texto) : `<span class="fraco">${esc(vl.texto)}</span>`;
  }
  function contadoresHtml(c) {
    if (!c) return `<p class="fraco">${esc(SIT['nao-informado'])}</p>`;
    return tabela(['Contador', 'Valor'], Object.entries(c).map(([k, x]) => [esc(k), /Bytes/.test(k) && temV(x) ? `${esc(bytes(x.v))} <small class="fraco">(${valor(x)})</small>` : valor(x)]), '');
  }

  /**
   * Cria as abas do inventário para uma ficha.
   *   url: endereço do inventário (GET) — o "atualizar" é url + '/atualizar' (POST)
   *   rodape(): o elemento do rodapé da janela; botoes(): botões extras do rodapé (ex.: Reiniciar)
   */
  function criar({ url, rodape, botoes = () => [], tratarErro = (e) => avisar('Não deu certo', e.message, 'erro') }) {
    let dados = null, pedido = null, wanSel = null;
    const obter = (forcar = false) => {
      if (forcar || !pedido) pedido = api('GET', url).then((d) => { dados = d; return d; }).catch((e) => { pedido = null; throw e; });
      return pedido;
    };
    function rodapePadrao(redesenhar) {
      const r = rodape(); r.innerHTML = '';
      const b = el(`<button type="button" class="btn">${ic('atualizar')}<span>Atualizar inventário</span></button>`);
      b.addEventListener('click', async () => {
        botaoCarregando(b, true);
        try {
          const x = await api('POST', `${url}/atualizar`);
          dados = x.inventario; pedido = Promise.resolve(dados);
          avisar(x.situacao === 'aplicado' ? 'Inventário lido agora' : 'Leitura na fila do roteador', x.texto);
          redesenhar();
        } catch (e) { botaoCarregando(b, false); tratarErro(e); }
      });
      r.append(...botoes(), b);
    }
    const aba = (desenho) => async (corpo) => {
      corpo.innerHTML = carregandoHtml('Lendo o inventário…');
      const redesenhar = () => { corpo.innerHTML = ''; desenho(corpo, dados); rodapePadrao(redesenhar); };
      try { await obter(); if (corpo.isConnected) redesenhar(); } catch (e) { if (corpo.isConnected) { corpo.innerHTML = ''; tratarErro(e); } }
    };
    function aviso(d) {
      const p = d.coleta && d.coleta.pendente;
      return p ? `<div class="aviso-caixa inteiro inv-aviso">${ic('relogio')}<span>${esc(p.texto)}${p.desde ? ` (pedido ${esc(haQuanto(p.desde))})` : ''}</span></div>` : '';
    }

    function resumo(corpo, d) {
      const r = d.resumo, e = d.estado;
      const w = r.wanPrincipal || {};
      corpo.innerHTML = `${aviso(d)}<div class="dados">
        ${dado('roteador', 'Modelo', valor(r.modelo))}${dado('chip', 'Firmware', valor(r.firmware))}
        ${dado('etiqueta', 'Serial', valor(r.serial, { mono: true }))}${dado('relogio', 'Tempo ligado', valor(r.uptime, { fmt: duracao }))}
        ${dado('link', 'WAN principal', w.id ? `${valor(w.nome)} <small class="fraco">(${esc(w.comprovadaPor)})</small>` : `<span class="fraco">${esc(w.texto)}</span>`, true)}
        ${w.id ? `${dado('cabo', 'Tipo de conexão', valor(w.tipo))}${dado('ip', 'IP', valor(w.ip, { mono: true }))}${dado('etiqueta', 'VLAN', vlanTxt(w.vlan))}` : ''}
        ${dado('relogio', 'Último contato com o ACS', r.ultimoContato ? `${esc(dataHora(r.ultimoContato))} <small class="fraco">(${esc(haQuanto(r.ultimoContato))})</small>` : '—')}
      </div>
      <h4 class="secao">Estado e conectividade</h4>
      <div class="inv-estados">
        <div class="inv-estado"><strong>Contato com o ACS</strong>${selo(e.acs.online, 'Online no ACS', 'Sem contato recente')}<small class="fraco">Último Inform ${esc(e.acs.ultimoInform ? haQuanto(e.acs.ultimoInform) : '—')} · intervalo ${temV(e.acs.intervaloInform) ? esc(duracao(e.acs.intervaloInform.v)) : esc(SIT[e.acs.intervaloInform && e.acs.intervaloInform.sit] || SIT['nao-informado'])}</small></div>
        <div class="inv-estado"><strong>Conexão WAN</strong>${selo(e.wanAtiva.v, 'Ativa', 'Não ativa', 'Não comprovada')}<small class="fraco">${esc(e.wanAtiva.texto)}</small></div>
        <div class="inv-estado"><strong>Acesso à internet</strong>${selo(null, '', '', 'Não verificado')}<small class="fraco">${esc(e.internet.texto)}</small>${e.internet.indicios.length ? `<ul class="inv-indicios">${e.internet.indicios.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
      </div>
      <p class="fraco inv-coleta">Última coleta: ${esc(d.coleta.ultimaEm ? `${dataHora(d.coleta.ultimaEm)} (${haQuanto(d.coleta.ultimaEm)})` : 'nenhuma ainda')} · dados estáveis a cada ${d.coleta.intervalos.estaticoH} h, estado e contadores a cada ${d.coleta.intervalos.dinamicoMin} min.</p>`;
    }

    function internet(corpo, d) {
      if (!d.wans.length) {
        corpo.innerHTML = `${aviso(d)}<p class="fraco">Nenhuma conexão WAN informada pelo equipamento ${d.coleta.ultimaEm ? '' : '(ainda não coletado: aguardando o próximo contato)'}.</p>`;
        return;
      }
      if (!wanSel || !d.wans.some((w) => w.id === wanSel)) wanSel = (d.wans.find((w) => w.principal) || d.wans[0]).id;
      const w = d.wans.find((x) => x.id === wanSel);
      corpo.innerHTML = aviso(d);
      if (d.wans.length > 1) {
        const linha = el('<div class="inv-seletor"><span class="fraco">Conexão:</span></div>');
        const rot = (x) => `${temV(x.nome) ? x.nome.v : x.caminho}${x.principal ? ' (principal)' : ''} · ${temV(x.tipo) ? x.tipo.v : '?'}`;
        linha.append(seletor(d.wans.map((x) => ({ valor: x.id, rotulo: rot(x) })), wanSel, (v) => { wanSel = v; internet(corpo, d); }).el);
        corpo.append(linha);
      }
      const est = w.estados;
      const extras6 = (w.ipv6.extras || []).map((x) => `${esc(x.nome)}: ${valor(x, { mono: true })}`).join('<br>');
      corpo.append(el(`<div class="dados">
        ${dado('etiqueta', 'Nome', valor(w.nome))}${dado('chip', 'Caminho no equipamento', `<span class="mono">${esc(w.caminho)}</span>`)}
        ${dado('cabo', 'Tipo', valor(w.tipo))}${dado('chip', 'Acesso', valor(w.acesso))}
        ${dado('ligar', 'Estado administrativo', valor(est.administrativo, { fmt: simNao }))}${dado('cabo', 'Link', valor(est.link))}
        ${dado('online', 'Conexão', valor(est.conexao))}${dado('relogio', 'Conectada há', valor(w.uptime, { fmt: duracao }))}
        ${dado('ip', 'IPv4', valor(w.ipv4.endereco, { mono: true }))}${dado('ip', 'Máscara', valor(w.ipv4.mascara, { mono: true }))}
        ${dado('ip', 'Gateway', valor(w.ipv4.gateway, { mono: true }))}${dado('ip', 'DNS', valor(w.ipv4.dns, { mono: true }))}
        ${dado('ip', 'IPv6', w.ipv6.enderecos && w.ipv6.enderecos.length ? w.ipv6.enderecos.map((x) => valor(x, { mono: true })).join('<br>') : extras6 || `<span class="fraco">${esc(SIT['nao-informado'])}</span>`, true)}
        ${w.ipv6.prefixos && w.ipv6.prefixos.length ? dado('ip', 'Prefixo IPv6', w.ipv6.prefixos.map((x) => valor(x, { mono: true })).join('<br>')) : ''}
        ${w.ipv6.gateway ? dado('ip', 'Gateway IPv6', valor(w.ipv6.gateway, { mono: true })) : ''}
        ${w.pppoeUsuario ? dado('usuario', 'Usuário PPPoE', valor(w.pppoeUsuario, { mono: true })) : ''}
        ${dado('etiqueta', 'MAC da interface', valor(w.mac, { mono: true }))}${dado('chip', 'MTU', valor(w.mtu))}
        ${dado('etiqueta', 'Serviços', valor(w.servicos))}${dado('etiqueta', 'VLAN', vlanTxt(w.vlan))}
        ${dado('link', 'Gerenciamento TR-069', w.gerenciamento.v ? `Sim <small class="fraco">(${esc(w.gerenciamento.motivo)})</small>` : '<span class="fraco">Não identificado</span>', true)}
        ${dado('canal', 'Velocidade negociada', valor(w.velocidade, { fmt: velocidade }))}${dado('canal', 'Duplex', valor(w.duplex))}
        ${temV(w.ultimoErro) ? dado('alerta', 'Último erro da conexão', valor(w.ultimoErro), true) : ''}
      </div>`));
      if (w.camadas) corpo.append(el(`<div><h4 class="secao">Camadas (do IP à porta física)</h4><p class="mono inv-camadas">${w.camadas.map(esc).join(' → ')}</p></div>`));
      corpo.append(el(`<div><h4 class="secao">Tráfego e erros</h4>${contadoresHtml(w.contadores)}</div>`));
      if (d.wanNaoClassificadas && d.wanNaoClassificadas.length) corpo.append(el(`<div><h4 class="secao">Interfaces não classificadas</h4>${tabela(['Interface', 'Motivo'], d.wanNaoClassificadas.map((x) => [`<span class="mono">${esc(x.caminho)}</span>`, esc(x.motivo)]), '')}</div>`));
    }

    function equipamento(corpo, d) {
      const q = d.equipamento;
      if (!q) { corpo.innerHTML = `<p class="fraco">${esc(SIT['nao-coletado'])}</p>`; return; }
      corpo.innerHTML = `${aviso(d)}<div class="dados">
        ${dado('chip', 'Fabricante', valor(q.fabricante))}${dado('roteador', 'Modelo', valor(q.modelo))}
        ${dado('chip', 'Classe do produto', valor(q.classe))}${dado('etiqueta', 'Descrição', valor(q.descricao))}
        ${dado('etiqueta', 'Número de série', valor(q.serial, { mono: true }))}${dado('chip', 'OUI', valor(q.oui, { mono: true }))}
        ${dado('chip', 'Versão de hardware', valor(q.hardware))}${dado('chip', 'Firmware', valor(q.firmware))}
        ${dado('relogio', 'Tempo ligado', valor(q.uptime, { fmt: duracao }))}${dado('reiniciar', q.reinicioEstimado ? 'Último reinício (estimado pelo tempo ligado)' : 'Último reinício', valor(q.ultimoReinicio, { fmt: dataHora }))}
        ${q.extrasReinicio.map((x) => dado('reiniciar', x.nome, valor(x))).join('')}
        ${dado('relogio', 'Horário do aparelho', valor(q.horario))}${dado('relogio', 'Fuso informado', valor(q.fuso))}
        ${dado('etiqueta', 'Identificador no ACS', `<span class="mono">${esc(q.idAcs)}</span>`, true)}
        ${dado('relogio', 'Último contato', d.resumo.ultimoContato ? esc(dataHora(d.resumo.ultimoContato)) : '—')}${dado('relogio', 'Primeiro contato', q.registradoEm ? esc(dataHora(q.registradoEm)) : '—')}
      </div>
      <h4 class="secao">Endereços MAC</h4>
      ${tabela(['MAC', 'Tipo', 'Interface'], q.macs.map((m) => [`<span class="mono">${esc(m.mac)}</span>`, esc(m.tipo), `<span class="mono fraco">${esc(m.interface)}</span>`]), SIT['nao-informado'])}`;
    }

    function lan(corpo, d) {
      const l = d.lan;
      corpo.innerHTML = `${aviso(d)}<div class="dados">
        ${dado('ip', 'IP do roteador na rede local', valor(l.ip, { mono: true }))}${dado('ip', 'Máscara', valor(l.mascara, { mono: true }))}
        ${dado('ligar', 'Servidor DHCP', valor(l.dhcp.habilitado, { fmt: simNao }))}${dado('ip', 'Faixa do DHCP', temV(l.dhcp.inicio) ? `${valor(l.dhcp.inicio, { mono: true })} a ${valor(l.dhcp.fim, { mono: true })}` : valor(l.dhcp.inicio))}
        ${dado('ip', 'DNS entregue', valor(l.dhcp.dns, { mono: true }))}${dado('aparelho', 'Aparelhos na tabela', valor(l.aparelhos))}
      </div>
      <h4 class="secao">Portas de rede local</h4>
      ${tabela(['Porta', 'Estado', 'MAC', 'Velocidade', 'Enviado / recebido'], l.portas.map((p) => [`<span class="mono fraco">${esc(p.caminho)}</span>${temV(p.nome) ? `<br>${esc(p.nome.v)}` : ''}`, valor(p.estado), valor(p.mac, { mono: true }), valor(p.velocidade, { fmt: velocidade }),
        p.contadores && (p.contadores.BytesSent || p.contadores.BytesReceived) ? `${esc(temV(p.contadores.BytesSent) ? bytes(p.contadores.BytesSent.v) : '—')} / ${esc(temV(p.contadores.BytesReceived) ? bytes(p.contadores.BytesReceived.v) : '—')}` : '<span class="fraco">—</span>']), SIT['nao-informado'])}
      <h4 class="secao">Redes Wi-Fi (leitura)</h4>
      ${tabela(['Rede', 'Nome', 'Faixa', 'Canal', 'BSSID', 'Clientes'], d.wifi.map((w) => [`<span class="mono fraco">${esc(w.caminho)}</span>`, valor(w.ssid), valor(w.faixa), valor(w.canal), valor(w.bssid, { mono: true }), valor(w.clientes)]), SIT['nao-informado'])}
      <p class="fraco">Para trocar nome, senha ou estado das redes, use a aba Wi-Fi.</p>`;
    }

    function diagnostico(corpo, d) {
      const g = d.gerencia;
      corpo.innerHTML = `${aviso(d)}
      <h4 class="secao">Coleta do inventário</h4>
      <div class="dados">
        ${dado('relogio', 'Última coleta', d.coleta.ultimaEm ? `${esc(dataHora(d.coleta.ultimaEm))} <small class="fraco">(${esc(haQuanto(d.coleta.ultimaEm))})</small>` : '<span class="fraco">Nenhuma ainda</span>')}
        ${dado('atualizar', 'Atualização pedida', d.coleta.pendente ? esc(d.coleta.pendente.texto) : '<span class="fraco">Nenhuma em andamento</span>')}
        ${dado('relogio', 'Coleta automática', `Dados estáveis a cada ${d.coleta.intervalos.estaticoH} h; estado, IP e contadores a cada ${d.coleta.intervalos.dinamicoMin} min`, true)}
        ${dado('chip', 'Modelo de dados', esc(d.modeloDados || '—'))}${dado('relogio', 'Intervalo do Inform', valor(d.estado.acs.intervaloInform, { fmt: duracao }))}
      </div>
      ${g ? `<h4 class="secao">Gerência (somente administrador)</h4><div class="dados">
        ${dado('link', 'Endereço do ACS no roteador', valor(g.urlAcs, { mono: true }), true)}
        ${dado('link', 'Connection request', valor(g.connectionRequestURL, { mono: true }), true)}
        ${dado('ligar', 'Inform periódico', valor(g.informPeriodico, { fmt: simNao }))}
      </div>` : ''}
      <h4 class="secao">Como ler</h4>
      <ul class="inv-indicios">
        <li><strong>Não informado pelo equipamento</strong>: o roteador não tem ou não disponibiliza esse dado.</li>
        <li><strong>Ainda não coletado</strong>: o ACS ainda não leu; acontece no próximo contato do roteador.</li>
        <li><strong>Lido há…</strong>: o dado tem mais tempo que o normal e pode ter mudado.</li>
        <li>Passe o mouse sobre um valor para ver o parâmetro de origem e a hora da leitura.</li>
      </ul>`;
    }

    return {
      abas: [
        { id: 'inv-resumo', rotulo: 'Resumo', icone: 'roteador', desenhar: aba(resumo) },
        { id: 'inv-internet', rotulo: 'Internet/WAN', icone: 'cabo', desenhar: aba(internet) },
        { id: 'inv-equipamento', rotulo: 'Equipamento', icone: 'chip', desenhar: aba(equipamento) },
        { id: 'inv-lan', rotulo: 'LAN', icone: 'aparelho', desenhar: aba(lan) },
        { id: 'inv-diagnostico', rotulo: 'Diagnóstico', icone: 'ajuda', desenhar: aba(diagnostico) },
      ],
    };
  }

  window.DMK.inventario = { criar, duracao, bytes };
})();
