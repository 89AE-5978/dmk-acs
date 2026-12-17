# Intelbras W6-1500 (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** Intelbras W6-1500 (ITBS6LAB0001, provedor starnet)
- **Como o painel reconhece:** fabricante `intelbras` e ProductClass `^W6[ _-]?1500$`, ou ProductClass `^(IGD|Wi-?Force)$` + modelo (DeviceInfo.ModelName) `^(Wi-?Force )?W6[ _-]?1500$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.UserInterface.X_ITBS_Username` | fonte |
| Senha da tela do roteador | `InternetGatewayDevice.UserInterface.X_ITBS_UserPassword` | fonte |
| Acesso remoto | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_Remote.WanAccessEnable` | fonte |
| Porta do acesso remoto | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_Remote.WanAccessPort` | fonte |
| Origem liberada | não mapeado |  |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` | fonte |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` | fonte |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` | fonte |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPLeaseTime` | hipótese |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` | fonte |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` | fonte |
| VLAN da internet | não mapeado |  |
| IPv6 na internet | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_EnabledIPv6` | fonte |
| Largura do canal (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.Bandwidth` (20 MHz = 20MHz; 20/40 MHz automática = 20/40MHz) | fonte |
| Modo do Wi-Fi (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.Standard` (b/g/n (Wi-Fi 4) = b,g,n; b/g/n/ax (Wi-Fi 6) = b,g,n,ax) | hipótese |
| Segurança (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.X_ITBS_PasswordCrypto` (WPA2 (AES) = WPA2; WPA2/WPA3 (misto) = WPA2/WPA3) | fonte |
| Nome da rede visível (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.SSIDAdvertisementEnabled` | hipótese |
| Largura do canal (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Bandwidth` (20 MHz = 20MHz; 40 MHz = 20/40MHz; 80 MHz = 20/40/80MHz) | fonte |
| Modo do Wi-Fi (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard` (a/n/ac (Wi-Fi 5) = a,n,ac; a/n/ac/ax (Wi-Fi 6) = a,n,ac,ax) | hipótese |
| Segurança (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.X_ITBS_PasswordCrypto` (WPA2 (AES) = WPA2; WPA2/WPA3 (misto) = WPA2/WPA3) | fonte |
| Nome da rede visível (5 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSIDAdvertisementEnabled` | hipótese |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` | fonte |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` | fonte |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` | hipótese |
| UPnP (portas abertas pelos aparelhos) | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_EnabledUpnpp` | fonte |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, dhcpConcessao, pppoeUsuario, pppoeSenha, wanIpv6, wifi24Largura, wifi24Modo, wifi24Seguranca, wifi24Visivel, wifi5Largura, wifi5Modo, wifi5Seguranca, wifi5Visivel, dnsLan, ntpServidor, fuso, upnp)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.2.0/24.
- OK: opção que o modelo não tem recusada (wifi24Largura = 40): Largura do canal (2,4 GHz): o Intelbras W6-1500 não aceita "40 MHz". Opções deste modelo: 20 MHz, 20/40 MHz automática.
- OK: opção que o modelo não tem recusada (wifi24Seguranca = wpa3): Segurança (2,4 GHz): o Intelbras W6-1500 não aceita "WPA3". Opções deste modelo: WPA2 (AES), WPA2/WPA3 (misto).
- OK: opção que o modelo não tem recusada (wifi5Largura = 160): Largura do canal (5 GHz): o Intelbras W6-1500 não aceita "160 MHz". Opções deste modelo: 20 MHz, 40 MHz, 80 MHz.
- OK: opção que o modelo não tem recusada (wifi5Seguranca = wpa3): Segurança (5 GHz): o Intelbras W6-1500 não aceita "WPA3". Opções deste modelo: WPA2 (AES), WPA2/WPA3 (misto).
- OK: mudar o rádio do Wi-Fi pede o aviso antes: Mudar o rádio do Wi-Fi derruba por alguns segundos os aparelhos conectados. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar, e com o nome escondido o cliente precisa digitá-lo. Confirme o aviso para seguir.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoSenha, remotoLigado, remotoPorta, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanIpv6, upnp, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi24Modo, wifi24Seguranca, wifi5Largura, wifi5Modo, wifi5Seguranca
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanIpv6, upnp, wifi24Visivel, wifi5Visivel, wifi24Largura, wifi24Modo, wifi24Seguranca, wifi5Largura, wifi5Modo, wifi5Seguranca: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Reconhecido por fabricante Intelbras + ProductClass "W6-1500", ou ProductClass genérico (IGD/WiForce) + ModelName "W6-1500". O W4-300F (outro nome) nunca casa aqui.
- Linha Wi-Force (firmware Bifrost, TR-098): caminhos do manual TR-069 oficial da Intelbras. Na lista de modelos homologados de um ACS comercial, o W6-1500 aparece com firmware 1.30.20 e TR-098. Há firmware com TR-181: se o roteador vier com "Device.", ele fica fora do mapa (não casa) até entrar uma entrada TR-181.
- Wi-Fi: WLANConfiguration.1 = 5 GHz e .2 = 2,4 GHz (manual). Largura: 20MHz, 20/40MHz e, no 5 GHz, 20/40/80MHz (o AX1500 não tem 160 MHz). Segurança: WPA2 ou WPA2/WPA3 (o manual não lista WPA3 sozinho).
- Modo: o manual mostra "b,g,n,ax" e "a,n,ac,ax"; "b,g,n" e "a,n,ac" (sem Wi-Fi 6) são hipótese.
- PPPoE na WANConnectionDevice.1 (manual). Acesso remoto, UPnP e IPv6 na WANIPConnection.1 (X_ITBS_Remote, X_ITBS_EnabledUpnpp, X_ITBS_EnabledIPv6), como no manual.
- Hipóteses: nome visível (SSIDAdvertisementEnabled), concessão do DHCP (DHCPLeaseTime) e fuso (LocalTimeZone) não estão no manual.
- Fora: origem do acesso remoto (WanAccessRange*, depois do teste real), VLAN (não documentada) e reserva de IP no DHCP (precisa criar objeto no roteador).

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh W6-1500` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
