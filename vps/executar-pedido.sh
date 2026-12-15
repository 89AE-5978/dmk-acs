#!/usr/bin/env bash
# DMK ACS - atende o pedido de atualização feito no painel. Quem chama é a unidade dmk-acs-atualizar
# (root), quando aparece o arquivo dados/pedido-atualizacao.
#
# O painel roda sem root e a pasta dados/ é dele: o pedido NÃO é confiável. Por isso o conteúdo do
# arquivo nunca é lido; só a existência dele conta. Vale se for um arquivo comum, pequeno e recente.
# A atualização é sempre a oficial (atualizar.sh sem nenhuma opção): ramo, tag, comando ou retorno de
# versão não podem ser pedidos pela web.
#
# O andamento vai para $RAIZ/atualizacao/estado.json (pasta só do root; o painel lê):
#   situacao: andamento | concluida | sem-novidade | voltou | falhou
#   etapa:    preparando | baixando | testando | copia | trocando | conferindo | voltando | voltou | fora
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$AQUI/lib.sh"

# Tudo dentro de uma função: o atualizar.sh troca este arquivo no meio do caminho (git reset)
principal() {
  exigir_root
  umask 022
  [ -e "$PEDIDO" ] || [ -L "$PEDIDO" ] || return 0   # o painel desistiu do pedido
  mkdir -p "$ATUALIZACAO"

  local tipo tamanho modificado idade atual agora valido=0
  agora="$(date +%s)"; atual="$(cat "$APP/VERSION" 2>/dev/null || echo '?')"
  # stat não segue link simbólico: link, pasta, fifo e dispositivo caem no "não vale"
  IFS='|' read -r tipo tamanho modificado < <(LC_ALL=C stat -c '%F|%s|%Y' -- "$PEDIDO") || true
  idade=$((agora - ${modificado:-0}))
  case "${tipo:-}" in 'regular file'|'regular empty file')
    if [ "$tamanho" -le 4096 ] && [ "$idade" -ge -60 ] && [ "$idade" -le 600 ]; then valido=1; fi ;;
  esac

  if [ "$valido" -eq 0 ]; then
    rm -rf --one-file-system -- "$PEDIDO"
    aviso "Pedido de atualização inválido ou vencido: ignorado."
    gravar_estado --novo situacao=falhou etapa=preparando "de=$atual" "inicio=$(date -Iseconds)" "fim=$(date -Iseconds)" "mensagem=Pedido inválido ou vencido. Nada foi alterado."
    return 0
  fi

  FEITO=0
  gravar_estado --novo situacao=andamento etapa=preparando "de=$atual" "inicio=$(date -Iseconds)" || true
  rm -f -- "$PEDIDO"   # depois do estado: o painel nunca fica sem saber o que está acontecendo
  trap '[ "$FEITO" -eq 1 ] || gravar_estado situacao=falhou "fim=$(date -Iseconds)" "mensagem=A atualização foi interrompida." || true' EXIT

  local rc=0 em_uso motivo situacao registro="$ATUALIZACAO/ultimo.log"
  rm -f "$registro"; ( umask 077; : > "$registro" )
  DMK_ACS_PELO_PAINEL=1 bash "$AQUI/atualizar.sh" < /dev/null > "$registro" 2>&1 || rc=$?
  cat "$registro"   # também no journalctl -u dmk-acs-atualizar

  em_uso="$(cat "$APP/VERSION" 2>/dev/null || echo '?')"
  motivo="$(sed -n 's/\x1b\[[0-9;]*m//g; s/^ *\[x\] *//p' "$registro" | head -1)"
  if [ "$em_uso" != "$atual" ]; then situacao=concluida; [ "$rc" -eq 0 ] || aviso "O painel subiu na $em_uso, mas o atualizador terminou com aviso."
  elif [ "$rc" -eq 0 ]; then situacao=sem-novidade; motivo=""
  elif grep -q '"etapa":"\(voltou\|fora\)"' "$ATUALIZACAO/estado.json"; then situacao=voltou
  else situacao=falhou; fi
  gravar_estado "situacao=$situacao" "para=$em_uso" "fim=$(date -Iseconds)" "mensagem=$motivo"
  FEITO=1
  return "$rc"
}
principal; exit
