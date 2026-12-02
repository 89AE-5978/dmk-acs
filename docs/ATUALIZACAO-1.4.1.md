# DMK ACS 1.4.1: confirmação no W4-300F, atualização e retorno

Correção: os scripts do DMK e a provision `inform` deixam de procurar a árvore TR-181 (`Device.*`) em
roteador TR-098 (e vice-versa). Isso fazia o GenieACS pedir a raiz (`GetParameterNames` vazio), que o
Intelbras W4-300F 1.33.19 recusa (hipótese reproduzida em laboratório). Detalhes: PR #1 e `laboratorio/README.md`.

Todos os comandos abaixo são **na VPS, como root**. Portas: NBI do GenieACS `7557`, painel `7580`
(confira em `/opt/dmk-acs/config/acs.env` se foram trocadas).

## Causa confirmada no equipamento real (02/12/2026, 12:45 UTC)

W4-300F 1.33.19 em produção (DMK ACS 1.4.0, GenieACS 1.2.16), escuta do `diagnostico-roteador.sh` durante um "Ler dados agora":

```
ACS -> GetParameterValues (1) …WLANConfiguration.1.Standard          roteador -> GetParameterValuesResponse
ACS -> GetParameterNames ParameterPath="" NextLevel=1                roteador -> FALHA 9003 Invalid arguments
ACS -> GetParameterValues (3) …Channel, …SSID, …WANPPPConnection.1.Username   roteador -> GetParameterValuesResponse
ACS -> GetParameterNames ParameterPath="" NextLevel=1                roteador -> FALHA 9003 Invalid arguments
```

O roteador responde normalmente às leituras (inclusive do login PPPoE) e recusa **só** o pedido da raiz, que a
1.4.1 deixa de fazer. As falhas guardadas (canais `dmk` e `inform`, sem campo de gravação recusado) e o
retrato da leitura (`Username` lido, `dmk_pppoe` vazio) batem com isso.

## 0. Antes de tudo: confirmar a causa no W4-300F real (somente leitura)

Não grava nada no GenieACS nem no painel, não reinicia serviço, não guarda arquivo:

```bash
curl -fsSL https://raw.githubusercontent.com/89AE-5978/dmk-acs/correcao/w4-300f-pppoe-tr069/vps/diagnostico-roteador.sh \
  | bash -s -- W4-300F --captura=600
```

Durante os 10 minutos de escuta, abra a ficha do W4-300F no painel e clique em **Ler dados agora**
(ou reinicie o roteador), para não depender do inform de 5 minutos.

| O que aparece | Conclusão |
|---|---|
| `falha em resposta a: GetParameterNames ParameterPath="" NextLevel=…` | **Causa confirmada**: a 1.4.1 resolve |
| falha em resposta a `SetParameterValues …KeyPassphrase` | era a **senha do Wi-Fi** recusada pelo roteador (a 1.4.1 só melhora a mensagem) |
| falha em resposta a outro pedido (ex.: `GetParameterValues …`, `SetParameterValues …PeriodicInformTime`) | **outra causa**: não atualizar ainda; mandar a saída para análise |
| nenhuma falha e `dmk_pppoe preenchido` | o problema não se repetiu agora; ver as falhas guardadas e o log mostrados antes da escuta |

Sem `tcpdump` na VPS a escuta não roda (instalar é alteração: decidir antes). A parte de falhas/leitura/log roda sem ele.
Sinal indireto já na parte sem escuta: `WANPPPConnection…Username lido` + `dmk_pppoe VAZIO` + falha `cwmp.9003`
nos canais `dmk`/`inform` com o mesmo horário = a sessão caiu depois de ler o login e antes de gravá-lo.

## 1. Cópia de segurança (no início da janela de atualização)

O atualizador guarda o painel (`/opt/dmk-acs/backups/ultimo.tar.gz`), mas **não** os scripts que ficam dentro
do GenieACS. Exportar pela API (só leitura do GenieACS):

```bash
B=/root/dmk-acs-antes-1.4.1; mkdir -p "$B" && chmod 700 "$B"
for c in provisions presets virtual_parameters; do curl -fsS "http://127.0.0.1:7557/$c/" > "$B/$c.json"; done
curl -fsS http://127.0.0.1:7580/saude > "$B/saude.json"; cat "$B/saude.json"     # deve dizer "versao":"1.4.0"
```

## 2. Atualizar

**Opção A: testar a branch antes do merge** (o atualizador aceita ramo ou tag):

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=correcao/w4-300f-pppoe-tr069
```

Depois do merge, para voltar a seguir a `main` (mesma versão 1.4.1): `bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --forcar`.
**Só depois do merge**: antes dele a `main` ainda tem a 1.4.0 e o `--forcar` voltaria a VPS para ela. A partir da 1.4.2 o
atualizador recusa versão mais antiga que a em uso (mesmo com `--forcar`); para voltar de propósito, use `--voltar`.

**Opção B: depois do merge na `main`:**

```bash
curl -fsSL https://raw.githubusercontent.com/89AE-5978/dmk-acs/main/dmk-acs.sh | sudo bash -s -- atualizar
```

O atualizador roda os testes da versão nova **antes** de trocar (se falhar, nada muda), faz o backup único, troca
o painel e confere se subiu. Se a 1.4.1 não responder, **volta sozinho** para a 1.4.0.

## 3. Conferir depois de atualizar

```bash
curl -s http://127.0.0.1:7580/saude                      # "versao":"1.4.1", "scriptsNoAcs":true
journalctl -u dmk-acs-painel -n 30 --no-pager | grep -E "GenieACS|Scripts"
#   provision básica "inform" atualizada ...      (só se ela ainda era a original)
#   N falha(s) antiga(s) dos canais dmk, inform limpa(s) ...
bash diagnostico-roteador.sh W4-300F --captura=600       # (pelo mesmo curl do passo 0)
#   esperado: nenhum GetParameterNames ParameterPath="" e dmk_pppoe preenchido
```

No painel: o W4-300F com **login PPPoE e cliente**; na ficha, **Ler dados agora**, **Aparelhos**, **Canal**
(só 2,4 GHz) e **Wi-Fi**. Conferir também um roteador de outro modelo que já funcionava e a API do Prisma
(`GET /api/integracao/roteador?provedor=<id>&pppoe=<login>` com a chave de integração).

## 4. Voltar para a 1.4.0 (se precisar)

**Se a 1.4.1 não subir:** o atualizador já volta sozinho (passo 2).

**Se subiu mas precisa voltar:**

```bash
systemctl stop dmk-acs-painel
mv /opt/dmk-acs/app /opt/dmk-acs/app.1.4.1
tar -xzf /opt/dmk-acs/backups/ultimo.tar.gz -C /opt/dmk-acs app      # o backup feito na atualização é a 1.4.0
cat /opt/dmk-acs/app/VERSION                                         # 1.4.0
systemctl start dmk-acs-painel
curl -s http://127.0.0.1:7580/saude                                  # "versao":"1.4.0"
```

Ao ligar, a 1.4.0 regrava **sozinha** os scripts dela no GenieACS (`dmk` e parâmetros `dmk_*`). A provision
`inform` fica na versão nova (funciona igual nos outros modelos). Para devolver exatamente a antiga:

```bash
node -e 'const p=require("/root/dmk-acs-antes-1.4.1/provisions.json").find(x=>x._id==="inform");process.stdout.write(p.script)' \
  | curl -fsS -X PUT --data-binary @- http://127.0.0.1:7557/provisions/inform
```

Voltar para a 1.4.0 **traz de volta** o problema do W4-300F. Depois de confirmar que a 1.4.0 está estável,
`rm -rf /opt/dmk-acs/app.1.4.1`. Alternativa sem passos manuais: criar a tag `v1.4.0` no GitHub (commit
`65c760b`) e usar `atualizar.sh --versao=v1.4.0 --voltar`; essa tag ainda não existe.

## Pontos de atenção

- O GenieACS dá **50 ms** por execução de script (fixo na 1.2). Na 1ª execução depois de regravar os scripts,
  ou com a máquina sobrecarregada, pode estourar ("Script execution timed out after 50ms") e o canal espera
  alguns minutos para tentar de novo. Os scripts do DMK rodam em ~1 ms; a 1.4.1 removeu o trecho que levava ~30 ms.
- O teste da VPS imitada (`testes/teste-vps.sh`) passou em Linux (Ubuntu 24.04, Node 20.20.2).
