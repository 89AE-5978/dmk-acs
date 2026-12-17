# DMK ACS

Módulo de **gerenciamento remoto de roteadores (TR-069)** para provedores, integrado ao **DMK Prisma**.

- **Admin DMK (painel público `/admin/`):** usuário + senha + app autenticador. Seções Provedores, Clientes avulsos, Segurança e Conexão (DMK Prisma).
- **Central DMK (admin):** cadastra os provedores que usam o ACS, define o endereço do ACS de cada um, ativa e desativa o módulo.
- **Clientes avulsos ("DMK Wi-Fi"):** gerenciamento sem provedor. O cliente ganha um endereço de ACS com código próprio (`<base>/c/CÓDIGO`) e o **app DMK Wi-Fi** (`/app/`, instalável no celular) para trocar nome e senha do Wi-Fi, ver os aparelhos conectados, trocar o canal e reiniciar.
- **Provedor:** vê os roteadores dos clientes dele em lista, troca **nome e senha do Wi-Fi** com dois campos ou **rede por rede** (todas as redes do roteador, inclusive as de convidado), troca o **canal** (2,4 e 5 GHz, automático recomendado), vê os **aparelhos conectados** (nome, IP, MAC, Wi-Fi 2,4/5 GHz ou cabo) e o **IP de internet** do roteador, reinicia, e tem o passo a passo para conectar os roteadores.
- **Separação entre provedores:** cada provedor tem o seu endereço (ex.: `acs.starnet.com.br`). O roteador fica com o provedor pelo endereço do ACS gravado **nele**. Um provedor nunca vê nem comanda roteador de outro.
- Por baixo roda o **GenieACS** (motor TR-069 de código aberto), que fica escondido: ninguém precisa usar a tela técnica dele.

```
DMK Prisma ──ticket──▶ DMK ACS (painel, :7580) ──NBI──▶ GenieACS (:7557) ◀──CWMP :7547── roteadores
```

## Como o roteador vira "do provedor"

O painel grava no GenieACS o provision `dmk` (roda em toda conexão do roteador). Ele lê `ManagementServer.URL` do roteador, tira a **chave** (host sem porta + caminho) e põe a marca `dmk_<chave>`:

| Endereço do ACS no roteador | Marca |
|---|---|
| `http://acs.starnet.com.br:7547/` | `dmk_acs_starnet_com_br` |
| `http://127.0.0.1:7547/starnet` (simulação) | `dmk_127_0_0_1_starnet` |

O painel só lista e só comanda roteadores com a marca do provedor logado (conferido também em cada comando).

## Aparência e modo aplicativo

- Tela de abertura com o ícone, o nome e um carregamento verde enquanto a página busca os dados (some sozinha; no máximo 8 s).
- Ícone na aba do navegador, ícone para "Adicionar à tela inicial" e barra do navegador verde (`theme-color #147e60`).
- Painel (`/admin/`) e app (`/app/`) instaláveis como aplicativo (`/painel.webmanifest` e `/app/manifest.webmanifest`).
- Prévia ao compartilhar o link (WhatsApp, Telegram...): título, descrição e imagem 1200×630 (`og:*`, `twitter:*`)
  com o endereço público completo montado pelo domínio do pedido. Fontes das imagens em `docs/marca/`
  (geradas com `rsvg-convert`).
- O tema (claro/escuro) é aplicado antes de desenhar a página (`assets/tema.js`): sem piscar branco no escuro.

## Wi-Fi em qualquer modelo (parâmetros virtuais)

O painel só conhece estes parâmetros virtuais do GenieACS: `dmk_pppoe`, `dmk_wifi_ssid`, `dmk_wifi_senha`, `dmk_wan_ip` (IP de internet), `dmk_canal_24` / `dmk_canal_5` (canal por faixa: `auto|<atual>|<possíveis>`; grava `auto` ou o número) e `dmk_aparelhos` (lista de aparelhos em JSON, lida só sob pedido). Os scripts em `servidor/lib/scripts-genieacs.js` traduzem para o lugar certo de cada modelo:

- TR-098 (`InternetGatewayDevice...WLANConfiguration.N`) e TR-181 (`Device.WiFi...`);
- cada roteador só é consultado na árvore do **seu** modelo (TR-098 ou TR-181, decidido pelo `DeviceInfo.SoftwareVersion` que vem no Inform). Procurar a outra árvore fazia o GenieACS mandar `GetParameterNames` de caminho vazio, que alguns firmwares recusam com **9003 Invalid arguments** (ex.: Intelbras W4-300F 1.33.19: ficava online, mas "sem login PPPoE");
- grava na rede principal **e nas de mesmo nome** (2,4 + 5 GHz iguais); rede de visitante fica de fora;
- senha: grava só no campo que o modelo tem (`KeyPassphrase`, `PreSharedKey.1.KeyPassphrase` ou `PreSharedKey.1.PreSharedKey`). A leitura volta vazia, então a senha não fica guardada no banco do ACS.
- O cliente é reconhecido pelo **login PPPoE** lido do roteador.
- Canal: o 1º rádio de cada faixa (TR-098: faixa pelos canais possíveis, canal > 14 ou padrão a/ac/ax; TR-181: `OperatingFrequencyBand`); grava `AutoChannelEnable` e `Channel`.
- Aparelhos: tabela de hosts + clientes associados ao Wi-Fi (faixa de cada um pela rede onde está).

Comando para roteador que não atende na hora (desligado, atrás de CGNAT) fica na fila do ACS e é aplicado no próximo contato (inform a cada 5 min). Se o roteador **recusar** o comando, o painel mostra o motivo (com o campo recusado, ex.: "senha do Wi-Fi") e limpa o comando. Falha do próprio ACS (ex.: script que passou de 50 ms) aparece como "O ACS não conseguiu concluir", não como recusa do roteador.

Ao ligar, o painel regrava os scripts do DMK, troca a provision básica `inform` pela versão que só usa a árvore do modelo **se ela ainda for a original** (editada à mão: não mexe) e limpa as falhas antigas dos canais `dmk`/`inform`, para cada roteador rodar os scripts novos já na próxima conexão (sem esperar o intervalo de nova tentativa do GenieACS).

## Redes Wi-Fi uma a uma (vários SSIDs)

Na ficha do roteador, a aba Wi-Fi lista **todas** as redes que ele informa, pelo caminho real do parâmetro (`InternetGatewayDevice.LANDevice.1.WLANConfiguration.N` no TR-098, `Device.WiFi.SSID.N` no TR-181), sem supor que o número indica 2,4 ou 5 GHz. A faixa aparece só quando a própria rede informa (canal, canais possíveis, padrão ou rádio no TR-181). No TR-181, a senha é procurada no `AccessPoint` cujo `SSIDReference` aponta para a rede.

- O provedor escolhe a rede no seletor ou marca várias redes explicitamente. Redes com o mesmo nome **nunca** são escolhidas sozinhas.
- Só os campos alterados vão para o roteador (nome, senha, ligada/desligada), e só para as redes escolhidas. Senha em branco mantém a atual, e escolher uma rede não a liga.
- Campo que o roteador não informa ou marca como somente leitura: o pedido é recusado com a explicação e **nada é enviado**.
- O servidor confere se cada caminho pertence ao roteador e se o roteador é do provedor logado.
- Situação de cada comando:
  - **Criado:** registrado no ACS;
  - **Aguardando contato:** HTTP 202 do GenieACS, ou seja, tarefa agendada e não alteração feita; ela vai no próximo inform, a cada 5 min;
  - **Enviado:** o roteador recebeu a tarefa;
  - **Confirmado:** a leitura posterior do roteador mostrou o valor novo;
  - **Erro:** o motivo da recusa aparece e a tarefa sai da fila.

  Os comandos ficam em `dados/comandos-wifi.json` (os últimos 20 por roteador), **sem senhas**. A senha não volta na leitura (TR-069), então um comando só de senha é confirmado quando a tarefa termina sem recusa.
- **Padronização opcional dos nomes** (botão "Padrão dos nomes", por provedor, desligada por padrão):
  - prefixo e separador (ex.: `TEC` + `_`);
  - letras: manter, TUDO MAIÚSCULO, tudo minúsculo, só a primeira maiúscula ou só a primeira minúscula (as demais preservadas);
  - opção de aplicar as letras também ao prefixo;
  - prévia do nome final e limite de 32 bytes UTF-8;
  - o prefixo não é duplicado.

  Exemplo: `TEC` + `_` + "Marta Silva" + maiúsculo = `TEC_MARTA SILVA`. Desligada, o nome vai exatamente como digitado. Mudar a preferência não renomeia redes existentes.
- API do painel do provedor:
  - `GET /api/provedor/roteadores/:id/redes`;
  - `POST /api/provedor/roteadores/:id/redes` com `{ redes: [caminhos], nome?, senha?, habilitada? }`;
  - `POST /api/provedor/roteadores/:id/redes/atualizar`;
  - `GET` e `PUT /api/provedor/padrao-ssid`.

  A troca antiga (`dmk_wifi_ssid`, rede principal) continua para o app e a integração com o Prisma.

## Inventário do roteador (somente leitura)

Na ficha do roteador, as abas **Internet, Equipamento e Rede local** mostram o que o
equipamento informa. Na Central, um clique no roteador (lista do provedor) abre o mesmo inventário com os
dados de gerência (endereço do ACS e connection request, no fim da aba Equipamento), que o provedor não vê.

- **Equipamento**: fabricante, modelo, classe, descrição, serial, hardware, firmware, tempo ligado, último
  reinício (estimado pelo tempo ligado, ou o campo do fabricante), horário e fuso, ID no ACS, último contato;
  MACs separados por WAN, LAN e Wi-Fi, cada um com a interface de origem.
- **Internet**: todas as conexões (seletor quando há várias), com tipo, estados administrativo/link/
  conexão, IPv4/IPv6, máscara/prefixo, gateway, DNS, usuário PPPoE (nunca a senha), MAC, MTU, serviços
  (INTERNET, TR069, IPTV, VoIP...), se é a do gerenciamento TR-069, VLAN e prioridade 802.1p, velocidade
  e contadores. "Sem VLAN" só quando o equipamento informa; sem parâmetro de VLAN é "informação indisponível".
- **Estado**: contato com o ACS, WAN ativa e acesso à internet são mostrados separados. O ACS não testa
  navegação, então "acesso à internet" é sempre **não verificado** (com os indícios).
- **Sem dado**: "Não informado pelo equipamento" (o objeto já foi listado e não tem o dado) ou "Ainda não
  coletado" (aguardando o próximo contato); dado velho aparece com "lido há…". Passe o mouse para ver o
  parâmetro de origem e a hora da leitura.
- **Nada é deduzido pelo nome ou número da interface**: tipo (`ConnectionType`, `AddressingType`,
  `DHCPv4.Client`), VLAN (parâmetros de VLAN ou `VLANTermination` na cadeia `LowerLayers`), WAN principal
  (`Layer3Forwarding.DefaultConnectionService` no TR-098, rota padrão no TR-181), WAN x LAN (`Upstream` da
  porta física no TR-181), frequência (banda, canais possíveis ou canal informados).
- **Coleta** (`servidor/lib/inventario-genieacs.js`): 3 provisions próprias (`dmk-inv-equipamento`, `-wan`,
  `-lan`), cada uma no seu canal; só leitura; só a árvore do modelo; lista branca de nomes (padrão e do
  fabricante, ex.: `X_..._VLAN`, `X_..._ServiceList`); nome com cara de credencial nunca tem o valor lido.
  Caminhos e dados estáveis a cada 6 h; estado, IP e contadores a cada 30 min. "Atualizar dados" pede a
  leitura do que o roteador já informou; sem atender na hora, fica na fila e a tela avisa.
- API: `GET /api/provedor/roteadores/:id/inventario` (+ `POST .../inventario/atualizar`),
  `/api/central/roteadores/:id/inventario`, `GET /api/integracao/inventario?provedor=..&pppoe=..`
  (+ `POST /api/integracao/inventario/atualizar`).
- O que cada modelo do laboratório informa: [docs/INVENTARIO-MODELOS.md](docs/INVENTARIO-MODELOS.md).

## Segurança do painel público

- Senha em **scrypt** (sal aleatório), nunca em texto; regra de senha forte (10+ e 3 tipos de caractere).
- **App autenticador** (TOTP, RFC 6238) na entrada do admin, sem reuso de código; 8 **códigos de recuperação** de uso único.
- **Primeiro acesso** só com o código que fica no servidor (`dados/primeiro-acesso.txt` e no log): ninguém da internet cria o admin antes de você.
- **Bloqueio de conta**: 5 erros seguidos = 15 min (dobra a cada bloqueio, até 24 h). **Bloqueio de IP**: 10 erros em 15 min = 1 h (reincidente 24 h). Ritmo: 20 tentativas/min por IP. No nginx: 10 tentativas/min por IP nas rotas de entrada.
- Mensagens genéricas (não revela se o usuário existe); 2ª etapa presa ao IP; sessão do admin cai com 30 min sem uso.
- Cookies HttpOnly + SameSite=Strict (+ Secure em HTTPS); pedidos de outra origem recusados (anti-CSRF); CSP rígida; HSTS em HTTPS.
- Ações sensíveis (ver/trocar a chave do Prisma, senha, códigos) pedem o autenticador na hora.
- **Auditoria** em `dados/auditoria.log` (entradas, erros, bloqueios, trocas de Wi-Fi), sem senhas, com tamanho limitado.
- Painel público: instalar com `--dominio=painel.seudominio --email=voce@dominio` (nginx + certificado HTTPS; o removedor apaga só o que é do módulo).

## Integração com o DMK Prisma

Referência completa da API (criar/ativar/desativar provedores, tickets, Wi-Fi, reinício e situação do
roteador pelo login PPPoE, nomes dos clientes): **[docs/INTEGRACAO-DMK-PRISMA.md](docs/INTEGRACAO-DMK-PRISMA.md)**.

Resumo: o Prisma chama `http://127.0.0.1:7580/api/integracao/…` com `Authorization: Bearer <chave>`
(chave em `/opt/dmk-acs/dados/segredo-integracao.txt`; a API só responde por dentro da VPS) e abre o
módulo do provedor em nova aba com `https://<domínio do painel>/entrar?ticket=…` (ticket de 60 s, uso único).

## VPS: instalar, atualizar, remover (um comando só)

Antes: crie no DNS um registro **A** do domínio do painel (ex.: `acs.dmksolutions.io`) apontando para o IP da VPS. Na Cloudflare, deixe como **DNS only (nuvem cinza)**: com o proxy (nuvem laranja) os roteadores não chegam na porta 7547 e o bloqueio de IP veria só o IP da Cloudflare; o comando recusa e explica.

```bash
# >>> NA VPS (root) <<<
curl -fsSL https://raw.githubusercontent.com/89AE-5978/dmk-acs/main/dmk-acs.sh | sudo bash
```

- **Primeira vez:** pergunta só o **domínio**. Instala o que faltar (git, nginx, certbot, Node.js 20), baixa o código,
  instala tudo em `/opt/dmk-acs`, liga os serviços, publica o painel com **HTTPS** e mostra:
  o link do painel, o **código de primeiro acesso** (você cria seu usuário, senha e liga o app autenticador),
  o endereço dos roteadores e os dados para ligar no **DMK Prisma** (endereço interno + chave de integração).
- **Já instalado:** o mesmo comando mostra o menu **1) Atualizar · 2) Ver dados de acesso · 3) Remover**.
- Sem perguntas (para scripts): `... | sudo bash -s -- instalar --dominio=acs.exemplo.com.br`, `... -s -- atualizar`, `... -s -- dados`, `... -s -- remover --confirmar`.

O atualizador testa a versão nova antes de trocar, guarda um backup único (`/opt/dmk-acs/backups/ultimo.tar.gz`) e volta sozinho se não subir.

Também pela Central: o botão da versão, no topo, mostra a versão em uso e a disponível e tem **Atualizar agora** (só o administrador, com o código do app autenticador). O painel continua sem root: ele deixa um pedido, e a unidade `dmk-acs-atualizar` instala sempre a versão oficial. Detalhes em `docs/ATUALIZACAO-1.10.0.md`.
O removedor apaga só o que o módulo criou (serviços `dmk-acs-*`, usuário `dmkacs`, regras de firewall, site `dmk-acs.conf` do nginx e o certificado dele, a pasta `/opt/dmk-acs`); DMK Prisma e outros sistemas não são tocados.

Tudo do módulo fica em **`/opt/dmk-acs`** (painel, GenieACS, MongoDB próprio, dados, backup).

| Porta | Uso | Acesso |
|---|---|---|
| 7547 | CWMP: roteadores conectam aqui | pública |
| 7567 | arquivos (firmware) para os roteadores | pública |
| 7557 | API do GenieACS (NBI) | só 127.0.0.1 |
| 7570 | tela técnica do GenieACS | só 127.0.0.1 (túnel SSH) |
| 7580 | painel DMK ACS | só 127.0.0.1 (Prisma faz proxy) |
| 27117 | MongoDB do módulo | só 127.0.0.1 |

O instalador recusa porta ocupada e diz quem está usando; todas podem ser trocadas (`--porta-painel=...`).

## Testes

```bash
node testes/teste-inventario.js # inventário: TR-098 com 4 WANs/VLAN, TR-181 PPPoE+VLAN+IPv6, sem dados, isolamento, perfis, fila, sem credenciais
node testes/teste-redes-wifi.js # redes uma a uma: ZTE H199A com 8 SSIDs, nomes iguais, somente leitura, fila/recusa/confirmação, padronização
node testes/teste-config-roteador.js # configurar roteador: mapa de marcas, autenticador, isolamento, bloqueio, lote, senha fora do registro
node testes/teste-config-provedor.js # 1.12.0: painel do provedor configura (autenticador do provedor) e Archer C20 v5 sem confundir "IGD"
node testes/teste-servidor.js   # painel + GenieACS imitado: separação, ativar/desativar, Wi-Fi, canal, aparelhos, recusa, tickets, integração
node testes/teste-scripts.js    # parâmetros virtuais contra roteadores TR-098 e TR-181 imitados (IP, canais, aparelhos)
node testes/teste-seguranca.js  # login, autenticador, bloqueios de conta/IP, anti-CSRF, clientes avulsos e app
bash testes/teste-vps.sh        # atualizador e removedor numa VPS imitada (rollback, backup único, não toca no Prisma) - Linux
```

**Laboratório local** (GenieACS real + roteadores TR-069 simulados, dados fictícios, inclusive o Intelbras W4-300F):
veja [laboratorio/README.md](laboratorio/README.md) (`cd laboratorio && npm install && node iniciar.js`).

## Próximos passos

- Senha de conexão (CWMP) por provedor/cliente, além do endereço.
- Recuperação da senha do app pelo WhatsApp (conector DMK).
- Perfis por modelo para ONUs que fogem do padrão (testar com os modelos reais dos clientes).
- Ligação com o cadastro de clientes do DMK Prisma (nome do cliente pelo PPPoE) e o menu do módulo no Prisma.
