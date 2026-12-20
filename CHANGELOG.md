# Histórico de versões do DMK ACS

A versão em uso fica em `VERSION`. O atualizador da VPS (`vps/atualizar.sh`) compara essa versão com a do GitHub,
testa a nova (`testes/teste-*.js`) antes de trocar e recusa versão mais antiga sem `--voltar`.
Procedimento de cada atualização com mudança de comportamento: `docs/ATUALIZACAO-<versão>.md`.

## 1.14.0 — Roteador avisa a cada 60 s e sincronização pelo DMK Prisma (20/12/2026)

Procedimento: `docs/ATUALIZACAO-1.14.0.md`.

- **Aviso mais frequente:** o roteador avisa o ACS a cada 60 s (antes 300 s), para aparecer e responder mais rápido. A provision `inform` da 1.13.0 é trocada sozinha; a editada à mão fica como está.
- **Sincronizar agora (integração):** `POST /api/integracao/provedores/<provedor>/roteadores/<id>/atualizar` chama o roteador do provedor e relê os dados, inclusive de roteador sem cliente. Roteador de outro provedor: 404. O registro fica como `integracao-sincronizar`.
- **Testes:** `teste-servidor` cobre a rota (sem cliente: 200, de outro provedor: 404).

## 1.13.0 — Configuração completa de 5 roteadores e até 5 roteadores por cliente avulso (17/12/2026) — em validação
Objetivo: (1) cada um dos roteadores pedidos (Intelbras W4-300F e W6-1500, ZTE H199A e F6600P, TP-Link Archer C20 v5)
com tudo o que ele suporta e o painel sabe configurar; (2) cada cliente avulso com direito a 1 até 5 roteadores.
Procedimento: `docs/ATUALIZACAO-1.13.0.md`. Relatório por marca: `docs/MARCAS-CONFIGURACAO.md`. PR: #13.

**Modelos** (situação: testada no simulador; nenhum roteador real foi alterado)
- **Intelbras W6-1500 (novo)**: TR-098, linha Wi-Force. Caminhos do manual TR-069 oficial da Intelbras
  (X_ITBS_*): conta da tela, acesso remoto, UPnP, IPv6, PPPoE, rede local, NTP e o rádio (largura, modo e
  segurança). WLAN 1 = 5 GHz, WLAN 2 = 2,4 GHz. Reconhecido por ProductClass "W6-1500" ou genérico + ModelName.
- **ZTE F6600P (novo)**: TR-098. Conta da tela, acesso remoto com origem, VLAN da internet, rádio Wi-Fi 6 (até
  160 MHz, WPA3). Nomes ZTE são hipótese (relatos do fórum do GenieACS; não há documentação pública).
- **Intelbras W4-300F (completado)**: agora com conta da tela e acesso remoto do manual (X_ITBS_*), UPnP, IPv6,
  concessão do DHCP e rádio 2,4 GHz.
- **ZTE H199A (completado)**: concessão do DHCP, VLAN da internet e rádio 2,4/5 GHz (largura, WPA2, nome visível).
  **Correção:** o H199A real se apresenta como "ZXHN H199A"; antes o mapa só aceitava "H199A" e ele ficava fora.
- **TP-Link Archer C20 v5 (completado, a pedido)**: concessão do DHCP, UPnP e rádio 2,4/5 GHz (hipóteses X_TP_*).
- Sem confusão entre parecidos: W4-300F x W6-1500 e H199A x F6600P só casam pelo próprio nome; ProductClass
  genérico ("IGD") só casa com o ModelName certo. Firmware TR-181 desses modelos fica fora até ter entrada TR-181.
- Cada relatório em `docs/marcas-config/` diz, campo a campo, o que tem fonte e o que é hipótese.

**Grupos e campos novos na aba Configurar** (Central e painel do provedor, onde o modelo tem)
- Rede local: **tempo de concessão do DHCP** (120 s a 7 dias).
- Internet: **VLAN** (1 a 4094; mesmo aviso forte do PPPoE; fora dos padrões) e **IPv6** (ligar/desligar).
- **Wi-Fi 2,4 GHz e Wi-Fi 5 GHz (rede principal)**: largura do canal, modo (Wi-Fi 4/5/6), segurança (WPA2,
  WPA2/WPA3, WPA3) e nome visível. Cada modelo mostra só as opções que ele aceita (ex.: W6-1500 sem 160 MHz e sem
  WPA3 sozinho). Mudar o rádio pede um aviso: os aparelhos caem alguns segundos e aparelhos antigos podem não
  conectar com WPA3/Wi-Fi 6.
- Serviços: **UPnP**.
- Padrões do provedor aceitam os campos novos (menos VLAN). O lote pede o aviso do rádio.
- Por dentro: campo "lista" com tradução por modelo (valor do painel -> valor do roteador), inclusive valor em dois
  parâmetros (BeaconType + IEEE11iAuthenticationMode); a confirmação pela leitura confere as duas partes.

**Fora desta versão (por quê)**
- Reserva de IP no DHCP: precisa criar objetos no roteador (AddObject); o painel só muda valores existentes.
- Origem do acesso remoto da Intelbras (WanAccessRange*) e VLAN da Intelbras: entram depois do teste real.
- UPnP e IPv6 nos ZTE: os nomes de parâmetro não foram encontrados.

**Cliente avulso: de 1 até 5 roteadores**
- Ficha do cliente → **Dados** → "Roteadores do cliente" (1 a 5). Cliente novo começa com 1.
- Os roteadores entram pelo endereço do cliente (…/c/CÓDIGO). Do mais antigo ao mais novo, os primeiros até o
  limite ficam liberados; os que passam aparecem na Central como "acima do limite" e ficam fora do app (o app
  recusa mudança neles).
- Cadastro antigo (sem o campo): o limite é o número de roteadores que ele já tem (até 5), para nada parar.
- Central: a lista mostra o 1º roteador e "+N"; a ficha tem um seletor do roteador no topo, e todas as abas
  (Wi-Fi, Canal, Aparelhos, Configurar, Parâmetros) usam o escolhido.

**Verificações**
- Os 9 `testes/teste-*.js` passam (novo: `teste-config-completa.js`: reconhecimento, mapa, validações, tradução,
  avisos; `teste-redes-wifi.js` cobre o limite de roteadores do avulso).
- Laboratório (GenieACS real, portas +200): `testar-marcas.js` tudo OK (126 verificações), com os 5 modelos: cada
  campo novo, opção fora do modelo recusada, avisos de VLAN e Wi-Fi, lote F6600P → W6-1500 → W4-300F (este último
  recusa, como esperado). Ver `docs/MARCAS-CONFIGURACAO.md`.
- Prévia da Central e do painel do provedor em 1366x768 e 375x812, claro e escuro: grupos novos visíveis (W6-1500 e
  F6600P), listas mostram só as opções do modelo, sem rolagem da página e nada cortado. Campo "Roteadores do
  cliente" visto no cadastro do avulso. O seletor de roteadores da ficha não foi visto na prévia (o laboratório não
  tem avulso com roteador); está coberto por `teste-redes-wifi.js`.

**Pendências**
- Testar cada modelo num roteador real, um por vez, com o "sim" do usuário, e só então marcar "Testada em roteador
  real". Ver primeiro o ProductClass real do W6-1500 e conferir os nomes ZTE e TP-Link marcados como hipótese.
- A lista de roteadores ainda mostra o ProductClass ("IGD" no Archer C20).

## 1.12.0 — Archer C20 e configurar pelo painel do provedor (17/12/2026) — em validação
Objetivo: (1) reconhecer o TP-Link Archer C20 v5 real do provedor STARNET e configurá-lo; (2) o painel do provedor
(entrada pelo DMK Prisma) configurar roteadores como a Central, sem perder a segurança; (3) a Central (administrador
geral) ver e configurar tudo dos roteadores de todos os provedores e dos clientes avulsos. Procedimento:
`docs/ATUALIZACAO-1.12.0.md`. Relatório por marca: `docs/MARCAS-CONFIGURACAO.md`. PR: #12.

**TP-Link Archer C20 v5 no mapa de marcas** (situação: testada no simulador)
- Todos os campos que o painel configura: usuário e senha da tela, acesso remoto (ligar, porta, origem liberada),
  IP e máscara da rede local e faixa do DHCP.
- Reconhecimento: o ProductClass "IGD" é genérico (outros TP-Link e outras marcas usam). O painel exige também
  fabricante TP-Link, modelo "Archer C20" (DeviceInfo.ModelName) e hardware "Archer C20 v5". Se o roteador ainda
  não informou o modelo, fica fora do mapa (bloqueado); **Ler do roteador** lê modelo e hardware antes.
- Os nomes de fabricante X_TP_* (usuário/senha da tela e origem) são hipótese: não há documentação pública.
  Acesso remoto e rede local usam os caminhos TR-098 padrão.
- A ficha Configurar mostra o nome do modelo e o hardware, não só o ProductClass.

**Campos novos na aba Configurar** (Central e painel do provedor, onde o modelo tem)
- Internet: login e senha PPPoE. Antes de mudar aparece um aviso forte: com login ou senha errados o cliente fica
  sem internet e o roteador sem falar com o ACS. A senha PPPoE nunca é mostrada nem vai para o registro.
- DNS entregue aos aparelhos (um ou dois IPs), servidor de hora (NTP) e fuso (ex.: -03:00; só TR-098, porque o
  TR-181 usa outro formato).
- PPPoE é de cada cliente e não entra em padrão; DNS e hora entram.
- Mapa ampliado: W4-300F (PPPoE na WANConnectionDevice.2), EG8145V5, H199A, EX-AX3000, EX-BE9000, EC220-G5 e
  Archer C20 v5.

**Central (administrador geral): ver e configurar tudo**
- Ficha do roteador de provedor: abas Wi-Fi (redes uma a uma), Canal, Aparelhos, Internet, Equipamento, Rede local,
  Configurar e **Parâmetros**, e o botão Reiniciar.
- **Parâmetros**: tudo o que o roteador já informou ao ACS, com pesquisa e filtro "só os graváveis". Senhas, chaves
  e segredos aparecem como "(oculto)".
- Cliente avulso: abas **Configurar** e **Parâmetros** também.
- Mudança pela Central (Wi-Fi, canal, reinício e Configurar) pede o código do autenticador do admin e vai para o
  registro com "via central". A Central aberta pelo Prisma (sem autenticador) só vê.

**Painel do provedor: Configurar, Padrões e lote**
- Ficha do roteador → aba **Configurar** (a mesma da Central).
- Botão **Configuração** → abas **Padrões** (criar, editar, verificar e aplicar em lote) e **Autenticador**.
- A seção Marcas (situação dos modelos) continua só na Central.

**Segurança: autenticador do provedor** — por que este caminho
- O ticket do Prisma prova qual é o provedor, mas não quem está na tela. Sem um segundo fator, qualquer pessoa com
  acesso ao Prisma (ou uma sessão roubada) mudaria senha e rede de todos os roteadores do provedor.
- Cada provedor tem o seu app autenticador. A **Central** (admin com autenticador) gera um **código de ativação**
  (vale 24 h, uma vez só, guardado só em hash). O provedor ativa com esse código, escaneia o QR e confirma o
  primeiro código. Mais de um celular pode escanear na ativação.
- Toda mudança pelo painel do provedor pede o código desse app (o mesmo código não vale duas vezes). Ver e conferir
  (prévia, Verificar) não pedem código. 5 códigos errados bloqueiam a confirmação por 15 min (dobra até 24 h); o
  bloqueio por IP do painel também vale.
- A DMK liga e desliga pela Central (ficha do provedor → aba **Autenticador**). Provedor desativado não vê nada;
  provedor excluído perde o autenticador.
- Isolamento: no painel do provedor, o provedor vem sempre da sessão, nunca da URL. Roteador, padrão ou lote de
  outro provedor dá 404, e um roteador de outro provedor no lote derruba o pedido inteiro.
- Registro de acessos: quem (nome do Prisma + provedor), por onde (central ou provedor), roteador e o que mudou
  (senha só pelo nome do campo). Novos eventos: ativação gerada, ativação errada, autenticador ativado, desligado,
  código errado e bloqueio.
- Alternativas descartadas: reaproveitar o autenticador do admin (o provedor teria acesso de admin); pedir só
  confirmação na tela (não protege contra sessão roubada); autenticador por usuário do Prisma (o DMK ACS não tem
  cadastro desses usuários; fica para quando o Prisma mandar um id estável de usuário).

**Laboratório**
- Perfis novos: TP-Link Archer C20 v5 (identificação igual à do aparelho real; serial, login e IPs fictícios) e
  uma isca TP-Link Archer C50 também "IGD", que precisa ficar fora do mapa.
- `testar-marcas.js` também testa o painel do provedor (ativação, autenticador, isolamento, registro), DNS, hora,
  senha PPPoE e o aviso do login PPPoE, os parâmetros e o Wi-Fi pela Central, e mostra como cada modelo é reconhecido.
- Perfis com servidor de hora, fuso e DNS da rede local.

**Verificado**: todos os `testes/teste-*.js` (novo: `teste-config-provedor.js` — reconhecimento do Archer C20 sem
confundir com outro "IGD", provedor sem autenticador não muda, ativação só pela Central, código errado, reusado e
bloqueio, isolamento, provedor desativado, Central configurando PPPoE (com aviso), DNS, hora, Wi-Fi e reinício,
parâmetros sem senha, cliente avulso, registro, segredos fora das respostas e dos arquivos); laboratório com
GenieACS real (`LAB_DESLOCAMENTO=200 node laboratorio/testar-marcas.js`: tudo OK, 7 modelos, Archer C20 reconhecido,
isca C50 fora do mapa, Archer com 93 parâmetros e 7 senhas ocultas); prévia em PC (1366x768) e celular (375x812),
claro e escuro, sem rolagem da página: ficha do roteador do provedor na Central (8 abas), Configurar, Parâmetros,
código no Wi-Fi, aba Autenticador da Central, painel do provedor (Configurar, código, Padrões, Autenticador,
ativação com QR). Ajustes vistos na prévia: botões do painel do provedor com rótulo curto no celular, colunas da
aba Parâmetros, linha do modelo sem corte e texto da aba Roteadores da Central.
**Pendente**: testar no Archer C20 real, um por vez e com o "sim" do usuário (confirmar os nomes X_TP_*; depois
marcar "Testada em roteador real"); ativar o autenticador do STARNET pela Central quando a versão estiver no ar;
conferir no real os caminhos de PPPoE, DNS e hora de cada modelo (no simulador são os TR-098/TR-181 padrão).
Os clientes avulsos continuam mudando Wi-Fi e canal pela Central sem código a cada mudança (como antes).
Na lista, o Archer C20 aparece como "IGD" (o ProductClass); mostrar o nome do modelo fica para outra versão.
A ficha do cliente avulso não foi vista na prévia (o laboratório não tem avulso); ela está coberta pelo teste.


## 1.11.0 — configurar o roteador pelo painel (17/12/2026) — em validação
Objetivo: mudar a configuração do roteador pela Central, um por vez ou em lote, com segurança. Procedimento:
`docs/ATUALIZACAO-1.11.0.md`. Relatório por marca: `docs/MARCAS-CONFIGURACAO.md`.

**Ficha do roteador (Central → provedor → roteador → aba Configurar)**
- Acesso à tela do roteador: usuário e senha. A senha nunca é mostrada nem guardada pelo painel.
- Acesso remoto: ligar/desligar, porta e origem permitida (quando o modelo tem). Ligar exige senha forte e mostra o
  aviso de exposição à internet.
- Rede local: IP, máscara e faixa do DHCP. Antes de mudar o IP aparece um aviso claro (os aparelhos perdem a conexão).
- **Ler do roteador**, prévia do que vai mudar, código do app autenticador e histórico dos comandos
  (aguardando, enviada, confirmada pela leitura, com erro).

**Padrões do provedor (ficha do provedor → aba Padrões)**
- Modelos de configuração com nome, aplicados a um ou vários roteadores. Senhas do padrão ficam cifradas.
- Lote: **Verificar** antes, depois aplica o primeiro e só segue se ele confirmar. No primeiro erro para e não envia
  o resto. Andamento e resultado por roteador na tela.

**Marcas (nova seção da Central)**
- Mapa de marca e modelo com a situação: não testada, testada no simulador, testada em roteador real.
- Modelo fora do mapa ou "não testada" fica bloqueado: nada é enviado.

**Segurança**
- Toda alteração pede o código do app autenticador e vai para o registro de acessos: quem, roteador, o que mudou
  (senha só pelo nome do campo).
- Um provedor só vê e altera os próprios roteadores e padrões.
- Validação antes do envio: senha fraca, IP fora da rede privada, DHCP fora da rede, porta 7547 do TR-069.

**Laboratório**
- Perfis simulados com os campos novos (W4-300F, EG8145V5, H199A, EX-AX3000, EX-BE9000) e um TP-Link EC220-G5
  "não testado". `laboratorio/testar-marcas.js` testa cada marca e gera o relatório.
- `LAB_DESLOCAMENTO=200` sobe o laboratório em outras portas quando já há outro rodando no computador.

**Verificado**: todos os `testes/teste-*.js` (novo: `teste-config-roteador.js` — permissões, isolamento entre
provedores, código do autenticador, marca não testada bloqueada, lote parando no primeiro erro, senha fora das
respostas e do registro); laboratório com GenieACS real e roteadores simulados; telas em PC e celular, claro e escuro.
**Pendente**: testar num roteador real, um por vez e com autorização (os caminhos X_HW_* e X_ZTE-COM_* ainda são
hipóteses); o painel do provedor (entrada pelo DMK Prisma) ainda não configura, porque essa entrada não tem o
código do autenticador.

## 1.10.0 — ver a versão e atualizar pelo painel (15/12/2026)
A Central mostra a versão em uso e atualiza o painel sem usar o terminal. Procedimento: `docs/ATUALIZACAO-1.10.0.md`.

**Central**
- Versão em uso no topo. Quando sai uma nova, o botão vira **Atualização disponível** e mostra o que muda.
- **Atualizar agora**: confirmação, código do app autenticador, andamento na tela e resultado. O painel reinicia e a
  tela reconecta sozinha, sem novo login para quem pediu.
- Se a versão nova não passar nos testes, nada é trocado; se não subir, o painel volta sozinho para a anterior.
- Sem acesso ao GitHub, a tela avisa e o restante do painel continua funcionando.

**Segurança**
- O painel continua sem root: ele só deixa um pedido, e uma unidade separada da VPS instala sempre a versão oficial.
  Escolher versão, ramo ou comando pela web não existe; voltar de versão continua só pelo terminal.
- Só o administrador com login próprio atualiza (quem entra pelo DMK Prisma vê a versão). O registro de acessos
  guarda quem pediu.

**Atualizador**
- Uma atualização por vez, no terminal ou no painel.
- Se a troca parar no meio, a versão anterior é devolvida sozinha.
- Os serviços da VPS passam a ser escritos pela versão nova já na primeira atualização.

**Verificado**: todos os `testes/teste-*.js`; `testes/teste-vps.sh` completo no Ubuntu 24.04 (WSL); ciclo inteiro com
systemd real em modo usuário, partindo dos scripts da 1.9.0 (atualizar, não subir e voltar, remover); telas no
laboratório em PC e celular, claro e escuro. **Pendente**: rodar numa VPS com as unidades como root.

## 1.9.0 — telas mais organizadas no PC e no celular (15/12/2026)
Melhorias no que já existia, sem módulo novo. Procedimento: `docs/ATUALIZACAO-1.9.0.md`.

**Redes Wi-Fi (Central e provedor)**
- PC: redes em linhas compactas à esquerda e a edição (nome, senha, habilitar/desabilitar) sempre à vista à
  direita. Celular: tocar na rede abre a edição dela; a caixa ao lado marca várias.
- **Aviso de rede principal desabilitada** na lista, na ficha, ao marcar as principais e ao trocar o Wi-Fi, com a
  opção de habilitar junto. No app a rede aparece como "Desligada" e o cliente pode ligar ao trocar o Wi-Fi.

**Ficha do roteador**
- Provedor: de 9 abas para 6 (Wi-Fi, Canal, Aparelhos, Internet, Equipamento, Rede local). O estado da conexão foi
  para Internet; cliente, vínculo e leitura dos dados, para Equipamento. "Ler dados agora" e "Atualizar
  inventário" viraram um botão só: **Atualizar dados**.
- Cliente avulso: a troca de Wi-Fi fica só em Redes Wi-Fi (a aba Roteador tem o atalho e o Reiniciar).

**Celular**
- Listas da Central e do provedor em cartões, pesquisa na largura toda, menu com as quatro seções sempre visível,
  ficha em tela inteira e nenhum botão cortado.

**Correções**
- Lista de clientes avulsos mostrava a primeira rede do roteador; agora mostra a rede principal, como a ficha e o app.
- Erros em português dizendo o que fazer (antes aparecia "Script execution timed out after 50ms"); o texto técnico
  vai para o log. Leitura que falha mostra a explicação e o botão **Tentar de novo**, em vez de tela em branco.

**Verificado**: todos os `testes/teste-*.js`; laboratório (GenieACS real, roteadores simulados) em 1366x768 e
375x812, claro e escuro. **Pendente**: lista de aparelhos preenchida não foi vista no laboratório (a leitura estourava
o tempo com o computador sobrecarregado); conferir num roteador real depois de atualizar.

## 1.8.2 — Central: editar as redes Wi-Fi dos clientes avulsos
- Central → cliente avulso → **Redes Wi-Fi** agora tem o mesmo editor do módulo do provedor: escolher uma ou
  várias redes (2,4 e 5 GHz), trocar nome e senha, **habilitar ou desabilitar** cada rede, enviar só para as
  redes principais e acompanhar o comando até a leitura do roteador confirmar ("Últimos comandos").
- Continua a marcação das redes principais deste roteador ou a regra para todos os roteadores do mesmo modelo.
- Nova rota `POST /api/central/avulsos/<código>/roteadores/<id>/redes` (só a Central). Senha e nome digitado não
  vão para o log; o registro de acessos grava "Redes Wi-Fi alteradas" com o cliente avulso, redes e campos.
- O editor virou um arquivo só (`editor-redes.js`), usado pelo provedor e pela Central: nada muda no provedor.

## 1.8.1 — app DMK Wi-Fi reorganizado (PC e celular) e Segurança da Central mais enxuta
Só visual: nada muda no servidor, nos roteadores nem nos dados.

**App DMK Wi-Fi**
- A página não rola mais. **Celular e tablet**: menu no rodapé com **Wi-Fi**, **Aparelhos** (com o número de
  conectados) e **Roteador**, uma seção por vez. **PC**: Wi-Fi, roteador e aparelhos lado a lado (três colunas
  em tela larga, duas em tela menor).
- Cartão do Wi-Fi: nome de cada rede (2,4 e 5 GHz) com o canal, a senha (protegida, com botão Trocar), número de
  aparelhos conectados, há quanto tempo está ligado e os botões Trocar Wi-Fi, Canal e Reiniciar.
- Aparelhos: lista que rola por dentro e pode ser fechada; resumo (total, 2,4 GHz, 5 GHz, cabo), filtro Todos /
  Wi-Fi / Cabo, busca por nome, IP ou MAC e ícone por tipo (celular, TV, notebook, casa inteligente, cabo).
- Seu roteador: modelo, situação, último contato, ligado há, IP de internet, MAC, canais, versão e série; no
  celular, atalhos Atualizar dados e Reiniciar roteador.
- A senha atual do Wi-Fi não é mostrada: o DMK ACS não lê nem guarda senhas de Wi-Fi (só envia a nova).

**Central → Segurança**
- Conta, IPs bloqueados e proteções numa coluna compacta; o registro de acessos ao lado em linhas curtas
  (ícone e cor por tipo, quem/IP, há quanto tempo e data), com filtro (Acessos, Alertas, Roteadores, Contas) e
  busca. Só a lista rola; a página fica parada. Todos os eventos com nome em português.

## 1.8.0 — redes principais nos clientes avulsos e app DMK Wi-Fi novo
**Clientes avulsos (app DMK Wi-Fi)**
- Central → cliente avulso → aba **Redes Wi-Fi**: as redes do roteador e as **redes principais** (2,4 e 5 GHz,
  5 GHz unificada ou separada).
- **Regra por modelo**: marcando "Usar para TODOS os roteadores <modelo> dos clientes avulsos", a escolha vale
  para todos os roteadores daquele modelo (os de hoje e os que chegarem), sem marcar um por um. Marcação
  própria de um roteador vence a regra. Sem marcação nem regra: como antes.
- A troca de Wi-Fi pelo app (e pelo suporte na Central) vai só para as redes principais e é acompanhada até a
  leitura do roteador confirmar. Criar, mudar ou remover a regra não envia nada a roteador nenhum.

**App DMK Wi-Fi mais completo e organizado**
- Cartão do Wi-Fi com os dois nomes (2,4 e 5 GHz) quando são diferentes.
- "Seu roteador": modelo, último contato, há quanto tempo está ligado, IP de internet, canais 2,4 e 5 GHz,
  versão do sistema e número de série.
- "Aparelhos conectados" na própria tela: totais (Wi-Fi e cabo, por faixa quando o roteador informa), filtro
  Todos / Wi-Fi / Cabo, nome, IP e MAC de cada aparelho. Lido ao abrir o app e no botão de atualizar.
- Duas colunas no computador, uma no celular, com animação de entrada.

## 1.7.0 — redes principais do roteador (2,4 e 5 GHz)
- Na aba Wi-Fi da ficha o provedor marca, por roteador, a rede principal de 2,4 GHz e a de 5 GHz.
  5 GHz **unificada** (mesmo nome do 2,4) ou **separada** (nome + sufixo, ex.: "MARIA 5G"; com o padrão
  de nomes ligado usa o separador dele: "TEC_MARIA_5G"). A senha vai igual para as duas.
- Com as redes marcadas, a troca de Wi-Fi feita pelo **DMK Prisma** (cliente na central do assinante ou operador no contrato,
  `/api/integracao/wifi`)
  e do painel vai só para elas, com o padrão de nomes do provedor, e é acompanhada até a leitura do
  roteador confirmar. Nenhuma outra rede muda (nem as de mesmo nome).
- A ficha já abre com as redes principais selecionadas ("Enviar para as principais"); a lista mostra o
  nome da rede principal na coluna Wi-Fi.
- Marcar não envia nada ao roteador e não habilita rede desabilitada. Rede marcada que sumiu do roteador:
  a troca é recusada sem enviar nada. Sem marcação: o comportamento de antes (primeira rede com nome +
  as de mesmo nome). Marcação por provedor (outro provedor não vê nem usa). Clientes avulsos (app DMK
  Wi-Fi) seguem como antes.

## 1.6.1 — ajustes de tela da ficha do roteador
- Ficha do roteador (provedor e Central) sempre grande, com altura fixa: não encolhe quando a aba tem pouco
  conteúdo; as abas quebram em linhas em vez de ficarem escondidas ("Diagnóstico" aparecia cortado).
- Corrigido: ao trocar de aba enquanto outra ainda carregava (ex.: Aparelhos), o conteúdo dela aparecia
  na aba nova. Agora cada aba desenha no seu próprio quadro.
- Aba Wi-Fi ganha o botão "Padrão de nomes" (prefixo, separador e letras), o mesmo do topo da lista.

## 1.6.0 — múltiplos SSIDs, padronização de nomes, inventário e vínculo por MAC/IP

**Redes Wi-Fi uma a uma (vários SSIDs)**
- Lista todas as redes que o roteador informa, pelo caminho real (TR-098 `WLANConfiguration.N` e TR-181
  `WiFi.SSID.N`; senha no `AccessPoint` cujo `SSIDReference` aponta para a rede). Sem limite de quantidade.
- Edita nome, senha (em branco mantém) e habilitado/desabilitado só das redes marcadas e só os campos
  alterados. Nunca escolhe rede pelo número nem por ter o mesmo nome. Campo ausente ou somente leitura:
  recusa com a explicação, sem enviar nada.
- Comandos acompanhados: criada → aguardando contato (HTTP 202 = agendado) → enviada → confirmada pela
  leitura posterior do roteador | erro. Senha nunca em resposta, log, auditoria ou arquivo.

**Padronização opcional dos nomes (por provedor, desligada por padrão)**
- Prefixo + separador, 5 modos de letras (manter, maiúsculo, minúsculo, só a primeira maiúscula/minúscula
  preservando o resto), escolha de aplicar também no prefixo, prévia do nome final, sem prefixo duplicado,
  limite de 32 bytes UTF-8. Gravar a preferência não renomeia rede nenhuma.

**Inventário do roteador (somente leitura)**
- Equipamento (fabricante, modelo, classe, descrição, serial, hardware, firmware, tempo ligado, último
  reinício, horário/fuso, ID no ACS, último contato), MACs separados por WAN/LAN/Wi-Fi.
- Todas as conexões WAN: tipo (PPPoE, DHCP/IPoE, IP estático, bridge), estados administrativo/link/
  conexão, IPv4/IPv6, máscara, gateway, DNS, usuário PPPoE (nunca a senha), MAC, MTU, serviços,
  interface do TR-069, VLAN e prioridade 802.1p ("sem VLAN" x "informação indisponível"), velocidade e
  contadores. Seletor quando há várias WANs.
- LAN (IP, DHCP, portas) e redes Wi-Fi em leitura.
- Contato com o ACS x WAN ativa x acesso à internet (sempre "não verificado": o ACS não testa navegação).
- Tipo, VLAN, frequência e WAN principal só por dados do equipamento (nunca pelo nome/número):
  `ConnectionType`, `AddressingType`, `DHCPv4.Client`, cadeia `LowerLayers`, `Upstream`,
  `Layer3Forwarding.DefaultConnectionService`, rota padrão. Sem dado: "Não informado pelo equipamento"
  ou "Ainda não coletado".
- Coleta no GenieACS em 3 provisions próprias (`dmk-inv-*`), só leitura e lista branca de nomes (padrão e
  de fabricante), nunca valor de credencial; dados estáveis a cada 6 h, estado e contadores a cada 30 min;
  "Atualizar inventário" com aviso quando fica para o próximo contato.
- Abas no painel do provedor e na Central (Central vê também a gerência: endereço do ACS e connection
  request). API para o DMK Prisma: `/api/integracao/inventario`.

**Vínculo do roteador ao cliente por PPPoE, MAC ou IP** (a 1.5.0 que só existia localmente)
- Parâmetro `dmk_wan_mac`; vínculo fixo por cliente (`dados/vinculos.json`); API aceita `pppoe`, `mac`,
  `ip`, `cliente`; rotas `provedores/:id/roteadores`, `vincular` e `desvincular`.

**Migração**: nenhuma rede é renomeada e nenhum comando de configuração é enviado a roteador na instalação
ou atualização; preferências novas começam desligadas; provedores, clientes, vínculos, contas, segredos e
o banco do GenieACS são preservados.

## 1.4.2 — atualizador recusa versão mais antiga
- `atualizar.sh` recusa versão do GitHub mais antiga que a em uso, mesmo com `--forcar`; retorno de
  propósito com `--voltar`.

## 1.4.1 — Intelbras W4-300F sem login PPPoE ("Invalid arguments")
- Scripts e provision `inform` só consultam a árvore do modelo do roteador (pedido da raiz recusado com 9003).
- Falhas antigas limpas ao ligar; mensagens de falha em português com o campo recusado; laboratório TR-069.

## 1.4.0 — personalização
- Tela de abertura, ícones, barra do navegador verde, manifesto do painel, prévia de compartilhamento.

## 1.3.0 — canal do Wi-Fi, aparelhos conectados e IP de internet

## 1.2.0 — API de integração para o DMK Prisma

## 1.1.x — painel público com login seguro, clientes avulsos e app DMK Wi-Fi; comando único na VPS

## 1.0.0 — painel Central/provedor, scripts GenieACS, instalador/atualizador/removedor
