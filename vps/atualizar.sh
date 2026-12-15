#!/usr/bin/env bash
# DMK ACS - ATUALIZADOR (VPS, como root).
#
#   bash /opt/dmk-acs/codigo-fonte/vps/atualizar.sh
#
# Opções: --versao=main|v1.2.0   ramo ou tag do GitHub (padrão: main)
#         --forcar               reaplica mesmo se já estiver na versão
#         --voltar               aceita instalar versão MAIS ANTIGA que a em uso (retorno de propósito)
#         --genieacs             atualiza também o GenieACS (dentro da série 1.2)
#
# Passos: baixa do GitHub -> TESTA a versão nova antes de trocar -> backup único (regravado) em
# /opt/dmk-acs/backups/ultimo.tar.gz -> troca o painel -> confere se subiu. Se a versão nova não
# subir, volta sozinho para a anterior. Provedores, segredo e banco do ACS são preservados.
# No terminal ou pelo painel (Central > versão, no topo): o painel só pede, quem roda este script é a
# unidade dmk-acs-atualizar. Nunca rodam duas atualizações ao mesmo tempo.
# Versão do GitHub mais antiga que a em uso é recusada (mesmo com --forcar), salvo com --voltar.
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$AQUI/lib.sh"

REF="main"; FORCAR=0; GENIE=0; VOLTAR=0
for arg in "$@"; do
  case "$arg" in
    --versao=*) REF="${arg#*=}" ;;
    --forcar) FORCAR=1 ;;
    --genieacs) GENIE=1 ;;
    --voltar) VOLTAR=1 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) falhar "Opção desconhecida: $arg" ;;
  esac
done

exigir_root
[ -f "$INSTALACAO" ] || falhar "DMK ACS não está instalado em $RAIZ (use vps/instalar.sh)."
carregar_config
titulo "DMK ACS - atualização"

# Uma atualização por vez (terminal ou painel). A trava cai sozinha quando o script termina.
if command -v flock >/dev/null; then
  exec 9> "$RAIZ/.atualizar.trava"
  flock -n 9 || falhar "Já há uma atualização em andamento. Nada foi alterado."
fi

atual="$(cat "$APP/VERSION" 2>/dev/null || echo '?')"
info "Versão em uso: $atual"

# 1) Baixa do GitHub (sem mexer em nada ainda)
etapa baixando
export GIT_TERMINAL_PROMPT=0   # nunca fica parado pedindo senha; conexão travada desiste em 1 min
git -C "$CODIGO" -c http.lowSpeedLimit=100 -c http.lowSpeedTime=60 fetch --tags --prune origin >/dev/null 2>&1 || falhar "Não consegui falar com o GitHub (git fetch em $CODIGO)."
if git -C "$CODIGO" rev-parse -q --verify "refs/tags/$REF" >/dev/null; then alvo="refs/tags/$REF"; else alvo="origin/$REF"; fi
git -C "$CODIGO" rev-parse -q --verify "$alvo" >/dev/null || falhar "Versão/ramo '$REF' não existe no GitHub."
nova="$(git -C "$CODIGO" show "$alvo:VERSION" | tr -d '[:space:]')"
info "Versão no GitHub ($REF): $nova"
# Trava: não volta para versão mais antiga sem pedir (ex.: --forcar com a main ainda na versão anterior)
versao_menor() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]; }
if [ "$atual" != "?" ] && versao_menor "$nova" "$atual" && [ "$VOLTAR" -eq 0 ]; then
  falhar "A versão no GitHub ($REF: $nova) é MAIS ANTIGA que a em uso ($atual). Nada foi alterado. Se for um retorno de propósito, repita com --voltar."
fi
if [ "$nova" = "$atual" ] && [ "$FORCAR" -eq 0 ] && [ "$GENIE" -eq 0 ]; then
  # Quem veio da 1.9.0 ou anterior: o atualizador antigo não criava estas unidades
  if [ ! -f "$ATUALIZACAO/pronto" ]; then
    if ativar_executor; then ok "Atualização pelo painel ligada"; else aviso "Não consegui ligar a atualização pelo painel: systemctl status dmk-acs-atualizar.path"; fi
  fi
  ok "Já está na versão $atual. Nada a fazer."; exit 0
fi

# 2) Monta e TESTA a versão nova numa pasta temporária
etapa testando
TROCANDO=0; tmp="$(mktemp -d)"

# Volta o painel para a versão de antes (a nova não subiu, ou a troca parou no meio)
voltar_anterior() {
  TROCANDO=0; etapa voltando
  systemctl stop dmk-acs-painel || true   # senão o systemd (Restart=on-failure) religa no meio da devolução
  if [ -d "$APP.anterior" ]; then rm -rf "$APP"; mv "$APP.anterior" "$APP"; fi
  escrever_servicos || true
  systemctl restart dmk-acs-painel || true
  if esperar_versao "$atual"; then etapa voltou; aviso "Voltou para a $atual. Veja o motivo em: journalctl -u dmk-acs-painel -n 80"
  else etapa fora; erro "O painel não respondeu nem na versão anterior: journalctl -u dmk-acs-painel -n 80"; fi
}
esperar_versao() {
  local _
  for _ in $(seq 1 20); do [[ "$(saude_painel)" == *"\"versao\":\"$1\""* ]] && return 0; sleep 1; done
  return 1
}
ao_sair() {
  local st=$?
  trap - EXIT; set +e
  if [ "$TROCANDO" -eq 1 ]; then erro "A atualização parou no meio da troca. Voltando para a $atual..."; voltar_anterior; st=1; fi
  rm -rf "$tmp"; exit "$st"
}
trap ao_sair EXIT

git -C "$CODIGO" archive "$alvo" | tar -x -C "$tmp"
for t in "$tmp"/testes/teste-*.js; do
  node "$t" >/dev/null 2>&1 || falhar "A versão $nova não passou no teste $(basename "$t"). Nada foi alterado."
done
ok "Versão $nova testada"

# 3) Backup único (regravado): painel em uso, configuração e provedores. O banco do ACS não muda
#    numa atualização do painel e fica fora (é grande); o removedor tem --salvar para ele.
etapa copia
mkdir -p "$BACKUPS"
tar -czf "$BACKUPS/ultimo.tar.gz.tmp" -C "$RAIZ" app config instalacao.json \
  $(cd "$RAIZ" && ls -d dados/provedores.json dados/segredo-integracao.txt dados/clientes.json 2>/dev/null)
mv -f "$BACKUPS/ultimo.tar.gz.tmp" "$BACKUPS/ultimo.tar.gz"
ok "Backup em $BACKUPS/ultimo.tar.gz (substitui o anterior)"

# 4) Troca o painel (o código-fonte só passa para a versão nova depois que ela subir)
ufw_atual="$(grep -o '"ufw": \[[^]]*\]' "$INSTALACAO" | sed 's/.*\[\(.*\)\]/\1/')"
dominio_atual="$(sed -n 's/.*"dominio": "\([^"]*\)".*/\1/p' "$INSTALACAO")"
etapa trocando
rm -rf "$APP.anterior"; TROCANDO=1; mv "$APP" "$APP.anterior"
publicar_app "$tmp" "$APP"
# Serviços escritos pela versão NOVA (serviço que ela acrescentar já nasce nesta atualização)
DMK_ACS_RAIZ="$RAIZ" DMK_ACS_SYSTEMD="$SYSTEMD" bash -c '. "$1/vps/lib.sh"; carregar_config; escrever_servicos' _ "$tmp" || escrever_servicos

if [ "$GENIE" -eq 1 ]; then
  info "Atualizando o GenieACS (série 1.2)"
  npm_modulo install --prefix "$PROGRAMAS/genieacs" 'genieacs@1.2' --no-audit --no-fund --loglevel=error
  systemctl restart dmk-acs-cwmp dmk-acs-nbi dmk-acs-fs dmk-acs-ui
  for p in "$PORTA_CWMP" "$PORTA_NBI" "$PORTA_FS" "$PORTA_UI"; do esperar_porta "$p" 60 || falhar "GenieACS não voltou na porta $p: journalctl -u 'dmk-acs-*'"; done
  ok "GenieACS $(node -p "require('$PROGRAMAS/genieacs/node_modules/genieacs/package.json').version")"
fi

etapa conferindo
systemctl restart dmk-acs-painel
if esperar_versao "$nova"; then
  TROCANDO=0
  rm -rf "$APP.anterior"
  git -C "$CODIGO" reset --hard -q "$alvo"
  gravar_instalacao "$nova" "$ufw_atual" "$dominio_atual"
  # Retorno (--voltar) para versão sem a atualização pelo painel: não deixa as unidades sobrando
  [ -f "$tmp/vps/executar-pedido.sh" ] || remover_executor
  titulo "DMK ACS atualizado: $atual -> $nova"
else
  erro "A versão $nova não respondeu. Voltando para a $atual..."
  voltar_anterior
  exit 1
fi
