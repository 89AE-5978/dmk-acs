# DMK ACS 1.7.0: atualização e retorno

**O que entra:** redes principais por roteador (2,4 GHz e 5 GHz, 5 GHz unificada ou separada), usadas pela
troca de Wi-Fi feita pelo DMK Prisma (cliente ou operador) e pelo painel. Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não marca rede nenhuma (todo roteador começa sem marcação e segue como na
1.6.x), não envia comando a roteador, não mexe no GenieACS além de regravar os scripts de sempre. Arquivo
novo: `dados/redes-principais.json` (só caminhos das redes, sem nome nem senha), criado na primeira marcação.

## Atualizar (na VPS, como root, depois do merge na main)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
curl -s http://127.0.0.1:7580/saude; echo          # "versao":"1.7.0"
```

Rode **só** o atualizador. O comando com `--voltar` abaixo é para desfazer, não para rodar em seguida.

## Usar

Ficha do roteador → aba **Wi-Fi** → **Marcar redes principais**: escolha a rede de 2,4 GHz, a de 5 GHz
(ou "Não usar 5 GHz") e se o 5 GHz fica com o mesmo nome ou com sufixo. Confira a prévia e salve.
Para testar, troque o nome pela própria ficha ("Enviar para as principais") e veja "Confirmada pela
leitura do roteador" no histórico.

## Voltar para a 1.6.1 (só se precisar)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.6.1 --voltar
```

A 1.6.1 ignora `dados/redes-principais.json` (volta a trocar a primeira rede com nome + as de mesmo nome);
voltando para a 1.7.0, as marcações são reaproveitadas. Se a tag `v1.6.1` não existir no GitHub, use
`--versao=v1.6.0`.

## Testado

- `testes/teste-redes-wifi.js`: ZTE H199A com 8 redes; WLAN 2 + WLAN 6 marcadas → a troca vai só para
  elas (nome padronizado, sufixo no 5 GHz, senha nas duas), WLAN 1 e 5 intocadas; unificada; na fila e
  confirmada no contato; rede marcada que sumiu é recusada; outro provedor não marca (404); sem marcação
  volta ao parâmetro virtual de antes; senha em lugar nenhum.
- Laboratório (GenieACS 1.2.16 real, ZTE simulado com 8 redes): marcação pela tela, envio confirmado pela
  leitura do roteador, lista mostrando o nome da rede principal.
