# DMK ACS 1.8.0: atualização e retorno

**O que entra:** redes principais e regra por modelo para os clientes avulsos; app DMK Wi-Fi com os dados do
roteador e a lista de aparelhos na tela. Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não cria regra nem marca rede (os avulsos seguem como na 1.7.0 até você
marcar), não envia comando a roteador. Arquivo novo: `dados/regras-wifi-avulsos.json` (modelo → caminhos
das redes, sem nome nem senha), criado na primeira regra.

## Atualizar (na VPS, como root, depois do merge na main)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
curl -s http://127.0.0.1:7580/saude; echo          # "versao":"1.8.0"
```

Rode **só** o atualizador (o `--voltar` abaixo é para desfazer).

## Usar

Central → **Clientes avulsos** → abra o cliente → aba **Redes Wi-Fi** → **Marcar redes principais**: escolha a
rede de 2,4 GHz, a de 5 GHz, unificada ou separada, deixe marcado **"Usar para TODOS os roteadores <modelo>"**
e salve. Teste pelo app do cliente (Wi-Fi → Salvar no roteador).

## Voltar para a 1.7.0 (só se precisar)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.7.0 --voltar
```

A 1.7.0 ignora as regras dos avulsos (o app volta a trocar a primeira rede com nome + as de mesmo nome); voltando
para a 1.8.0, as regras são reaproveitadas.

## Testado

- `testes/teste-redes-wifi.js`: regra do H199A criada a partir do roteador de um cliente vale para o de outro
  cliente; app troca só WLAN 2 + WLAN 6 (5 GHz com sufixo); outro modelo sem regra segue o antigo; marcação
  própria vence a regra; regra removida volta ao antigo; provedor não usa regra de avulso; cliente do app não
  acessa as rotas da Central; isolamento entre clientes avulsos.
- Laboratório (GenieACS 1.2.16 real, ZTE avulso simulado com 8 redes): regra criada pela Central, troca pelo
  app → só WLAN 2 ("CASA DANILO") e WLAN 6 ("CASA DANILO 5G") mudaram; app no computador e no celular.
