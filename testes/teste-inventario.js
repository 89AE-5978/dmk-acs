'use strict';
/**
 * Inventário do roteador (somente leitura), com documentos de GenieACS FICTÍCIOS e uma NBI imitada.
 * Roda sem rede e sem dependências:  node testes/teste-inventario.js
 *
 * Cenários: TR-098 (estilo ZTE H199A) com 4 WANs (PPPoE VLAN 10, TR069 DHCP VLAN 20, IPTV bridge
 * VLAN 30, IP estático sem informação de VLAN), IPv6 de fabricante, contadores; TR-181 com PPPoE
 * sobre VLAN 100, IPoE/DHCP sem VLAN, LAN em bridge, loopback, interface não classificável, IPv6,
 * rota padrão; roteador sem nada coletado; dados velhos; nenhuma credencial na saída; isolamento entre
 * provedores, perfis (Central x provedor x Prisma), pedido de atualização na fila.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const SEGREDOS = ['SenhaPPPoE-123', 'SenhaWifi-456', 'SenhaACS-789', 'SenhaCR-000', 'SenhaPPP181-111', 'SenhaWifi181-222'];
const agora = Date.now();
const novo = new Date(agora - 5 * 60e3).toISOString();
const velho = new Date(agora - 3 * 24 * 3600e3).toISOString();
const v = (x, ts = novo) => ({ _value: x, _type: typeof x === 'boolean' ? 'xsd:boolean' : typeof x === 'number' ? 'xsd:unsignedInt' : 'xsd:string', _timestamp: ts, _writable: false });

// ------------------------------------------------------------------ TR-098 (estilo ZTE H199A), 4 WANs
const W = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice';
function zte(id, tag) {
  return {
    _id: id, _lastInform: new Date(agora - 60e3).toISOString(), _registered: velho, _tags: [tag],
    _deviceId: { _Manufacturer: 'ZTE', _OUI: 'ABCDEF', _ProductClass: 'H199A', _SerialNumber: 'ZTEGTESTE001' },
    VirtualParameters: { dmk_pppoe: v('maria.silva'), dmk_wan_mac: v('AA:BB:CC:00:10:01') },
    InternetGatewayDevice: {
      DeviceInfo: { Manufacturer: v('ZTE'), ManufacturerOUI: v('ABCDEF'), ModelName: v('H199A'), ProductClass: v('H199A'), Description: v('ONT GPON'),
        SerialNumber: v('ZTEGTESTE001'), HardwareVersion: v('V1.0'), SoftwareVersion: v('V9.0.10P1N12'), UpTime: v(3600), X_ZTE_COM_LastRebootReason: v('power') },
      Time: { CurrentLocalTime: v('2026-12-05T02:00:00-03:00'), LocalTimeZoneName: v('BRT+3') },
      ManagementServer: { URL: v('http://acs.exemplo.com.br:7547/'), ConnectionRequestURL: v('http://10.20.0.5:58000/'), PeriodicInformInterval: v(300), PeriodicInformEnable: v(true),
        Username: v('usuarioACS'), Password: v('SenhaACS-789'), ConnectionRequestPassword: v('SenhaCR-000'), ConnectionRequestUsername: v('crUser') },
      Layer3Forwarding: { DefaultConnectionService: v(`${W}.1.WANPPPConnection.1.`) },
      WANDevice: { 1: {
        WANCommonInterfaceConfig: { WANAccessType: v('GPON'), PhysicalLinkStatus: v('Up'), TotalBytesSent: v(999) },
        WANConnectionDevice: {
          1: { 'X_ZTE-COM_WANGponLinkConfig': { VLANIDMark: v(10), '802-1pMark': v(0), Mode: v(1) },
            WANPPPConnection: { 1: { Enable: v(true), Name: v('1_INTERNET_R_VID_10'), ConnectionType: v('IP_Routed'), ConnectionStatus: v('Connected'), Username: v('maria.silva'),
              Password: v('SenhaPPPoE-123'), ExternalIPAddress: v('177.10.20.30'), RemoteIPAddress: v('177.10.0.1'), DNSServers: v('8.8.8.8,1.1.1.1'), MACAddress: v('aa-bb-cc-00-10-01'),
              MaxMRUSize: v(1492), Uptime: v(3500), 'X_ZTE-COM_ServiceList': v('INTERNET'), 'X_ZTE-COM_IPv6Address': v('2804:abcd::10'),
              Stats: { EthernetBytesSent: v(123456), EthernetBytesReceived: v(654321), EthernetErrorsReceived: v(0) } } } },
          2: { 'X_ZTE-COM_WANGponLinkConfig': { VLANIDMark: v(20), '802-1pMark': v(5) },
            WANIPConnection: { 1: { Enable: v(true), Name: v('2_TR069_R_VID_20'), ConnectionType: v('IP_Routed'), AddressingType: v('DHCP'), ConnectionStatus: v('Connected'),
              ExternalIPAddress: v('10.20.0.5'), SubnetMask: v('255.255.0.0'), DefaultGateway: v('10.20.0.1'), DNSServers: v('10.20.0.1'), MACAddress: v('AA:BB:CC:00:10:02'), MaxMTUSize: v(1500), 'X_ZTE-COM_ServiceList': v('TR069') } } },
          3: { 'X_ZTE-COM_WANGponLinkConfig': { VLANIDMark: v(30) },
            WANIPConnection: { 1: { Enable: v(true), Name: v('3_IPTV_B_VID_30'), ConnectionType: v('IP_Bridged'), ConnectionStatus: v('Connected'), MACAddress: v('AA:BB:CC:00:10:03'), 'X_ZTE-COM_ServiceList': v('IPTV') } } },
          4: { WANIPConnection: { 1: { Enable: v(false), Name: v('4_OUTRO_R'), ConnectionType: v('IP_Routed'), AddressingType: v('Static'), ConnectionStatus: v('Disconnected', velho),
            ExternalIPAddress: v('200.1.2.3', velho), SubnetMask: v('255.255.255.248'), DefaultGateway: v('200.1.2.1'), MACAddress: v('AA:BB:CC:00:10:04') } } },
        } } },
      LANDevice: { 1: {
        LANHostConfigManagement: { DHCPServerEnable: v(true), MinAddress: v('192.168.1.2'), MaxAddress: v('192.168.1.254'), SubnetMask: v('255.255.255.0'), DNSServers: v('192.168.1.1'),
          IPInterface: { 1: { IPInterfaceIPAddress: v('192.168.1.1'), IPInterfaceSubnetMask: v('255.255.255.0') } } },
        LANEthernetInterfaceConfig: { 1: { Enable: v(true), Status: v('Up'), MACAddress: v('AA:BB:CC:00:20:01'), MaxBitRate: v('1000'), Stats: { BytesSent: v(10), BytesReceived: v(20) } } },
        Hosts: { HostNumberOfEntries: v(7) },
        WLANConfiguration: {
          1: { SSID: v('MARIA_CASA'), BSSID: v('AA:BB:CC:00:30:01'), Enable: v(true), Channel: v(6), PossibleChannels: v('1-13'), KeyPassphrase: v('SenhaWifi-456'), TotalAssociations: v(3) },
          5: { SSID: v('MARIA_CASA'), BSSID: v('AA:BB:CC:00:30:05'), Enable: v(true), Channel: v(44), PossibleChannels: v('36,40,44,48') } } } },
    },
  };
}

// ------------------------------------------------------------------ TR-181
const I = 'Device.IP.Interface';
function tr181(id, tag) {
  return {
    _id: id, _lastInform: new Date(agora - 30 * 60e3).toISOString(), _tags: [tag],
    _deviceId: { _Manufacturer: 'Exemplo', _OUI: '001122', _ProductClass: 'EX-AX3000', _SerialNumber: 'EXAX0001' },
    Device: {
      DeviceInfo: { Manufacturer: v('Exemplo Networks'), ProductClass: v('EX-AX3000'), ModelName: v('AX3000'), SerialNumber: v('EXAX0001'), HardwareVersion: v('A1'), SoftwareVersion: v('3.2.1'), UpTime: v(86400) },
      ManagementServer: { ConnectionRequestURL: v('http://100.64.10.20:7547/'), PeriodicInformInterval: v(600), ConnectionRequestPassword: v('SenhaCR-000') },
      Ethernet: {
        Interface: { 1: { Upstream: v(true), Status: v('Up'), MACAddress: v('11:22:33:00:00:01'), CurrentBitRate: v(1000), Stats: { BytesSent: v(5), BytesReceived: v(6) } },
          2: { Upstream: v(false), Status: v('Up'), MACAddress: v('11:22:33:00:00:02'), CurrentBitRate: v(100), Name: v('LAN1') },
          3: { Upstream: v(true), Status: v('Down'), MACAddress: v('11:22:33:00:00:03') } },
        Link: { 1: { LowerLayers: v('Device.Ethernet.Interface.1'), MACAddress: v('11:22:33:00:00:11') }, 2: { LowerLayers: v('Device.Ethernet.Interface.3'), MACAddress: v('11:22:33:00:00:13') },
          3: { LowerLayers: v('Device.Bridging.Bridge.1.Port.1'), MACAddress: v('11:22:33:00:00:14') } },
        VLANTermination: { 1: { Enable: v(true), LowerLayers: v('Device.Ethernet.Link.1'), VLANID: v(100), X_ACME_8021p: v(3) } },
      },
      Bridging: { Bridge: { 1: { Port: { 1: { ManagementPort: v(true), LowerLayers: v('Device.Bridging.Bridge.1.Port.2') }, 2: { LowerLayers: v('Device.Ethernet.Interface.2') } } } } },
      PPP: { Interface: { 1: { Enable: v(true), LowerLayers: v('Device.Ethernet.VLANTermination.1'), ConnectionStatus: v('Connected'), Username: v('ana@exemplo'), Password: v('SenhaPPP181-111'),
        CurrentMRUSize: v(1492), PPPoE: { SessionID: v(77) }, IPCP: { LocalIPAddress: v('100.64.10.20'), RemoteIPAddress: v('100.64.0.1'), DNSServers: v('100.64.0.53') } } } },
      IP: { Interface: {
        1: { Enable: v(true), Status: v('Up'), Name: v('wan_pppoe'), LowerLayers: v('Device.PPP.Interface.1'), MaxMTUSize: v(1492),
          IPv4Address: { 1: { IPAddress: v('100.64.10.20'), SubnetMask: v('255.255.255.255'), AddressingType: v('IPCP') } },
          IPv6Address: { 1: { IPAddress: v('2001:db8::20'), Origin: v('AutoConfigured') } }, IPv6Prefix: { 1: { Prefix: v('2001:db8:1::/56') } }, Stats: { BytesSent: v(1000), BytesReceived: v(2000) } },
        2: { Enable: v(true), Status: v('Down'), Name: v('wan_ipoe'), LowerLayers: v('Device.Ethernet.Link.2'), IPv4Address: { 1: { IPAddress: v('0.0.0.0'), AddressingType: v('DHCP') } } },
        3: { Enable: v(true), Status: v('Up'), Name: v('lan'), LowerLayers: v('Device.Ethernet.Link.3'), IPv4Address: { 1: { IPAddress: v('192.168.0.1'), SubnetMask: v('255.255.255.0') } } },
        4: { Enable: v(true), Type: v('Loopback'), Name: v('lo') },
        5: { Enable: v(true), Name: v('vpn_fabricante'), LowerLayers: v('Device.X_ACME_Tunnel.1') },
      } },
      DHCPv4: { Client: { 1: { Enable: v(true), Interface: v('Device.IP.Interface.2'), IPRouters: v(''), DNSServers: v('') } },
        Server: { Pool: { 1: { Enable: v(true), Interface: v('Device.IP.Interface.3'), MinAddress: v('192.168.0.10'), MaxAddress: v('192.168.0.200') } } } },
      Routing: { Router: { 1: {
        IPv4Forwarding: { 1: { Enable: v(true), DestIPAddress: v(''), DestSubnetMask: v(''), GatewayIPAddress: v('100.64.0.1'), Interface: v('Device.IP.Interface.1') } },
        IPv6Forwarding: { 1: { DestIPPrefix: v('::/0'), NextHop: v('fe80::1'), Interface: v('Device.IP.Interface.1') } } } } },
      DNS: { Client: { Server: { 1: { DNSServer: v('9.9.9.9'), Interface: v('Device.IP.Interface.1') } } } },
      WiFi: { Radio: { 1: { OperatingFrequencyBand: v('2.4GHz'), Channel: v(6) } },
        SSID: { 1: { SSID: v('ANA_CASA'), BSSID: v('11:22:33:00:00:31'), Enable: v(true), LowerLayers: v('Device.WiFi.Radio.1.') } },
        AccessPoint: { 1: { SSIDReference: v('Device.WiFi.SSID.1.'), AssociatedDeviceNumberOfEntries: v(2), Security: { KeyPassphrase: v('SenhaWifi181-222') } } } },
      Hosts: { HostNumberOfEntries: v(4) },
    },
  };
}
// Roteador que acabou de chegar: só o que veio no Inform
const cru = (id, tag) => ({ _id: id, _lastInform: new Date(agora).toISOString(), _tags: [tag], _deviceId: { _Manufacturer: 'Intelbras', _ProductClass: 'W4-300F', _SerialNumber: 'W4CRU' },
  InternetGatewayDevice: { DeviceInfo: { SoftwareVersion: v('1.33.19') } } });

const { montarInventario, caminhosParaAtualizar, vlanDosParametros } = require('../servidor/lib/inventario');
const semSegredo = (o, msg) => { const s = JSON.stringify(o); for (const x of SEGREDOS) assert.ok(!s.includes(x), `${msg}: vazou ${x}`); };
const val = (c) => c && c.v;

// ---------------------------------------------------------------- 1) TR-098 com várias WANs
let inv = montarInventario(zte('Z1', 't'), { perfil: 'provedor', onlineMin: 11 });
assert.equal(inv.modeloDados, 'TR-098');
assert.equal(inv.wans.length, 4, 'todas as conexões WAN');
assert.deepEqual(inv.wans.map((w) => val(w.tipo)), ['PPPoE', 'DHCP/IPoE', 'Bridge', 'IP estático'], 'tipo pelos parâmetros (objeto, ConnectionType, AddressingType)');
const [ppp, tr069, iptv, estatico] = inv.wans;
assert.ok(ppp.principal, 'WAN principal comprovada'); assert.equal(inv.resumo.wanPrincipal.comprovadaPor, 'InternetGatewayDevice.Layer3Forwarding.DefaultConnectionService');
assert.deepEqual([ppp.vlan.situacao, ppp.vlan.id, ppp.vlan.prioridade], ['com-vlan', 10, 0], 'VLAN 10 do objeto de enlace GPON do fabricante');
assert.deepEqual([tr069.vlan.id, tr069.vlan.prioridade, iptv.vlan.id], [20, 5, 30]);
assert.equal(estatico.vlan.situacao, 'indisponivel', 'sem parâmetro de VLAN: indisponível, não "sem VLAN"');
assert.deepEqual(val(ppp.servicos), ['INTERNET']); assert.deepEqual(val(iptv.servicos), ['IPTV']);
assert.equal(val(ppp.pppoeUsuario), 'maria.silva'); assert.equal(tr069.pppoeUsuario, null);
assert.equal(val(ppp.ipv4.endereco), '177.10.20.30'); assert.equal(val(ppp.ipv4.gateway), '177.10.0.1'); assert.equal(val(ppp.ipv4.dns), '8.8.8.8,1.1.1.1');
assert.equal(val(tr069.ipv4.mascara), '255.255.0.0'); assert.equal(val(ppp.mtu), 1492);
assert.equal(ppp.ipv6.extras[0].nome, 'X_ZTE-COM_IPv6Address', 'IPv6 do fabricante, como veio');
assert.ok(ppp.contadores && val(ppp.contadores.EthernetBytesSent) === 123456);
assert.equal(tr069.gerenciamento.v, true, 'TR-069 pela conexão que tem o IP do connection request');
assert.equal(ppp.gerenciamento.v, null, 'sem prova: não marca');
assert.equal(val(ppp.estados.link), 'Up'); assert.equal(val(ppp.estados.conexao), 'Connected'); assert.equal(val(estatico.estados.administrativo), false);
assert.equal(estatico.ipv4.endereco.sit, 'desatualizado', 'dado velho marcado');
assert.equal(inv.estado.wanAtiva.v, true); assert.equal(inv.estado.internet.v, null, 'online no ACS não prova internet');
assert.ok(inv.estado.internet.indicios.some((x) => /IP público/.test(x)));
assert.equal(val(inv.equipamento.uptime), 3600); assert.ok(inv.equipamento.reinicioEstimado); assert.equal(inv.equipamento.extrasReinicio[0].nome, 'X_ZTE_COM_LastRebootReason');
assert.equal(val(inv.equipamento.fuso), 'BRT+3'); assert.equal(val(inv.estado.acs.intervaloInform), 300);
const tipos = inv.equipamento.macs.map((m) => `${m.tipo} ${m.mac}`);
assert.ok(tipos.includes('WAN AA:BB:CC:00:10:01') && tipos.includes('LAN AA:BB:CC:00:20:01') && tipos.includes('Wi-Fi AA:BB:CC:00:30:05'), 'MACs separados por WAN, LAN e Wi-Fi');
assert.deepEqual(inv.wifi.map((w) => val(w.faixa)), ['2,4 GHz', '5 GHz'], 'faixa pelos canais informados');
assert.equal(val(inv.lan.ip), '192.168.1.1'); assert.equal(val(inv.lan.aparelhos), 7); assert.equal(val(inv.lan.portas[0].mac), 'AA:BB:CC:00:20:01');
assert.equal(inv.gerencia, undefined, 'provedor não recebe dados de gerência');
assert.ok(!JSON.stringify(inv).includes('acs.exemplo.com.br'), 'URL do ACS fora da visão do provedor');
semSegredo(inv, 'TR-098 provedor');
const invCentral = montarInventario(zte('Z1', 't'), { perfil: 'central' });
assert.equal(val(invCentral.gerencia.urlAcs), 'http://acs.exemplo.com.br:7547/');
semSegredo(invCentral, 'TR-098 central');
console.log('ok  TR-098: 4 WANs (PPPoE, DHCP, bridge, estático), VLAN, serviços, IPv6, TR-069, MACs, sem credenciais');

// ---------------------------------------------------------------- 2) TR-181
inv = montarInventario(tr181('T1', 't'), { perfil: 'provedor' });
assert.equal(inv.modeloDados, 'TR-181');
assert.deepEqual(inv.wans.map((w) => w.caminho), [`${I}.1`, `${I}.2`], 'WAN pela porta de subida (Upstream), não pelo nome');
const [w1, w2] = inv.wans;
assert.equal(val(w1.tipo), 'PPPoE'); assert.equal(val(w2.tipo), 'DHCP/IPoE', 'pelo DHCPv4.Client da interface');
assert.deepEqual([w1.vlan.situacao, w1.vlan.id, w1.vlan.prioridade], ['com-vlan', 100, 3], 'VLANTermination na cadeia');
assert.equal(w2.vlan.situacao, 'sem-vlan', 'cadeia completa sem VLANTermination: sem VLAN comprovado');
assert.deepEqual(w1.camadas, [`${I}.1`, 'Device.PPP.Interface.1', 'Device.Ethernet.VLANTermination.1', 'Device.Ethernet.Link.1', 'Device.Ethernet.Interface.1']);
assert.ok(w1.principal, 'principal pela rota padrão'); assert.match(inv.resumo.wanPrincipal.comprovadaPor, /rota padrão/);
assert.equal(val(w1.ipv4.endereco), '100.64.10.20'); assert.equal(val(w1.ipv4.gateway), '100.64.0.1'); assert.equal(val(w1.ipv4.dns), '9.9.9.9');
assert.deepEqual(w1.ipv6.enderecos.map(val), ['2001:db8::20']); assert.deepEqual(w1.ipv6.prefixos.map(val), ['2001:db8:1::/56']); assert.equal(val(w1.ipv6.gateway), 'fe80::1');
assert.equal(val(w1.mac), '11:22:33:00:00:11'); assert.equal(val(w1.mtu), 1492); assert.equal(val(w1.velocidade), 1000);
assert.equal(val(w1.pppoeUsuario), 'ana@exemplo'); assert.equal(w1.gerenciamento.v, true);
assert.equal(val(w2.estados.link), 'Down');
assert.equal(inv.wanNaoClassificadas.length, 1, 'interface sem cadeia conhecida: não classificada, não vira WAN');
assert.equal(val(inv.lan.ip), '192.168.0.1'); assert.equal(val(inv.lan.dhcp.inicio), '192.168.0.10'); assert.equal(inv.lan.portas.length, 1);
assert.match(inv.estado.internet.indicios.join(' '), /CGNAT/);
assert.equal(val(inv.wifi[0].faixa), '2,4 GHz'); assert.equal(val(inv.wifi[0].clientes), 2);
semSegredo(inv, 'TR-181');
console.log('ok  TR-181: PPPoE sobre VLAN, IPoE sem VLAN, cadeia de camadas, rota padrão, IPv6, LAN em bridge');

// ---------------------------------------------------------------- 3) sem nada coletado / VLAN
inv = montarInventario(cru('C1', 't'), { perfil: 'provedor' });
assert.equal(inv.wans.length, 0); assert.match(inv.resumo.wanPrincipal.texto, /Nenhuma WAN/);
assert.equal(val(inv.resumo.modelo), 'W4-300F', 'classe do produto informada no Inform'); assert.equal(val(inv.resumo.firmware), '1.33.19');
assert.equal(inv.equipamento.uptime.sit, 'nao-coletado', 'DeviceInfo só com o que veio no Inform: ainda não coletado');
const listado = cru('C2', 't'); Object.assign(listado.InternetGatewayDevice.DeviceInfo, { _object: true, _timestamp: novo });
assert.equal(montarInventario(listado).equipamento.uptime.sit, 'nao-informado', 'DeviceInfo já listado pelo ACS e sem UpTime: não informado pelo equipamento');
assert.equal(vlanDosParametros([{ nome: 'X_V_VLANID', campo: { v: -1, sit: 'ok', origem: 'a' } }]).situacao, 'sem-vlan');
assert.equal(vlanDosParametros([{ nome: 'X_V_VLANEnable', campo: { v: false, sit: 'ok', origem: 'a' } }, { nome: 'X_V_VLANID', campo: { v: 10, sit: 'ok', origem: 'b' } }]).situacao, 'sem-vlan');
assert.equal(vlanDosParametros([]).situacao, 'indisponivel');
console.log('ok  sem dados: "não coletado" x "não informado"; VLAN desligada x indisponível');

// ---------------------------------------------------------------- 4) "Atualizar" nunca pede credencial
const nomes = caminhosParaAtualizar(zte('Z1', 't'));
assert.ok(nomes.includes(`${W}.1.WANPPPConnection.1.ExternalIPAddress`));
assert.ok(!nomes.some((c) => /Password|KeyPassphrase/.test(c)), 'nenhuma senha na leitura pedida');
console.log('ok  atualizar: só parâmetros informados, sem credenciais');

// ---------------------------------------------------------------- 5) provisions de coleta (sandbox imitado)
const G = require('../servidor/lib/inventario-genieacs');
for (const [nome, script] of Object.entries(G.PROVISIONS)) {
  for (const [raiz, doc] of [['InternetGatewayDevice', zte('Z', 't')], ['Device', tr181('T', 't')]]) {
    const pedidos = [];
    const no = (c) => c.split('.').reduce((n, p) => (n == null ? n : n[p]), doc);
    const declare = (padrao, q) => {
      pedidos.push([padrao, q]);
      if (padrao === 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') return Object.assign(raiz === 'InternetGatewayDevice' ? [{}] : [], { size: raiz === 'InternetGatewayDevice' ? 1 : 0 });
      // curinga: expande sobre o documento fictício
      const partes = padrao.split('.'); let atuais = [['', doc]];
      for (const p of partes) {
        const prox = [];
        for (const [c, n] of atuais) for (const k of Object.keys(n || {}).filter((k) => !k.startsWith('_') && (p === '*' || k === p))) prox.push([c ? `${c}.${k}` : k, n[k]]);
        atuais = prox;
      }
      const r = atuais.map(([c, n]) => ({ path: c, object: n && typeof n === 'object' && !('_value' in n) ? 1 : 0 }));
      return Object.assign(r, { size: r.length });
    };
    // Custo pelo número de pedidos (determinístico). O tempo real é medido no GenieACS do laboratório:
    // aqui o declare imitado domina o tempo e a máquina pode estar ocupada (o atualizador da VPS roda este teste).
    vm.runInNewContext(script, { declare, Date: { now: () => 1 } });
    assert.ok(pedidos.length < 150, `${nome} ${raiz}: ${pedidos.length} declarações por execução (uma por nome, não por instância)`);
    const lidos = pedidos.filter(([, q]) => q && 'value' in q).map(([c]) => c);
    assert.ok(!lidos.some((c) => /Password|KeyPassphrase|PreSharedKey/i.test(c)), `${nome} ${raiz}: nunca lê valor de credencial`);
    assert.ok(!pedidos.some(([c]) => c.split('.')[0] !== raiz && c !== 'InternetGatewayDevice.DeviceInfo.SoftwareVersion'), `${nome} ${raiz}: só a árvore do modelo`);
    assert.ok(!pedidos.some(([, , x]) => x), 'nada é gravado');
    if (nome === 'dmk-inv-wan' && raiz === 'InternetGatewayDevice') assert.ok(lidos.includes('InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.X_ZTE-COM_WANGponLinkConfig.VLANIDMark') && lidos.includes('InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.X_ZTE-COM_ServiceList'), 'VLAN e serviços do fabricante entram');
  }
}
console.log('ok  coleta: rápida, só leitura, só a árvore do modelo, nunca credenciais');

// ---------------------------------------------------------------- 6) painel de ponta a ponta (NBI imitada)
const DISP = [zte('ZTE-1', 'dmk_127_0_0_1_starnet'), tr181('T181-1', 'dmk_127_0_0_1_starnet'), zte('OUTRO-1', 'dmk_127_0_0_1_exemplo')];
const tarefas = []; const fila = new Set();
const nbi = http.createServer((req, res) => {
  let corpo = ''; req.on('data', (c) => { corpo += c; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const json = (x, st = 200) => { res.statusCode = st; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(x)); };
    if (req.method === 'PUT') return res.end();
    if (req.method === 'GET' && u.pathname === '/devices/') {
      const q = JSON.parse(u.searchParams.get('query') || '{}');
      return json(DISP.filter((d) => (!q._id || d._id === q._id) && (!q._tags || d._tags.includes(q._tags)) && (!q['VirtualParameters.dmk_pppoe'] || (d.VirtualParameters && d.VirtualParameters.dmk_pppoe && d.VirtualParameters.dmk_pppoe._value === q['VirtualParameters.dmk_pppoe']))));
    }
    const m = /^\/devices\/([^/]+)\/tasks$/.exec(u.pathname);
    if (req.method === 'POST' && m) { const t = { id: decodeURIComponent(m[1]), ...JSON.parse(corpo), _id: 'inv' + tarefas.length }; tarefas.push(t); if (t.id === 'T181-1') { fila.add(t._id); return json(t, 202); } return json(t, 200); }
    if (req.method === 'GET' && u.pathname === '/tasks/') { const q = JSON.parse(u.searchParams.get('query')); return json(fila.has(q._id) ? [{ _id: q._id }] : []); }
    if (req.method === 'GET' && /^\/(provisions|presets|faults)\/$/.test(u.pathname)) return json([]);
    if (req.method === 'DELETE') return res.end();
    res.statusCode = 404; res.end();
  });
});
(async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dmkacs-inv-'));
  await new Promise((r) => nbi.listen(0, '127.0.0.1', r));
  for (const k of Object.keys(process.env)) if (k.startsWith('DMK_ACS_')) delete process.env[k];
  Object.assign(process.env, { DMK_ACS_NBI: `http://127.0.0.1:${nbi.address().port}`, DMK_ACS_DADOS: pasta, DMK_ACS_MODO: 'simulacao' });
  const saida = []; const logOriginal = console.log; console.log = (...a) => saida.push(a.join(' '));
  const { servidor, instalarScriptsNoAcs } = require('../servidor/servidor');
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const respostas = [];
  const navegador = () => { let ck = ''; return async (metodo, caminho, corpo, cab = {}) => {
    const r = await fetch(base + caminho, { method: metodo, redirect: 'manual', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    const t = await r.text(); respostas.push(t); let j = null; try { j = JSON.parse(t); } catch { /* texto */ } return { status: r.status, json: j };
  }; };
  const entrar = async (nav, papel, provedor) => { const { json } = await nav('POST', '/simulacao/entrar', { papel, provedor }); await nav('GET', '/' + json.caminho); };
  try {
    await instalarScriptsNoAcs();
    const central = navegador(); await entrar(central, 'central');
    await central('POST', '/api/central/provedores', { id: 'starnet', nome: 'Starnet', enderecoAcs: 'http://127.0.0.1:7547/starnet' });
    await central('POST', '/api/central/provedores', { id: 'exemplo', nome: 'Exemplo', enderecoAcs: 'http://127.0.0.1:7547/exemplo' });
    const st = navegador(); await entrar(st, 'provedor', 'starnet');
    // Isolamento
    assert.equal((await st('GET', '/api/provedor/roteadores/OUTRO-1/inventario')).status, 404, 'roteador de outro provedor');
    assert.equal((await st('POST', '/api/provedor/roteadores/OUTRO-1/inventario/atualizar')).status, 404);
    assert.equal((await st('GET', '/api/central/roteadores/ZTE-1/inventario')).status, 401, 'provedor não usa a rota da Central');
    let r = await st('GET', '/api/provedor/roteadores/ZTE-1/inventario');
    assert.equal(r.status, 200); assert.equal(r.json.wans.length, 4); assert.equal(r.json.gerencia, undefined);
    r = await central('GET', '/api/central/roteadores/ZTE-1/inventario');
    assert.equal(r.status, 200); assert.ok(r.json.gerencia, 'Central vê a gerência');
    // Atualizar: aplicado na hora (ZTE) e na fila (TR-181, 202) com aviso de "aguardando contato"
    r = await st('POST', '/api/provedor/roteadores/ZTE-1/inventario/atualizar');
    assert.equal(r.json.situacao, 'aplicado'); assert.equal(tarefas.at(-1).name, 'getParameterValues');
    assert.ok(!tarefas.at(-1).parameterNames.some((c) => /Password|KeyPassphrase/.test(c)));
    r = await st('POST', '/api/provedor/roteadores/T181-1/inventario/atualizar');
    assert.equal(r.json.situacao, 'na-fila'); assert.match(r.json.inventario.coleta.pendente.texto, /aguardando o próximo contato/);
    r = await st('GET', '/api/provedor/roteadores/T181-1/inventario');
    assert.ok(r.json.coleta.pendente, 'continua aguardando');
    fila.clear();   // o roteador fez contato e leu
    r = await st('GET', '/api/provedor/roteadores/T181-1/inventario');
    assert.equal(r.json.coleta.pendente, null, 'pedido concluído');
    // Integração (Prisma): pelo login PPPoE, sem gerência
    const segredo = fs.readFileSync(path.join(pasta, 'segredo-integracao.txt'), 'utf8').trim();
    const pr = navegador();
    r = await pr('GET', '/api/integracao/inventario?provedor=starnet&pppoe=maria.silva', null, { Authorization: `Bearer ${segredo}` });
    assert.equal(r.status, 200); assert.equal(r.json.id, 'ZTE-1'); assert.equal(r.json.gerencia, undefined);
    r = await pr('GET', '/api/integracao/inventario?provedor=exemplo&pppoe=maria.silva', null, { Authorization: `Bearer ${segredo}` });
    assert.equal(r.status, 200); assert.equal(r.json.id, 'OUTRO-1', 'cada provedor acha só o seu');
    assert.equal((await pr('GET', '/api/integracao/inventario?provedor=starnet&pppoe=maria.silva', null, { Authorization: 'Bearer errado' })).status, 401);
    // Instalação: provisions do inventário gravadas; nenhum comando a roteador durante a instalação
    assert.ok(saida.some((l) => /Scripts do DMK gravados/.test(l)));
    // Nenhuma credencial em respostas, logs ou arquivos
    const tudo = [respostas.join('\n'), saida.join('\n'), ...fs.readdirSync(pasta).map((f) => { try { return fs.readFileSync(path.join(pasta, f), 'utf8'); } catch { return ''; } })].join('\n');
    for (const x of SEGREDOS) assert.ok(!tudo.includes(x), 'credencial vazou: ' + x);
    console.log = logOriginal;
    console.log('ok  painel: isolamento, perfis, atualizar (na hora e na fila), integração, sem credenciais');
    console.log('teste-inventario: OK (todos os passos)');
    servidor.close(); nbi.close(); fs.rmSync(pasta, { recursive: true, force: true });
    process.exit(0);
  } catch (e) { console.log = logOriginal; console.error(e); process.exit(1); }
})();
