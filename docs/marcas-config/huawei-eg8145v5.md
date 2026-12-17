# Huawei EG8145V5 (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** Huawei Technologies Co., Ltd EG8145V5 (48575443A1B2C3D4, provedor starnet)
- **Como o painel reconhece:** fabricante `huawei` e ProductClass `^EG8145V5$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.2.UserName` | fonte |
| Senha da tela do roteador | `InternetGatewayDevice.UserInterface.X_HW_WebUserInfo.2.Password` | fonte |
| Acesso remoto | `InternetGatewayDevice.X_HW_Security.AclServices.HTTPWanEnable` | fonte |
| Porta do acesso remoto | não mapeado |  |
| Origem liberada | não mapeado |  |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` | fonte |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` | fonte |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` | fonte |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | não mapeado |  |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` | fonte |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` | fonte |
| VLAN da internet | não mapeado |  |
| IPv6 na internet | não mapeado |  |
| Largura do canal (2,4 GHz) | não mapeado |  |
| Modo do Wi-Fi (2,4 GHz) | não mapeado |  |
| Segurança (2,4 GHz) | não mapeado |  |
| Nome da rede visível (2,4 GHz) | não mapeado |  |
| Largura do canal (5 GHz) | não mapeado |  |
| Modo do Wi-Fi (5 GHz) | não mapeado |  |
| Segurança (5 GHz) | não mapeado |  |
| Nome da rede visível (5 GHz) | não mapeado |  |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` | fonte |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` | fonte |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` | fonte |
| UPnP (portas abertas pelos aparelhos) | não mapeado |  |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, lanIp, lanMascara, dhcpInicio, dhcpFim, pppoeUsuario, pppoeSenha, dnsLan, ntpServidor, fuso)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.77.0/24.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoSenha, remotoLigado, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Usuário de tela: instância 2 do X_HW_WebUserInfo (a 1 costuma ser a conta do provedor). Confirmar no real.
- Acesso remoto pelo X_HW_Security.AclServices: liga e desliga; a porta não é configurável por este campo.

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh EG8145V5` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
