# Configuração do roteador por marca e modelo

Gerado por `laboratorio/testar-marcas.js` em 2026-12-17 (DMK ACS 1.13.0). Roteadores **simulados**
(`laboratorio/cpe/perfis.js`), GenieACS real do laboratório, dados fictícios. Um relatório por marca em
`docs/marcas-config/`.

"Testada no simulador" prova que o painel lê, valida, envia e confere pela leitura usando os caminhos do
mapa. **Não prova** que o firmware real usa esses nomes: os caminhos de fabricante (X_HW_*, X_ZTE-COM_*, X_TP_*) são
hipóteses a confirmar no equipamento real antes de marcar "Testada em roteador real". Os da linha Wi-Force da
Intelbras (X_ITBS_*) vêm do manual TR-069 oficial; cada relatório diz, campo a campo, o que é fonte e o que é hipótese.

| Marca e modelo | Dados | Situação | Campos no mapa | Laboratório | Detalhes |
|---|---|---|---|---|---|
| Intelbras W4-300F | TR-098 | Testada no simulador | 19 de 26 | OK | [relatório](marcas-config/intelbras-w4-300f.md) |
| Intelbras W6-1500 | TR-098 | Testada no simulador | 24 de 26 | OK | [relatório](marcas-config/intelbras-w6-1500.md) |
| Huawei EG8145V5 | TR-098 | Testada no simulador | 12 de 26 | OK | [relatório](marcas-config/huawei-eg8145v5.md) |
| ZTE H199A | TR-098 | Testada no simulador | 22 de 26 | OK | [relatório](marcas-config/zte-h199a.md) |
| ZTE F6600P | TR-098 | Testada no simulador | 23 de 26 | OK | [relatório](marcas-config/zte-f6600p.md) |
| Exemplo Networks EX-AX3000 | TR-181 | Testada no simulador | 12 de 26 | OK | [relatório](marcas-config/exemplo-ex-ax3000.md) |
| Exemplo Networks EX-BE9000 | TR-181 | Testada no simulador | 12 de 26 | OK | [relatório](marcas-config/exemplo-ex-be9000.md) |
| TP-Link Archer C20 v5 | TR-098 | Testada no simulador | 22 de 26 | OK | [relatório](marcas-config/tplink-archer-c20-v5.md) |
| TP-Link EC220-G5 | TR-098 | Não testada | 11 de 26 | OK | [relatório](marcas-config/tplink-ec220-g5.md) |

## Lote (padrão do provedor)

- OK: padrão "rede local 192.168.77.1/24" criado: 201
- OK: pré-verificação H199A → EG8145V5 → W4-300F: H199A pronto; EG8145V5 pronto; W4-300F pronto
- OK: lote H199A → EG8145V5 → W4-300F: concluido; H199A Confirmada pela leitura do roteador, EG8145V5 Confirmada pela leitura do roteador, W4-300F Confirmada pela leitura do roteador
- OK: pré-verificação H199A → EC220-G5 → EG8145V5: H199A não (Nada para alterar: o roteador já está assim.); EC220-G5 não (TP-Link EC220-G5 ainda não foi testado: alteração bloqueada. Teste no laboratório antes de usar.); EG8145V5 não (Nada para alterar: o roteador já está assim.)
- OK: lote H199A → EC220-G5 → EG8145V5: parado; H199A Já estava assim, EC220-G5 Com erro, EG8145V5 Não enviado — Parou no roteador 2 de 3: TP-Link EC220-G5 ainda não foi testado: alteração bloqueada. Teste no laboratório antes de usar. Os seguintes não foram enviados.
- OK: padrão "Wi-Fi 5 GHz: WPA2 e 80 MHz" criado: 201
- OK: lote do Wi-Fi sem o aviso: recusado (Este padrão muda o rádio do Wi-Fi: em cada roteador, os aparelhos conectados caem por alguns segundos, e WPA3 ou Wi-Fi 6 podem deixar aparelhos antigos sem conectar. Confirme o aviso para seguir.)
- OK: pré-verificação F6600P → W6-1500 → W4-300F: F6600P pronto; W6-1500 pronto; W4-300F não (Nada foi enviado. Segurança (5 GHz): o modelo W4-300F não tem esse campo no mapa; Largura do canal (5 GHz): o modelo W4-300F não tem esse campo no mapa.)
- OK: lote F6600P → W6-1500 → W4-300F: parado; F6600P Confirmada pela leitura do roteador, W6-1500 Confirmada pela leitura do roteador, W4-300F Com erro — Parou no roteador 3 de 3: Nada foi enviado. Segurança (5 GHz): o modelo W4-300F não tem esse campo no mapa; Largura do canal (5 GHz): o modelo W4-300F não tem esse campo no mapa. Os seguintes não foram enviados.

## Painel do provedor (autenticador do provedor)

- OK: isolamento: roteador do provedor "exemplo" não aparece para o "starnet" (404)
- OK: provedor não usa as rotas da Central (401)
- OK: Archer C20 reconhecido pelo painel do provedor: TP-Link Archer C20 v5 (IGD, Archer C20, Archer C20 v5 00000005)
- OK: intelbras-w6-1500 reconhecido pelo painel do provedor, com 8 campos de Wi-Fi
- OK: zte-f6600p reconhecido pelo painel do provedor, com 8 campos de Wi-Fi
- OK: isca "IGD" (Archer C50, Archer C50 v4 00000004) fora do mapa
- OK: sem autenticador do provedor: mudança recusada (403)
- OK: Central gerou o código de ativação (200)
- OK: provedor ativou o autenticador dele (QR + 1º código): 200
- OK: código de ativação gasto não vale de novo
- OK: código errado do autenticador do provedor recusado
- OK: provedor aplicou usuário da tela e porta remota no Archer C20: Confirmada pela leitura do roteador por Operador (simulação) (provedor starnet)
- OK: registro de acessos: Operador (simulação) (provedor starnet), acessoUsuario: suporte.lab -> suporte.prov; remotoPorta: 8443 -> 8081
- OK: Central lê todos os parâmetros do Archer C20: 107 parâmetros, 7 senhas/chaves ocultas
- OK: Wi-Fi pela Central sem código do autenticador: recusado
- OK: Wi-Fi pela Central com o autenticador: Confirmada pela leitura do roteador

## Roteadores fora do mapa

- TP-Link IGD (CC32E5LAB0050, provedor starnet): OK alteração bloqueada (409): O modelo TP-Link Archer C50 (IGD), hardware Archer C50 v4 00000004 ainda não está no mapa de marcas: alteração bloqueada. Teste no laboratório e acrescente ao mapa antes.
