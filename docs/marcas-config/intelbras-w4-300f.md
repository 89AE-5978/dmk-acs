# Intelbras W4-300F (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.12.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** Intelbras W4-300F (ITBS2611A0F1, provedor starnet)
- **Como o painel reconhece:** fabricante `intelbras`, ProductClass `^W4-300F$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 |
|---|---|
| Usuário da tela do roteador | não mapeado |
| Senha da tela do roteador | não mapeado |
| Acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Enable` |
| Porta do acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Port` |
| Origem liberada | não mapeado |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username` |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Password` |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, pppoeUsuario, pppoeSenha, dnsLan, ntpServidor, fuso)
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 10.0.0.0/24.
- OK: ligar acesso remoto sem campo de senha no mapa: recusado (O modelo W4-300F não tem o campo de senha da tela no mapa: sem senha forte o painel não liga o acesso remoto.)
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com login ou senha errados, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: remotoPorta, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha
- OK: aplicar remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel

## Observações

- PPPoE na WANConnectionDevice.2 (a 1 é a conexão de gerência do firmware).
- Usuário e senha da tela do roteador: o firmware 1.33.19 não mostrou o campo pelo TR-069 no levantamento; fica fora até achar o caminho no equipamento real.
- Sem o campo de senha, o painel não liga o acesso remoto (só desliga).

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh W4-300F` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
