# ZTE H199A (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** ZTE H199A (ZTEGLAB00001, provedor starnet)
- **Como o painel reconhece:** fabricante `^zte` e ProductClass `^(ZXHN[ _-]?)?H199A$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.AdminName` | hipótese |
| Senha da tela do roteador | `InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.AdminPassword` | hipótese |
| Acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Enable` | fonte |
| Porta do acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Port` | fonte |
| Origem liberada | de `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MinSrcIp` até `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MaxSrcIp` | hipótese |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` | fonte |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` | fonte |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` | fonte |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPLeaseTime` | fonte |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` | fonte |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` | fonte |
| VLAN da internet | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.X_ZTE-COM_WANGponLinkConfig.VLANIDMark` | hipótese |
| IPv6 na internet | não mapeado |  |
| Largura do canal (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.X_ZTE-COM_BandWidth` (20 MHz = 20MHz; 40 MHz = 40MHz; 20/40 MHz automática = Auto) | hipótese |
| Modo do Wi-Fi (2,4 GHz) | não mapeado |  |
| Segurança (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.BeaconType` + `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.IEEE11iAuthenticationMode` (WPA2 (AES) = 11i+PSKAuthentication) | hipótese |
| Nome da rede visível (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSIDAdvertisementEnabled` | fonte |
| Largura do canal (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.X_ZTE-COM_BandWidth` (20 MHz = 20MHz; 40 MHz = 40MHz; 80 MHz = 80MHz; Automática = Auto) | hipótese |
| Modo do Wi-Fi (5 GHz) | não mapeado |  |
| Segurança (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.BeaconType` + `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.IEEE11iAuthenticationMode` (WPA2 (AES) = 11i+PSKAuthentication) | hipótese |
| Nome da rede visível (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSIDAdvertisementEnabled` | fonte |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` | fonte |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` | fonte |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` | fonte |
| UPnP (portas abertas pelos aparelhos) | não mapeado |  |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dhcpConcessao, pppoeUsuario, pppoeSenha, wanVlan, wifi24Largura, wifi24Seguranca, wifi24Visivel, wifi5Largura, wifi5Seguranca, wifi5Visivel, dnsLan, ntpServidor, fuso)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.77.0/24.
- OK: mudar a VLAN pede o aviso antes: Mudar a VLAN ou o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: opção que o modelo não tem recusada (wifi24Seguranca = wpa2-wpa3): Segurança (2,4 GHz): o ZTE H199A não aceita "WPA2/WPA3 (misto)". Opções deste modelo: WPA2 (AES).
- OK: opção que o modelo não tem recusada (wifi5Largura = 160): Largura do canal (5 GHz): o ZTE H199A não aceita "160 MHz". Opções deste modelo: 20 MHz, 40 MHz, 80 MHz, Automática.
- OK: opção que o modelo não tem recusada (wifi5Seguranca = wpa2-wpa3): Segurança (5 GHz): o ZTE H199A não aceita "WPA2/WPA3 (misto)". Opções deste modelo: WPA2 (AES).
- OK: mudar o rádio do Wi-Fi pede o aviso antes: Mudar o rádio do Wi-Fi derruba por alguns segundos os aparelhos conectados. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar, e com o nome escondido o cliente precisa digitá-lo. Confirme o aviso para seguir.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoSenha, remotoLigado, remotoPorta, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanVlan, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi5Largura
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanVlan, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi5Largura: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Reconhecido por fabricante ZTE + ProductClass "H199A" ou "ZXHN H199A" (como os H199A reais aparecem na Central). O F6600P (outro ProductClass) nunca casa aqui.
- Origem liberada pela regra 1 do X_ZTE-COM_ServiceControl (faixa de IP de/até). Vazio = qualquer origem.
- O simulador recusa faixa de DHCP fora da rede local (como o firmware costuma fazer).
- Rede principal: SSID 1 (2,4 GHz) e SSID 5 (5 GHz), como nas ONTs ZTE de 8 SSIDs.
- Hipóteses (sem fonte pública para o H199A): X_ZTE-COM_WebUserInfo, X_ZTE-COM_WANGponLinkConfig.VLANIDMark (VLAN da conexão 1), X_ZTE-COM_BandWidth (largura) e segurança pelo par BeaconType + IEEE11iAuthenticationMode (só WPA2: o H199A é Wi-Fi 5).
- Fora: UPnP e IPv6 (nomes ZTE não encontrados), modo do Wi-Fi (o H199A só tem b/g/n e a/n/ac) e reserva de IP no DHCP.

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh H199A` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
