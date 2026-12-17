# DMK ACS 1.12.0: Archer C20 e configurar pelo painel do provedor

**O que entra:** TP-Link Archer C20 v5 no mapa de marcas; campos novos em Configurar (PPPoE, DNS, servidor de hora
e fuso); na Central, a ficha do roteador de provedor com Wi-Fi, Canal, Aparelhos, Configurar, **Parâmetros** (tudo o
que o roteador informou, sem senhas) e Reiniciar, Configurar e Parâmetros também nos clientes avulsos, e a aba
**Autenticador** na ficha do provedor; no painel do provedor, aba **Configurar** na ficha do roteador e botão
**Configuração** (Padrões e Autenticador).
Detalhes e o porquê da segurança em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não envia nada a roteador sozinha e não libera nenhum provedor. Até a DMK gerar o
código de ativação, o painel do provedor só mostra a configuração.

## Atualizar

Central → botão da versão (no topo) → **Atualizar agora**. Ou pelo terminal, na VPS, como root:

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

## Arquivo novo em `dados/`

| Arquivo | Para quê |
|---|---|
| `autenticadores-provedor.json` | segredo do app autenticador de cada provedor e o hash do código de ativação (permissão 600; não copie nem mostre) |

## Liberar um provedor (ex.: STARNET)

1. Central → provedor → aba **Autenticador** → **Gerar código de ativação** (pede o código do seu app).
2. Passe o código (XXXX-XXXX-XXXX) ao responsável do provedor. Vale 24 horas e uma vez só.
3. No painel do provedor: **Configuração** → **Autenticador** → **Ativar** → código de ativação → escanear o QR
   (todos que vão configurar escaneiam agora) → digitar o código de 6 dígitos.
4. Pronto: cada mudança pede o código desse app. Para tirar o acesso: Central → **Autenticador** → **Desligar**.

## Archer C20 real (antes de usar em vários clientes)

1. Escolha **um** Archer C20 de teste. Ficha → **Configurar** → **Ler do roteador**.
2. Confira: o topo mostra "TP-Link Archer C20", hardware "Archer C20 v5…" e "mapa TP-Link Archer C20 v5".
3. Campo "Ainda não lido" depois da leitura = o roteador não tem esse caminho (provável nos X_TP_*). Não use esse
   campo e avise para corrigir o mapa.
4. Mude um campo só (ex.: faixa do DHCP), confirme e espere "Confirmada". Confira na tela do roteador.
5. Deu certo: Central → **Marcas** → Archer C20 v5 → **Testada em roteador real**.

## Cuidados com o PPPoE

- Login ou senha PPPoE errados deixam o cliente sem internet e o roteador sem falar com o ACS: só volta com alguém
  no local. Confira com o cadastro do cliente antes. O painel mostra esse aviso e só segue com a confirmação.
- PPPoE não entra em padrão (cada cliente tem o seu).

## Conferir depois

1. Central: o topo mostra `v1.12.0`; a ficha do provedor tem a aba **Autenticador**; a ficha de um roteador de
   provedor tem as abas Wi-Fi, Configurar e Parâmetros.
2. Painel do provedor: o botão **Configuração** aparece; a ficha do roteador tem a aba **Configurar**.
3. Sem ativar, uma mudança pelo provedor pede a ativação e nada é enviado.

## Voltar para a 1.11.0 (só se precisar, só pelo terminal)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.11.0 --voltar
```

O arquivo `autenticadores-provedor.json` fica e é ignorado pela 1.11.0 (o provedor volta a só ver).
