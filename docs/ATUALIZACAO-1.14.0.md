# DMK ACS 1.14.0: roteador avisa a cada 60 s e sincronização pelo DMK Prisma

**O que entra:**
- Os roteadores passam a avisar o ACS a cada **60 segundos**. Antes o intervalo era de 300 s.
- A API ganha `POST /api/integracao/provedores/<provedor>/roteadores/<id>/atualizar`. É ela que o botão
  **Sincronizar agora** do DMK Prisma (1.647) usa. Detalhes em `CHANGELOG.md`.

**Como o intervalo muda:**
- A provision `inform` do DMK que ainda estiver no texto da 1.13.0 é trocada pela nova ao ligar.
- Uma provision `inform` editada à mão continua como está.
- Cada roteador recebe os 60 s no próximo contato, ou seja, em até 5 minutos depois da atualização.
- Nada mais é enviado ao roteador.

## Atualizar

Central → botão da versão → **Atualizar agora**. Ou, na VPS, como root:

```bash
bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
```

## Depois de atualizar

1. Confira no log do ACS a linha `provision básica "inform" atualizada`.
2. No DMK Prisma: **TR-069 / ACS → Roteadores** → abra um roteador → **Sincronizar agora**.
   - Se o roteador atender, os dados chegam na hora.
   - Se ele estiver atrás de CGNAT ou sem rota até a porta 7547, o pedido fica na fila e roda no próximo aviso, em até 60 s.

## Volta

`bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh --voltar 1.13.0`. A provision `inform` de 60 s continua no GenieACS até ser
regravada à mão, e não faz mal.
