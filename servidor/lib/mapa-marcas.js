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

const MAPA = [
  {
    id: 'intelbras-w4-300f', marca: 'Intelbras', modelo: 'W4-300F', dados: 'TR-098',
    fabricante: /intelbras/i, produto: /^W4-300F$/i,
    situacao: 'simulador',
    caminhos: { ...remoto98, ...lan98, ...ppp98(2), ...dnsHora98 },
    notas: [
      'PPPoE na WANConnectionDevice.2 (a 1 é a conexão de gerência do firmware).',
      'Usuário e senha da tela do roteador: o firmware 1.33.19 não mostrou o campo pelo TR-069 no levantamento; fica fora até achar o caminho no equipamento real.',
      'Sem o campo de senha, o painel não liga o acesso remoto (só desliga).',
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
    fabricante: /^zte/i, produto: /^H199A$/i,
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
    },
    notas: [
      'Origem liberada pela regra 1 do X_ZTE-COM_ServiceControl (faixa de IP de/até). Vazio = qualquer origem.',
      'O simulador recusa faixa de DHCP fora da rede local (como o firmware costuma fazer).',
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
    },
    notas: [
      'Reconhecido por fabricante TP-Link + ProductClass IGD + modelo "Archer C20" + hardware "Archer C20 v5". Outro "IGD" (outro modelo, outra versão ou sem modelo informado) fica fora do mapa.',
      'Dados do aparelho real: firmware 3.16.0 0.9.1 v6038.0 Build 190617 Rel.36175n, OUI CC32E5, PPPoE, IP de internet em CGNAT (100.64.x).',
      'Usuário e senha da tela pelo X_TP_UserCfg e origem liberada pelo X_TP_StartIP/EndIP: hipóteses de nome (não há documentação pública). Use "Ler do roteador" no real: campo que ele não tiver aparece como não informado e não é enviado.',
      'Acesso remoto, rede local, PPPoE (WANConnectionDevice.1), DNS e hora pelos caminhos TR-098 padrão.',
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
  return MAPA.find((m) => m.fabricante.test(String(x.fabricante || '')) && m.produto.test(String(x.produto || ''))
    && bate(m.nomeModelo, x.nomeModelo) && bate(m.hardware, x.hardware) && (!x.dados || m.dados === x.dados)) || null;
}

module.exports = { MAPA, SITUACOES, acharMapa };
