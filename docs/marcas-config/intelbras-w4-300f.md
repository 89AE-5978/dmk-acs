# Intelbras W4-300F (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** Intelbras W4-300F (ITBS2611A0F1, provedor starnet)
- **Como o painel reconhece:** fabricante `intelbras` e ProductClass `^W4-300F$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.UserInterface.X_ITBS_Username` | hipótese |
| Senha da tela do roteador | `InternetGatewayDevice.UserInterface.X_ITBS_UserPassword` | hipótese |
| Acesso remoto | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_Remote.WanAccessEnable` | hipótese |
| Porta do acesso remoto | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_Remote.WanAccessPort` | hipótese |
| Origem liberada | não mapeado |  |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` | fonte |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` | fonte |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` | fonte |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DHCPLeaseTime` | hipótese |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username` | fonte |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Password` | fonte |
| VLAN da internet | não mapeado |  |
| IPv6 na internet | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_EnabledIPv6` | hipótese |
| Largura do canal (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Bandwidth` (20 MHz = 20MHz; 20/40 MHz automática = 20/40MHz) | fonte |
| Modo do Wi-Fi (2,4 GHz) | não mapeado |  |
| Segurança (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.X_ITBS_PasswordCrypto` (WPA2 (AES) = WPA2) | fonte |
| Nome da rede visível (2,4 GHz) | `InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSIDAdvertisementEnabled` | hipótese |
| Largura do canal (5 GHz) | não mapeado |  |
| Modo do Wi-Fi (5 GHz) | não mapeado |  |
| Segurança (5 GHz) | não mapeado |  |
| Nome da rede visível (5 GHz) | não mapeado |  |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` | fonte |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` | fonte |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` | hipótese |
| UPnP (portas abertas pelos aparelhos) | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_ITBS_EnabledUpnpp` | hipótese |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, dhcpConcessao, pppoeUsuario, pppoeSenha, wanIpv6, wifi24Largura, wifi24Seguranca, wifi24Visivel, dnsLan, ntpServidor, fuso, upnp)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.77.0/24.
- OK: opção que o modelo não tem recusada (wifi24Largura = 40): Largura do canal (2,4 GHz): o Intelbras W4-300F não aceita "40 MHz". Opções deste modelo: 20 MHz, 20/40 MHz automática.
- OK: opção que o modelo não tem recusada (wifi24Seguranca = wpa2-wpa3): Segurança (2,4 GHz): o Intelbras W4-300F não aceita "WPA2/WPA3 (misto)". Opções deste modelo: WPA2 (AES).
- OK: mudar o rádio do Wi-Fi pede o aviso antes: Mudar o rádio do Wi-Fi derruba por alguns segundos os aparelhos conectados. WPA3 e Wi-Fi 6 podem deixar aparelhos antigos sem conectar, e com o nome escondido o cliente precisa digitá-lo. Confirme o aviso para seguir.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoSenha, remotoLigado, remotoPorta, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanIpv6, upnp, wifi24Visivel, wifi24Largura
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha, dhcpConcessao, wanIpv6, upnp, wifi24Visivel, wifi24Largura: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Linha Wi-Force (firmware Bifrost): caminhos do manual TR-069 oficial da Intelbras (X_ITBS_*). O manual vale para a linha; confirmar no W4-300F real.
- PPPoE na WANConnectionDevice.2 (a 1 é a conexão de gerência do firmware), do levantamento do 1.33.19.
- Usuário e senha da tela (X_ITBS_Username/X_ITBS_UserPassword) e acesso remoto (X_ITBS_Remote na WANIPConnection.1): do manual. O levantamento do 1.33.19 não mostrou esses campos porque o firmware recusa a leitura da raiz; use "Ler do roteador": campo que ele não tiver aparece como não informado e não é enviado.
- Wi-Fi só 2,4 GHz (WLANConfiguration.1): largura 20MHz ou 20/40MHz (Bandwidth) e segurança WPA2 (X_ITBS_PasswordCrypto). Modo fica fora: o W4-300F é só b/g/n.
- Hipóteses: nome visível (SSIDAdvertisementEnabled, padrão TR-098), concessão do DHCP (DHCPLeaseTime) e fuso (LocalTimeZone) não estão no manual.
- Fora: origem do acesso remoto (o manual usa WanAccessRangeEnable + início/fim; entra depois do teste real) e VLAN (não documentada).

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh W4-300F` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
