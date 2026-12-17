# Exemplo Networks EX-BE9000 (TR-181)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.13.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** Exemplo Networks EX-BE9000 (TR181LAB0099, provedor exemplo)
- **Como o painel reconhece:** fabricante `exemplo` e ProductClass `^EX-BE9000$`

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 (opções: painel = roteador) | Origem do nome |
|---|---|---|
| Usuário da tela do roteador | `Device.Users.User.1.Username` | fonte |
| Senha da tela do roteador | `Device.Users.User.1.Password` | fonte |
| Acesso remoto | `Device.UserInterface.RemoteAccess.Enable` | fonte |
| Porta do acesso remoto | `Device.UserInterface.RemoteAccess.Port` | fonte |
| Origem liberada | não mapeado |  |
| IP do roteador na rede local | `Device.IP.Interface.2.IPv4Address.1.IPAddress` | fonte |
| Máscara da rede local | `Device.IP.Interface.2.IPv4Address.1.SubnetMask` | fonte |
| DHCP: primeiro endereço | `Device.DHCPv4.Server.Pool.1.MinAddress` | fonte |
| DHCP: último endereço | `Device.DHCPv4.Server.Pool.1.MaxAddress` | fonte |
| DHCP: tempo de concessão (segundos) | não mapeado |  |
| Login PPPoE | `Device.PPP.Interface.1.Username` | fonte |
| Senha PPPoE | `Device.PPP.Interface.1.Password` | fonte |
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
| DNS entregue aos aparelhos | `Device.DHCPv4.Server.Pool.1.DNSServers` | fonte |
| Servidor de hora (NTP) | `Device.Time.NTPServer1` | fonte |
| Fuso horário | não mapeado |  |
| UPnP (portas abertas pelos aparelhos) | não mapeado |  |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, pppoeUsuario, pppoeSenha, dnsLan, ntpServidor)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.12.0/24.
- OK: mudar o login PPPoE pede o aviso antes: Mudar o PPPoE derruba a internet do cliente. Com um valor errado, o roteador fica sem internet e sem falar com o ACS: só volta com alguém no local. Confirme o aviso para seguir.
- OK: prévia: acessoSenha, remotoLigado, remotoPorta, lanIp, dhcpInicio, dhcpFim, dnsLan, ntpServidor, pppoeSenha
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim, dnsLan, ntpServidor, pppoeSenha: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senhas (tela e PPPoE) não aparecem na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- TR-181 com WAN no IP.Interface.1: a rede local é o IP.Interface.2 (o número muda por modelo).
- Fuso fora do mapa: no TR-181 o LocalTimeZone é no formato POSIX (ex.: <-03>3), diferente do TR-098.

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh EX-BE9000` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
