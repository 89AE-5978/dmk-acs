'use strict';
/**
 * Mapa por marca e modelo: onde fica, em cada roteador, cada parâmetro que o painel sabe configurar.
 *
 * Os nomes mudam por modelo de dados (TR-098 "InternetGatewayDevice." x TR-181 "Device.") e por
 * fabricante (campos próprios, como X_HW_* da Huawei e X_ZTE-COM_* da ZTE). Cada entrada diz:
 *   - como reconhecer o roteador: fabricante e ProductClass do Inform (regex) e, quando o ProductClass é
 *     genérico (ex.: "IGD", usado por vários modelos), também o nome do modelo (DeviceInfo.ModelName) e a
 *     versão de hardware (DeviceInfo.HardwareVersion). Todo critério declarado precisa bater; campo que o
 *     roteador ainda não informou NÃO bate (melhor bloquear do que mandar para o modelo errado);
 *   - o caminho de cada campo (só os campos mapeados aparecem para configurar);
 *   - a situação: "nao-testada" (alteração bloqueada), "simulador" (testada no laboratório) ou
 *     "real" (testada num roteador de verdade). A Central pode marcar "real" depois do teste no campo;
 *     essa marcação fica em <dados>/marcas-situacao.json e vale por cima da situação daqui.
 *
 * Os caminhos de fabricante foram montados com a documentação pública e a experiência de campo, e
 * reproduzidos nos roteadores simulados (laboratorio/cpe/perfis.js). "Testada no simulador" prova o
 * fluxo do painel, não que o firmware real use esses nomes: confira no roteador real antes de "real".
 *
 * Para acrescentar um campo novo (PPPoE, DNS, fuso...): declare-o em CAMPOS (config-roteador.js) e
 * coloque o caminho dele nas entradas abaixo. Campo sem caminho num modelo não aparece para ele.
 *
 * 1.13.0:
 *   - reconhecer: [{ produto, nomeModelo?, hardware? }, ...] = formas alternativas de reconhecer o mesmo
 *     modelo (ex.: ProductClass próprio "W6-1500" OU ProductClass genérico + ModelName "W6-1500"). Cada
 *     forma exige todos os seus critérios. Sem "reconhecer", valem produto/nomeModelo/hardware da entrada.
 *   - traducao: { campo: { valorDoPainel: valorDoRoteador } } para os campos "lista" (largura do canal,
 *     modo e segurança do Wi-Fi). A opção que não está na tradução não é oferecida para o modelo.
 *   - hipoteses: campos cujo caminho ainda não tem fonte (vai nas notas e no relatório).
 */

const LAN98 = 'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement';
const UI98 = 'InternetGatewayDevice.UserInterface';
/** Internet (PPPoE), DNS entregue aos aparelhos (DHCP) e hora (NTP e fuso), TR-098 padrão. */
const ppp98 = (wcd = 1) => ({ pppoeUsuario: `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${wcd}.WANPPPConnection.1.Username`, pppoeSenha: `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${wcd}.WANPPPConnection.1.Password` });
const dnsHora98 = { dnsLan: `${'InternetGatewayDevice.LANDevice.1.LANHostConfigManagement'}.DNSServers`, ntpServidor: 'InternetGatewayDevice.Time.NTPServer1', fuso: 'InternetGatewayDevice.Time.LocalTimeZone' };
const ppp181 = { pppoeUsuario: 'Device.PPP.Interface.1.Username', pppoeSenha: 'Device.PPP.Interface.1.Password' };
const dnsHora181 = (pool = 1) => ({ dnsLan: `Device.DHCPv4.Server.Pool.${pool}.DNSServers`, ntpServidor: 'Device.Time.NTPServer1' });
const lan98 = {
  lanIp: `${LAN98}.IPInterface.1.IPInterfaceIPAddress`,
  lanMascara: `${LAN98}.IPInterface.1.IPInterfaceSubnetMask`,
  dhcpInicio: `${LAN98}.MinAddress`,
  dhcpFim: `${LAN98}.MaxAddress`,
};
const remoto98 = { remotoLigado: `${UI98}.RemoteAccess.Enable`, remotoPorta: `${UI98}.RemoteAccess.Port` };
const remoto181 = { remotoLigado: 'Device.UserInterface.RemoteAccess.Enable', remotoPorta: 'Device.UserInterface.RemoteAccess.Port' };
const usuario181 = { acessoUsuario: 'Device.Users.User.1.Username', acessoSenha: 'Device.Users.User.1.Password' };
const lan181 = (ip, pool = 1) => ({
  lanIp: `Device.IP.Interface.${ip}.IPv4Address.1.IPAddress`,
  lanMascara: `Device.IP.Interface.${ip}.IPv4Address.1.SubnetMask`,
  dhcpInicio: `Device.DHCPv4.Server.Pool.${pool}.MinAddress`,
  dhcpFim: `Device.DHCPv4.Server.Pool.${pool}.MaxAddress`,
});

/** Linha Wi-Force da Intelbras (firmware Bifrost), manual TR-069 oficial: manual-bifrost.intelbras.com.br/tr069 */
const WAN_IP_ITBS = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1';
const itbs = {
  acessoUsuario: `${UI98}.X_ITBS_Username`,
  acessoSenha: `${UI98}.X_ITBS_UserPassword`,
  remotoLigado: `${WAN_IP_ITBS}.X_ITBS_Remote.WanAccessEnable`,
  remotoPorta: `${WAN_IP_ITBS}.X_ITBS_Remote.WanAccessPort`,
  upnp: `${WAN_IP_ITBS}.X_ITBS_EnabledUpnpp`,
  wanIpv6: `${WAN_IP_ITBS}.X_ITBS_EnabledIPv6`,
  dhcpConcessao: `${LAN98}.DHCPLeaseTime`,
};
const WLAN98 = (n) => `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}`;
/** Rádio Wi-Fi da linha Wi-Force na instância n (Bandwidth, Standard e X_ITBS_PasswordCrypto do manual). */
const radioItbs = (f, n, { modo = true } = {}) => ({
  [`wifi${f}Largura`]: `${WLAN98(n)}.Bandwidth`,
  ...(modo ? { [`wifi${f}Modo`]: `${WLAN98(n)}.Standard` } : {}),
  [`wifi${f}Seguranca`]: `${WLAN98(n)}.X_ITBS_PasswordCrypto`,
  [`wifi${f}Visivel`]: `${WLAN98(n)}.SSIDAdvertisementEnabled`,
});
/**
 * Rádio Wi-Fi ZTE na instância n (hipótese): largura em X_ZTE-COM_BandWidth, modo no Standard e segurança
 * no par TR-098 BeaconType + IEEE11iAuthenticationMode (SAE = WPA3). Nome visível: SSIDAdvertisementEnabled.
 */
const radioZte = (f, n, { modo = true } = {}) => ({
  [`wifi${f}Largura`]: `${WLAN98(n)}.X_ZTE-COM_BandWidth`,
  ...(modo ? { [`wifi${f}Modo`]: `${WLAN98(n)}.Standard` } : {}),
  [`wifi${f}Seguranca`]: { tipo: `${WLAN98(n)}.BeaconType`, autenticacao: `${WLAN98(n)}.IEEE11iAuthenticationMode` },
  [`wifi${f}Visivel`]: `${WLAN98(n)}.SSIDAdvertisementEnabled`,
});
/** Rádio TP-Link na instância n (hipótese): X_TP_Bandwidth, segurança 11i e nome visível. */
const radioTp = (f, n) => ({
  [`wifi${f}Largura`]: `${WLAN98(n)}.X_TP_Bandwidth`,
  [`wifi${f}Seguranca`]: { tipo: `${WLAN98(n)}.BeaconType`, autenticacao: `${WLAN98(n)}.IEEE11iAuthenticationMode` },
  [`wifi${f}Visivel`]: `${WLAN98(n)}.SSIDAdvertisementEnabled`,
});
const segZte = {
  wpa2: { tipo: '11i', autenticacao: 'PSKAuthentication' },
  'wpa2-wpa3': { tipo: '11i', autenticacao: 'PSKandSAEAuthentication' },
  wpa3: { tipo: '11i', autenticacao: 'SAEAuthentication' },
};

const MAPA = [
  {
    id: 'intelbras-w4-300f', marca: 'Intelbras', modelo: 'W4-300F', dados: 'TR-098',
    fabricante: /intelbras/i, produto: /^W4-300F$/i,
    situacao: 'simulador',
    caminhos: { ...itbs, ...lan98, ...ppp98(2), ...dnsHora98, ...radioItbs('24', 1, { modo: false }) },
    traducao: {
      wifi24Largura: { 20: '20MHz', auto: '20/40MHz' },
      wifi24Seguranca: { wpa2: 'WPA2' },
    },
    hipoteses: ['acessoUsuario', 'acessoSenha', 'remotoLigado', 'remotoPorta', 'upnp', 'wanIpv6', 'fuso', 'dhcpConcessao', 'wifi24Visivel'],
    notas: [
      'Linha Wi-Force (firmware Bifrost): caminhos do manual TR-069 oficial da Intelbras (X_ITBS_*). O manual vale para a linha; confirmar no W4-300F real.',
      'PPPoE na WANConnectionDevice.2 (a 1 é a conexão de gerência do firmware), do levantamento do 1.33.19.',
      'Usuário e senha da tela (X_ITBS_Username/X_ITBS_UserPassword) e acesso remoto (X_ITBS_Remote na WANIPConnection.1): do manual. O levantamento do 1.33.19 não mostrou esses campos porque o firmware recusa a leitura da raiz; use "Ler do roteador": campo que ele não tiver aparece como não informado e não é enviado.',
      'Wi-Fi só 2,4 GHz (WLANConfiguration.1): largura 20MHz ou 20/40MHz (Bandwidth) e segurança WPA2 (X_ITBS_PasswordCrypto). Modo fica fora: o W4-300F é só b/g/n.',
      'Hipóteses: nome visível (SSIDAdvertisementEnabled, padrão TR-098), concessão do DHCP (DHCPLeaseTime) e fuso (LocalTimeZone) não estão no manual.',
      'Fora: origem do acesso remoto (o manual usa WanAccessRangeEnable + início/fim; entra depois do teste real) e VLAN (não documentada).',
    ],
  },
  {
    // Wi-Force W6-1500 (Wi-Fi 6, AX1500, dual band). O ProductClass que ele manda no Inform ainda não foi
    // visto: aceita o próprio nome OU um genérico ("IGD") com o ModelName W6-1500. Nunca casa com o W4-300F.
    id: 'intelbras-w6-1500', marca: 'Intelbras', modelo: 'W6-1500', dados: 'TR-098',
    fabricante: /intelbras/i, produto: /^W6[ _-]?1500$/i,
    reconhecer: [{ produto: /^W6[ _-]?1500$/i }, { produto: /^(IGD|Wi-?Force)$/i, nomeModelo: /^(Wi-?Force )?W6[ _-]?1500$/i }],
    situacao: 'simulador',
    caminhos: { ...itbs, ...lan98, ...ppp98(1), ...dnsHora98, ...radioItbs('24', 2), ...radioItbs('5', 1) },
    traducao: {
      wifi24Largura: { 20: '20MHz', auto: '20/40MHz' },
      wifi5Largura: { 20: '20MHz', 40: '20/40MHz', 80: '20/40/80MHz' },
      wifi24Modo: { bgn: 'b,g,n', bgnax: 'b,g,n,ax' },
      wifi5Modo: { anac: 'a,n,ac', anacax: 'a,n,ac,ax' },
      wifi24Seguranca: { wpa2: 'WPA2', 'wpa2-wpa3': 'WPA2/WPA3' },
      wifi5Seguranca: { wpa2: 'WPA2', 'wpa2-wpa3': 'WPA2/WPA3' },
    },
    hipoteses: ['fuso', 'dhcpConcessao', 'wifi24Visivel', 'wifi5Visivel', 'wifi24Modo', 'wifi5Modo'],
    notas: [
      'Reconhecido por fabricante Intelbras + ProductClass "W6-1500", ou ProductClass genérico (IGD/WiForce) + ModelName "W6-1500". O W4-300F (outro nome) nunca casa aqui.',
      'Linha Wi-Force (firmware Bifrost, TR-098): caminhos do manual TR-069 oficial da Intelbras. Na lista de modelos homologados de um ACS comercial, o W6-1500 aparece com firmware 1.30.20 e TR-098. Há firmware com TR-181: se o roteador vier com "Device.", ele fica fora do mapa (não casa) até entrar uma entrada TR-181.',
      'Wi-Fi: WLANConfiguration.1 = 5 GHz e .2 = 2,4 GHz (manual). Largura: 20MHz, 20/40MHz e, no 5 GHz, 20/40/80MHz (o AX1500 não tem 160 MHz). Segurança: WPA2 ou WPA2/WPA3 (o manual não lista WPA3 sozinho).',
      'Modo: o manual mostra "b,g,n,ax" e "a,n,ac,ax"; "b,g,n" e "a,n,ac" (sem Wi-Fi 6) são hipótese.',
      'PPPoE na WANConnectionDevice.1 (manual). Acesso remoto, UPnP e IPv6 na WANIPConnection.1 (X_ITBS_Remote, X_ITBS_EnabledUpnpp, X_ITBS_EnabledIPv6), como no manual.',
      'Hipóteses: nome visível (SSIDAdvertisementEnabled), concessão do DHCP (DHCPLeaseTime) e fuso (LocalTimeZone) não estão no manual.',
      'Fora: origem do acesso remoto (WanAccessRange*, depois do teste real), VLAN (não documentada) e reserva de IP no DHCP (precisa criar objeto no roteador).',
    ],
  },
  {
    id: 'huawei-eg8145v5', marca: 'Huawei', modelo: 'EG8145V5', dados: 'TR-098',
    fabricante: /huawei/i, produto: /^EG8145V5$/i,
    situacao: 'simulador',
    caminhos: {
      acessoUsuario: `${UI98}.X_HW_WebUserInfo.2.UserName`,
      acessoSenha: `${UI98}.X_HW_WebUserInfo.2.Password`,
      remotoLigado: 'InternetGatewayDevice.X_HW_Security.AclServices.HTTPWanEnable',
      ...lan98, ...ppp98(1), ...dnsHora98,
    },
    notas: [
      'Usuário de tela: instância 2 do X_HW_WebUserInfo (a 1 costuma ser a conta do provedor). Confirmar no real.',
      'Acesso remoto pelo X_HW_Security.AclServices: liga e desliga; a porta não é configurável por este campo.',
    ],
  },
  {
    id: 'zte-h199a', marca: 'ZTE', modelo: 'H199A', dados: 'TR-098',
    fabricante: /^zte/i, produto: /^(ZXHN[ _-]?)?H199A$/i,
    situacao: 'simulador',
    caminhos: {
      acessoUsuario: `${UI98}.X_ZTE-COM_WebUserInfo.AdminName`,
      acessoSenha: `${UI98}.X_ZTE-COM_WebUserInfo.AdminPassword`,
      ...remoto98,
      remotoOrigem: {
        inicio: 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MinSrcIp',
        fim: 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MaxSrcIp',
      },
      ...lan98, ...ppp98(1), ...dnsHora98,
      dhcpConcessao: `${LAN98}.DHCPLeaseTime`,
      wanVlan: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.X_ZTE-COM_WANGponLinkConfig.VLANIDMark',
      // Wi-Fi 5 (sem ax): SSID 1 = 2,4 GHz e 5 = 5 GHz; modo fica fora (só uma opção)
      ...radioZte('24', 1, { modo: false }), ...radioZte('5', 5, { modo: false }),
    },
    traducao: {
      wifi24Largura: { 20: '20MHz', 40: '40MHz', auto: 'Auto' },
      wifi5Largura: { 20: '20MHz', 40: '40MHz', 80: '80MHz', auto: 'Auto' },
      wifi24Seguranca: { wpa2: segZte.wpa2 },
      wifi5Seguranca: { wpa2: segZte.wpa2 },
    },
    hipoteses: ['acessoUsuario', 'acessoSenha', 'remotoOrigem', 'wanVlan', 'wifi24Largura', 'wifi5Largura', 'wifi24Seguranca', 'wifi5Seguranca'],
    notas: [
      'Reconhecido por fabricante ZTE + ProductClass "H199A" ou "ZXHN H199A" (como os H199A reais aparecem na Central). O F6600P (outro ProductClass) nunca casa aqui.',
      'Origem liberada pela regra 1 do X_ZTE-COM_ServiceControl (faixa de IP de/até). Vazio = qualquer origem.',
      'O simulador recusa faixa de DHCP fora da rede local (como o firmware costuma fazer).',
      'Rede principal: SSID 1 (2,4 GHz) e SSID 5 (5 GHz), como nas ONTs ZTE de 8 SSIDs.',
      'Hipóteses (sem fonte pública para o H199A): X_ZTE-COM_WebUserInfo, X_ZTE-COM_WANGponLinkConfig.VLANIDMark (VLAN da conexão 1), X_ZTE-COM_BandWidth (largura) e segurança pelo par BeaconType + IEEE11iAuthenticationMode (só WPA2: o H199A é Wi-Fi 5).',
      'Fora: UPnP e IPv6 (nomes ZTE não encontrados), modo do Wi-Fi (o H199A só tem b/g/n e a/n/ac) e reserva de IP no DHCP.',
    ],
  },
  {
    // ONT XGS-PON/GPON Wi-Fi 6 (AX3000). ProductClass próprio "F6600P": nunca casa com o H199A.
    id: 'zte-f6600p', marca: 'ZTE', modelo: 'F6600P', dados: 'TR-098',
    fabricante: /^zte/i, produto: /^(ZXHN[ _-]?)?F6600P$/i,
    reconhecer: [{ produto: /^(ZXHN[ _-]?)?F6600P$/i }, { produto: /^(IGD|ONT|ZXHN)$/i, nomeModelo: /^(ZXHN )?F6600P$/i }],
    situacao: 'simulador',
    caminhos: {
      acessoUsuario: 'InternetGatewayDevice.User.1.Username',
      acessoSenha: 'InternetGatewayDevice.User.1.Password',
      remotoLigado: 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.Enable',
      remotoOrigem: {
        inicio: 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.IPStart',
        fim: 'InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.IPEnd',
      },
      ...lan98, ...ppp98(1), ...dnsHora98,
      dhcpConcessao: `${LAN98}.DHCPLeaseTime`,
      wanVlan: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_ZTE-COM_VLANID',
      ...radioZte('24', 1), ...radioZte('5', 5),
    },
    traducao: {
      wifi24Largura: { 20: '20MHz', 40: '40MHz', auto: 'Auto' },
      wifi5Largura: { 20: '20MHz', 40: '40MHz', 80: '80MHz', 160: '160MHz', auto: 'Auto' },
      wifi24Modo: { bgn: 'b,g,n', bgnax: 'b,g,n,ax' },
      wifi5Modo: { anac: 'a,n,ac', anacax: 'a,n,ac,ax' },
      wifi24Seguranca: segZte,
      wifi5Seguranca: segZte,
    },
    hipoteses: ['acessoUsuario', 'acessoSenha', 'remotoLigado', 'remotoOrigem', 'wanVlan', 'wifi24Largura', 'wifi5Largura', 'wifi24Modo', 'wifi5Modo', 'wifi24Seguranca', 'wifi5Seguranca', 'fuso'],
    notas: [
      'Reconhecido por fabricante ZTE + ProductClass "F6600P" (como o F6600P real aparece na Central), "ZXHN F6600P" (ou genérico + ModelName F6600P). O H199A (outro ProductClass) nunca casa aqui.',
      'TR-098 na lista de modelos homologados de um ACS comercial (a ficha também cita TR-181: se vier "Device.", fica fora do mapa até ter entrada TR-181).',
      'Rede principal: SSID 1 (2,4 GHz) e SSID 5 (5 GHz), como relatado no fórum do GenieACS para ONTs ZTE.',
      'Conta da tela em InternetGatewayDevice.User.1 e acesso remoto pela regra 1 do X_ZTE-COM_ServiceControl (Enable, IPStart/IPEnd), nomes relatados no fórum do GenieACS para ONTs ZTE recentes: hipótese até o teste real. A porta do acesso remoto não é configurável por esse caminho.',
      'VLAN da internet em WANPPPConnection.1.X_ZTE-COM_VLANID (fórum, outra ONT ZTE): hipótese.',
      'Wi-Fi 6 (AX3000): largura até 160 MHz no 5 GHz, modo com ax e WPA2/WPA3/WPA3. X_ZTE-COM_BandWidth e o par BeaconType + IEEE11iAuthenticationMode (SAE) são hipóteses.',
      'Fora: UPnP e IPv6 (nomes ZTE não encontrados) e reserva de IP no DHCP (precisa criar objeto no roteador).',
    ],
  },
  {
    id: 'exemplo-ex-ax3000', marca: 'Exemplo Networks', modelo: 'EX-AX3000', dados: 'TR-181',
    fabricante: /exemplo/i, produto: /^EX-AX3000$/i,
    situacao: 'simulador',
    caminhos: { ...usuario181, ...remoto181, ...lan181(1), ...ppp181, ...dnsHora181(1) },
    notas: ['TR-181 padrão: Device.Users, Device.UserInterface.RemoteAccess; rede local no IP.Interface.1.'],
  },
  {
    id: 'exemplo-ex-be9000', marca: 'Exemplo Networks', modelo: 'EX-BE9000', dados: 'TR-181',
    fabricante: /exemplo/i, produto: /^EX-BE9000$/i,
    situacao: 'simulador',
    caminhos: { ...usuario181, ...remoto181, ...lan181(2), ...ppp181, ...dnsHora181(1) },
    notas: ['TR-181 com WAN no IP.Interface.1: a rede local é o IP.Interface.2 (o número muda por modelo).', 'Fuso fora do mapa: no TR-181 o LocalTimeZone é no formato POSIX (ex.: <-03>3), diferente do TR-098.'],
  },
  {
    // Archer C20 v5 real (ficha do provedor STARNET): ProductClass "IGD" é genérico (outros TP-Link e outras
    // marcas usam o mesmo), então o reconhecimento exige também o modelo e o hardware v5.
    id: 'tplink-archer-c20-v5', marca: 'TP-Link', modelo: 'Archer C20 v5', dados: 'TR-098',
    fabricante: /^tp-?link$/i, produto: /^(IGD|Archer[ _-]?C20)$/i, nomeModelo: /^Archer[ _-]?C20$/i, hardware: /^Archer[ _-]?C20 v5(\s|$)/i,
    situacao: 'simulador',
    caminhos: {
      acessoUsuario: 'InternetGatewayDevice.X_TP_UserCfg.AdminName',
      acessoSenha: 'InternetGatewayDevice.X_TP_UserCfg.AdminPwd',
      ...remoto98,
      remotoOrigem: {
        inicio: `${UI98}.RemoteAccess.X_TP_StartIP`,
        fim: `${UI98}.RemoteAccess.X_TP_EndIP`,
      },
      ...lan98, ...ppp98(1), ...dnsHora98,
      // 1.13.0 (hipótese): concessão do DHCP, UPnP e rádios (WLAN 1 = 2,4 GHz, 2 = 5 GHz)
      dhcpConcessao: `${LAN98}.DHCPLeaseTime`,
      upnp: 'InternetGatewayDevice.X_TP_UPnP.Enable',
      ...radioTp('24', 1), ...radioTp('5', 2),
    },
    traducao: {
      wifi24Largura: { 20: '20M', 40: '40M', auto: 'Auto' },
      wifi5Largura: { 20: '20M', 40: '40M', 80: '80M', auto: 'Auto' },
      wifi24Seguranca: { wpa2: { tipo: '11i', autenticacao: 'PSKAuthentication' } },
      wifi5Seguranca: { wpa2: { tipo: '11i', autenticacao: 'PSKAuthentication' } },
    },
    hipoteses: ['acessoUsuario', 'acessoSenha', 'remotoOrigem', 'dhcpConcessao', 'upnp', 'wifi24Largura', 'wifi5Largura', 'wifi24Seguranca', 'wifi5Seguranca'],
    notas: [
      'Reconhecido por fabricante TP-Link + ProductClass IGD + modelo "Archer C20" + hardware "Archer C20 v5". Outro "IGD" (outro modelo, outra versão ou sem modelo informado) fica fora do mapa.',
      'Dados do aparelho real: firmware 3.16.0 0.9.1 v6038.0 Build 190617 Rel.36175n, OUI CC32E5, PPPoE, IP de internet em CGNAT (100.64.x).',
      'Usuário e senha da tela pelo X_TP_UserCfg e origem liberada pelo X_TP_StartIP/EndIP: hipóteses de nome (não há documentação pública). Use "Ler do roteador" no real: campo que ele não tiver aparece como não informado e não é enviado.',
      'Acesso remoto, rede local, PPPoE (WANConnectionDevice.1), DNS e hora pelos caminhos TR-098 padrão.',
      '1.13.0 (hipóteses, sem documentação pública da TP-Link): largura do canal em X_TP_Bandwidth (20M/40M/80M/Auto), UPnP em X_TP_UPnP.Enable, segurança WPA2 pelo par TR-098 BeaconType + IEEE11iAuthenticationMode, nome visível (SSIDAdvertisementEnabled) e concessão do DHCP (DHCPLeaseTime). WLAN 1 = 2,4 GHz e 2 = 5 GHz, como na ficha do aparelho real.',
      'Fora: modo do Wi-Fi (o C20 é Wi-Fi 5: só b/g/n e a/n/ac), WPA3 (não tem), VLAN, IPv6 e reserva de IP no DHCP.',
    ],
  },
  {
    id: 'tplink-ec220-g5', marca: 'TP-Link', modelo: 'EC220-G5', dados: 'TR-098',
    fabricante: /tp-?link/i, produto: /^EC220/i,
    situacao: 'nao-testada',
    caminhos: { ...remoto98, ...lan98, ...ppp98(1), ...dnsHora98 },
    notas: ['Caminhos TR-098 padrão, ainda sem teste. Alteração bloqueada até testar no laboratório.'],
  },
];

const SITUACOES = {
  'nao-testada': 'Não testada',
  simulador: 'Testada no simulador',
  real: 'Testada em roteador real',
};

/**
 * Entrada do mapa para o roteador, ou null. id: { fabricante, produto (ProductClass), nomeModelo
 * (DeviceInfo.ModelName), hardware (DeviceInfo.HardwareVersion), dados ("TR-098" | "TR-181") }.
 * Aceita também a forma antiga acharMapa(fabricante, produto, dados).
 */
function acharMapa(id, produto, dados) {
  const x = id && typeof id === 'object' ? id : { fabricante: id, produto, dados };
  const bate = (re, v) => !re || (v != null && String(v) !== '' && re.test(String(v)));
  const forma = (f) => f.produto.test(String(x.produto || '')) && bate(f.nomeModelo, x.nomeModelo) && bate(f.hardware, x.hardware);
  return MAPA.find((m) => m.fabricante.test(String(x.fabricante || '')) && (m.reconhecer || [m]).some(forma)
    && (!x.dados || m.dados === x.dados)) || null;
}

module.exports = { MAPA, SITUACOES, acharMapa };
