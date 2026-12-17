# TP-Link EC220-G5 (TR-098)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.12.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Não testada (alteração bloqueada no painel)
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** TP-Link EC220-G5 (TPLAB0EC220, provedor starnet)
- **Como o painel reconhece:** fabricante `tp-?link`, ProductClass `^EC220`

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
| Login PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username` |
| Senha PPPoE | `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password` |
| DNS entregue aos aparelhos | `InternetGatewayDevice.LANDevice.1.LANHostConfigManagement.DNSServers` |
| Servidor de hora (NTP) | `InternetGatewayDevice.Time.NTPServer1` |
| Fuso horário | `InternetGatewayDevice.Time.LocalTimeZone` |

## O que foi testado

- OK: alteração bloqueada (409): TP-Link EC220-G5 ainda não foi testado: alteração bloqueada. Teste no laboratório antes de usar.

## Observações

- Caminhos TR-098 padrão, ainda sem teste. Alteração bloqueada até testar no laboratório.

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh EC220-G5` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
