'use strict';
/**
 * INVENTÁRIO do roteador a partir do documento do GenieACS (o que as provisions "dmk-inv-*" coletaram).
 *
 * Regras (do pedido do provedor):
 * - Só dados que o equipamento informou. Tipo de conexão, VLAN, frequência e WAN principal NUNCA são
 *   deduzidos pelo nome ou pelo número da interface: vêm de parâmetros (ConnectionType, AddressingType,
 *   DHCPv4.Client, cadeia LowerLayers, Upstream, Layer3Forwarding.DefaultConnectionService, rota padrão).
 * - Cada valor diz de onde veio (caminho do parâmetro) e quando foi lido; sem o dado:
 *     "nao-informado"  o equipamento não tem/não disponibiliza o parâmetro
 *     "nao-coletado"   ainda não foi lido (aguardando o próximo contato do roteador)
 *     "desatualizado"  lido há mais tempo que o normal para esse tipo de dado
 * - Contato recente com o ACS, WAN ativa e acesso à internet são coisas diferentes: o ACS não testa
 *   navegação, então "acesso à internet" é sempre "não verificado" (com os indícios).
 * - Nenhuma credencial sai daqui (senha PPPoE, Wi-Fi, ACS, connection request): a saída é montada só
 *   com campos escolhidos, nunca copiando o documento.
 */

const LIMITE_DINAMICO_MS = 75 * 60e3;   // coleta a cada 30 min (+ folga do Inform)
const LIMITE_ESTATICO_MS = 24 * 3600e3; // coleta a cada 6 h (+ folga)
const DINAMICO = /(Status|UpTime|Uptime|ExternalIPAddress|IPAddress|SubnetMask|Gateway|DNSServer|RemoteIPAddress|LocalIPAddress|IPRouters|CurrentLocalTime|LastConnectionError|BitRate|LeaseTimeRemaining|Prefix|NumberOfEntries|TotalAssociations|Channel|LastChange|Bytes|Packets|Errors|Discard)/;
const CREDENCIAL = /(pass|secret|psk|key|token|wep|credential)/i;

const TEXTOS = {
  'nao-informado': 'Não informado pelo equipamento',
  'nao-coletado': 'Ainda não coletado (aguardando o próximo contato do roteador)',
  desatualizado: 'Pode estar desatualizado',
};

// ---------------------------------------------------------------- leitura do documento
const instancias = (o) => Object.keys(o || {}).filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b));
const filhos = (o) => Object.keys(o || {}).filter((k) => !k.startsWith('_'));
const sem = (c) => String(c || '').trim().replace(/\.$/, '');
function bool(v) { return v === true || v === 'true' || v === 1 || v === '1' ? true : v === false || v === 'false' || v === 0 || v === '0' ? false : null; }
function num(v) { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? null : n; }
function lista(v) { return String(v ?? '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean); }
function macBonito(v) { const s = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, ''); return s.length === 12 && !/^0+$/.test(s) ? s.match(/../g).join(':') : ''; }
const privado = (ip) => /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const cgnat = (ip) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);

function criarLeitor(doc, agora) {
  const no = (c) => String(c).split('.').reduce((n, p) => (n == null ? n : n[p]), doc);
  /** Campo: { v, sit, origem, lidoEm }. sit: ok | desatualizado | nao-informado | nao-coletado */
  function ler(caminho, { dinamico } = {}) {
    if (!caminho) return { v: null, sit: 'nao-informado', origem: '', lidoEm: '' };
    const n = no(caminho);
    const nome = caminho.slice(caminho.lastIndexOf('.') + 1);
    if (CREDENCIAL.test(nome)) return { v: null, sit: 'nao-informado', origem: '', lidoEm: '' };   // nunca
    if (n && typeof n === 'object' && '_value' in n && n._value !== null && n._value !== undefined) {
      const lidoEm = n._timestamp ? new Date(n._timestamp).toISOString() : '';
      const limite = (dinamico ?? DINAMICO.test(nome)) ? LIMITE_DINAMICO_MS : LIMITE_ESTATICO_MS;
      const velho = lidoEm && agora - new Date(lidoEm).getTime() > limite;
      return { v: n._value, sit: velho ? 'desatualizado' : 'ok', origem: caminho, lidoEm };
    }
    if (n && typeof n === 'object') return { v: null, sit: 'nao-coletado', origem: caminho, lidoEm: '' };
    // Ausente: sobe até o objeto mais próximo que existe. Se ele já foi LISTADO pelo ACS (GetParameterNames:
    // _object + _timestamp) e não tem o filho, o equipamento não tem esse dado. Objeto que só tem o que veio
    // no Inform (ou que ninguém listou ainda) = ainda não coletado.
    const partes = caminho.split('.');
    let k = partes.length - 1, anc = null;
    while (k > 0 && !(anc = no(partes.slice(0, k).join('.')))) k--;
    const listado = !!anc && typeof anc === 'object' && anc._object === true && !!anc._timestamp;
    return { v: null, sit: listado ? 'nao-informado' : 'nao-coletado', origem: '', lidoEm: '' };
  }
  /** Primeiro parâmetro do objeto (filho direto) cujo NOME casa com a expressão (específicos de fabricante). */
  function porNome(objeto, expr, opcoes) {
    const o = no(objeto);
    const k = filhos(o).find((x) => expr.test(x) && !CREDENCIAL.test(x) && o[x] && typeof o[x] === 'object' && '_value' in o[x]);
    return k ? ler(`${objeto}.${k}`, opcoes) : null;
  }
  return { no, ler, porNome };
}
const val = (c) => (c && c.sit !== 'nao-informado' && c.sit !== 'nao-coletado' ? c.v : null);
const pronto = (v, origem = '', lidoEm = '', sit = 'ok') => ({ v, sit, origem, lidoEm });
const faltando = (sit = 'nao-informado') => ({ v: null, sit, origem: '', lidoEm: '' });

// ---------------------------------------------------------------- VLAN, serviços e extras do fabricante
const VLAN_ID = /(VLANIDMark|VLAN_?ID|VlanId|VLanID|VLANId|Vlan_?ID|VID|VLAN)$/;
const VLAN_LIGADA = /(VLAN|Vlan|VLan)_?(Enable|Enabled|En|Mode)$/;
const VLAN_PRIO = /(802-1pMark|8021[pP]|802_1[pP]|802_1p|Priority|Pri)$/;

/** VLAN pelos parâmetros dados ({nome, campo}). Diferencia "sem VLAN" de "informação indisponível". */
function vlanDosParametros(itens) {
  const id = itens.find((x) => VLAN_ID.test(x.nome) && num(val(x.campo)) !== null);
  const liga = itens.find((x) => VLAN_LIGADA.test(x.nome) && val(x.campo) !== null);
  const prio = itens.find((x) => VLAN_PRIO.test(x.nome) && num(val(x.campo)) !== null);
  if (!id && !liga) return { situacao: 'indisponivel', texto: 'Informação de VLAN indisponível no equipamento' };
  const ligadaTxt = liga ? String(val(liga.campo)).toLowerCase() : '';
  const ligada = liga ? (bool(val(liga.campo)) ?? (/untag|disable|off|none|transparent/.test(ligadaTxt) ? false : /tag|enable|on/.test(ligadaTxt) ? true : null)) : null;
  const n = id ? num(val(id.campo)) : null;
  const origem = [id, liga, prio].filter(Boolean).map((x) => x.campo.origem);
  if (ligada === false || (n !== null && (n <= 0 || n > 4094))) return { situacao: 'sem-vlan', texto: 'Sem VLAN (informado pelo equipamento)', origem };
  if (n !== null && n >= 1 && n <= 4094) {
    return { situacao: 'com-vlan', id: n, prioridade: prio ? num(val(prio.campo)) : null, texto: `VLAN ${n}${prio && num(val(prio.campo)) !== null ? ` · prioridade 802.1p ${num(val(prio.campo))}` : ''}`, origem };
  }
  return { situacao: 'indisponivel', texto: 'Informação de VLAN incompleta no equipamento', origem };
}
function servicosDe(campo) {
  const v = val(campo);
  if (v == null || v === '') return [];
  return [...new Set(String(v).toUpperCase().split(/[_,;/\s]+/).filter(Boolean))];
}
/** Parâmetros específicos do fabricante sobre IPv6 (TR-098 não tem padrão): mostrados como vieram. */
function extrasIpv6(L, objeto) {
  const o = L.no(objeto);
  return filhos(o).filter((k) => /^X_/.test(k) && /(IPv6|IPV6|Ipv6)/.test(k) && !CREDENCIAL.test(k) && o[k] && '_value' in o[k])
    .map((k) => ({ nome: k, ...L.ler(`${objeto}.${k}`) })).filter((x) => x.v !== '' && x.v != null);
}
function contadoresDe(L, objeto) {
  const st = L.no(`${objeto}.Stats`);
  const r = {};
  for (const k of filhos(st)) if (/(Bytes|Packets|Errors|Discard)/.test(k) && st[k] && '_value' in st[k]) r[k] = L.ler(`${objeto}.Stats.${k}`, { dinamico: true });
  return Object.keys(r).length ? r : null;
}
function temObjeto(L, c) { const n = L.no(c); return !!n && typeof n === 'object'; }

// ---------------------------------------------------------------- TR-098
function wansTr098(L, ctx) {
  const wans = [];
  const R = 'InternetGatewayDevice.WANDevice';
  const principal = L.ler('InternetGatewayDevice.Layer3Forwarding.DefaultConnectionService');
  const principalCaminho = sem(val(principal));
  for (const wd of instancias(L.no(R))) {
    const base = `${R}.${wd}`;
    const eth = `${base}.WANEthernetInterfaceConfig`, com = `${base}.WANCommonInterfaceConfig`;
    const linkEstado = temObjeto(L, eth) ? L.ler(`${eth}.Status`) : L.ler(`${com}.PhysicalLinkStatus`);
    const acesso = L.ler(`${com}.WANAccessType`);
    const velocidade = temObjeto(L, eth) ? L.ler(`${eth}.MaxBitRate`) : L.ler(`${com}.Layer1UpstreamMaxBitRate`);
    const duplex = L.ler(`${eth}.DuplexMode`);
    for (const cd of instancias(L.no(`${base}.WANConnectionDevice`))) {
      const cdBase = `${base}.WANConnectionDevice.${cd}`;
      // Objetos de enlace (GPON/EPON) do fabricante, ex.: X_..._WANGponLinkConfig (VLANIDMark, 802-1pMark, Mode)
      const enlaces = filhos(L.no(cdBase)).filter((k) => /LinkConfig$/.test(k)).map((k) => `${cdBase}.${k}`);
      for (const tipo of ['WANPPPConnection', 'WANIPConnection']) {
        for (const k of instancias(L.no(`${cdBase}.${tipo}`))) {
          const c = `${cdBase}.${tipo}.${k}`;
          const g = (nome, o) => L.ler(`${c}.${nome}`, o);
          const ppp = tipo === 'WANPPPConnection';
          const conType = g('ConnectionType'), addr = ppp ? null : g('AddressingType'), transp = ppp ? g('TransportType') : null;
          // Tipo pelos parâmetros (objeto PPP x IP, ConnectionType, AddressingType, TransportType)
          let tipoTxt;
          const ct = String(val(conType) ?? '');
          if (/bridged|bridge/i.test(ct)) tipoTxt = pronto('Bridge', conType.origem, conType.lidoEm);
          else if (ppp) {
            const t = String(val(transp) ?? '');
            tipoTxt = /PPPoA/i.test(t) ? pronto('PPPoA', transp.origem, transp.lidoEm) : pronto(/PPPoE/i.test(t) || /IP_Routed/i.test(ct) ? 'PPPoE' : 'PPP (transporte não informado)', (transp && transp.origem) || conType.origem || c, conType.lidoEm || '');
          } else {
            const a = String(val(addr) ?? '');
            tipoTxt = /dhcp/i.test(a) ? pronto('DHCP/IPoE', addr.origem, addr.lidoEm) : /static/i.test(a) ? pronto('IP estático', addr.origem, addr.lidoEm) : /ipcp|ppp/i.test(a) ? pronto('IP via PPP', addr.origem, addr.lidoEm) : pronto(ct ? `IP (${ct}; endereçamento não informado)` : 'IP (tipo não informado)', conType.origem || c, conType.lidoEm || '');
          }
          const servico = L.porNome(c, /(ServiceList|SERVICELIST|ServiceType)$/);
          const itensVlan = [];
          for (const k2 of filhos(L.no(c))) if (/^X_/.test(k2) && (VLAN_ID.test(k2) || VLAN_LIGADA.test(k2) || VLAN_PRIO.test(k2))) itensVlan.push({ nome: k2, campo: g(k2) });
          for (const e of enlaces) for (const k2 of filhos(L.no(e))) if (VLAN_ID.test(k2) || VLAN_LIGADA.test(k2) || VLAN_PRIO.test(k2) || k2 === 'Mode') itensVlan.push({ nome: k2 === 'Mode' ? 'VLAN_Mode' : k2, campo: L.ler(`${e}.${k2}`) });
          const ip = g('ExternalIPAddress');
          const servicos = servicosDe(servico);
          wans.push({
            id: c, caminho: c,
            nome: val(g('Name')) ? g('Name') : val(g('Alias')) ? g('Alias') : faltando(),
            tipo: tipoTxt,
            acesso,
            estados: { administrativo: g('Enable'), link: linkEstado, conexao: g('ConnectionStatus') },
            ipv4: { endereco: ip, mascara: ppp ? faltando() : g('SubnetMask'), gateway: ppp ? g('RemoteIPAddress') : g('DefaultGateway'), dns: g('DNSServers') },
            ipv6: { extras: extrasIpv6(L, c) },
            pppoeUsuario: ppp ? g('Username') : null,
            mac: g('MACAddress'), mtu: ppp ? (val(g('CurrentMRUSize')) != null ? g('CurrentMRUSize') : g('MaxMRUSize')) : g('MaxMTUSize'),
            servicos: servico ? pronto(servicos, servico.origem, servico.lidoEm, servico.sit) : faltando(),
            vlan: vlanDosParametros(itensVlan),
            velocidade, duplex,
            uptime: g('Uptime'), ultimoErro: g('LastConnectionError'),
            contadores: contadoresDe(L, c) || contadoresDe(L, eth),
            principal: !!principalCaminho && principalCaminho === c,
            gerenciamento: gerenciamentoDe({ ip: val(ip), servicos, caminho: c, nome: val(g('Name')) }, ctx),
          });
        }
      }
    }
  }
  return { wans, principal: principalCaminho ? { caminho: principalCaminho, comprovadaPor: 'InternetGatewayDevice.Layer3Forwarding.DefaultConnectionService', origem: principal.origem } : null };
}

function lanTr098(L) {
  const base = 'InternetGatewayDevice.LANDevice.1';
  const h = `${base}.LANHostConfigManagement`;
  const ipIf = instancias(L.no(`${h}.IPInterface`))[0];
  const portas = instancias(L.no(`${base}.LANEthernetInterfaceConfig`)).map((n) => {
    const p = `${base}.LANEthernetInterfaceConfig.${n}`;
    return { caminho: p, nome: L.ler(`${p}.Name`), estado: L.ler(`${p}.Status`), habilitada: L.ler(`${p}.Enable`), mac: L.ler(`${p}.MACAddress`), velocidade: L.ler(`${p}.MaxBitRate`), duplex: L.ler(`${p}.DuplexMode`), contadores: contadoresDe(L, p) };
  });
  return {
    ip: L.ler(`${h}.IPInterface.${ipIf || 1}.IPInterfaceIPAddress`),
    mascara: L.ler(`${h}.IPInterface.${ipIf || 1}.IPInterfaceSubnetMask`),
    dhcp: { habilitado: L.ler(`${h}.DHCPServerEnable`), inicio: L.ler(`${h}.MinAddress`), fim: L.ler(`${h}.MaxAddress`), dns: L.ler(`${h}.DNSServers`), gateway: L.ler(`${h}.IPRouters`) },
    portas, aparelhos: L.ler(`${base}.Hosts.HostNumberOfEntries`),
  };
}

function wifiTr098(L) {
  const base = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration';
  return instancias(L.no(base)).map((n) => {
    const w = `${base}.${n}`;
    const banda = L.ler(`${w}.OperatingFrequencyBand`), possiveis = L.ler(`${w}.PossibleChannels`), canal = L.ler(`${w}.Channel`);
    return { caminho: w, ssid: L.ler(`${w}.SSID`), bssid: L.ler(`${w}.BSSID`), habilitada: L.ler(`${w}.Enable`), estado: L.ler(`${w}.Status`), canal, padrao: L.ler(`${w}.Standard`), clientes: L.ler(`${w}.TotalAssociations`), faixa: faixaPelosDados(banda, possiveis, canal) };
  });
}

/** Faixa só pelos dados do próprio rádio/rede (banda informada, canais possíveis ou canal atual). */
function faixaPelosDados(banda, possiveis, canal) {
  const b = String(val(banda) ?? '').toLowerCase();
  if (b) return pronto(/^6/.test(b) ? '6 GHz' : /^5/.test(b) ? '5 GHz' : /^2/.test(b) ? '2,4 GHz' : String(val(banda)), banda.origem, banda.lidoEm);
  const nums = (String(val(possiveis) ?? '').match(/\d+/g) || []).map(Number);
  if (nums.length) return pronto(nums.some((x) => x >= 36) ? '5 GHz' : '2,4 GHz', possiveis.origem, possiveis.lidoEm);
  const c = num(val(canal));
  if (c) return pronto(c > 14 ? '5 GHz' : '2,4 GHz', canal.origem, canal.lidoEm);
  return faltando();
}

// ---------------------------------------------------------------- TR-181
function indiceTr181(L) {
  const tipos = {};
  const add = (base, tipo) => { for (const n of instancias(L.no(base))) tipos[`${base}.${n}`] = tipo; };
  add('Device.IP.Interface', 'ip'); add('Device.PPP.Interface', 'ppp'); add('Device.Ethernet.VLANTermination', 'vlan');
  add('Device.Ethernet.Link', 'link'); add('Device.Ethernet.Interface', 'eth'); add('Device.Optical.Interface', 'optico');
  for (const b of instancias(L.no('Device.Bridging.Bridge'))) add(`Device.Bridging.Bridge.${b}.Port`, 'ponte');
  add('Device.WiFi.SSID', 'ssid'); add('Device.WiFi.Radio', 'radio');
  return tipos;
}
/** Desce pela cadeia LowerLayers até a camada física. completa=true quando chegou numa camada física. */
function cadeia(L, tipos, inicio) {
  const passos = [];
  let atual = sem(inicio);
  const vistos = new Set();
  while (atual && !vistos.has(atual) && passos.length < 10) {
    vistos.add(atual);
    const tipo = tipos[atual];
    if (!tipo) return { passos, completa: false };
    passos.push({ caminho: atual, tipo });
    if (tipo === 'eth' || tipo === 'optico' || tipo === 'radio') return { passos, completa: true };
    if (tipo === 'ponte') return { passos, completa: true, ponte: atual };
    const ll = L.ler(`${atual}.LowerLayers`);
    if (val(ll) == null) return { passos, completa: false };
    atual = sem(String(val(ll)).split(',')[0]);
    if (!atual) return { passos, completa: tipo === 'ssid' };
  }
  return { passos, completa: false };
}

function wansTr181(L, ctx) {
  const tipos = indiceTr181(L);
  const rotas4 = [];
  for (const r of instancias(L.no('Device.Routing.Router'))) for (const f of instancias(L.no(`Device.Routing.Router.${r}.IPv4Forwarding`))) {
    const b = `Device.Routing.Router.${r}.IPv4Forwarding.${f}`;
    rotas4.push({ b, en: bool(val(L.ler(`${b}.Enable`))), dest: String(val(L.ler(`${b}.DestIPAddress`)) ?? ''), mask: String(val(L.ler(`${b}.DestSubnetMask`)) ?? ''), gw: L.ler(`${b}.GatewayIPAddress`), ifc: sem(val(L.ler(`${b}.Interface`))) });
  }
  const rotas6 = [];
  for (const r of instancias(L.no('Device.Routing.Router'))) for (const f of instancias(L.no(`Device.Routing.Router.${r}.IPv6Forwarding`))) {
    const b = `Device.Routing.Router.${r}.IPv6Forwarding.${f}`;
    rotas6.push({ b, dest: String(val(L.ler(`${b}.DestIPPrefix`)) ?? ''), hop: L.ler(`${b}.NextHop`), ifc: sem(val(L.ler(`${b}.Interface`))) });
  }
  const padrao = rotas4.find((x) => x.en !== false && x.ifc && (!x.dest || x.dest === '0.0.0.0') && (!x.mask || x.mask === '0.0.0.0'));
  const dns = instancias(L.no('Device.DNS.Client.Server')).map((n) => ({ s: L.ler(`Device.DNS.Client.Server.${n}.DNSServer`), ifc: sem(val(L.ler(`Device.DNS.Client.Server.${n}.Interface`))) }));
  const dhcp = instancias(L.no('Device.DHCPv4.Client')).map((n) => { const b = `Device.DHCPv4.Client.${n}`; return { b, ifc: sem(val(L.ler(`${b}.Interface`))), en: bool(val(L.ler(`${b}.Enable`))) }; });

  const wans = [], lans = [], outras = [];
  for (const ipc of Object.keys(tipos).filter((c) => tipos[c] === 'ip')) {
    const t = val(L.ler(`${ipc}.Type`));
    if (String(t ?? '').toLowerCase() === 'loopback' || bool(val(L.ler(`${ipc}.Loopback`))) === true) continue;
    const cad = cadeia(L, tipos, val(L.ler(`${ipc}.LowerLayers`)) || '');
    const fisica = cad.passos.find((p) => p.tipo === 'eth' || p.tipo === 'optico');
    const subida = fisica ? L.ler(`${fisica.caminho}.Upstream`) : null;
    const item = { caminho: ipc, cad, fisica, subida };
    if (fisica && bool(val(subida)) === true) wans.push(item);
    else if (cad.ponte || (fisica && bool(val(subida)) === false)) lans.push(item);
    else outras.push(item);
  }

  const lista = wans.map(({ caminho: ipc, cad, fisica, subida }) => {
    const g = (n, o) => L.ler(`${ipc}.${n}`, o);
    const ppp = cad.passos.find((p) => p.tipo === 'ppp');
    const vlanP = cad.passos.find((p) => p.tipo === 'vlan');
    const link = cad.passos.find((p) => p.tipo === 'link');
    const v4 = instancias(L.no(`${ipc}.IPv4Address`)).map((n) => `${ipc}.IPv4Address.${n}`);
    const v4p = v4[0];
    const cli = dhcp.find((d) => d.ifc === ipc && d.en !== false);
    const at = v4p ? L.ler(`${v4p}.AddressingType`) : faltando();
    let tipo;
    if (ppp) tipo = temObjeto(L, `${ppp.caminho}.PPPoE`) ? pronto('PPPoE', `${ppp.caminho}.PPPoE`) : pronto('PPP', ppp.caminho);
    else if (cli) tipo = pronto('DHCP/IPoE', `${cli.b}.Interface`);
    else if (/dhcp/i.test(String(val(at) ?? ''))) tipo = pronto('DHCP/IPoE', at.origem, at.lidoEm);
    else if (/static/i.test(String(val(at) ?? ''))) tipo = pronto('IP estático', at.origem, at.lidoEm);
    else tipo = pronto('IP (tipo não informado)', ipc);
    const ip4 = v4p ? L.ler(`${v4p}.IPAddress`) : (ppp ? L.ler(`${ppp.caminho}.IPCP.LocalIPAddress`) : faltando());
    const mask = v4p ? L.ler(`${v4p}.SubnetMask`) : faltando();
    const rota = rotas4.find((x) => x.ifc === ipc && (!x.dest || x.dest === '0.0.0.0'));
    const gw = rota ? rota.gw : ppp ? L.ler(`${ppp.caminho}.IPCP.RemoteIPAddress`) : cli ? L.ler(`${cli.b}.IPRouters`) : faltando();
    const dnsIf = dns.filter((d) => d.ifc === ipc && val(d.s));
    const dnsC = dnsIf.length ? pronto(dnsIf.map((d) => val(d.s)).join(','), dnsIf[0].s.origem, dnsIf[0].s.lidoEm) : ppp ? L.ler(`${ppp.caminho}.IPCP.DNSServers`) : cli ? L.ler(`${cli.b}.DNSServers`) : faltando();
    const v6 = instancias(L.no(`${ipc}.IPv6Address`)).map((n) => L.ler(`${ipc}.IPv6Address.${n}.IPAddress`)).filter((x) => val(x));
    const pf6 = instancias(L.no(`${ipc}.IPv6Prefix`)).map((n) => L.ler(`${ipc}.IPv6Prefix.${n}.Prefix`)).filter((x) => val(x));
    const r6 = rotas6.find((x) => x.ifc === ipc && (x.dest === '::/0' || x.dest === ''));
    // VLAN pela cadeia de camadas: VLANTermination presente = VLAN; cadeia completa sem ela = sem VLAN comprovado
    let vlan;
    if (vlanP) {
      const itens = [{ nome: 'VLANID', campo: L.ler(`${vlanP.caminho}.VLANID`) }, { nome: 'VLAN_Enable', campo: L.ler(`${vlanP.caminho}.Enable`) }];
      for (const k of filhos(L.no(vlanP.caminho))) if (/^X_/.test(k) && VLAN_PRIO.test(k)) itens.push({ nome: k, campo: L.ler(`${vlanP.caminho}.${k}`) });
      vlan = vlanDosParametros(itens);
    } else vlan = cad.completa ? { situacao: 'sem-vlan', texto: 'Sem VLAN (nenhuma VLANTermination na cadeia de camadas)', origem: cad.passos.map((p) => p.caminho) } : { situacao: 'indisponivel', texto: 'Informação de VLAN indisponível (cadeia de camadas incompleta)' };
    const servico = L.porNome(ipc, /(ServiceList|SERVICELIST)$/) || (ppp && L.porNome(ppp.caminho, /(ServiceList|SERVICELIST)$/));
    const servicos = servicosDe(servico);
    const macC = link ? L.ler(`${link.caminho}.MACAddress`) : fisica ? L.ler(`${fisica.caminho}.MACAddress`) : faltando();
    return {
      id: ipc, caminho: ipc,
      nome: val(g('Name')) ? g('Name') : val(g('Alias')) ? g('Alias') : faltando(),
      tipo, acesso: fisica ? pronto(fisica.tipo === 'optico' ? 'Óptica' : 'Ethernet', fisica.caminho) : faltando(),
      camadas: [ipc, ...cad.passos.map((p) => p.caminho)],
      estados: { administrativo: g('Enable'), link: fisica ? L.ler(`${fisica.caminho}.Status`) : faltando(), conexao: ppp ? L.ler(`${ppp.caminho}.ConnectionStatus`) : g('Status') },
      ipv4: { endereco: ip4, mascara: mask, gateway: gw, dns: dnsC },
      ipv6: { enderecos: v6, prefixos: pf6, gateway: r6 ? r6.hop : faltando(), extras: [] },
      pppoeUsuario: ppp ? L.ler(`${ppp.caminho}.Username`) : null,
      mac: macC, mtu: ppp && val(L.ler(`${ppp.caminho}.CurrentMRUSize`)) != null ? L.ler(`${ppp.caminho}.CurrentMRUSize`) : g('MaxMTUSize'),
      servicos: servico ? pronto(servicos, servico.origem, servico.lidoEm, servico.sit) : faltando(),
      vlan,
      velocidade: fisica ? (val(L.ler(`${fisica.caminho}.CurrentBitRate`)) != null ? L.ler(`${fisica.caminho}.CurrentBitRate`) : L.ler(`${fisica.caminho}.MaxBitRate`)) : faltando(),
      duplex: fisica ? L.ler(`${fisica.caminho}.DuplexMode`) : faltando(),
      uptime: faltando(), ultimoErro: ppp ? L.ler(`${ppp.caminho}.LastConnectionError`) : faltando(),
      contadores: contadoresDe(L, ipc) || (fisica ? contadoresDe(L, fisica.caminho) : null),
      principal: !!padrao && padrao.ifc === ipc,
      subida: subida ? { v: val(subida), origem: subida.origem } : null,
      gerenciamento: gerenciamentoDe({ ip: val(ip4), servicos, caminho: ipc, nome: val(g('Name')) }, ctx),
    };
  });
  const naoClassificadas = outras.map(({ caminho, cad }) => ({ caminho, nome: L.ler(`${caminho}.Name`), motivo: cad.completa ? 'A camada física não informa se é de subida (Upstream).' : 'Cadeia de camadas (LowerLayers) incompleta.' }));
  return { wans: lista, lans, naoClassificadas, principal: padrao ? { caminho: padrao.ifc, comprovadaPor: 'rota padrão IPv4 (Device.Routing)', origem: padrao.b } : null, tipos };
}

function lanTr181(L, lans, tipos) {
  const ipc = lans[0] && lans[0].caminho;
  const v4 = ipc ? instancias(L.no(`${ipc}.IPv4Address`))[0] : null;
  const pool = instancias(L.no('Device.DHCPv4.Server.Pool')).map((n) => `Device.DHCPv4.Server.Pool.${n}`).find((p) => sem(val(L.ler(`${p}.Interface`))) === ipc) || null;
  const portas = Object.keys(tipos).filter((c) => tipos[c] === 'eth' && bool(val(L.ler(`${c}.Upstream`))) === false).map((p) => ({
    caminho: p, nome: L.ler(`${p}.Name`), estado: L.ler(`${p}.Status`), habilitada: L.ler(`${p}.Enable`), mac: L.ler(`${p}.MACAddress`),
    velocidade: val(L.ler(`${p}.CurrentBitRate`)) != null ? L.ler(`${p}.CurrentBitRate`) : L.ler(`${p}.MaxBitRate`), duplex: L.ler(`${p}.DuplexMode`), contadores: contadoresDe(L, p),
  }));
  const vazio = faltando(ipc ? 'nao-informado' : 'nao-coletado');
  return {
    ip: v4 ? L.ler(`${ipc}.IPv4Address.${v4}.IPAddress`) : vazio, mascara: v4 ? L.ler(`${ipc}.IPv4Address.${v4}.SubnetMask`) : vazio,
    dhcp: pool ? { habilitado: L.ler(`${pool}.Enable`), inicio: L.ler(`${pool}.MinAddress`), fim: L.ler(`${pool}.MaxAddress`), dns: L.ler(`${pool}.DNSServers`), gateway: L.ler(`${pool}.IPRouters`) }
      : { habilitado: vazio, inicio: vazio, fim: vazio, dns: vazio, gateway: vazio },
    portas, aparelhos: L.ler('Device.Hosts.HostNumberOfEntries'),
  };
}

function wifiTr181(L) {
  return instancias(L.no('Device.WiFi.SSID')).map((n) => {
    const s = `Device.WiFi.SSID.${n}`;
    const radio = sem(String(val(L.ler(`${s}.LowerLayers`)) ?? '').split(',')[0]);
    const ehRadio = /^Device\.WiFi\.Radio\.\d+$/.test(radio);
    const ap = instancias(L.no('Device.WiFi.AccessPoint')).map((a) => `Device.WiFi.AccessPoint.${a}`).find((a) => sem(val(L.ler(`${a}.SSIDReference`))) === s);
    return {
      caminho: s, ssid: L.ler(`${s}.SSID`), bssid: val(L.ler(`${s}.BSSID`)) ? L.ler(`${s}.BSSID`) : L.ler(`${s}.MACAddress`),
      habilitada: L.ler(`${s}.Enable`), estado: L.ler(`${s}.Status`), canal: ehRadio ? L.ler(`${radio}.Channel`) : faltando(),
      padrao: ehRadio ? L.ler(`${radio}.OperatingStandards`) : faltando(), clientes: ap ? L.ler(`${ap}.AssociatedDeviceNumberOfEntries`) : faltando(),
      faixa: ehRadio ? faixaPelosDados(L.ler(`${radio}.OperatingFrequencyBand`), faltando(), L.ler(`${radio}.Channel`)) : faltando(),
    };
  });
}

// ---------------------------------------------------------------- comum
/** Interface usada pelo TR-069, só com prova: IP de onde o roteador fala com o ACS ou serviço TR069 informado. */
function gerenciamentoDe({ ip, servicos, caminho, nome }, ctx) {
  if (ctx.crHost && ip && ip === ctx.crHost) return { v: true, motivo: 'O endereço de connection request do ACS usa o IP desta conexão.' };
  if (servicos.includes('TR069')) return { v: true, motivo: 'O equipamento informa o serviço TR069 nesta conexão.' };
  if (ctx.gerenciaRef && (ctx.gerenciaRef === caminho || (nome && ctx.gerenciaRef === nome))) return { v: true, motivo: 'O equipamento aponta esta conexão como a do gerenciamento.' };
  return { v: null, motivo: '' };
}

function equipamentoDe(L, raiz, doc, agora) {
  const d = (n) => L.ler(`${raiz}.DeviceInfo.${n}`);
  const up = d('UpTime');
  let reinicio = faltando(up.sit);
  if (num(val(up)) !== null && up.lidoEm) reinicio = pronto(new Date(new Date(up.lidoEm).getTime() - num(val(up)) * 1000).toISOString(), up.origem, up.lidoEm, up.sit);
  const extras = [];
  const di = L.no(`${raiz}.DeviceInfo`);
  for (const k of filhos(di)) if (/^X_/.test(k) && /(Reboot|Boot)/.test(k) && !CREDENCIAL.test(k) && di[k] && '_value' in di[k]) extras.push({ nome: k, ...L.ler(`${raiz}.DeviceInfo.${k}`) });
  return {
    fabricante: val(d('Manufacturer')) ? d('Manufacturer') : pronto((doc._deviceId || {})._Manufacturer || null, '_deviceId._Manufacturer'),
    oui: val(d('ManufacturerOUI')) ? d('ManufacturerOUI') : pronto((doc._deviceId || {})._OUI || null, '_deviceId._OUI'),
    modelo: d('ModelName'), classe: val(d('ProductClass')) ? d('ProductClass') : pronto((doc._deviceId || {})._ProductClass || null, '_deviceId._ProductClass'),
    descricao: d('Description'),
    serial: val(d('SerialNumber')) ? d('SerialNumber') : pronto((doc._deviceId || {})._SerialNumber || null, '_deviceId._SerialNumber'),
    hardware: d('HardwareVersion'), firmware: d('SoftwareVersion'),
    uptime: up, ultimoReinicio: reinicio, reinicioEstimado: reinicio.v != null, extrasReinicio: extras,
    horario: L.ler(`${raiz}.Time.CurrentLocalTime`), fuso: val(L.ler(`${raiz}.Time.LocalTimeZoneName`)) ? L.ler(`${raiz}.Time.LocalTimeZoneName`) : L.ler(`${raiz}.Time.LocalTimeZone`),
    idAcs: doc._id, registradoEm: doc._registered ? new Date(doc._registered).toISOString() : '',
  };
}

function macsDe(wans, lan, wifi, doc) {
  const r = [];
  const add = (campo, tipo, interfaceTxt) => { const m = macBonito(val(campo)); if (m && !r.some((x) => x.mac === m && x.tipo === tipo)) r.push({ mac: m, tipo, interface: interfaceTxt, origem: campo.origem, lidoEm: campo.lidoEm }); };
  for (const w of wans) add(w.mac, 'WAN', w.caminho);
  for (const p of lan.portas) add(p.mac, 'LAN', p.caminho);
  for (const w of wifi) add(w.bssid, 'Wi-Fi', w.caminho);
  const vm = doc.VirtualParameters && doc.VirtualParameters.dmk_wan_mac;
  if (vm && vm._value) add({ v: vm._value, sit: 'ok', origem: 'VirtualParameters.dmk_wan_mac', lidoEm: vm._timestamp ? new Date(vm._timestamp).toISOString() : '' }, 'WAN', 'MAC da WAN usado no vínculo');
  return r;
}

/**
 * Inventário pronto para a tela/API.
 * opcoes: { perfil: 'central' | 'provedor' | 'integracao', onlineMin, agora, pendente: { desde } | null }
 */
function montarInventario(doc, opcoes = {}) {
  const agora = opcoes.agora || Date.now();
  const L = criarLeitor(doc, agora);
  const raiz = L.no('InternetGatewayDevice') ? 'InternetGatewayDevice' : L.no('Device') ? 'Device' : '';
  const crUrl = val(L.ler(`${raiz}.ManagementServer.ConnectionRequestURL`));
  let crHost = '';
  try { crHost = crUrl ? new URL(String(crUrl)).hostname : ''; } catch { crHost = ''; }
  const gRef = raiz ? L.porNome(`${raiz}.ManagementServer`, /^X_.*(WAN|Wan|Interface|Bind)/) : null;
  const ctx = { crHost, gerenciaRef: gRef ? sem(val(gRef)) : '' };

  let r, lan, wifi;
  if (raiz === 'InternetGatewayDevice') { r = wansTr098(L, ctx); lan = lanTr098(L); wifi = wifiTr098(L); }
  else if (raiz === 'Device') { r = wansTr181(L, ctx); lan = lanTr181(L, r.lans, r.tipos); wifi = wifiTr181(L); }
  else { r = { wans: [], principal: null }; lan = { ip: faltando('nao-coletado'), mascara: faltando('nao-coletado'), dhcp: {}, portas: [], aparelhos: faltando('nao-coletado') }; wifi = []; }
  const wans = r.wans;
  const equipamento = raiz ? equipamentoDe(L, raiz, doc, agora) : null;
  const principal = wans.find((w) => w.principal) || null;

  // Estado: ACS x WAN x internet (são coisas diferentes)
  const ultimo = doc._lastInform ? new Date(doc._lastInform) : null;
  const onlineMin = opcoes.onlineMin || 11;
  const intervalo = raiz ? L.ler(`${raiz}.ManagementServer.PeriodicInformInterval`) : faltando();
  const ativa = (w) => /^(connected|up)$/i.test(String(val(w.estados.conexao) ?? ''));
  const ipInternet = (w) => { const ip = String(val(w.ipv4.endereco) ?? ''); return ip && ip !== '0.0.0.0' && !privado(ip); };
  const indicios = [];
  if (principal && ativa(principal)) indicios.push(`A WAN principal está conectada segundo o roteador (${String(val(principal.estados.conexao))}).`);
  if (principal && ipInternet(principal)) indicios.push(`A WAN principal tem IP ${cgnat(String(val(principal.ipv4.endereco))) ? 'de CGNAT (100.64.0.0/10)' : 'público'}.`);
  if (ultimo && Date.now() - ultimo.getTime() < onlineMin * 60e3) indicios.push('O roteador falou com o ACS há pouco (prova só o caminho até o ACS).');

  let coletadoEm = '';
  const marcar = (o) => { if (o && typeof o === 'object') { if (o.lidoEm && o.lidoEm > coletadoEm) coletadoEm = o.lidoEm; for (const v of Object.values(o)) if (v && typeof v === 'object') marcar(v); } };
  marcar({ wans, lan, wifi, equipamento });

  const inv = {
    id: doc._id, modeloDados: raiz === 'Device' ? 'TR-181' : raiz === 'InternetGatewayDevice' ? 'TR-098' : '',
    textos: TEXTOS,
    coleta: { ultimaEm: coletadoEm, pendente: opcoes.pendente || null, intervalos: { estaticoH: 6, dinamicoMin: 30 } },
    resumo: {
      fabricante: equipamento ? equipamento.fabricante : faltando('nao-coletado'),
      modelo: equipamento ? (val(equipamento.modelo) ? equipamento.modelo : equipamento.classe) : faltando('nao-coletado'),
      firmware: equipamento ? equipamento.firmware : faltando('nao-coletado'),
      serial: equipamento ? equipamento.serial : faltando('nao-coletado'),
      uptime: equipamento ? equipamento.uptime : faltando('nao-coletado'),
      ultimoContato: ultimo ? ultimo.toISOString() : '',
      wanPrincipal: principal ? { id: principal.id, nome: principal.nome, comprovadaPor: r.principal.comprovadaPor, tipo: principal.tipo, ip: principal.ipv4.endereco, vlan: principal.vlan }
        : { id: null, texto: wans.length ? 'WAN principal não comprovada pelo equipamento' : 'Nenhuma WAN informada pelo equipamento' },
    },
    estado: {
      acs: { online: !!ultimo && Date.now() - ultimo.getTime() < onlineMin * 60e3, ultimoInform: ultimo ? ultimo.toISOString() : '', intervaloInform: intervalo, onlineMin },
      wanAtiva: principal ? { v: ativa(principal), origem: principal.estados.conexao.origem, texto: ativa(principal) ? 'WAN principal conectada (informado pelo roteador)' : `WAN principal ${val(principal.estados.conexao) ? 'não conectada: ' + val(principal.estados.conexao) : 'sem estado informado'}` }
        : { v: null, texto: `${wans.filter(ativa).length} de ${wans.length} conexão(ões) WAN conectada(s); WAN principal não comprovada` },
      internet: { v: null, texto: 'Não verificado: o ACS não testa a navegação. Online no ACS não prova acesso à internet.', indicios },
    },
    equipamento: equipamento ? { ...equipamento, macs: macsDe(wans, lan, wifi, doc) } : null,
    wans, wanNaoClassificadas: r.naoClassificadas || [],
    lan, wifi,
  };
  // Gerência só para a Central (perfil administrador). Nunca credenciais (usuário/senha do ACS e do connection request).
  if (opcoes.perfil === 'central' && raiz) {
    inv.gerencia = {
      urlAcs: L.ler(`${raiz}.ManagementServer.URL`), connectionRequestURL: L.ler(`${raiz}.ManagementServer.ConnectionRequestURL`),
      informPeriodico: L.ler(`${raiz}.ManagementServer.PeriodicInformEnable`), intervaloInform: intervalo,
    };
  }
  return inv;
}

/** Caminhos que o "Atualizar inventário" pede ao roteador (só os que ele já informou, sem credenciais). */
function caminhosParaAtualizar(doc, maximo = 400) {
  const r = [];
  const andar = (o, pref) => {
    for (const k of filhos(o)) {
      if (r.length >= maximo) return;
      const x = o[k]; const c = pref ? `${pref}.${k}` : k;
      if (!x || typeof x !== 'object') continue;
      if ('_value' in x) { if (!CREDENCIAL.test(k) && !/\.(Hosts\.Host|AssociatedDevice)\./.test(c)) r.push(c); }
      else andar(x, c);
    }
  };
  for (const raiz of ['InternetGatewayDevice', 'Device']) {
    const n = doc[raiz];
    if (!n) continue;
    for (const s of ['DeviceInfo', 'Time', 'WANDevice', 'LANDevice', 'Layer3Forwarding', 'IP', 'PPP', 'Ethernet', 'Optical', 'DHCPv4', 'DNS', 'Routing', 'Bridging', 'WiFi']) if (n[s]) andar(n[s], `${raiz}.${s}`);
    for (const k of ['PeriodicInformInterval', 'PeriodicInformEnable', 'ConnectionRequestURL']) if (n.ManagementServer && n.ManagementServer[k]) r.push(`${raiz}.ManagementServer.${k}`);
  }
  return r.filter((c) => !CREDENCIAL.test(c.slice(c.lastIndexOf('.') + 1)));
}

module.exports = { montarInventario, caminhosParaAtualizar, vlanDosParametros, TEXTOS, CREDENCIAL };
