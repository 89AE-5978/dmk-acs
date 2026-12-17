# ZTE H199A (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.11.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** ZTE H199A (ZTEGLAB00001, provedor starnet)

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 |
|---|---|
| Usuário da tela do roteador | `InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.AdminName` |
| Senha da tela do roteador | `InternetGatewayDevice.UserInterface.X_ZTE-COM_WebUserInfo.AdminPassword` |
| Acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Enable` |
| Porta do acesso remoto | `InternetGatewayDevice.UserInterface.RemoteAccess.Port` |
| Origem liberada | de `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MinSrcIp` até `InternetGatewayDevice.Firewall.X_ZTE-COM_ServiceControl.IPV4ServiceControl.1.MaxSrcIp` |
| IP do roteador na rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceIPAddress` |
| Máscara da rede local | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.IPInterface.1.IPInterfaceSubnetMask` |
| DHCP: primeiro endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MinAddress` |
| DHCP: último endereço | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.MaxAddress` |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.1.0/24.
- OK: prévia: acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, dhcpInicio, dhcpFim
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, remotoOrigem, lanIp, lanMascara, dhcpInicio, dhcpFim: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senha não aparece na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- Origem liberada pela regra 1 do X_ZTE-COM_ServiceControl (faixa de IP de/até). Vazio = qualquer origem.
- O simulador recusa faixa de DHCP fora da rede local (como o firmware costuma fazer).

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh H199A` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
