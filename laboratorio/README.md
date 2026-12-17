# Laboratório local do DMK ACS (TR-069 simulado)

Tudo local, **dados fictícios** (logins, nomes, MACs, seriais e IPs inventados). Não vai para a VPS
(o instalador só publica `servidor/`, `testes/` e `VERSION`).

```
MongoDB de teste (:27217) ◀── GenieACS 1.2.16 real (CWMP :7547, NBI :7557, tela técnica :7570)
painel DMK ACS em modo simulação (:17580)  ── abre como o DMK Prisma abriria (tickets de simulação)
roteadores TR-069 simulados (cpe/)  ── falam CWMP de verdade com o GenieACS
página do laboratório (:17590)  ── cada roteador simulado e todo pedido que ele recebeu do ACS
```

## Como usar

```bash
cd laboratorio
npm install            # GenieACS 1.2.16 + mongodb-memory-server (na 1ª vez baixa o MongoDB 7.0 oficial, ~600 MB, para o cache do usuário)
node iniciar.js        # sobe tudo; Ctrl+C para tudo
node verificar.js      # em outro terminal: aperta pelo painel os botões da ficha de cada roteador + API do Prisma
node testar-marcas.js  # em outro terminal: configuração do roteador por marca (ler, validar, aplicar, lote) e relatório em docs/
```

- `LAB_DESLOCAMENTO=200 node iniciar.js`: soma 200 a todas as portas (outro laboratório já no ar no computador).
  Use o mesmo valor no `testar-marcas.js`.
- `testar-marcas.js` cria o admin do laboratório no primeiro acesso e guarda a conta em `dados/admin-lab.json` (fora do git).
- `LAB_SEM_REGRAS=1 node iniciar.js`: roteadores sem as manias do firmware (aceitam tudo que o padrão TR-069 permite).
- Logs em `laboratorio/dados/` (`genieacs-cwmp.log`, `genieacs-cwmp-debug.yaml` com todo o XML da conversa, `painel.log`).
- As portas 7580/7590 já estavam ocupadas nesta máquina (WSL); por isso o painel do laboratório usa 17580.
- O roteador simulado faz inform a cada 60 s (o ACS pede 300 s; o laboratório encurta).

## Roteadores simulados (`cpe/perfis.js`)

| Roteador | Provedor | Modelo de dados | Comportamento |
|---|---|---|---|
| Intelbras W4-300F 1.33.19 | starnet (`starnet.carlos`) | TR-098, só 2,4 GHz, PPPoE no `WANConnectionDevice.2` | recusa `GetParameterNames` de caminho vazio com **9003 Invalid arguments**; recusa senha de Wi-Fi fraca (9007) |
| Huawei EG8145V5 | starnet (`starnet.joao`) | TR-098, 2,4 + 5 GHz com o mesmo nome + rede de visitante | padrão (modelo que já funcionava) |
| Genérico TR-181 | exemplo (`exemplo.ana`) | `Device.`, 2 rádios | padrão (modelo que já funcionava) |
| TP-Link EC220-G5 | starnet (`starnet.pedro`) | TR-098 | marca "não testada": a configuração pelo painel fica bloqueada |

Desde a 1.11.0 os perfis têm também usuário/senha da tela, acesso remoto e rede local (IP e DHCP), e recusam
DHCP fora da rede e senha da tela com menos de 8 caracteres (9007).

O comportamento do W4-300F é **hipótese** montada a partir dos sintomas do campo (online, sem login PPPoE,
"recusou o comando: Invalid arguments") e precisa ser confirmado no equipamento real (roteiro abaixo).

## O problema reproduzido (antes da correção)

Com os scripts antigos, o GenieACS mandava `GetParameterNames ""` (pedido da raiz) a todo roteador TR-098,
porque os scripts do DMK e a provision `inform` também procuravam caminhos `Device.*` (TR-181). O W4-300F recusa
esse pedido (9003) e a sessão cai **depois** de ler o endereço do ACS (o roteador ganha a marca do provedor e
aparece online) e **antes** de gravar o login PPPoE ("sem login PPPoE", cliente não vinculado, o Prisma não acha
pelo login). Todo botão da ficha (Ler dados agora, Aparelhos, Wi-Fi, Canal) refazia o pedido e o painel mostrava
"O roteador recusou o comando: Invalid arguments".

## Roteiro para o roteador real (W4-300F 1.33.19)

0. **Antes de atualizar** (somente leitura, não muda nada na VPS): `bash vps/diagnostico-roteador.sh W4-300F --captura=600` como root.
   Mostra as falhas guardadas, até onde a leitura chegou e, durante a escuta, **qual pedido do ACS veio logo antes de cada falha** do roteador.
   A causa está confirmada se aparecer `falha em resposta a: GetParameterNames ParameterPath=""`.
1. Atualizar o painel na VPS (ele regrava os scripts, troca a `inform` se ainda for a original e limpa as falhas antigas).
2. Na tela técnica do GenieACS (túnel SSH para a 7570), abrir o roteador e conferir em **Faults** se havia
   `cwmp.9003` nos canais `dmk`/`inform` (confirma a causa) e se sumiram depois da atualização.
3. Esperar um inform (até 5 min) ou reiniciar o roteador: a lista do provedor deve mostrar o login PPPoE e o cliente.
4. Na ficha: **Atualizar dados** (aba Equipamento), **Aparelhos**, **Canal** (só 2,4 GHz) e **Wi-Fi** (nome; depois nome + senha forte).
5. Testar uma senha de Wi-Fi fraca (ex.: só letras): se o roteador recusar, o painel agora diz "senha do Wi-Fi: valor recusado".
6. Se ainda faltar o login: no GenieACS, conferir onde fica o `Username` (`InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANPPPConnection.*.Username`)
   e mandar o log de depuração da sessão (`GENIEACS_DEBUG_FILE`) para ajustar o perfil.
