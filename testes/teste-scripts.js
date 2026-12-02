'use strict';
/**
 * Roda os parâmetros virtuais do DMK (scripts que vão para dentro do GenieACS) contra roteadores
 * simulados TR-098 e TR-181, com um declare() que imita o do GenieACS (curinga "*", leitura e
 * gravação). Confere IP de internet, canais 2,4/5 GHz (ler e gravar) e a lista de aparelhos.
 */
const assert = require('assert');
const { VIRTUAIS } = require('../servidor/lib/scripts-genieacs');

function roteador(params) {
  const gravados = {};
  // Caminho da outra árvore (Device.* num TR-098 ou o contrário) faz o GenieACS perguntar a raiz
  // (GetParameterNames vazio), que o Intelbras W4-300F recusa com 9003: o teste anota e reprova.
  // O SoftwareVersion de cada modelo vem no Inform: o GenieACS já sabe que ele existe.
  const raizes = new Set(Object.keys(params).map((k) => k.split('.')[0]));
  const outraArvore = [];
  const casa = (padrao, caminho) => {
    const a = padrao.split('.'), b = caminho.split('.');
    return a.length === b.length && a.every((x, i) => x === '*' || x === b[i]);
  };
  function declare(padrao, _atrib, valores) {
    if (!raizes.has(padrao.split('.')[0])) {
      // Exceção: o teste da raiz pelo SoftwareVersion do TR-098 ({path: 1}). Num TR-181 o GenieACS
      // pergunta a raiz uma vez (ele já faz isso no 1º contato de todo TR-181) e guarda a resposta.
      if (padrao !== 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') outraArvore.push(padrao);
    }
    const achados = Object.keys(params).filter((k) => casa(padrao, k));
    if (valores && 'value' in valores) for (const k of achados) { params[k] = valores.value; gravados[k] = valores.value; }
    const lista = achados.map((k) => ({ path: k, value: [params[k], typeof params[k] === 'number' ? 'xsd:unsignedInt' : 'xsd:string'] }));
    lista.size = lista.length;
    return lista;
  }
  const rodar = (nome, novo) => {
    const DateFalso = { now: () => 1 };
    const args = novo === undefined ? [{ value: 1 }] : [{ value: 1 }, { value: [novo, 'xsd:string'] }];
    return new Function('declare', 'args', 'Date', VIRTUAIS[nome])(declare, args, DateFalso).value[0];
  };
  return { rodar, gravados, params, outraArvore };
}

// ---------------------------------------------------------------- TR-098 (ex.: Huawei, ZTE, TP-Link)
const W = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration';
const r98 = roteador({
  'InternetGatewayDevice.DeviceInfo.SoftwareVersion': 'V5R020',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress': '0.0.0.0',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ExternalIPAddress': '177.10.20.30',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.MACAddress': 'aa-bb-cc-00-00-10',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.MACAddress': 'aabbcc000011',
  [`${W}.1.Channel`]: 6, [`${W}.1.AutoChannelEnable`]: true, [`${W}.1.PossibleChannels`]: '1-13', [`${W}.1.Standard`]: 'b,g,n',
  [`${W}.2.Channel`]: 6, [`${W}.2.AutoChannelEnable`]: true, [`${W}.2.PossibleChannels`]: '1-13', [`${W}.2.Standard`]: 'b,g,n',   // rede de visitante, mesmo rádio
  [`${W}.5.Channel`]: 44, [`${W}.5.AutoChannelEnable`]: false, [`${W}.5.PossibleChannels`]: '36,40,44,48,149,153', [`${W}.5.Standard`]: 'a,n,ac',
  [`${W}.1.AssociatedDevice.1.AssociatedDeviceMACAddress`]: 'AA:AA:AA:00:00:01', [`${W}.1.AssociatedDevice.1.AssociatedDeviceIPAddress`]: '192.168.1.10',
  [`${W}.5.AssociatedDevice.1.AssociatedDeviceMACAddress`]: 'AA:AA:AA:00:00:02', [`${W}.5.AssociatedDevice.1.AssociatedDeviceIPAddress`]: '192.168.1.11',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress': 'aa:aa:aa:00:00:01', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.HostName': 'Celular-Ana',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.IPAddress': '192.168.1.10', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.Active': true, 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.InterfaceType': '802.11',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.MACAddress': 'BB:BB:BB:00:00:03', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.HostName': 'PC-Sala',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.IPAddress': '192.168.1.20', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.Active': true, 'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.InterfaceType': 'Ethernet',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.4.MACAddress': 'EE:EE:EE:00:00:06', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.4.HostName': 'Tablet',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.4.IPAddress': '192.168.1.40', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.4.Active': true,
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.4.Layer2Interface': 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5',   // Huawei: sem InterfaceType
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.MACAddress': 'CC:CC:CC:00:00:04', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.HostName': 'TV-desligada',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.IPAddress': '192.168.1.30', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.Active': false, 'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.InterfaceType': 'Ethernet',
});
assert.equal(r98.rodar('dmk_wan_ip'), '177.10.20.30', 'TR-098: IP do PPPoE (pula o 0.0.0.0)');
assert.equal(r98.rodar('dmk_wan_mac'), 'AA:BB:CC:00:00:11', 'TR-098: MAC da conexão com IP de internet, no formato AA:BB:...');
assert.equal(r98.rodar('dmk_canal_24'), 'auto|6|1-13');
assert.equal(r98.rodar('dmk_canal_5'), '44|44|36,40,44,48,149,153');
let ap = JSON.parse(r98.rodar('dmk_aparelhos'));
assert.deepEqual(ap.map((a) => [a.n, a.c]), [['Celular-Ana', '24'], ['PC-Sala', 'cabo'], ['Tablet', '5'], ['', '5']], 'TR-098: Wi-Fi com faixa, cabo, desligado fora, associado sem host entra');
assert.equal(ap[3].i, '192.168.1.11');
assert.equal(r98.rodar('dmk_canal_24', '11'), '11', 'gravação devolve o próprio valor (senão o GenieACS repete o commit)');
assert.equal(r98.gravados[`${W}.1.AutoChannelEnable`], false); assert.equal(r98.gravados[`${W}.1.Channel`], 11);
assert.equal(r98.gravados[`${W}.2.Channel`], undefined, 'rede de visitante não é mexida');
assert.equal(r98.rodar('dmk_canal_5', 'auto'), 'auto');
assert.equal(r98.gravados[`${W}.5.AutoChannelEnable`], true);
assert.equal(r98.gravados[`${W}.5.Channel`], undefined, 'automático não grava canal fixo');
assert.deepEqual(r98.outraArvore, [], 'TR-098: nenhum script procura Device.* (o GenieACS perguntaria a raiz)');
console.log('ok  TR-098: IP, canais (ler/gravar) e aparelhos');

// ---------------------------------------------------------------- TR-181 (Device.)
const r181 = roteador({
  'Device.DeviceInfo.SoftwareVersion': '3.2.1',
  'Device.PPP.Interface.1.IPCP.LocalIPAddress': '100.64.1.2',
  'Device.IP.Interface.1.IPv4Address.1.IPAddress': '192.168.0.1',
  'Device.Ethernet.Interface.1.MACAddress': '11:22:33:44:55:01', 'Device.Ethernet.Interface.1.Upstream': false,
  'Device.Ethernet.Interface.2.MACAddress': '11:22:33:44:55:02', 'Device.Ethernet.Interface.2.Upstream': true,
  'Device.WiFi.Radio.1.Channel': 1, 'Device.WiFi.Radio.1.AutoChannelEnable': false, 'Device.WiFi.Radio.1.PossibleChannels': '1,2,3,4,5,6,7,8,9,10,11', 'Device.WiFi.Radio.1.OperatingFrequencyBand': '2.4GHz',
  'Device.WiFi.Radio.2.Channel': 149, 'Device.WiFi.Radio.2.AutoChannelEnable': true, 'Device.WiFi.Radio.2.PossibleChannels': '36,40,149', 'Device.WiFi.Radio.2.OperatingFrequencyBand': '5GHz',
  'Device.WiFi.SSID.1.LowerLayers': 'Device.WiFi.Radio.1.', 'Device.WiFi.SSID.2.LowerLayers': 'Device.WiFi.Radio.2.',
  'Device.WiFi.AccessPoint.1.SSIDReference': 'Device.WiFi.SSID.1.', 'Device.WiFi.AccessPoint.2.SSIDReference': 'Device.WiFi.SSID.2.',
  'Device.WiFi.AccessPoint.2.AssociatedDevice.1.MACAddress': 'DD:DD:DD:00:00:05',
  'Device.Hosts.Host.1.PhysAddress': 'dd:dd:dd:00:00:05', 'Device.Hosts.Host.1.HostName': 'Notebook', 'Device.Hosts.Host.1.IPAddress': '192.168.0.50',
  'Device.Hosts.Host.1.Active': true, 'Device.Hosts.Host.1.Layer1Interface': 'Device.WiFi.SSID.2.',
});
assert.equal(r181.rodar('dmk_wan_ip'), '100.64.1.2', 'TR-181: IP do PPPoE (CGNAT conta como internet)');
assert.equal(r181.rodar('dmk_wan_mac'), '11:22:33:44:55:02', 'TR-181: MAC da porta de subida');
assert.equal(r181.rodar('dmk_canal_24'), '1|1|1,2,3,4,5,6,7,8,9,10,11');
assert.equal(r181.rodar('dmk_canal_5'), 'auto|149|36,40,149');
ap = JSON.parse(r181.rodar('dmk_aparelhos'));
assert.deepEqual(ap, [{ n: 'Notebook', m: 'dd:dd:dd:00:00:05', i: '192.168.0.50', c: '5' }], 'TR-181: faixa pelo AccessPoint -> SSID -> Radio');
r181.rodar('dmk_canal_5', '36');
assert.equal(r181.gravados['Device.WiFi.Radio.2.AutoChannelEnable'], false); assert.equal(r181.gravados['Device.WiFi.Radio.2.Channel'], 36);
assert.deepEqual(r181.outraArvore, [], 'TR-181: nenhum script procura InternetGatewayDevice.* além do teste da raiz');
console.log('ok  TR-181: IP, canais (ler/gravar) e aparelhos');

// Roteador só 2,4 GHz: canal 5 GHz vazio (o painel esconde)
const so24 = roteador({ 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1.0', [`${W}.1.Channel`]: 3, [`${W}.1.AutoChannelEnable`]: false, [`${W}.1.Standard`]: 'b,g,n' });
assert.equal(so24.rodar('dmk_canal_5'), '');
assert.equal(so24.rodar('dmk_wan_ip'), '');
assert.equal(so24.rodar('dmk_wan_mac'), '');
assert.deepEqual(so24.outraArvore, []);

// ---------------------------------------------------------------- Intelbras W4-300F 1.33.19 (Bifrost, TR-098, só 2,4 GHz)
// Login PPPoE no WANConnectionDevice.2 (o .1 é a WAN DHCP desligada). O firmware recusa GetParameterNames
// de caminho vazio (9003): nenhum script pode procurar Device.* nele, senão a sessão cai antes do PPPoE.
const WC = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice';
const w4 = roteador({
  'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1.33.19',
  'InternetGatewayDevice.ManagementServer.URL': 'http://acs.starnet.com.br:7547/',
  [`${WC}.1.WANIPConnection.1.ExternalIPAddress`]: '0.0.0.0',
  [`${WC}.2.WANPPPConnection.1.Username`]: 'starnet.carlos',
  [`${WC}.2.WANPPPConnection.1.ExternalIPAddress`]: '100.64.23.45',
  [`${WC}.2.WANPPPConnection.1.MACAddress`]: '48:51:CF:1A:EC:2F',
  [`${W}.1.SSID`]: 'CARLOS_2G', [`${W}.1.KeyPassphrase`]: '',
  [`${W}.1.Channel`]: 6, [`${W}.1.AutoChannelEnable`]: true, [`${W}.1.PossibleChannels`]: '1-13', [`${W}.1.Standard`]: 'b,g,n',
  [`${W}.1.AssociatedDevice.1.AssociatedDeviceMACAddress`]: '5C:CF:7F:10:20:31', [`${W}.1.AssociatedDevice.1.AssociatedDeviceIPAddress`]: '10.0.0.101',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress': '5c:cf:7f:10:20:31', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.HostName': 'Celular-Carlos',
  'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.IPAddress': '10.0.0.101', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.Active': true, 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.InterfaceType': '802.11',
});
assert.equal(w4.rodar('dmk_pppoe'), 'starnet.carlos', 'W4-300F: login PPPoE no WANConnectionDevice.2');
assert.equal(w4.rodar('dmk_wan_ip'), '100.64.23.45');
assert.equal(w4.rodar('dmk_wan_mac'), '48:51:CF:1A:EC:2F');
assert.equal(w4.rodar('dmk_wifi_ssid'), 'CARLOS_2G');
assert.equal(w4.rodar('dmk_wifi_senha'), '', 'senha nunca é lida');
assert.equal(w4.rodar('dmk_canal_24'), 'auto|6|1-13');
assert.equal(w4.rodar('dmk_canal_5'), '', 'só 2,4 GHz: aba de 5 GHz escondida');
assert.deepEqual(JSON.parse(w4.rodar('dmk_aparelhos')).map((a) => [a.n, a.c]), [['Celular-Carlos', '24']]);
assert.equal(w4.rodar('dmk_wifi_ssid', 'CARLOS_NOVO'), 'CARLOS_NOVO');
w4.rodar('dmk_wifi_senha', 'Senha2026forte');
assert.equal(w4.gravados[`${W}.1.SSID`], 'CARLOS_NOVO'); assert.equal(w4.gravados[`${W}.1.KeyPassphrase`], 'Senha2026forte');
w4.rodar('dmk_canal_24', '1');
assert.equal(w4.gravados[`${W}.1.Channel`], 1); assert.equal(w4.gravados[`${W}.1.AutoChannelEnable`], false);
assert.deepEqual(w4.outraArvore, [], 'W4-300F: nenhum caminho Device.* (seria GetParameterNames vazio -> 9003)');
console.log('ok  Intelbras W4-300F: PPPoE, IP, Wi-Fi, senha, canal e aparelhos sem perguntar a raiz');

// Roteador TR-098 sem PPPoE (WAN DHCP): login vazio SEM ir procurar Device.PPP (era o que fazia antes)
const dhcp = roteador({ 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1', [`${WC}.1.WANIPConnection.1.ExternalIPAddress`]: '189.1.2.3' });
assert.equal(dhcp.rodar('dmk_pppoe'), '');
assert.equal(dhcp.rodar('dmk_wan_ip'), '189.1.2.3');
assert.deepEqual(dhcp.outraArvore, []);
console.log('ok  TR-098 sem PPPoE: não procura a árvore TR-181');
// Rede principal = a de MENOR número (WLANConfiguration.2 antes da .10: comparação numérica, sem localeCompare)
const dez = roteador({ 'InternetGatewayDevice.DeviceInfo.SoftwareVersion': '1', [W + '.10.SSID']: 'DEZ', [W + '.2.SSID']: 'DOIS' });
assert.equal(dez.rodar('dmk_wifi_ssid'), 'DOIS');
console.log('ok  ordem numérica das redes (.2 antes de .10)');
console.log('teste-scripts: OK (todos os passos)');
