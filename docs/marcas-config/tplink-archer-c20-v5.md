# TP-Link Archer C20 v5 (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.12.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** TP-Link IGD (CC32E5LAB0001, provedor starnet)
- **Como o painel reconhece:** fabricante `^tp-?link$`, ProductClass `^(IGD|Archer[ _-]?C20)$`, modelo (DeviceInfo.ModelName) `^Archer[ _-]?C20$`, hardware (DeviceInfo.HardwareVersion) `^Archer[ _-]?C20 v5(\s|$)`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 |
|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.X_TP_UserCfg.AdminName` |
| Senha da tela do roteador | `InternetGatewayDevice.X_TP_UserCfg.AdminPwd` |
| Acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Enable` |
| Porta do acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Port` |
| Origem liberada | de `InternetGatewayDevice.UserInterface.RemoteAccess.X_TP_StartIP` até `InternetGatewayDevice.UserInterface.RemoteAccess.X_TP_EndIP` |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` |
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, pppoeUsuario, pppoeSenha, dnsLan, ntpServidor, fuso)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.0.0/24.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com login ou senha errados, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, fuso, pppoeSenha: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Reconhecido por fabricante TP-Link + ProductClass IGD + modelo "Archer C20" + hardware "Archer C20 v5". Outro "IGD" (outro modelo, outra versão ou sem modelo informado) fica fora do mapa.
- Dados do aparelho real: firmware 3.16.0 0.9.1 v6038.0 Build 190617 Rel.36175n, OUI CC32E5, PPPoE, IP de internet em CGNAT (100.64.x).
- Usuário e senha da tela pelo X_TP_UserCfg e origem liberada pelo X_TP_StartIP/EndIP: hipóteses de nome (não há documentação pública). Use "Ler do roteador" no real: campo que ele não tiver aparece como não informado e não é enviado.
- Acesso remoto, rede local, PPPoE (WANConnectionDevice.1), DNS e hora pelos caminhos TR-098 padrão.

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh Archer C20 v5` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
