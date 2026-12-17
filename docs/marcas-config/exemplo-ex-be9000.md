# Exemplo Networks EX-BE9000 (TR-181)

Relatório do teste da configuração pelo painel, gerado por `laboratorio/testar-marcas.js` em 2026-12-17
(DMK ACS 1.11.0, GenieACS 1.2.16 real do laboratório, roteador **simulado**, dados fictícios).

- **Situação no mapa:** Testada no simulador
- **Resultado no laboratório:** tudo certo
- **Roteador testado:** Exemplo Networks EX-BE9000 (TR181LAB0099, provedor exemplo)

## Onde fica cada campo neste modelo

| Campo | Caminho TR-069 |
|---|---|
| Usuário da tela do roteador | `Device.Users.User.1.Username` |
| Senha da tela do roteador | `Device.Users.User.1.Password` |
| Acesso remoto | `Device.UserInterface.RemoteAccess.Enable` |
| Porta do acesso remoto | `Device.UserInterface.RemoteAccess.Port` |
| Origem liberada | não mapeado |
| IP do roteador na rede local | `Device.IP.Interface.2.IPv4Address.1.IPAddress` |
| Máscara da rede local | `Device.IP.Interface.2.IPv4Address.1.SubnetMask` |
| DHCP: primeiro endereço | `Device.DHCPv4.Server.Pool.1.MinAddress` |
| DHCP: último endereço | `Device.DHCPv4.Server.Pool.1.MaxAddress` |

## O que foi testado

- OK: ler do roteador: aplicado
- OK: todos os campos do mapa informados (acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim)
- OK: senha fraca recusada pelo painel: A senha precisa ter pelo menos 10 caracteres.
- OK: DHCP fora da rede local recusado pelo painel: O primeiro endereço do DHCP precisa estar na rede 192.168.10.0/24.
- OK: prévia: acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, dhcpInicio, dhcpFim
- OK: aplicar acessoUsuario, acessoSenha, remotoLigado, remotoPorta, lanIp, lanMascara, dhcpInicio, dhcpFim: Confirmada pela leitura do roteador (Senha aceita pelo roteador (o roteador não devolve senha na leitura).)
- OK: leitura depois confere com o pedido (a senha não volta na leitura, como manda o TR-069)
- OK: senha não aparece na resposta do painel
- OK: desligar acesso remoto: Confirmada pela leitura do roteador

## Observações

- TR-181 com WAN no IP.Interface.1: a rede local é o IP.Interface.2 (o número muda por modelo).

## Antes de usar em roteador real

1. Conferir os caminhos acima no equipamento real (`bash vps/diagnostico-roteador.sh EX-BE9000` como root, só leitura).
2. Com o "sim" do responsável, aplicar em **um** roteador de teste pela Central (aba Configurar) e conferir na tela do roteador.
3. Só então marcar "Testada em roteador real" na seção Marcas da Central.
