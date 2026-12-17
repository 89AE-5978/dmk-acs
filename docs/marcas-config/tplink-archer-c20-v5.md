# TP-Link Archer C20 v5 (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** TP-Link IGD (CC32E5LAB0001, provedor starnet)
- **Como o painel reconhece:** fabricante `^tp-?link$` e ProductClass `^(IGD|Archer[ _-]?C20)$` + modelo (DeviceInfo.ModelName) `^Archer[ _-]?C20$` + hardware (DeviceInfo.HardwareVersion) `^Archer[ _-]?C20 v5(\s|$)`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.X_TP_UserCfg.AdminName` | hipótese |
| Senha da tela do roteador | `InternetGatewayDevice.X_TP_UserCfg.AdminPwd` | hipótese |
| Acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Enable` | fonte |
| Porta do acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Port` | fonte |
| Origem liberada | de `InternetGatewayDevice.UserInterface.RemoteAccess.X_TP_StartIP` até `InternetGatewayDevice.UserInterface.RemoteAccess.X_TP_EndIP` | hipótese |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` | fonte |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` | fonte |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` | fonte |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPLeaseTime` | hipótese |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` | fonte |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` | fonte |
| VLAN da internet | não mapeado |  |
| IPv6 na internet | não mapeado |  |
| Largura do canal (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.X_TP_Bandwidth` (20 MHz = 20M; 40 MHz = 40M; 20/40 MHz automática = Auto) | hipótese |
| Modo do Wi-Fi (2,4 GHz) | não mapeado |  |
| Segurança (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.BeaconType` + `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.IEEE11iAuthenticationMode` (WPA2 (AES) = 11i+PSKAuthentication) | hipótese |
| Nome da rede visível (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSIDAdvertisementEnabled` | fonte |
| Largura do canal (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.X_TP_Bandwidth` (20 MHz = 20M; 40 MHz = 40M; 80 MHz = 80M; Automática = Auto) | hipótese |
| Modo do Wi-Fi (5 GHz) | não mapeado |  |
| Segurança (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.BeaconType` + `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.IEEE11iAuthenticationMode` (WPA2 (AES) = 11i+PSKAuthentication) | hipótese |
| Nome da rede visível (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.SSIDAdvertisementEnabled` | fonte |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` | fonte |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` | fonte |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` | fonte |
| UPnP (portas abertas pelos aparelhos) | `InternetGatewayDevice.X_TP_UPnP.Enable` | hipótese |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dhcpConcessao, pppoeUsuario, pppoeSenha, wifi24Largura, wifi24Seguranca, wifi24Visivel, wifi5Largura, wifi5Seguranca, wifi5Visivel, dnsLan, ntpServidor, fuso, upnp)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.2.0/24.
- OK: opção que o modelo não tem recusada (wifi24Seguranca = wpa2-wpa3): Segurança (2,4 GHz): o TP-Link Archer C20 v5 não aceita "WPA2/WPA3 (misto)". Opções deste modelo: WPA2 (AES).
- OK: opção que o modelo não tem recusada (wifi5Largura = 160): Largura do canal (5 GHz): o TP-Link Archer C20 v5 não aceita "160 MHz". Opções deste modelo: 20 MHz, 40 MHz, 80 MHz, Automática.
- OK: opção que o modelo não tem recusada (wifi5Seguranca = wpa2-wpa3): Segurança (5 GHz): o TP-Link Archer C20 v5 não aceita "WPA2/WPA3 (misto)". Opções deste modelo: WPA2 (AES).
- OK: mudar o rádio do Wi-Fi pede o aviso antes: Mudar o rádio do Wi-Fi derruba por alguns segundos os aparelhos conectados. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar, e com o nome escondido o cliente precisa digitá-lo. Confirme o aviso para seguir.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, upnp, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi5Largura
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, upnp, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi5Largura: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Reconhecido por fabricante TP-Link + ProductClass IGD + modelo "Archer C20" + hardware "Archer C20 v5". Outro "IGD" (outro modelo, outra versão ou sem modelo informado) fica fora do mapa.
- Dados do aparelho real: firmware 3.16.0 0.9.1 v6038.0 Build 190617 Rel.36175n, OUI CC32E5, PPPoE, IP de internet em CGNAT (100.64.x).
- Usuário e senha da tela pelo X_TP_UserCfg e origem liberada pelo X_TP_StartIP/EndIP: hipóteses de nome (não há documentação pública). Use "Ler do roteador" no real: campo que ele não tiver aparece como não informado e não é enviado.
- Acesso remoto, rede local, PPPoE (WANConnectionDevice.1), DNS e hora pelos caminhos TR-098 padrão.
- 1.13.0 (hipóteses, sem documentação pública da TP-Link): largura do canal em X_TP_Bandwidth (20M/40M/80M/Auto), UPnP em X_TP_UPnP.Enable, segurança WPA2 pelo par TR-098 BeaconType + IEEE11iAuthenticationMode, nome visível (SSIDAdvertisementEnabled) e concessão do DHCP (DHCPLeaseTime). WLAN 1 = 2,4 GHz e 2 = 5 GHz, como na ficha do aparelho real.
- Fora: modo do Wi-Fi (o C20 é Wi-Fi 5: só b/g/n e a/n/ac), WPA3 (não tem), VLAN, IPv6 e reserva de IP no DHCP.

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh Archer C20 v5` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
