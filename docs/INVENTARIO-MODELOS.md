# O que cada modelo testado disponibiliza no inventário

Gerado por `laboratorio/relatorio-modelos.js` em 2026-12-05, com o GenieACS 1.2.16 real do
laboratório e os roteadores **simulados** de `laboratorio/cpe/perfis.js` (dados fictícios). Os perfis
reproduzem a estrutura de parâmetros de cada família de equipamento; o roteador real pode informar mais
ou menos campos, conforme o firmware. O painel mostra só o que o equipamento informa e diz
"Não informado pelo equipamento" no resto.

| | Intelbras W4-300F (TR-098) | Huawei Technologies Co., Ltd EG8145V5 (TR-098) | ZTE H199A (TR-098) | Exemplo Networks EX-AX3000 (TR-181) | Exemplo Networks EX-BE9000 (TR-181) |
|---|---|---|---|---|---|
| Identificação (fabricante, modelo, serial, hw, fw) | Informado | fabricante, serial, hardware, firmware | Informado | fabricante, serial, hardware, firmware | Informado |
| Tempo ligado / último reinício | Não informado | Não informado | Informado (reinício estimado) | Não informado | Informado (reinício estimado) |
| Horário e fuso | Não informado | Não informado | Informado | Não informado | Não informado |
| MACs (WAN / LAN / Wi-Fi) | WAN 0 · LAN 0 · Wi-Fi 0 | WAN 0 · LAN 0 · Wi-Fi 0 | WAN 4 · LAN 1 · Wi-Fi 8 | WAN 0 · LAN 0 · Wi-Fi 0 | WAN 2 · LAN 1 · Wi-Fi 2 |
| Conexões WAN | 2 (DHCP/IPoE, PPP (transporte não informado)) | 1 (PPP (transporte não informado)) | 4 (PPPoE, DHCP/IPoE, Bridge, IP estático) | 0 | 1 (PPPoE) |
| WAN principal comprovada | Não | Não | Sim, por InternetGatewayDevice.Layer3Forwarding.DefaultConnectionService | Não | Sim, por rota padrão IPv4 (Device.Routing) |
| Estados (admin/link/conexão) | Conexão sim; link não | Conexão sim; link não | Informado | Não informado | Informado |
| IPv4 / gateway / DNS | IP sim; gateway não; DNS não | IP sim; gateway não; DNS não | IP sim; gateway sim; DNS sim | Não informado | IP sim; gateway sim; DNS sim |
| IPv6 | Não informado | Não informado | Só parâmetros do fabricante | Não informado | Informado |
| Usuário PPPoE | Informado | Informado | Informado | Não informado | Informado |
| MTU / MRU | Não informado | Não informado | Informado | Não informado | Informado |
| Serviços (INTERNET, TR069...) | Não informado | Não informado | Informado | Não informado | Não informado |
| Interface do TR-069 identificada | Não identificada | Não identificada | Sim | Não identificada | Sim |
| VLAN | indisponível | indisponível | VLAN 10, VLAN 20, VLAN 30, indisponível | Não informado | VLAN 100 |
| Velocidade negociada | Não informado | Não informado | Não informado | Não informado | Informado |
| Contadores de tráfego | Não informado | Não informado | Informado | Não informado | Informado |
| LAN (IP, DHCP, portas) | Não informado | Não informado | IP sim; DHCP sim; portas 1 | Não informado | IP sim; DHCP sim; portas 1 |
| Redes Wi-Fi (faixa pelos dados) | 1 rede(s); faixa em todas | 3 rede(s); faixa em todas | 8 rede(s); faixa em todas | 2 rede(s); faixa em todas | 2 rede(s); faixa em todas |

## Observações por modelo

- **Intelbras W4-300F 1.33.19** (perfil baseado no equipamento real em produção, que informa o login PPPoE em
  `WANConnectionDevice.1.WANPPPConnection.1.Username`): não informa `ConnectionType` no perfil simulado,
  então o tipo aparece como "PPP (transporte não informado)"; sem objeto de VLAN nem lista de serviços.
  **Pendente:** conferir no equipamento real quais campos de WAN, LAN e VLAN o firmware disponibiliza.
- **Huawei EG8145V5**: TR-098 clássico; WAN PPPoE sem objeto de VLAN no perfil (VLAN "indisponível").
- **ZTE H199A**: 4 WANs com VLAN e prioridade no objeto do fabricante `X_ZTE-COM_WANGponLinkConfig` e serviços
  em `X_ZTE-COM_ServiceList`; IPv6 só em parâmetro do fabricante; WAN principal pelo `DefaultConnectionService`.
  **Pendente:** os nomes exatos dos parâmetros de fabricante devem ser confirmados num H199A real
  (`vps/diagnostico-roteador.sh H199A`); a coleta aceita variações (`VLANID`, `VLANIDMark`, `X_..._VLAN`, `802-1pMark`...).
- **TR-181 genérico (EX-AX3000)**: sem cadeia `LowerLayers` no perfil antigo, então a WAN não pode ser comprovada
  (aparece como "não classificada"); é o caso de equipamento TR-181 incompleto.
- **TR-181 completo (EX-BE9000)**: PPPoE sobre `VLANTermination` (VLAN 100), IPv6 padrão, rota padrão e LAN em bridge.
