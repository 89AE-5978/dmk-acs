# DMK ACS 1.13.0: configuração completa de 5 roteadores e até 5 roteadores por cliente avulso

**O que entra:** Intelbras W6-1500 e ZTE F6600P no mapa de marcas; W4-300F, H199A e Archer C20 v5 completados;
grupos novos na aba **Configurar** (concessão do DHCP, VLAN, IPv6, Wi-Fi 2,4 e 5 GHz, UPnP); cliente avulso com
1 até 5 roteadores. Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não envia nada a roteador sozinha e não muda o limite de nenhum cliente que já
existe (o limite dele passa a ser o número de roteadores que ele já tem).

## Atualizar

Central → botão da versão (no topo) → **Atualizar agora**. Ou pelo terminal, na VPS, como root:

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

Nenhum arquivo novo em `dados/`. O limite de roteadores fica no cadastro do cliente (`contas.json`).

## Depois de atualizar

1. Central → **Clientes avulsos**: os H199A ("ZXHN H199A") e o F6600P agora aparecem com mapa na aba Configurar.
2. Abra um cliente → **Dados** → "Roteadores do cliente": escolha de 1 a 5 → **Salvar**.
3. Cliente com mais roteadores do que o limite: a lista mostra "acima do limite"; esses ficam fora do app.

## Testar um modelo real (um por vez, com o "sim" do responsável)

1. Escolha **um** roteador de teste. Ficha → **Configurar** → **Ler do roteador**.
2. Confira o topo: fabricante, modelo e "mapa <marca> <modelo>". Sem mapa = o ProductClass real é outro (anote e
   avise; no W6-1500 isso ainda não foi visto).
3. Campo "Ainda não lido" depois da leitura = o roteador não tem esse caminho. Não use esse campo e avise para
   corrigir o mapa (os nomes marcados como hipótese no relatório do modelo são os mais prováveis de faltar).
4. Mude **um** campo simples (ex.: concessão do DHCP ou UPnP), aplique com o código e confira na tela do roteador.
5. Só depois teste o rádio do Wi-Fi (os aparelhos caem por alguns segundos) e, por último, VLAN e PPPoE (com
   alguém no local: valor errado deixa o roteador sem internet e sem ACS).
6. Tudo certo: Central → **Marcas** → modelo → **Situação** → "Testada em roteador real".

## Voltar à versão anterior

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.12.0 --voltar
```

O campo `limiteRoteadores` no cadastro é ignorado pela 1.12.0 (lá não havia limite).
