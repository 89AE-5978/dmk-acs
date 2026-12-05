'use strict';
/**
 * Coleta do INVENTÁRIO do roteador dentro do GenieACS (provisions "dmk-inv-*", gravadas pelo painel).
 *
 * - Somente leitura: só GetParameterNames/GetParameterValues. Nada é gravado no roteador.
 * - Só a árvore do modelo do roteador (TR-098 "InternetGatewayDevice" ou TR-181 "Device"): procurar a
 *   outra faz o GenieACS perguntar a raiz, que alguns firmwares recusam (9003, ex. Intelbras W4-300F).
 * - Lista branca de nomes por objeto: lê o que o EQUIPAMENTO disponibiliza com esses nomes (padrão e
 *   específicos de fabricante, ex.: X_..._VLAN, X_..._ServiceList). Nome com cara de credencial
 *   (senha, chave, token...) nunca tem o valor lido.
 * - Eficiente: caminhos a cada 6 h; valores estáveis a cada 6 h; estado/IP/contadores a cada 30 min.
 *   Quem quer o dado na hora usa "Atualizar inventário" no painel (leitura pedida, na fila se o
 *   roteador não atender).
 * - Três provisions em canais separados: uma falha numa não segura as outras.
 *
 * Os scripts rodam no sandbox do GenieACS (limite de 50 ms por execução): laços curtos, sem ICU.
 */

const ESTATICO_MS = 6 * 3600e3;
const DINAMICO_MS = 30 * 60e3;

// Comum às três provisions: tempos, raiz, filtro de credenciais e a função de coleta.
const COMUM = `// DMK ACS - inventario (somente leitura). Gerado pelo painel DMK ACS: nao editar aqui.
const estatico = Date.now(${ESTATICO_MS});
const dinamico = Date.now(${DINAMICO_MS});
const raiz = declare("InternetGatewayDevice.DeviceInfo.SoftwareVersion", {path: 1}).size ? "InternetGatewayDevice" : "Device";
const PROIBIDO = /(pass|secret|psk|key|token|wep|credential)/i;
const DINAMICO = /(Status|UpTime|Uptime|ExternalIPAddress|IPAddress|SubnetMask|Gateway|DNSServer|RemoteIPAddress|LocalIPAddress|IPRouters|CurrentLocalTime|LastConnectionError|BitRate|LeaseTimeRemaining|Prefix|NumberOfEntries|TotalAssociations|Channel|LastChange|Bytes|Packets|Errors|Discard)/;
// Le os parametros (nao os objetos) do objeto cujo nome casa com o filtro. Objeto pode ter curinga.
// UMA declaracao por NOME (vale para todas as instancias): o GenieACS da 50 ms por script, e uma
// declaracao por parametro (instancias x campos) estoura esse limite em roteador com varias WANs.
function nomesDe(objeto, filtro) {
  const nomes = {};
  for (const p of declare(objeto + ".*", {path: estatico, object: estatico})) {
    if (p.object) continue;
    const nome = p.path.slice(p.path.lastIndexOf(".") + 1);
    if (!PROIBIDO.test(nome) && filtro.test(nome)) nomes[nome] = 1;
  }
  return Object.keys(nomes);
}
function coletar(objeto, filtro) {
  for (const nome of nomesDe(objeto, filtro)) declare(objeto + "." + nome, {value: DINAMICO.test(nome) ? dinamico : estatico});
}
// Contadores (Stats): todos numericos, renovados com os dinamicos
function contadores(objeto) {
  for (const nome of nomesDe(objeto + ".Stats", /(Bytes|Packets|Errors|Discard)/)) declare(objeto + ".Stats." + nome, {value: dinamico});
}
`;

// Filtros (nomes de parâmetros) por tipo de objeto. X_ = específicos de fabricante.
const F = {
  deviceInfo: /^(Manufacturer|ManufacturerOUI|ModelName|ModelNumber|Description|ProductClass|SerialNumber|HardwareVersion|SoftwareVersion|ModemFirmwareVersion|AdditionalHardwareVersion|SpecVersion|UpTime|FirstUseDate|X_.*(Reboot|Boot|MAC|Mac|Model|Name).*)$/,
  time: /^(Enable|Status|CurrentLocalTime|LocalTimeZone|LocalTimeZoneName|NTPServer1|NTPServer2)$/,
  gerencia: /^(PeriodicInformEnable|PeriodicInformInterval|URL|ConnectionRequestURL|X_.*(WAN|Wan|Interface|Bind).*)$/,
  wanConexao: /^(Enable|Name|Alias|ConnectionType|ConnectionStatus|AddressingType|NATEnabled|MACAddress|MaxMTUSize|MaxMRUSize|CurrentMRUSize|TransportType|PPPoEServiceName|PPPoEACName|Username|DNSEnabled|DNSServers|ExternalIPAddress|SubnetMask|DefaultGateway|RemoteIPAddress|Uptime|LastConnectionError|X_.*(VLAN|Vlan|VLan|Vid|VID|8021|802_1|802-1|Priority|Pri|ServiceList|SERVICELIST|Service|IPv6|IPV6|Ipv6|IPMode|IpMode|ConnectionMode|Mode|Bind|LanInterface).*)$/,
  wanLink: /^(Enable|Status|MACAddress|MaxBitRate|CurrentBitRate|DuplexMode|WANAccessType|PhysicalLinkStatus|Layer1UpstreamMaxBitRate|Layer1DownstreamMaxBitRate|TotalBytesSent|TotalBytesReceived|TotalPacketsSent|TotalPacketsReceived|LinkType|LinkStatus|VLANIDMark|802-1pMark|Mode|X_.*(VLAN|Vlan|VLan|8021|802_1|802-1|Priority|Mode|Status).*)$/,
  ipInterface: /^(Enable|Status|Name|Alias|Type|LowerLayers|MaxMTUSize|IPv4Enable|IPv6Enable|LastChange|Loopback|X_.*(ServiceList|SERVICELIST|Service|VLAN|Vlan|Mode).*)$/,
  ipv4: /^(Enable|Status|IPAddress|SubnetMask|AddressingType)$/,
  ipv6: /^(Enable|Status|IPAddress|Prefix|Origin|StaticType|IPAddressStatus|PrefixStatus)$/,
  ppp: /^(Enable|Status|ConnectionStatus|Name|Alias|LowerLayers|Username|LastConnectionError|CurrentMRUSize|MaxMRUSize|LastChange|X_.*(ServiceList|SERVICELIST|Service|VLAN|Vlan).*)$/,
  pppIpcp: /^(LocalIPAddress|RemoteIPAddress|DNSServers|LocalInterfaceIdentifier|RemoteInterfaceIdentifier)$/,
  pppoe: /^(ServiceName|ACName|SessionID)$/,
  ethernet: /^(Enable|Status|Name|Alias|MACAddress|Upstream|MaxBitRate|CurrentBitRate|DuplexMode|LowerLayers|LastChange)$/,
  vlanTerm: /^(Enable|Status|Name|Alias|LowerLayers|VLANID|TPID|X_.*(8021|802_1|802-1|Priority|Pri).*)$/,
  dhcpCliente: /^(Enable|Interface|Status|DHCPStatus|IPAddress|SubnetMask|IPRouters|DNSServers|LeaseTimeRemaining)$/,
  dnsServidor: /^(Enable|Status|DNSServer|Interface|Type)$/,
  rota4: /^(Enable|Status|DestIPAddress|DestSubnetMask|GatewayIPAddress|Interface|Origin)$/,
  rota6: /^(Enable|Status|DestIPPrefix|NextHop|Interface|Origin)$/,
  optico: /^(Enable|Status|Name|LowerLayers|Upstream|OpticalSignalLevel|TransmitOpticalLevel)$/,
  ponte: /^(Enable|Status|Name|Alias|LowerLayers|ManagementPort)$/,
  lanHost: /^(DHCPServerEnable|MinAddress|MaxAddress|SubnetMask|DNSServers|IPRouters|DHCPLeaseTime|DomainName)$/,
  lanIp: /^(Enable|IPInterfaceIPAddress|IPInterfaceSubnetMask|IPInterfaceAddressingType)$/,
  lanEth: /^(Enable|Status|Name|MACAddress|MaxBitRate|DuplexMode)$/,
  dhcpPool: /^(Enable|Status|Interface|MinAddress|MaxAddress|SubnetMask|IPRouters|DNSServers|LeaseTime)$/,
  hosts: /^(HostNumberOfEntries)$/,
  wlan98: /^(Enable|Status|SSID|BSSID|Channel|AutoChannelEnable|PossibleChannels|Standard|OperatingFrequencyBand|TotalAssociations|RadioEnabled|X_.*(Band|Frequency|Freq).*)$/,
  radio: /^(Enable|Status|Name|OperatingFrequencyBand|SupportedFrequencyBands|Channel|AutoChannelEnable|OperatingStandards|CurrentOperatingChannelBandwidth|MaxBitRate)$/,
  ssid181: /^(Enable|Status|Name|SSID|BSSID|MACAddress|LowerLayers)$/,
  ap181: /^(Enable|Status|SSIDReference|AssociatedDeviceNumberOfEntries)$/,
};
const re = (r) => r.toString();

const PROVISIONS = {
  // Identificação, horário, gerência (intervalo do Inform), rota padrão e DNS
  'dmk-inv-equipamento': `${COMUM}
coletar(raiz + ".DeviceInfo", ${re(F.deviceInfo)});
coletar(raiz + ".Time", ${re(F.time)});
coletar(raiz + ".ManagementServer", ${re(F.gerencia)});
if (raiz === "InternetGatewayDevice") {
  coletar("InternetGatewayDevice.Layer3Forwarding", /^(DefaultConnectionService)$/);
} else {
  coletar("Device.Routing.Router.*.IPv4Forwarding.*", ${re(F.rota4)});
  coletar("Device.Routing.Router.*.IPv6Forwarding.*", ${re(F.rota6)});
  coletar("Device.DNS.Client.Server.*", ${re(F.dnsServidor)});
}
`,
  // Todas as conexões WAN e as camadas abaixo delas (link, VLAN, porta física), com contadores
  'dmk-inv-wan': `${COMUM}
if (raiz === "InternetGatewayDevice") {
  const wd = "InternetGatewayDevice.WANDevice.*";
  coletar(wd + ".WANCommonInterfaceConfig", ${re(F.wanLink)});
  coletar(wd + ".WANEthernetInterfaceConfig", ${re(F.wanLink)});
  contadores(wd + ".WANEthernetInterfaceConfig");
  // Objetos de enlace dos fabricantes por conexao (VLAN em GPON/EPON), ex.: X_..._WANGponLinkConfig
  const enlaces = {};
  for (const o of declare(wd + ".WANConnectionDevice.*.*", {path: estatico, object: estatico})) {
    if (o.object && /LinkConfig$/.test(o.path)) enlaces[o.path.slice(o.path.lastIndexOf(".") + 1)] = 1;
  }
  for (const nome of Object.keys(enlaces)) coletar(wd + ".WANConnectionDevice.*." + nome, ${re(F.wanLink)});
  for (const tipo of ["WANIPConnection", "WANPPPConnection"]) {
    const c = wd + ".WANConnectionDevice.*." + tipo + ".*";
    coletar(c, ${re(F.wanConexao)});
    contadores(c);
  }
} else {
  coletar("Device.IP.Interface.*", ${re(F.ipInterface)});
  coletar("Device.IP.Interface.*.IPv4Address.*", ${re(F.ipv4)});
  coletar("Device.IP.Interface.*.IPv6Address.*", ${re(F.ipv6)});
  coletar("Device.IP.Interface.*.IPv6Prefix.*", ${re(F.ipv6)});
  contadores("Device.IP.Interface.*");
  coletar("Device.PPP.Interface.*", ${re(F.ppp)});
  coletar("Device.PPP.Interface.*.IPCP", ${re(F.pppIpcp)});
  coletar("Device.PPP.Interface.*.IPv6CP", ${re(F.pppIpcp)});
  coletar("Device.PPP.Interface.*.PPPoE", ${re(F.pppoe)});
  coletar("Device.Ethernet.Interface.*", ${re(F.ethernet)});
  contadores("Device.Ethernet.Interface.*");
  coletar("Device.Ethernet.Link.*", ${re(F.ethernet)});
  coletar("Device.Ethernet.VLANTermination.*", ${re(F.vlanTerm)});
  coletar("Device.Optical.Interface.*", ${re(F.optico)});
  coletar("Device.DHCPv4.Client.*", ${re(F.dhcpCliente)});
  coletar("Device.Bridging.Bridge.*.Port.*", ${re(F.ponte)});
}
`,
  // Rede local (endereço, DHCP, portas) e as redes Wi-Fi (somente leitura: a edição é outra tela)
  'dmk-inv-lan': `${COMUM}
if (raiz === "InternetGatewayDevice") {
  const ld = "InternetGatewayDevice.LANDevice.*";
  coletar(ld + ".LANHostConfigManagement", ${re(F.lanHost)});
  coletar(ld + ".LANHostConfigManagement.IPInterface.*", ${re(F.lanIp)});
  coletar(ld + ".LANEthernetInterfaceConfig.*", ${re(F.lanEth)});
  contadores(ld + ".LANEthernetInterfaceConfig.*");
  coletar(ld + ".Hosts", ${re(F.hosts)});
  coletar(ld + ".WLANConfiguration.*", ${re(F.wlan98)});
} else {
  coletar("Device.DHCPv4.Server.Pool.*", ${re(F.dhcpPool)});
  coletar("Device.Hosts", ${re(F.hosts)});
  coletar("Device.WiFi.Radio.*", ${re(F.radio)});
  coletar("Device.WiFi.SSID.*", ${re(F.ssid181)});
  contadores("Device.WiFi.SSID.*");
  coletar("Device.WiFi.AccessPoint.*", ${re(F.ap181)});
}
`,
};

const PRESETS = Object.fromEntries(Object.keys(PROVISIONS).map((nome) => [nome, {
  weight: 10, channel: nome, precondition: '', events: {}, configurations: [{ type: 'provision', name: nome, args: null }],
}]));

/** Subárvores que o painel projeta do GenieACS para montar o inventário (nada de credencial é usado). */
const PROJECAO_INVENTARIO = [
  '_id', '_lastInform', '_registered', '_tags', '_deviceId',
  'VirtualParameters.dmk_pppoe', 'VirtualParameters.dmk_wan_ip', 'VirtualParameters.dmk_wan_mac',
  'InternetGatewayDevice.DeviceInfo', 'InternetGatewayDevice.Time', 'InternetGatewayDevice.ManagementServer',
  'InternetGatewayDevice.Layer3Forwarding', 'InternetGatewayDevice.WANDevice', 'InternetGatewayDevice.LANDevice',
  'Device.DeviceInfo', 'Device.Time', 'Device.ManagementServer', 'Device.Routing', 'Device.DNS', 'Device.IP', 'Device.PPP',
  'Device.Ethernet', 'Device.Optical', 'Device.DHCPv4', 'Device.Bridging', 'Device.Hosts.HostNumberOfEntries', 'Device.WiFi',
];

module.exports = { PROVISIONS, PRESETS, PROJECAO_INVENTARIO, FILTROS: F, ESTATICO_MS, DINAMICO_MS };
