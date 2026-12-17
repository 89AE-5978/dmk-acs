# DMK ACS 1.11.0: configurar o roteador pelo painel

**O que entra:** aba **Configurar** na ficha do roteador, aba **Padrões** na ficha do provedor e a seção **Marcas**
na Central. Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não envia nada a roteador sozinha. Nada muda até alguém pedir na tela, com o
código do app autenticador.

## Atualizar

Central → botão da versão (no topo) → **Atualizar agora**. Ou pelo terminal, na VPS, como root:

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

## Arquivos novos em `dados/`

| Arquivo | Para quê |
|---|---|
| `comandos-config.json` | histórico dos comandos de configuração (sem senhas) |
| `marcas-situacao.json` | situação de cada marca/modelo marcada na Central |
| `padroes-config.json` | padrões dos provedores (senhas cifradas) |
| `chave-config.bin` | chave que cifra as senhas dos padrões (só o painel lê) |
| `config-senhas.json` | só a data em que uma senha forte foi definida pelo painel |
| `lotes-config.json` | andamento e resultado dos lotes |

## Antes de usar num roteador real

1. **Central → Marcas**: todo modelo começa como está no mapa. Os testados só no simulador podem ser usados, mas
   os caminhos de fabricante (Huawei, ZTE) ainda são hipóteses.
2. Escolha **um** roteador de teste, abra **Configurar → Ler do roteador** e confira os valores lidos.
3. Mude um campo só (ex.: faixa do DHCP), confirme com o código e espere "Confirmada pela leitura do roteador".
4. Deu certo: marque o modelo como **Testada em roteador real** em Marcas. Deu errado: marque **Não testada**
   (bloqueia o modelo) e veja o motivo no histórico.

## Cuidados

- Mudar o IP da rede local derruba a conexão dos aparelhos até renovarem o endereço. O roteador continua falando
  com o ACS pela internet.
- Acesso remoto ligado expõe a tela do roteador na internet: use senha forte e, quando o modelo deixar, limite a
  origem.
- Lote: use **Verificar** primeiro. Ele para no primeiro erro.

## Conferir depois

1. Central: o topo mostra `v1.11.0`.
2. A seção **Marcas** lista os modelos e a situação.
3. A ficha de um roteador de provedor tem a aba **Configurar**.

## Voltar para a 1.10.0 (só se precisar, só pelo terminal)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.10.0 --voltar
```

Os arquivos novos em `dados/` ficam e são ignorados pela 1.10.0.
