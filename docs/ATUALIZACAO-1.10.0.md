# DMK ACS 1.10.0: atualização e retorno

**O que entra:** versão em uso, aviso de versão nova e botão **Atualizar agora** na Central. Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não envia comando a roteador, não muda rede, regra, conta nem dado gravado.

## Atualizar (na VPS, como root, depois do merge na main)

Desta vez, rode o atualizador **duas vezes** (é um comando só):

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh && bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

A primeira rodada é feita pelo atualizador da 1.9.0, que não conhece a atualização pelo painel: ele instala a 1.10.0,
mas não cria as unidades novas. A segunda mostra "Atualização pelo painel ligada" e "Já está na versão 1.10.0".
O painel não reinicia na segunda. Se ela for esquecida, tudo funciona e a Central mostra o comando que falta.

Da próxima versão em diante, basta **Central → botão da versão (no topo) → Atualizar agora**. O terminal continua valendo.

## Como funciona

1. O painel (usuário `dmkacs`, sem root, `NoNewPrivileges=true`) cria `dados/pedido-atualizacao`.
2. `dmk-acs-atualizar.path` percebe o arquivo e inicia `dmk-acs-atualizar.service` (root), que roda
   `vps/executar-pedido.sh`. O conteúdo do pedido nunca é lido. Link, pasta, arquivo grande ou com mais de 10 min é descartado.
3. Ele chama o `atualizar.sh` sem nenhuma opção: sempre a versão oficial da `main`, testada antes de trocar.
4. O andamento fica em `/opt/dmk-acs/atualizacao/` (só o root grava; o painel lê).

| Arquivo ou unidade | Para quê |
|---|---|
| `dmk-acs-atualizar.path` e `.service` | percebe e atende o pedido; não param junto com o painel |
| `/opt/dmk-acs/atualizacao/estado.json` | etapa e resultado mostrados na tela |
| `/opt/dmk-acs/atualizacao/ultimo.log` | saída da última atualização pelo painel |
| `dados/sessao-atualizacao.json` | existe só durante a atualização: permite a quem pediu reconectar (guarda o hash do cookie, não o cookie) |

## Conferir depois

1. Central: o topo mostra `v1.10.0`. Se a tela parecer antiga, recarregue com Ctrl+F5.
2. Clique na versão: deve dizer que está na mais nova, sem pedir comando no terminal.
3. Na VPS: `systemctl is-active dmk-acs-atualizar.path` responde `active`.

## Se algo der errado

- **A tela diz que o atualizador não atendeu:** `systemctl status dmk-acs-atualizar.path`. Enquanto isso, atualize pelo terminal.
- **A versão nova não subiu:** o painel já voltou para a anterior. Motivo: `journalctl -u dmk-acs-atualizar -n 80`.
- **Sem acesso ao GitHub:** só a verificação para; o restante funciona.

## Voltar para a 1.9.0 (só se precisar, só pelo terminal)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.9.0 --voltar
```

O retorno tira as unidades novas, que a 1.9.0 não conhece.
