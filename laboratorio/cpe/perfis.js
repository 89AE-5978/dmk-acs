'use strict';
/**
 * Perfis dos roteadores simulados do laboratório. TODOS OS DADOS SÃO FICTÍCIOS
 * (logins, nomes, MACs, seriais e IPs inventados; IPs de documentação/CGNAT).
 *
 * p(caminho, valor, tipo, gravável, oculto)  ->  { v, t, w, oculto }
 */
const p = (v, t = 'xsd:string', w = false, oculto = false) => ({ v, t, w, oculto });
const S = (v, w = false) => p(v, 'xsd:string', w);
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
    },
    regras: regrasW4300f,
  };
}
const regrasW4300f = {
  getParameterNames(caminho) {
    if (caminho === '') return 9003;
    return 0;
  },
  setParameterValue(nome, valor) {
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
    },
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
      'Device.IP.Interface.1.IPv4Address.1.IPAddress': S('192.168.0.1'),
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

module.exports = { w4300f, huawei, tr181, regrasW4300f };
