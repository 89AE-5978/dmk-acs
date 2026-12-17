'use strict';
/**
 * Perfis dos roteadores simulados do laboratório. TODOS OS DADOS SÃO FICTÍCIOS
 * (logins, nomes, MACs, seriais e IPs inventados; IPs de documentação/CGNAT).
 *
 * p(caminho, valor, tipo, gravável, oculto)  ->  { v, t, w, oculto }
 */
const p = (v, t = 'xsd:string', w = false, oculto = false) => ({ v, t, w, oculto });
const S = (v, w = false) => p(v, 'xsd:string', w);
const p0 = (v, t) => p(v, t, false);
const U = (v, w = false) => p(v, 'xsd:unsignedInt', w);
const B = (v, w = false) => p(v, 'xsd:boolean', w);
const SENHA = () => p('', 'xsd:string', true, true);

function managementServer(r) {
  return {
    [`${r}.ManagementServer.URL`]: S('', true),
    [`${r}.ManagementServer.Username`]: S('', true),
    [`${r}.ManagementServer.Password`]: SENHA(),
    [`${r}.ManagementServer.PeriodicInformEnable`]: B(true, true),
    [`${r}.ManagementServer.PeriodicInformInterval`]: U(300, true),
    [`${r}.ManagementServer.PeriodicInformTime`]: p('0001-01-01T00:00:00Z', 'xsd:dateTime', true),
    [`${r}.ManagementServer.ParameterKey`]: S(''),
    [`${r}.ManagementServer.ConnectionRequestURL`]: S(''),
    [`${r}.ManagementServer.ConnectionRequestUsername`]: S('', true),
    [`${r}.ManagementServer.ConnectionRequestPassword`]: SENHA(),
  };
}
/** Acesso remoto TR-098 padrão (UserInterface.RemoteAccess). */
function remoto98(porta = 8080) {
  return { 'InternetGatewayDevice.UserInterface.RemoteAccess.Enable': B(false, true), 'InternetGatewayDevice.UserInterface.RemoteAccess.Port': U(porta, true) };
}
/** Rede local TR-098 (LANHostConfigManagement): IP, máscara e faixa do DHCP. */
function lan98(ip, ini, fim, mascara = '255.255.255.0') {
  const L = 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement';
  return {
    [`${L}.DHCPServerEnable`]: B(true, true), [`${L}.MinAddress`]: S(ini, true), [`${L}.MaxAddress`]: S(fim, true),
    [`${L}.SubnetMask`]: S(mascara, true), [`${L}.DNSServers`]: S(ip, true), [`${L}.DHCPLeaseTime`]: U(86400, true),
    [`${L}.IPInterface.1.IPInterfaceIPAddress`]: S(ip, true), [`${L}.IPInterface.1.IPInterfaceSubnetMask`]: S(mascara, true),
  };
}
/** Hora (1.12.0): servidor NTP e fuso no formato TR-098 ("-03:00"). */
const hora98 = () => ({ 'InternetGatewayDevice.Time.Enable': B(true, true), 'InternetGatewayDevice.Time.NTPServer1': S('pool.ntp.org', true), 'InternetGatewayDevice.Time.LocalTimeZone': S('-03:00', true) });
const hora181 = () => ({ 'Device.Time.Enable': B(true, true), 'Device.Time.NTPServer1': S('pool.ntp.org', true) });
const ipN = (ip) => String(ip).split('.').reduce((n, x) => n * 256 + Number(x), 0);
/**
 * Regra comum de firmware (hipótese do laboratório): faixa do DHCP fora da rede local é recusada (9007).
 * Confere o resultado FINAL (o que vem no mesmo pedido + o que já está no roteador).
 */
function regraDhcp98(nome, valor, tipo, cpe, lista) {
  const L = 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement';
  if (![`${L}.MinAddress`, `${L}.MaxAddress`].includes(nome)) return 0;
  const final = (k) => { const x = lista.find(([n]) => n === k); return x ? x[1] : cpe.p[k].v; };
  const ip = ipN(final(`${L}.IPInterface.1.IPInterfaceIPAddress`)), m = ipN(final(`${L}.IPInterface.1.IPInterfaceSubnetMask`));
  const rede = (n) => n - (n % (2 ** 32 - m));
  return rede(ipN(valor)) === rede(ip) ? 0 : 9007;
}
/** Senha da tela do roteador: o firmware recusa senha curta (hipótese comum: mínimo 8). */
const regraSenhaTela = (nome, valor) => (/(Password|AdminPassword|AdminPwd)$/.test(nome) && !/ManagementServer|PPP|WANPPP/.test(nome) && String(valor).length < 8 ? 9007 : 0);

function hosts98(lista) {
  const o = { 'InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries': U(lista.length) };
  lista.forEach(([nome, mac, ip, tipo, ativo = true], i) => Object.assign(o, {
    [`InternetGatewayDevice.LANDevice.1.Hosts.Host.${i + 1}.HostName`]: S(nome),
    [`InternetGatewayDevice.LANDevice.1.Hosts.Host.${i + 1}.MACAddress`]: S(mac),
    [`InternetGatewayDevice.LANDevice.1.Hosts.Host.${i + 1}.IPAddress`]: S(ip),
    [`InternetGatewayDevice.LANDevice.1.Hosts.Host.${i + 1}.InterfaceType`]: S(tipo),
    [`InternetGatewayDevice.LANDevice.1.Hosts.Host.${i + 1}.Active`]: B(ativo),
  }));
  return o;
}
function wlan98(n, { ssid, canal, auto, possiveis, padrao, ativo = true, associados = [] }) {
  const b = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}`;
  const o = {
    [`${b}.Enable`]: B(ativo, true), [`${b}.RadioEnabled`]: B(true, true), [`${b}.SSID`]: S(ssid, true),
    [`${b}.BeaconType`]: S('11i', true), [`${b}.KeyPassphrase`]: SENHA(),
    [`${b}.Channel`]: U(canal, true), [`${b}.AutoChannelEnable`]: B(auto, true),
    [`${b}.PossibleChannels`]: S(possiveis), [`${b}.Standard`]: S(padrao, true),
    [`${b}.TotalAssociations`]: U(associados.length),
  };
  associados.forEach(([mac, ip], i) => Object.assign(o, {
    [`${b}.AssociatedDevice.${i + 1}.AssociatedDeviceMACAddress`]: S(mac),
    [`${b}.AssociatedDevice.${i + 1}.AssociatedDeviceIPAddress`]: S(ip),
  }));
  return o;
}
/**
 * Linha Wi-Force da Intelbras (firmware Bifrost), pelo manual TR-069 oficial: conta da tela em
 * UserInterface.X_ITBS_*, acesso remoto/UPnP/IPv6 na WANIPConnection.1 e rádio com Bandwidth, Standard e
 * X_ITBS_PasswordCrypto. Os valores aceitos são os do manual (o firmware recusa outros com 9007).
 */
function itbs98({ porta = 8080 } = {}) {
  const W = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1';
  return {
    'InternetGatewayDevice.UserInterface.X_ITBS_Username': S('admin', true), 'InternetGatewayDevice.UserInterface.X_ITBS_UserPassword': SENHA(),
    [`${W}.X_ITBS_Remote.WanAccessEnable`]: B(false, true), [`${W}.X_ITBS_Remote.WanAccessPort`]: U(porta, true),
    [`${W}.X_ITBS_Remote.WanAccessRangeEnable`]: B(false, true), [`${W}.X_ITBS_Remote.PingWanEnable`]: B(false, true),
    [`${W}.X_ITBS_EnabledUpnpp`]: B(true, true), [`${W}.X_ITBS_EnabledIPv6`]: B(false, true),
  };
}
const radioItbs98 = (n, { largura, padrao, crypto = 'WPA2', visivel = true }) => {
  const b = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}`;
  return { [`${b}.Bandwidth`]: S(largura, true), [`${b}.Standard`]: S(padrao, true), [`${b}.X_ITBS_PasswordCrypto`]: S(crypto, true), [`${b}.SSIDAdvertisementEnabled`]: B(visivel, true) };
};
/** Valores que o firmware aceita em cada parâmetro do rádio (fora da lista: 9007), por instância WLAN. */
function regraRadio(nome, valor, aceitos) {
  const m = /WLANConfiguration\.(\d+)\.(Bandwidth|Standard|X_ITBS_PasswordCrypto|X_ZTE-COM_BandWidth|IEEE11iAuthenticationMode|BeaconType)$/.exec(nome);
  if (!m) return 0;
  const lista = (aceitos[m[1]] || {})[m[2]];
  return lista && !lista.includes(String(valor)) ? 9007 : 0;
}

/**
 * Intelbras W4-300F, firmware 1.33.19 (Bifrost, TR-098, só 2,4 GHz, N300).
 *
 * Os caminhos seguem o TR-098 e o padrão Intelbras publicado para o Wi-Fi
 * (WLANConfiguration.1, KeyPassphrase, AutoChannelEnable, PossibleChannels "1-13").
 * O comportamento do firmware é a HIPÓTESE reproduzida no laboratório (precisa ser
 * confirmada com o log do equipamento real, ver laboratorio/README.md):
 *
 *  - Não atende GetParameterNames com ParameterPath VAZIO (a raiz): responde 9003
 *    "Invalid arguments". O GenieACS manda esse pedido quando um script procura caminhos
 *    "Device." (TR-181) num roteador "InternetGatewayDevice." (TR-098). A sessão cai ali:
 *    o endereço do ACS e o nome do Wi-Fi já tinham sido lidos (o roteador aparece online e
 *    com o provedor certo), mas o login PPPoE ainda não ("sem login PPPoE"). O botão
 *    "Ler dados agora" refaz a leitura e o painel mostra "recusou o comando: Invalid arguments".
 *  - A conexão PPPoE fica no WANConnectionDevice.2 (o .1 é a WAN DHCP, desligada).
 *  - Hipótese secundária: recusa senha de Wi-Fi fraca com 9007 (regra de senha citada no
 *    changelog 1.33.19); o painel mostra o motivo.
 */
function w4300f({ serial = 'ITBS2611A0F1', pppoe = 'starnet.carlos', acs } = {}) {
  return {
    nome: 'Intelbras W4-300F 1.33.19',
    deviceId: { Manufacturer: 'Intelbras', OUI: '0C8063', ProductClass: 'W4-300F', SerialNumber: serial },
    acs,
    params: {
      'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:1)'),
      'InternetGatewayDevice.DeviceInfo.Manufacturer': S('Intelbras'),
      'InternetGatewayDevice.DeviceInfo.ManufacturerOUI': S('0C8063'),
      'InternetGatewayDevice.DeviceInfo.ModelName': S('W4-300F'),
      'InternetGatewayDevice.DeviceInfo.ProductClass': S('W4-300F'),
      'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial),
      'InternetGatewayDevice.DeviceInfo.HardwareVersion': S('1.0'),
      'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('1.33.19'),
      'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''),
      ...managementServer('InternetGatewayDevice'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.Enable': B(false, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ConnectionType': S('IP_Routed'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.AddressingType': S('DHCP'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress': S('0.0.0.0'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Enable': B(true, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Name': S('pppoe'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ConnectionStatus': S('Connected'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username': S(pppoe, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Password': SENHA(),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ExternalIPAddress': S('100.64.23.45'),
      ...wlan98(1, { ssid: 'CARLOS_2G', canal: 6, auto: true, possiveis: '1-13', padrao: 'b,g,n', associados: [['5C:CF:7F:10:20:31', '10.0.0.101']] }),
      ...hosts98([['Celular-Carlos', '5c:cf:7f:10:20:31', '10.0.0.101', '802.11'], ['Notebook-Escritorio', '3C:52:82:AA:10:02', '10.0.0.102', 'Ethernet']]),
      // Configuração (1.13.0): linha Wi-Force pelo manual oficial (X_ITBS_*), rede local, rádio só 2,4 GHz
      ...itbs98({ porta: 80 }),
      ...radioItbs98(1, { largura: '20/40MHz', padrao: 'b,g,n' }),
      ...lan98('10.0.0.1', '10.0.0.100', '10.0.0.200'),
      ...hora98(),
    },
    regras: regrasW4300f,
  };
}
const regrasW4300f = {
  getParameterNames(caminho) {
    if (caminho === '') return 9003;
    return 0;
  },
  setParameterValue(nome, valor, tipo, cpe, lista) {
    if (regraDhcp98(nome, valor, tipo, cpe, lista) || regraSenhaTela(nome, valor)) return 9007;
    if (regraRadio(nome, valor, { 1: { Bandwidth: ['20MHz', '20/40MHz'], Standard: ['b,g,n'], X_ITBS_PasswordCrypto: ['OPEN', 'WPA', 'WPA2', 'WPA/WPA2'] } })) return 9007;
    // Senha do Wi-Fi: 8+ caracteres com letra e número (regra do firmware; fraca é recusada)
    if (/KeyPassphrase$/.test(nome) && !(valor.length >= 8 && /[a-z]/i.test(valor) && /\d/.test(valor))) return 9007;
    if (/\.Channel$/.test(nome) && !(Number(valor) >= 1 && Number(valor) <= 13)) return 9007;
    return 0;
  },
};

/** Huawei (TR-098, 2,4 + 5 GHz com o mesmo nome e rede de visitante): modelo que JÁ funciona. */
function huawei({ serial = '48575443A1B2C3D4', pppoe = 'starnet.joao', acs } = {}) {
  return {
    nome: 'Huawei EG8145V5 (TR-098)',
    deviceId: { Manufacturer: 'Huawei Technologies Co., Ltd', OUI: '00E0FC', ProductClass: 'EG8145V5', SerialNumber: serial },
    acs,
    params: {
      'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:2)'),
      'InternetGatewayDevice.DeviceInfo.Manufacturer': S('Huawei Technologies Co., Ltd'),
      'InternetGatewayDevice.DeviceInfo.ManufacturerOUI': S('00E0FC'),
      'InternetGatewayDevice.DeviceInfo.ProductClass': S('EG8145V5'),
      'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial),
      'InternetGatewayDevice.DeviceInfo.HardwareVersion': S('15AD.A'),
      'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('V5R020C10S115'),
      'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''),
      ...managementServer('InternetGatewayDevice'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Enable': B(true, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ConnectionStatus': S('Connected'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username': S(pppoe, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password': SENHA(),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress': S('177.10.20.30'),
      ...wlan98(1, { ssid: 'CASA_JOAO', canal: 6, auto: true, possiveis: '1-13', padrao: 'b,g,n', associados: [['AA:AA:AA:00:00:01', '192.168.100.10']] }),
      ...wlan98(2, { ssid: 'VISITA_JOAO', canal: 6, auto: true, possiveis: '1-13', padrao: 'b,g,n', ativo: false }),
      ...wlan98(5, { ssid: 'CASA_JOAO', canal: 44, auto: false, possiveis: '36,40,44,48,149,153,157,161', padrao: 'a,n,ac', associados: [['AA:AA:AA:00:00:02', '192.168.100.11']] }),
      ...hosts98([['Celular-Joao', 'aa:aa:aa:00:00:01', '192.168.100.10', '802.11'], ['TV-Sala', 'aa:aa:aa:00:00:02', '192.168.100.11', '802.11'], ['PC-Quarto', 'BB:BB:BB:00:00:03', '192.168.100.20', 'Ethernet']]),
      // Configuração (1.11.0, hipótese a confirmar no real): contas da tela em X_HW_WebUserInfo (1 = conta do
      // provedor, 2 = conta de usuário) e acesso remoto pela lista de serviços X_HW_Security.AclServices
      'InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.1.UserName': S('telecomadmin', true), 'InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.1.Password': SENHA(),
      'InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.1.UserLevel': U(0),
      'InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.2.UserName': S('root', true), 'InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.2.Password': SENHA(),
      'InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.2.UserLevel': U(1),
      'InternetGatewayDevice.X_HW_Security.AclServices.HTTPLanEnable': B(true, true), 'InternetGatewayDevice.X_HW_Security.AclServices.HTTPWanEnable': B(false, true),
      ...lan98('192.168.100.1', '192.168.100.2', '192.168.100.254'),
      ...hora98(),
    },
    regras: { setParameterValue: (nome, valor, tipo, cpe, lista) => regraSenhaTela(nome, valor) || regraDhcp98(nome, valor, tipo, cpe, lista) },
  };
}

/** Roteador TR-181 (Device.): modelo que JÁ funciona. */
function tr181({ serial = 'TR181EX000042', pppoe = 'exemplo.ana', acs } = {}) {
  const S2 = 'Device.WiFi';
  return {
    nome: 'Genérico TR-181 (Device.)',
    deviceId: { Manufacturer: 'Exemplo Networks', OUI: '001122', ProductClass: 'EX-AX3000', SerialNumber: serial },
    acs,
    params: {
      'Device.RootDataModelVersion': S('2.11'),
      'Device.DeviceInfo.Manufacturer': S('Exemplo Networks'),
      'Device.DeviceInfo.ProductClass': S('EX-AX3000'),
      'Device.DeviceInfo.SerialNumber': S(serial),
      'Device.DeviceInfo.HardwareVersion': S('A1'),
      'Device.DeviceInfo.SoftwareVersion': S('3.2.1'),
      'Device.DeviceInfo.ProvisioningCode': S(''),
      ...managementServer('Device'),
      'Device.PPP.Interface.1.Enable': B(true, true),
      'Device.PPP.Interface.1.Username': S(pppoe, true),
      'Device.PPP.Interface.1.Password': SENHA(),
      'Device.PPP.Interface.1.IPCP.LocalIPAddress': S('100.64.50.60'),
      // Configuração (1.11.0): TR-181 padrão (Users, UserInterface.RemoteAccess); rede local no IP.Interface.1
      'Device.IP.Interface.1.IPv4Address.1.IPAddress': S('192.168.0.1', true), 'Device.IP.Interface.1.IPv4Address.1.SubnetMask': S('255.255.255.0', true),
      ...hora181(), 'Device.DHCPv4.Server.Pool.1.DNSServers': S('192.168.0.1', true), 'Device.DHCPv4.Server.Pool.1.Enable': B(true, true), 'Device.DHCPv4.Server.Pool.1.MinAddress': S('192.168.0.100', true), 'Device.DHCPv4.Server.Pool.1.MaxAddress': S('192.168.0.199', true),
      'Device.Users.User.1.Username': S('admin', true), 'Device.Users.User.1.Password': SENHA(),
      'Device.UserInterface.RemoteAccess.Enable': B(false, true), 'Device.UserInterface.RemoteAccess.Port': U(8443, true),
      [`${S2}.Radio.1.Channel`]: U(1, true), [`${S2}.Radio.1.AutoChannelEnable`]: B(false, true), [`${S2}.Radio.1.PossibleChannels`]: S('1,2,3,4,5,6,7,8,9,10,11'), [`${S2}.Radio.1.OperatingFrequencyBand`]: S('2.4GHz'),
      [`${S2}.Radio.2.Channel`]: U(149, true), [`${S2}.Radio.2.AutoChannelEnable`]: B(true, true), [`${S2}.Radio.2.PossibleChannels`]: S('36,40,44,48,149,153'), [`${S2}.Radio.2.OperatingFrequencyBand`]: S('5GHz'),
      [`${S2}.SSID.1.SSID`]: S('ANA_CASA', true), [`${S2}.SSID.1.LowerLayers`]: S('Device.WiFi.Radio.1.'),
      [`${S2}.SSID.2.SSID`]: S('ANA_CASA', true), [`${S2}.SSID.2.LowerLayers`]: S('Device.WiFi.Radio.2.'),
      [`${S2}.AccessPoint.1.SSIDReference`]: S('Device.WiFi.SSID.1.'), [`${S2}.AccessPoint.1.Security.KeyPassphrase`]: SENHA(),
      [`${S2}.AccessPoint.2.SSIDReference`]: S('Device.WiFi.SSID.2.'), [`${S2}.AccessPoint.2.Security.KeyPassphrase`]: SENHA(),
      [`${S2}.AccessPoint.2.AssociatedDevice.1.MACAddress`]: S('DD:DD:DD:00:00:05'),
      'Device.Hosts.Host.1.PhysAddress': S('dd:dd:dd:00:00:05'), 'Device.Hosts.Host.1.HostName': S('Notebook-Ana'),
      'Device.Hosts.Host.1.IPAddress': S('192.168.0.50'), 'Device.Hosts.Host.1.Active': B(true), 'Device.Hosts.Host.1.Layer1Interface': S('Device.WiFi.SSID.2.'),
    },
  };
}


/**
 * ZTE H199A (TR-098, GPON, fictício): 8 SSIDs (1-4 em 2,4 GHz, 5-8 em 5 GHz, 1 e 5 com o MESMO nome) e
 * 4 conexões WAN: PPPoE INTERNET na VLAN 10, IPoE/DHCP TR069 na VLAN 20, bridge IPTV na VLAN 30 e IP
 * estático sem parâmetro de VLAN. VLAN e serviços nos parâmetros específicos do fabricante (X_ZTE-COM_*).
 * A conexão principal vem do Layer3Forwarding.DefaultConnectionService.
 */
function zteH199a({ serial = 'ZTEGLAB00001', pppoe = 'starnet.maria', acs } = {}) {
  const W = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice';
  const p = {
    'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:2)'),
    'InternetGatewayDevice.DeviceInfo.Manufacturer': S('ZTE'), 'InternetGatewayDevice.DeviceInfo.ManufacturerOUI': S('ABCDEF'),
    'InternetGatewayDevice.DeviceInfo.ModelName': S('H199A'), 'InternetGatewayDevice.DeviceInfo.ProductClass': S('H199A'),
    'InternetGatewayDevice.DeviceInfo.Description': S('ONT GPON dual band (laboratorio)'), 'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial),
    'InternetGatewayDevice.DeviceInfo.HardwareVersion': S('V1.0'), 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('V9.0.10P1N12'),
    'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''), 'InternetGatewayDevice.DeviceInfo.UpTime': U(7200),
    'InternetGatewayDevice.Time.CurrentLocalTime': p0('2026-12-05T02:00:00-03:00', 'xsd:dateTime'), 'InternetGatewayDevice.Time.LocalTimeZoneName': S('BRT+3'), ...hora98(),
    ...managementServer('InternetGatewayDevice'),
    'InternetGatewayDevice.Layer3Forwarding.DefaultConnectionService': S(`${W}.1.WANPPPConnection.1.`),
    'InternetGatewayDevice.WANDevice.1.WANCommonInterfaceConfig.WANAccessType': S('GPON'),
    'InternetGatewayDevice.WANDevice.1.WANCommonInterfaceConfig.PhysicalLinkStatus': S('Up'),
    [`${W}.1.X_ZTE-COM_WANGponLinkConfig.VLANIDMark`]: U(10, true), [`${W}.1.X_ZTE-COM_WANGponLinkConfig.802-1pMark`]: U(0, true),
    [`${W}.1.WANPPPConnection.1.Enable`]: B(true, true), [`${W}.1.WANPPPConnection.1.Name`]: S('1_INTERNET_R_VID_10'),
    [`${W}.1.WANPPPConnection.1.ConnectionType`]: S('IP_Routed', true), [`${W}.1.WANPPPConnection.1.ConnectionStatus`]: S('Connected'),
    [`${W}.1.WANPPPConnection.1.Username`]: S(pppoe, true), [`${W}.1.WANPPPConnection.1.Password`]: SENHA(),
    [`${W}.1.WANPPPConnection.1.ExternalIPAddress`]: S('177.20.30.40'), [`${W}.1.WANPPPConnection.1.RemoteIPAddress`]: S('177.20.0.1'),
    [`${W}.1.WANPPPConnection.1.DNSServers`]: S('8.8.8.8,1.1.1.1'), [`${W}.1.WANPPPConnection.1.MACAddress`]: S('AA:BB:CC:10:00:01'),
    [`${W}.1.WANPPPConnection.1.MaxMRUSize`]: U(1492, true), [`${W}.1.WANPPPConnection.1.Uptime`]: U(7000),
    [`${W}.1.WANPPPConnection.1.X_ZTE-COM_ServiceList`]: S('INTERNET', true), [`${W}.1.WANPPPConnection.1.X_ZTE-COM_IPv6Address`]: S('2804:db8:aa::10'),
    [`${W}.1.WANPPPConnection.1.Stats.EthernetBytesSent`]: U(123456789), [`${W}.1.WANPPPConnection.1.Stats.EthernetBytesReceived`]: U(987654321),
    [`${W}.2.X_ZTE-COM_WANGponLinkConfig.VLANIDMark`]: U(20, true), [`${W}.2.X_ZTE-COM_WANGponLinkConfig.802-1pMark`]: U(5, true),
    [`${W}.2.WANIPConnection.1.Enable`]: B(true, true), [`${W}.2.WANIPConnection.1.Name`]: S('2_TR069_R_VID_20'),
    [`${W}.2.WANIPConnection.1.ConnectionType`]: S('IP_Routed', true), [`${W}.2.WANIPConnection.1.AddressingType`]: S('DHCP', true),
    [`${W}.2.WANIPConnection.1.ConnectionStatus`]: S('Connected'), [`${W}.2.WANIPConnection.1.ExternalIPAddress`]: S('127.0.0.1'),
    [`${W}.2.WANIPConnection.1.SubnetMask`]: S('255.0.0.0'), [`${W}.2.WANIPConnection.1.DefaultGateway`]: S('10.20.0.1'),
    [`${W}.2.WANIPConnection.1.MACAddress`]: S('AA:BB:CC:10:00:02'), [`${W}.2.WANIPConnection.1.X_ZTE-COM_ServiceList`]: S('TR069', true),
    [`${W}.3.X_ZTE-COM_WANGponLinkConfig.VLANIDMark`]: U(30, true),
    [`${W}.3.WANIPConnection.1.Enable`]: B(true, true), [`${W}.3.WANIPConnection.1.Name`]: S('3_IPTV_B_VID_30'),
    [`${W}.3.WANIPConnection.1.ConnectionType`]: S('IP_Bridged', true), [`${W}.3.WANIPConnection.1.ConnectionStatus`]: S('Connected'),
    [`${W}.3.WANIPConnection.1.MACAddress`]: S('AA:BB:CC:10:00:03'), [`${W}.3.WANIPConnection.1.X_ZTE-COM_ServiceList`]: S('IPTV', true),
    [`${W}.4.WANIPConnection.1.Enable`]: B(false, true), [`${W}.4.WANIPConnection.1.Name`]: S('4_OUTRO_R'),
    [`${W}.4.WANIPConnection.1.ConnectionType`]: S('IP_Routed', true), [`${W}.4.WANIPConnection.1.AddressingType`]: S('Static', true),
    [`${W}.4.WANIPConnection.1.ConnectionStatus`]: S('Disconnected'), [`${W}.4.WANIPConnection.1.ExternalIPAddress`]: S('203.0.113.10', true),
    [`${W}.4.WANIPConnection.1.SubnetMask`]: S('255.255.255.248', true), [`${W}.4.WANIPConnection.1.DefaultGateway`]: S('203.0.113.9', true),
    [`${W}.4.WANIPConnection.1.MACAddress`]: S('AA:BB:CC:10:00:04'),
    'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPServerEnable': B(true, true),
    'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress': S('192.168.1.2', true), 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress': S('192.168.1.254', true),
    'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.SubnetMask': S('255.255.255.0', true), 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers': S('192.168.1.1', true),
    'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress': S('192.168.1.1', true),
    'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask': S('255.255.255.0', true),
    'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.Enable': B(true, true), 'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.Status': S('Up'),
    'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.MACAddress': S('AA:BB:CC:20:00:01'), 'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.MaxBitRate': S('1000'),
    'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.Stats.BytesSent': U(5555), 'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.Stats.BytesReceived': U(6666),
    ...hosts98([['Celular-Maria', 'aa:bb:cc:30:00:11', '192.168.1.10', '802.11'], ['TV-Sala', 'aa:bb:cc:30:00:12', '192.168.1.11', 'Ethernet']]),
    // Configuração (1.11.0, hipótese a confirmar no real): conta da tela em X_ZTE-COM_WebUserInfo, acesso
    // remoto TR-098 padrão e origem liberada pela regra 1 do X_ZTE-COM_ServiceControl (faixa de/até)
    'InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.AdminName': S('admin', true), 'InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.AdminPassword': SENHA(),
    'InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.UserName': S('user', true), 'InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.UserPassword': SENHA(),
    ...remoto98(8080),
    'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.Enable': B(true, true),
    'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.ServiceList': S('HTTP', true),
    'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.Ingress': S('WAN', true),
    'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MinSrcIp': S('', true),
    'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MaxSrcIp': S('', true),
    'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPLeaseTime': U(86400, true),
    // 1.13.0 (hipótese): rádio da rede principal (SSID 1 e 5) com largura X_ZTE-COM_BandWidth e segurança 11i
    ...radioZte98(1, { largura: 'Auto' }), ...radioZte98(5, { largura: '80MHz' }),
  };
  const redes = [['MARIA_CASA', true], ['MARIA_VISITA', false], ['SSID3', false], ['SSID4', false], ['MARIA_CASA', true], ['SSID6', false], ['SSID7', false], ['SSID8', false]];
  redes.forEach(([ssid, ativo], i) => {
    const n = i + 1, cinco = n > 4;
    Object.assign(p, wlan98(n, { ssid, ativo, canal: cinco ? 44 : 6, auto: false, possiveis: cinco ? '36,40,44,48' : '1-13', padrao: cinco ? 'a,n,ac' : 'b,g,n' }));
    p[`InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}.BSSID`] = S(`AA:BB:CC:40:00:0${n}`);
  });
  return { nome: 'ZTE H199A (8 SSIDs, 4 WANs)', deviceId: { Manufacturer: 'ZTE', OUI: 'ABCDEF', ProductClass: 'H199A', SerialNumber: serial }, acs, params: p,
    regras: { setParameterValue: (nome, valor, tipo, cpe, lista) => regraSenhaTela(nome, valor) || regraDhcp98(nome, valor, tipo, cpe, lista)
      || regraRadio(nome, valor, { 1: { 'X_ZTE-COM_BandWidth': ['20MHz', '40MHz', 'Auto'], IEEE11iAuthenticationMode: ['PSKAuthentication'] }, 5: { 'X_ZTE-COM_BandWidth': ['20MHz', '40MHz', '80MHz', 'Auto'], IEEE11iAuthenticationMode: ['PSKAuthentication'] } }) } };
}
/** Rádio ZTE (hipótese do mapa): X_ZTE-COM_BandWidth, BeaconType + IEEE11iAuthenticationMode, nome visível. */
function radioZte98(n, { largura, padrao, autenticacao = 'PSKAuthentication' }) {
  const b = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}`;
  return {
    [`${b}.X_ZTE-COM_BandWidth`]: S(largura, true), ...(padrao ? { [`${b}.Standard`]: S(padrao, true) } : {}),
    [`${b}.IEEE11iEncryptionModes`]: S('AESEncryption', true), [`${b}.IEEE11iAuthenticationMode`]: S(autenticacao, true),
    [`${b}.SSIDAdvertisementEnabled`]: B(true, true),
  };
}

/**
 * Intelbras Wi-Force W6-1500 (Wi-Fi 6, AX1500, dual band), TR-098, firmware 1.30.20 (fictício nos dados,
 * caminhos do manual oficial da linha Wi-Force): WLANConfiguration.1 = 5 GHz e .2 = 2,4 GHz, PPPoE na
 * WANConnectionDevice.1. Serial, MACs, login, nomes e IPs FICTÍCIOS.
 */
function w6_1500({ serial = 'ITBS6LAB0001', pppoe = 'starnet.bruna', acs, produto = 'W6-1500' } = {}) {
  const W = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1';
  return {
    nome: 'Intelbras W6-1500 1.30.20',
    deviceId: { Manufacturer: 'Intelbras', OUI: '0C8064', ProductClass: produto, SerialNumber: serial },
    acs,
    params: {
      'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:2)'),
      'InternetGatewayDevice.DeviceInfo.Manufacturer': S('Intelbras'), 'InternetGatewayDevice.DeviceInfo.ManufacturerOUI': S('0C8064'),
      'InternetGatewayDevice.DeviceInfo.ModelName': S('W6-1500'), 'InternetGatewayDevice.DeviceInfo.ProductClass': S(produto),
      'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial), 'InternetGatewayDevice.DeviceInfo.HardwareVersion': S('8100'),
      'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('1.30.20'), 'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''),
      'InternetGatewayDevice.DeviceInfo.UpTime': U(3600),
      ...managementServer('InternetGatewayDevice'),
      [`${W}.WANIPConnection.1.Enable`]: B(false, true), [`${W}.WANIPConnection.1.AddressingType`]: S('DHCP'),
      [`${W}.WANPPPConnection.1.Enable`]: B(true, true), [`${W}.WANPPPConnection.1.ConnectionStatus`]: S('Connected'),
      [`${W}.WANPPPConnection.1.Username`]: S(pppoe, true), [`${W}.WANPPPConnection.1.Password`]: SENHA(),
      [`${W}.WANPPPConnection.1.ExternalIPAddress`]: S('100.64.31.7'), [`${W}.WANPPPConnection.1.MACAddress`]: S('0C:80:64:AA:00:01'),
      ...wlan98(1, { ssid: 'BRUNA_5G', canal: 36, auto: true, possiveis: '36-165', padrao: 'a,n,ac,ax' }),
      ...wlan98(2, { ssid: 'BRUNA_2G', canal: 6, auto: true, possiveis: '1-13', padrao: 'b,g,n,ax', associados: [['5C:CF:7F:66:00:01', '192.168.0.120']] }),
      ...radioItbs98(1, { largura: '20/40/80MHz', padrao: 'a,n,ac,ax' }),
      ...radioItbs98(2, { largura: '20/40MHz', padrao: 'b,g,n,ax' }),
      ...itbs98(),
      ...lan98('192.168.0.1', '192.168.0.100', '192.168.0.199'),
      ...hora98(),
      ...hosts98([['celular-bruna', '5C:CF:7F:66:00:01', '192.168.0.120', '802.11']]),
    },
    regras: {
      setParameterValue: (n, valor, tipo, cpe, lista) => regraSenhaTela(n, valor) || regraDhcp98(n, valor, tipo, cpe, lista)
        || regraRadio(n, valor, {
          1: { Bandwidth: ['20MHz', '20/40MHz', '20/40/80MHz'], Standard: ['a,n,ac', 'a,n,ac,ax'], X_ITBS_PasswordCrypto: ['OPEN', 'WPA', 'WPA2', 'WPA/WPA2', 'WPA2/WPA3'] },
          2: { Bandwidth: ['20MHz', '20/40MHz'], Standard: ['b,g,n', 'b,g,n,ax'], X_ITBS_PasswordCrypto: ['OPEN', 'WPA', 'WPA2', 'WPA/WPA2', 'WPA2/WPA3'] },
        }),
    },
  };
}

/**
 * ZTE F6600P (ONT XGS-PON/GPON Wi-Fi 6 AX3000, TR-098, fictício). Conta da tela em User.1, acesso remoto
 * pela regra 1 do X_ZTE-COM_ServiceControl (IPStart/IPEnd), VLAN da internet em X_ZTE-COM_VLANID: hipóteses
 * do mapa (nomes relatados para outras ONTs ZTE). SSID 1 = 2,4 GHz e 5 = 5 GHz.
 */
function zteF6600p({ serial = 'ZTEXLAB00066', pppoe = 'starnet.diego', acs } = {}) {
  const W = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1';
  const F = 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1';
  const p = {
    'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:2)'),
    'InternetGatewayDevice.DeviceInfo.Manufacturer': S('ZTE'), 'InternetGatewayDevice.DeviceInfo.ManufacturerOUI': S('ABCDEE'),
    'InternetGatewayDevice.DeviceInfo.ModelName': S('F6600P'), 'InternetGatewayDevice.DeviceInfo.ProductClass': S('F6600P'),
    'InternetGatewayDevice.DeviceInfo.Description': S('ONT XGS-PON Wi-Fi 6 (laboratorio)'), 'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial),
    'InternetGatewayDevice.DeviceInfo.HardwareVersion': S('V2.0'), 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('V9.0.11P2N3'),
    'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''), 'InternetGatewayDevice.DeviceInfo.UpTime': U(5400),
    ...managementServer('InternetGatewayDevice'), ...hora98(),
    'InternetGatewayDevice.WANDevice.1.WANCommonInterfaceConfig.WANAccessType': S('XGSPON'),
    [`${W}.Enable`]: B(true, true), [`${W}.Name`]: S('1_INTERNET_R_VID_100'), [`${W}.ConnectionStatus`]: S('Connected'),
    [`${W}.Username`]: S(pppoe, true), [`${W}.Password`]: SENHA(), [`${W}.ExternalIPAddress`]: S('100.64.70.8'),
    [`${W}.MACAddress`]: S('AA:BB:CE:10:00:01'), [`${W}.X_ZTE-COM_VLANEnable`]: B(true, true), [`${W}.X_ZTE-COM_VLANID`]: U(100, true),
    [`${W}.X_ZTE-COM_ServiceList`]: S('INTERNET', true),
    'InternetGatewayDevice.User.1.Username': S('admin', true), 'InternetGatewayDevice.User.1.Password': SENHA(),
    [`${F}.Enable`]: B(false, true), [`${F}.ServiceType`]: S('HTTP', true), [`${F}.Ingress`]: S('WAN', true),
    [`${F}.IPStart`]: S('0.0.0.0', true), [`${F}.IPEnd`]: S('0.0.0.0', true),
    ...lan98('192.168.1.1', '192.168.1.2', '192.168.1.200'),
    ...hosts98([['TV-Quarto', 'aa:bb:ce:30:00:11', '192.168.1.20', '802.11']]),
    ...radioZte98(1, { largura: 'Auto', padrao: 'b,g,n,ax', autenticacao: 'PSKandSAEAuthentication' }),
    ...radioZte98(5, { largura: '160MHz', padrao: 'a,n,ac,ax', autenticacao: 'PSKandSAEAuthentication' }),
  };
  const redes = [['DIEGO_CASA', true], ['DIEGO_VISITA', false], ['DIEGO_CASA', true], ['SSID6', false]];
  [1, 2, 5, 6].forEach((n, i) => {
    const cinco = n > 4;
    Object.assign(p, wlan98(n, { ssid: redes[i][0], ativo: redes[i][1], canal: cinco ? 36 : 1, auto: true, possiveis: cinco ? '36,40,44,48,149,153,157,161' : '1-13', padrao: cinco ? 'a,n,ac,ax' : 'b,g,n,ax' }));
  });
  // wlan98 grava o Standard; o rádio (hipótese) usa o mesmo parâmetro com os valores ax
  p['InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard'] = S('b,g,n,ax', true);
  p['InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Standard'] = S('a,n,ac,ax', true);
  const aut = ['PSKAuthentication', 'PSKandSAEAuthentication', 'SAEAuthentication'];
  return { nome: 'ZTE F6600P (XGS-PON, Wi-Fi 6)', deviceId: { Manufacturer: 'ZTE', OUI: 'ABCDEE', ProductClass: 'F6600P', SerialNumber: serial }, acs, params: p,
    regras: { setParameterValue: (nome, valor, tipo, cpe, lista) => regraSenhaTela(nome, valor) || regraDhcp98(nome, valor, tipo, cpe, lista)
      || regraRadio(nome, valor, {
        1: { 'X_ZTE-COM_BandWidth': ['20MHz', '40MHz', 'Auto'], Standard: ['b,g,n', 'b,g,n,ax'], IEEE11iAuthenticationMode: aut },
        5: { 'X_ZTE-COM_BandWidth': ['20MHz', '40MHz', '80MHz', '160MHz', 'Auto'], Standard: ['a,n,ac', 'a,n,ac,ax'], IEEE11iAuthenticationMode: aut },
      }) } };
}

/** TR-181 completo (fictício): IP -> PPP -> VLAN 100 -> Link -> Ethernet (Upstream), IPv6, rota padrão, LAN em bridge. */
function tr181Completo({ serial = 'TR181LAB0099', pppoe = 'exemplo.bia', acs } = {}) {
  return {
    nome: 'TR-181 completo (PPPoE VLAN 100, IPv6)',
    deviceId: { Manufacturer: 'Exemplo Networks', OUI: '001122', ProductClass: 'EX-BE9000', SerialNumber: serial },
    acs,
    params: {
      'Device.RootDataModelVersion': S('2.15'),
      'Device.DeviceInfo.Manufacturer': S('Exemplo Networks'), 'Device.DeviceInfo.ProductClass': S('EX-BE9000'), 'Device.DeviceInfo.ModelName': S('BE9000'),
      'Device.DeviceInfo.SerialNumber': S(serial), 'Device.DeviceInfo.HardwareVersion': S('B2'), 'Device.DeviceInfo.SoftwareVersion': S('5.0.4'),
      'Device.DeviceInfo.ProvisioningCode': S(''), 'Device.DeviceInfo.UpTime': U(86400),
      ...managementServer('Device'),
      'Device.Ethernet.Interface.1.Upstream': B(true), 'Device.Ethernet.Interface.1.Status': S('Up'), 'Device.Ethernet.Interface.1.MACAddress': S('11:22:33:44:00:01'),
      'Device.Ethernet.Interface.1.CurrentBitRate': U(1000), 'Device.Ethernet.Interface.1.Stats.BytesSent': U(111), 'Device.Ethernet.Interface.1.Stats.BytesReceived': U(222),
      'Device.Ethernet.Interface.2.Upstream': B(false), 'Device.Ethernet.Interface.2.Status': S('Up'), 'Device.Ethernet.Interface.2.MACAddress': S('11:22:33:44:00:02'), 'Device.Ethernet.Interface.2.Name': S('LAN1'),
      'Device.Ethernet.Link.1.LowerLayers': S('Device.Ethernet.Interface.1'), 'Device.Ethernet.Link.1.MACAddress': S('11:22:33:44:00:11'),
      'Device.Ethernet.Link.2.LowerLayers': S('Device.Bridging.Bridge.1.Port.1'), 'Device.Ethernet.Link.2.MACAddress': S('11:22:33:44:00:12'),
      'Device.Ethernet.VLANTermination.1.Enable': B(true, true), 'Device.Ethernet.VLANTermination.1.LowerLayers': S('Device.Ethernet.Link.1'), 'Device.Ethernet.VLANTermination.1.VLANID': U(100, true),
      'Device.Bridging.Bridge.1.Port.1.ManagementPort': B(true), 'Device.Bridging.Bridge.1.Port.1.LowerLayers': S('Device.Bridging.Bridge.1.Port.2'),
      'Device.Bridging.Bridge.1.Port.2.LowerLayers': S('Device.Ethernet.Interface.2'),
      'Device.PPP.Interface.1.Enable': B(true, true), 'Device.PPP.Interface.1.LowerLayers': S('Device.Ethernet.VLANTermination.1'), 'Device.PPP.Interface.1.ConnectionStatus': S('Connected'),
      'Device.PPP.Interface.1.Username': S(pppoe, true), 'Device.PPP.Interface.1.Password': SENHA(), 'Device.PPP.Interface.1.CurrentMRUSize': U(1492),
      'Device.PPP.Interface.1.PPPoE.SessionID': U(77), 'Device.PPP.Interface.1.IPCP.LocalIPAddress': S('127.0.0.1'), 'Device.PPP.Interface.1.IPCP.RemoteIPAddress': S('100.64.0.1'),
      'Device.IP.Interface.1.Enable': B(true, true), 'Device.IP.Interface.1.Status': S('Up'), 'Device.IP.Interface.1.Name': S('wan'), 'Device.IP.Interface.1.LowerLayers': S('Device.PPP.Interface.1'),
      'Device.IP.Interface.1.MaxMTUSize': U(1492), 'Device.IP.Interface.1.IPv4Address.1.IPAddress': S('127.0.0.1'), 'Device.IP.Interface.1.IPv4Address.1.AddressingType': S('IPCP'),
      'Device.IP.Interface.1.IPv6Address.1.IPAddress': S('2001:db8:99::20'), 'Device.IP.Interface.1.IPv6Prefix.1.Prefix': S('2001:db8:9900::/56'),
      'Device.IP.Interface.2.Enable': B(true, true), 'Device.IP.Interface.2.Name': S('lan'), 'Device.IP.Interface.2.LowerLayers': S('Device.Ethernet.Link.2'),
      'Device.IP.Interface.2.IPv4Address.1.IPAddress': S('192.168.10.1', true), 'Device.IP.Interface.2.IPv4Address.1.SubnetMask': S('255.255.255.0', true),
      // Configuração (1.11.0): TR-181 padrão; rede local no IP.Interface.2 (o 1 é a WAN)
      'Device.Users.User.1.Username': S('admin', true), 'Device.Users.User.1.Password': SENHA(),
      'Device.UserInterface.RemoteAccess.Enable': B(false, true), 'Device.UserInterface.RemoteAccess.Port': U(8443, true),
      'Device.DHCPv4.Server.Pool.1.Enable': B(true, true), 'Device.DHCPv4.Server.Pool.1.Interface': S('Device.IP.Interface.2'), ...hora181(), 'Device.DHCPv4.Server.Pool.1.DNSServers': S('192.168.10.1', true),
      'Device.DHCPv4.Server.Pool.1.MinAddress': S('192.168.10.10', true), 'Device.DHCPv4.Server.Pool.1.MaxAddress': S('192.168.10.200', true),
      'Device.Routing.Router.1.IPv4Forwarding.1.Enable': B(true), 'Device.Routing.Router.1.IPv4Forwarding.1.DestIPAddress': S(''), 'Device.Routing.Router.1.IPv4Forwarding.1.DestSubnetMask': S(''),
      'Device.Routing.Router.1.IPv4Forwarding.1.GatewayIPAddress': S('100.64.0.1'), 'Device.Routing.Router.1.IPv4Forwarding.1.Interface': S('Device.IP.Interface.1'),
      'Device.DNS.Client.Server.1.DNSServer': S('9.9.9.9'), 'Device.DNS.Client.Server.1.Interface': S('Device.IP.Interface.1'),
      'Device.Hosts.HostNumberOfEntries': U(3),
      'Device.WiFi.Radio.1.OperatingFrequencyBand': S('2.4GHz'), 'Device.WiFi.Radio.1.Channel': U(1, true), 'Device.WiFi.Radio.1.AutoChannelEnable': B(true, true), 'Device.WiFi.Radio.1.PossibleChannels': S('1-11'),
      'Device.WiFi.Radio.2.OperatingFrequencyBand': S('5GHz'), 'Device.WiFi.Radio.2.Channel': U(149, true), 'Device.WiFi.Radio.2.AutoChannelEnable': B(true, true), 'Device.WiFi.Radio.2.PossibleChannels': S('36,40,149'),
      'Device.WiFi.SSID.1.SSID': S('BIA_CASA', true), 'Device.WiFi.SSID.1.Enable': B(true, true), 'Device.WiFi.SSID.1.LowerLayers': S('Device.WiFi.Radio.1.'), 'Device.WiFi.SSID.1.BSSID': S('11:22:33:44:00:31'),
      'Device.WiFi.SSID.2.SSID': S('BIA_CASA', true), 'Device.WiFi.SSID.2.Enable': B(true, true), 'Device.WiFi.SSID.2.LowerLayers': S('Device.WiFi.Radio.2.'), 'Device.WiFi.SSID.2.BSSID': S('11:22:33:44:00:32'),
      'Device.WiFi.AccessPoint.1.SSIDReference': S('Device.WiFi.SSID.1.'), 'Device.WiFi.AccessPoint.1.Security.KeyPassphrase': SENHA(),
      'Device.WiFi.AccessPoint.2.SSIDReference': S('Device.WiFi.SSID.2.'), 'Device.WiFi.AccessPoint.2.Security.KeyPassphrase': SENHA(),
    },
  };
}

/**
 * TP-Link EC220-G5 (TR-098, fictício): marca "não testada" no mapa. Serve para conferir que o painel
 * BLOQUEIA a alteração (e que um lote que passa por ele para ali).
 */
function tplinkEc220({ serial = 'TPLAB0EC220', pppoe = 'starnet.pedro', acs } = {}) {
  return {
    nome: 'TP-Link EC220-G5 (não testada)',
    deviceId: { Manufacturer: 'TP-Link', OUI: '50C7BF', ProductClass: 'EC220-G5', SerialNumber: serial },
    acs,
    params: {
      'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:1)'),
      'InternetGatewayDevice.DeviceInfo.Manufacturer': S('TP-Link'), 'InternetGatewayDevice.DeviceInfo.ProductClass': S('EC220-G5'),
      'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial), 'InternetGatewayDevice.DeviceInfo.HardwareVersion': S('5.0'),
      'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('1.0.4'), 'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''),
      ...managementServer('InternetGatewayDevice'),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Enable': B(true, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username': S(pppoe, true),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password': SENHA(),
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ExternalIPAddress': S('100.64.9.9'),
      ...wlan98(1, { ssid: 'PEDRO_2G', canal: 1, auto: true, possiveis: '1-13', padrao: 'b,g,n' }),
      ...remoto98(80),
      ...lan98('192.168.0.1', '192.168.0.100', '192.168.0.199'),
      ...hora98(),
    },
  };
}

/**
 * TP-Link Archer C20 v5 (TR-098). Identificação igual à do aparelho real da ficha do provedor
 * (fabricante, ProductClass "IGD", modelo, descrição, hardware, firmware, OUI); serial, MACs, login,
 * nomes e IPs são FICTÍCIOS. PPPoE com IP de internet em CGNAT (100.64.x).
 * Usuário/senha da tela (X_TP_UserCfg) e origem do acesso remoto (X_TP_StartIP/EndIP) seguem o mapa de
 * marcas: hipóteses de nome até o teste no roteador real.
 */
function archerC20({ serial = 'CC32E5LAB0001', pppoe = 'starnet.lucas', acs, modelo = 'Archer C20', hardware = 'Archer C20 v5 00000005', nome = 'TP-Link Archer C20 v5', mac = 'CC:32:E5:0A:0B:01' } = {}) {
  const W = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1';
  return {
    nome,
    deviceId: { Manufacturer: 'TP-Link', OUI: 'CC32E5', ProductClass: 'IGD', SerialNumber: serial },
    acs,
    params: {
      'InternetGatewayDevice.DeviceSummary': S('InternetGatewayDevice:1.4[](Baseline:1, EthernetLAN:1, WiFiLAN:1)'),
      'InternetGatewayDevice.DeviceInfo.Manufacturer': S('TP-Link'), 'InternetGatewayDevice.DeviceInfo.ManufacturerOUI': S('CC32E5'),
      'InternetGatewayDevice.DeviceInfo.ModelName': S(modelo), 'InternetGatewayDevice.DeviceInfo.Description': S('AC750 Wireless Dual Band Router'),
      'InternetGatewayDevice.DeviceInfo.ProductClass': S('IGD'), 'InternetGatewayDevice.DeviceInfo.SerialNumber': S(serial),
      'InternetGatewayDevice.DeviceInfo.HardwareVersion': S(hardware), 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': S('3.16.0 0.9.1 v6038.0 Build 190617 Rel.36175n'),
      'InternetGatewayDevice.DeviceInfo.ProvisioningCode': S(''), 'InternetGatewayDevice.DeviceInfo.UpTime': U(7560),
      ...managementServer('InternetGatewayDevice'),
      [`${W}.Enable`]: B(true, true), [`${W}.Username`]: S(pppoe, true), [`${W}.Password`]: SENHA(),
      [`${W}.ConnectionStatus`]: S('Connected'), [`${W}.ExternalIPAddress`]: S('100.64.1.245'), [`${W}.MACAddress`]: S(mac),
      ...wlan98(1, { ssid: 'LUCAS_2G', canal: 6, auto: true, possiveis: '1-13', padrao: 'b,g,n', associados: [['5C:CF:7F:44:55:01', '192.168.0.101']] }),
      ...wlan98(2, { ssid: 'LUCAS_5G', canal: 36, auto: true, possiveis: '36,40,44,48,149,153,157,161', padrao: 'a,n,ac' }),
      'InternetGatewayDevice.X_TP_UserCfg.AdminName': S('admin', true), 'InternetGatewayDevice.X_TP_UserCfg.AdminPwd': SENHA(),
      ...remoto98(80),
      'InternetGatewayDevice.UserInterface.RemoteAccess.X_TP_StartIP': S('0.0.0.0', true), 'InternetGatewayDevice.UserInterface.RemoteAccess.X_TP_EndIP': S('0.0.0.0', true),
      ...lan98('192.168.0.1', '192.168.0.100', '192.168.0.199'),
      ...hora98(),
      ...hosts98([['celular-lucas', '5C:CF:7F:44:55:01', '192.168.0.101', '802.11']]),
      // 1.13.0 (hipótese do mapa): UPnP e rádios com X_TP_Bandwidth e segurança 11i
      'InternetGatewayDevice.X_TP_UPnP.Enable': B(true, true),
      ...radioTp98(1, '40M'), ...radioTp98(2, '80M'),
    },
    regras: { setParameterValue: (n, valor, tipo, cpe, lista) => regraSenhaTela(n, valor) || regraDhcp98(n, valor, tipo, cpe, lista)
      || regraRadio(n, valor, { 1: { IEEE11iAuthenticationMode: ['PSKAuthentication'] }, 2: { IEEE11iAuthenticationMode: ['PSKAuthentication'] } })
      || (/X_TP_Bandwidth$/.test(n) && !['20M', '40M', '80M', 'Auto'].includes(String(valor)) ? 9007 : 0) },
  };
}
function radioTp98(n, largura) {
  const b = `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}`;
  return { [`${b}.X_TP_Bandwidth`]: S(largura, true), [`${b}.IEEE11iEncryptionModes`]: S('AESEncryption', true), [`${b}.IEEE11iAuthenticationMode`]: S('PSKAuthentication', true), [`${b}.SSIDAdvertisementEnabled`]: B(true, true) };
}
/** Isca: outro TP-Link que também se apresenta como "IGD" (Archer C50 v4, fictício). Precisa ficar FORA do mapa. */
const archerC50Isca = ({ acs } = {}) => archerC20({ acs, serial: 'CC32E5LAB0050', pppoe: 'starnet.rita', modelo: 'Archer C50', hardware: 'Archer C50 v4 00000004', nome: 'TP-Link Archer C50 "IGD" (isca, fora do mapa)', mac: 'CC:32:E5:0A:0B:50' });

module.exports = { w4300f, w6_1500, huawei, tr181, zteH199a, zteF6600p, tr181Completo, tplinkEc220, archerC20, archerC50Isca, regrasW4300f };
