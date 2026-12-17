# ZTE F6600P (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** ZTE F6600P (ZTEXLAB00066, provedor starnet)
- **Como o painel reconhece:** fabricante `^zte` e ProductClass `^(ZXHN[ _-]?)?F6600P$`, ou ProductClass `^(IGD|ONT|ZXHN)$` + modelo (DeviceInfo.ModelName) `^(ZXHN )?F6600P$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.User.1.Username` | hipótese |
| Senha da tela do roteador | `InternetGatewayDevice.User.1.Password` | hipótese |
| Acesso remoto | `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.Enable` | hipótese |
| Porta do acesso remoto | não mapeado |  |
| Origem liberada | de `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.IPStart` até `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.IPEnd` | hipótese |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` | fonte |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` | fonte |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` | fonte |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPLeaseTime` | fonte |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` | fonte |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` | fonte |
| VLAN da internet | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_ZTE-COM_VLANID` | hipótese |
| IPv6 na internet | não mapeado |  |
| Largura do canal (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.X_ZTE-COM_BandWidth` (20 MHz = 20MHz; 40 MHz = 40MHz; 20/40 MHz automática = Auto) | hipótese |
| Modo do Wi-Fi (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard` (b/g/n (Wi-Fi 4) = b,g,n; b/g/n/ax (Wi-Fi 6) = b,g,n,ax) | hipótese |
| Segurança (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.BeaconType` + `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.IEEE11iAuthenticationMode` (WPA2 (AES) = 11i+PSKAuthentication; WPA2/WPA3 (misto) = 11i+PSKandSAEAuthentication; WPA3 = 11i+SAEAuthentication) | hipótese |
| Nome da rede visível (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSIDAdvertisementEnabled` | fonte |
| Largura do canal (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.X_ZTE-COM_BandWidth` (20 MHz = 20MHz; 40 MHz = 40MHz; 80 MHz = 80MHz; 160 MHz = 160MHz; Automática = Auto) | hipótese |
| Modo do Wi-Fi (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Standard` (a/n/ac (Wi-Fi 5) = a,n,ac; a/n/ac/ax (Wi-Fi 6) = a,n,ac,ax) | hipótese |
| Segurança (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.BeaconType` + `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.IEEE11iAuthenticationMode` (WPA2 (AES) = 11i+PSKAuthentication; WPA2/WPA3 (misto) = 11i+PSKandSAEAuthentication; WPA3 = 11i+SAEAuthentication) | hipótese |
| Nome da rede visível (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSIDAdvertisementEnabled` | fonte |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` | fonte |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` | fonte |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` | hipótese |
| UPnP (portas abertas pelos aparelhos) | não mapeado |  |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dhcpConcessao, pppoeUsuario, pppoeSenha, wanVlan, wifi24Largura, wifi24Modo, wifi24Seguranca, wifi24Visivel, wifi5Largura, wifi5Modo, wifi5Seguranca, wifi5Visivel, dnsLan, ntpServidor, fuso)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.3.0/24.
- OK: mudar a VLAN pede o aviso antes: Mudar a VLAN ou o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: mudar o rádio do Wi-Fi pede o aviso antes: Mudar o rádio do Wi-Fi derruba por alguns segundos os aparelhos conectados. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar, e com o nome escondido o cliente precisa digitá-lo. Confirme o aviso para seguir.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoSenha, remotoLigado, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanVlan, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi24Modo, wifi24Seguranca, wifi5Largura, wifi5Modo, wifi5Seguranca
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanVlan, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi24Modo, wifi24Seguranca, wifi5Largura, wifi5Modo, wifi5Seguranca: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Reconhecido por fabricante ZTE + ProductClass "F6600P" (como o F6600P real aparece na Central), "ZXHN F6600P" (ou genérico + ModelName F6600P). O H199A (outro ProductClass) nunca casa aqui.
- TR-098 na lista de modelos homologados de um ACS comercial (a ficha também cita TR-181: se vier "Device.", fica fora do mapa até ter entrada TR-181).
- Rede principal: SSID 1 (2,4 GHz) e SSID 5 (5 GHz), como relatado no fórum do GenieACS para ONTs ZTE.
- Conta da tela em InternetGatewayDevice.User.1 e acesso remoto pela regra 1 do X_ZTE-COM_ServiceControl (Enable, IPStart/IPEnd), nomes relatados no fórum do GenieACS para ONTs ZTE recentes: hipótese até o teste real. A porta do acesso remoto não é configurável por esse caminho.
- VLAN da internet em WANPPPConnection.1.X_ZTE-COM_VLANID (fórum, outra ONT ZTE): hipótese.
- Wi-Fi 6 (AX3000): largura até 160 MHz no 5 GHz, modo com ax e WPA2/WPA3/WPA3. X_ZTE-COM_BandWidth e o par BeaconType + IEEE11iAuthenticationMode (SAE) são hipóteses.
- Fora: UPnP e IPv6 (nomes ZTE não encontrados) e reserva de IP no DHCP (precisa criar objeto no roteador).

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh F6600P` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
