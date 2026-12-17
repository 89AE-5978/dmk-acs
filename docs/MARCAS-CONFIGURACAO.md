# Configuração do roteador por marca e modelo

Gerado por `laboratorio/testar-marcas.js` em 2026-12-17 (DMK ACS 1.11.0). Roteadores **simulados**
(`laboratorio/cpe/perfis.js`), GenieACS real do laboratório, dados fictícios. Um relatório por marca em
`docs/marcas-config/`.

"Testada no simulador" prova que o painel lê, valida, envia e confere pela leitura usando os caminhos do
mapa. **Não prova** que o firmware real usa esses nomes: os caminhos de fabricante (X_HW_*, X_ZTE-COM_*) são
hipóteses a confirmar no equipamento real antes de marcar "Testada em roteador real".

| Marca e modelo | Dados | Situação | Campos no mapa | Laboratório | Detalhes |
|---|---|---|---|---|---|
| Intelbras W4-300F | TR-098 | Testada no simulador | 6 de 9 | OK | [relatório](marcas-config/intelbras-w4-300f.md) |
| Huawei EG8145V5 | TR-098 | Testada no simulador | 7 de 9 | OK | [relatório](marcas-config/huawei-eg8145v5.md) |
| ZTE H199A | TR-098 | Testada no simulador | 9 de 9 | OK | [relatório](marcas-config/zte-h199a.md) |
| Exemplo Networks EX-AX3000 | TR-181 | Testada no simulador | 8 de 9 | OK | [relatório](marcas-config/exemplo-ex-ax3000.md) |
| Exemplo Networks EX-BE9000 | TR-181 | Testada no simulador | 8 de 9 | OK | [relatório](marcas-config/exemplo-ex-be9000.md) |
| TP-Link EC220-G5 | TR-098 | Não testada | 6 de 9 | OK | [relatório](marcas-config/tplink-ec220-g5.md) |

## Lote (padrão do provedor)

- OK: padrão "rede local 192.168.77.1/24" criado: 201
- OK: pré-verificação H199A → EG8145V5 → W4-300F: H199A pronto; EG8145V5 pronto; W4-300F pronto
- OK: lote H199A → EG8145V5 → W4-300F: concluido; H199A Confirmada pela leitura do roteador, EG8145V5 Confirmada pela leitura do roteador, W4-300F Confirmada pela leitura do roteador
- OK: pré-verificação H199A → EC220-G5 → EG8145V5: H199A não (Nada para alterar: o roteador já está assim.); EC220-G5 não (TP-Link EC220-G5 ainda não foi testado: alteração bloqueada. Teste no laboratório antes de usar.); EG8145V5 não (Nada para alterar: o roteador já está assim.)
- OK: lote H199A → EC220-G5 → EG8145V5: parado; H199A Já estava assim, EC220-G5 Com erro, EG8145V5 Não enviado — Parou no roteador 2 de 3: TP-Link EC220-G5 ainda não foi testado: alteração bloqueada. Teste no laboratório antes de usar. Os seguintes não foram enviados.
