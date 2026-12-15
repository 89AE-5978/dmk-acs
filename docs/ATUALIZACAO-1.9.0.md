# DMK ACS 1.9.0: atualização e retorno

**O que entra:** telas reorganizadas no PC e no celular, aviso de rede principal desabilitada e erros em português.
Detalhes em `CHANGELOG.md`.

**O que a atualização NÃO faz:** não envia comando a roteador, não liga rede sozinha, não muda regra, marcação,
conta nem dado gravado. Não há arquivo novo em `dados/`. A integração com o DMK Prisma continua igual (os dados do
roteador com redes principais ganham `ligada24` e `ligada5`: `true`, `false` ou `null` se não informado).

## Atualizar (na VPS, como root, depois do merge na main)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

## O que muda no uso

- Ficha do roteador no provedor: **Resumo, Diagnóstico e Roteador** saíram. O estado da conexão está em **Internet**;
  cliente, vínculo, série, firmware e a hora da leitura, em **Equipamento**. O botão é **Atualizar dados**.
- Cliente avulso: trocar o Wi-Fi é na aba **Redes Wi-Fi**.
- Rede principal desabilitada: aparece "desabilitada" na lista. Abra a ficha, **Redes Wi-Fi**, **Habilitar junto** e
  envie; ou marque outra rede em **Alterar**.

## Conferir depois

1. Central e provedor abrem e as listas aparecem (PC e celular). Se a tela parecer antiga, recarregue com Ctrl+F5.
2. Abra um roteador online → **Aparelhos**: a lista carrega.

## Voltar para a 1.8.2 (só se precisar)

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --versao=v1.8.2 --voltar
```
