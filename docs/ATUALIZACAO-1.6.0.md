# DMK ACS 1.6.0: atualização e retorno

**O que entra:** redes Wi-Fi uma a uma (vários SSIDs), padronização opcional dos nomes (desligada por padrão),
inventário do roteador (equipamento, WANs, LAN, Wi-Fi, estado) e vínculo do roteador ao cliente por PPPoE,
MAC ou IP. Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não renomeia redes, não envia comando de configuração a roteador, não
liga a padronização, não mexe em provedores, clientes, vínculos, contas, segredos nem no banco do GenieACS.
O que muda no GenieACS: os scripts do DMK são regravados (como em toda atualização) e entram 3 provisions
de leitura do inventário (`dmk-inv-equipamento`, `dmk-inv-wan`, `dmk-inv-lan`).

Todos os comandos: **na VPS, como root**. Portas padrão: NBI do GenieACS `7557`, painel `7580`
(conferir em `/opt/dmk-acs/config/acs.env`).

## 1. Antes (somente leitura)

```bash
cat /opt/dmk-acs/app/VERSION                    # 1.4.2 (ou 1.4.1)
curl -s http://127.0.0.1:7580/saude              # "scriptsNoAcs":true
curl -s http://127.0.0.1:7557/faults/ | head -c 400; echo   # falhas que já existiam (para comparar depois)
```

## 2. Cópia de segurança

O atualizador guarda o painel em `/opt/dmk-acs/backups/ultimo.tar.gz` (app, config, provedores, segredo,
clientes). Os scripts do GenieACS e os dados novos ficam nesta cópia extra:

```bash
B=/root/dmk-acs-antes-1.6.0; mkdir -p "$B" && chmod 700 "$B"
for c in provisions presets virtual_parameters; do curl -fsS "http://127.0.0.1:7557/$c/" > "$B/$c.json"; done
tar -czf "$B/dados.tar.gz" --exclude=dados/mongodb -C /opt/dmk-acs dados
cp /opt/dmk-acs/app/VERSION "$B/VERSION"; ls -la "$B"
```

## 3. Atualizar

Depois do merge do PR na `main` (é de onde a VPS e as instalações novas pegam a versão):

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

O atualizador roda os testes da 1.6.0 antes de trocar (se falharem, nada muda), faz o backup único, troca o
painel e confere se subiu; se não subir, volta sozinho para a versão anterior. Instalação nova:
o comando único de sempre (`curl -fsSL https://raw.githubusercontent.com/89AE-5978/dmk-acs/main/dmk-acs.sh | sudo bash`)
já instala a 1.6.0.

## 4. Conferir

```bash
curl -s http://127.0.0.1:7580/saude                                   # "versao":"1.6.0","scriptsNoAcs":true
journalctl -u dmk-acs-painel -n 30 --no-pager | grep -E "GenieACS|Scripts"
curl -s "http://127.0.0.1:7557/presets/?projection=_id"; echo        # + dmk-inv-equipamento, dmk-inv-wan, dmk-inv-lan
curl -s http://127.0.0.1:7557/faults/ | head -c 400; echo             # sem falhas novas dos canais dmk / dmk-inv-*
```

No painel do provedor (até 5 min depois, no Inform de cada roteador):
- a lista continua igual (clientes, PPPoE, Wi-Fi);
- na ficha: abas **Resumo, Internet/WAN, Equipamento, LAN, Diagnóstico** preenchidas; aba **Wi-Fi** com todas
  as redes do roteador; botão **Padrão dos nomes** mostrando a padronização **desligada**;
- teste com um roteador de teste: trocar o nome de UMA rede e ver "Confirmada pela leitura do roteador".

Na Central: provedor → Roteadores → clicar num roteador abre o inventário com a parte de gerência.

## 5. Voltar para a 1.4.2 (se precisar)

**Se a 1.6.0 não subir:** o atualizador já volta sozinho.

**Se subiu, mas precisa voltar** (a tag `v1.4.2` existe no GitHub para isso):

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.4.2 --voltar
# A 1.4.2 não conhece o inventário: tirar as 3 provisions de leitura que a 1.6.0 gravou
for n in dmk-inv-equipamento dmk-inv-wan dmk-inv-lan; do
  curl -fsS -X DELETE "http://127.0.0.1:7557/presets/$n"; curl -fsS -X DELETE "http://127.0.0.1:7557/provisions/$n"
done
curl -s http://127.0.0.1:7580/saude                                   # "versao":"1.4.2"
curl -s "http://127.0.0.1:7557/presets/?projection=_id"; echo        # bootstrap, default, inform, dmk
```

Ao ligar, a 1.4.2 regrava os scripts dela no GenieACS (`dmk` e `dmk_*`). Os arquivos que só a 1.6.0 usa
(`dados/comandos-wifi.json`, `dados/inventario-pendente.json`, `dados/vinculos.json` e a preferência
`padraoSsid` dentro de `provedores.json`) ficam onde estão e são ignorados pela 1.4.2; voltando para a
1.6.0 depois, são reaproveitados.

Sem acesso ao GitHub, o retorno manual pelo backup (testado na VPS imitada):

```bash
systemctl stop dmk-acs-painel
mv /opt/dmk-acs/app /opt/dmk-acs/app.1.6.0
tar -xzf /opt/dmk-acs/backups/ultimo.tar.gz -C /opt/dmk-acs app    # o backup feito na atualização é a versão anterior
systemctl start dmk-acs-painel
# + o mesmo laço de DELETE das provisions dmk-inv-* acima
```

Para devolver exatamente os scripts do GenieACS de antes (normalmente desnecessário, a 1.4.2 regrava os dela):

```bash
node -e 'for (const p of require("/root/dmk-acs-antes-1.6.0/provisions.json")) console.log(p._id)'   # o que havia
node -e 'const p=require("/root/dmk-acs-antes-1.6.0/provisions.json").find(x=>x._id==="inform");process.stdout.write(p.script)' \
  | curl -fsS -X PUT --data-binary @- http://127.0.0.1:7557/provisions/inform
```

## Testado (laboratório com GenieACS 1.2.16 real e 5 roteadores simulados; VPS imitada em Linux)

- 1.4.2 → 1.6.0 com os mesmos dados: `provedores.json`, `clientes.json` e o segredo com o mesmo SHA-256 antes
  e depois; 0 falhas; nas sessões seguintes, **nenhuma gravação** em roteador; logins PPPoE e nomes das redes
  iguais; padronização desligada; inventário montado no próximo Inform.
- 1.6.0 → 1.4.2 com o laço de DELETE acima: versão 1.4.2, mesmos arquivos, 0 falhas, nenhuma gravação.
- Instalação nova (laboratório do zero com a 1.6.0): 5 roteadores, 0 falhas no primeiro contato.
- `testes/teste-vps.sh` (Linux, Node 20): atualização, recusa de versão quebrada, volta automática, recusa de
  versão mais antiga sem `--voltar`, retorno com `--voltar`, remoção.
