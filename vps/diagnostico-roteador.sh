#!/usr/bin/env bash
# DMK ACS - DIAGNÓSTICO DE UM MODELO DE ROTEADOR (VPS, como root). SOMENTE LEITURA.
#
#   bash diagnostico-roteador.sh W4-300F                 # falhas, tarefas, dados e logs
#   bash diagnostico-roteador.sh W4-300F --captura=600   # + escuta a conversa TR-069 por 600 s
#
# Não grava nada no GenieACS nem no painel, não reinicia serviço e não muda configuração.
# A escuta (--captura) usa o tcpdump na porta CWMP e mostra, para os roteadores desse modelo, a
# sequência de pedidos do ACS e as falhas do roteador: QUAL pedido veio logo antes de cada falha.
# Mostra só nomes de métodos e de parâmetros (nunca valores: senha/PPPoE não aparecem) e não
# guarda a captura em arquivo. Durante a escuta, force uma conexão do roteador (reiniciar, ou
# "Atualizar dados" na ficha, aba Equipamento) para não depender do inform de 5 min.
set -uo pipefail
MODELO="${1:-}"; CAPTURA=0
for arg in "${@:2}"; do case "$arg" in --captura=*) CAPTURA="${arg#*=}" ;; *) echo "Opção desconhecida: $arg" >&2; exit 1 ;; esac; done
[ -n "$MODELO" ] || { sed -n '2,13p' "$0"; exit 1; }
[ "$(id -u)" -eq 0 ] || { echo "Rode como root (sudo)." >&2; exit 1; }

RAIZ="${DMK_ACS_RAIZ:-/opt/dmk-acs}"
PORTA_NBI=7557; PORTA_CWMP=7547
if [ -f "$RAIZ/config/acs.env" ]; then
  PORTA_NBI="$(sed -n 's/^GENIEACS_NBI_PORT=//p' "$RAIZ/config/acs.env")"; PORTA_NBI="${PORTA_NBI:-7557}"
  PORTA_CWMP="$(sed -n 's/^GENIEACS_CWMP_PORT=//p' "$RAIZ/config/acs.env")"; PORTA_CWMP="${PORTA_CWMP:-7547}"
fi
NBI="http://127.0.0.1:$PORTA_NBI"
command -v node >/dev/null || { echo "Falta o node." >&2; exit 1; }
titulo() { printf '\n\033[1;36m== %s\033[0m\n' "$1"; }

titulo "DMK ACS $(cat "$RAIZ/app/VERSION" 2>/dev/null || echo '?') · GenieACS $(node -p "require('$RAIZ/programas/genieacs/node_modules/genieacs/package.json').version" 2>/dev/null || echo '?')"

# ---------------------------------------------------------------- GenieACS: roteadores, falhas, tarefas
MODELO="$MODELO" NBI="$NBI" node - <<'JS'
const http = require('http');
const get = (c) => new Promise((ok, erro) => http.get(process.env.NBI + c, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => { try { ok(JSON.parse(t || '[]')); } catch (e) { erro(new Error(`${c}: ${t.slice(0, 200)}`)); } }); }).on('error', erro));
const q = (o) => encodeURIComponent(JSON.stringify(o));
const v = (n) => (n && typeof n === 'object' && '_value' in n ? n._value : undefined);
const ts = (n) => (n && n._timestamp ? new Date(n._timestamp).toISOString() : '-');
// Folhas com caminho, sem valor (só se foi lido e quando): para ver até onde a leitura chegou
function folhas(no, pref, saida, filtro) {
  if (!no || typeof no !== 'object') return saida;
  for (const [k, x] of Object.entries(no)) {
    if (k.startsWith('_')) continue;
    const p = pref ? `${pref}.${k}` : k;
    if (x && typeof x === 'object' && ('_value' in x || x._object === false)) { if (filtro.test(p)) saida.push([p, x]); }
    else folhas(x, p, saida, filtro);
  }
  return saida;
}
(async () => {
  const devs = await get(`/devices/?query=${q({ '_deviceId._ProductClass': process.env.MODELO })}`);
  console.log(`Roteadores ${process.env.MODELO}: ${devs.length}`);
  for (const d of devs) {
    const sw = v(d.InternetGatewayDevice?.DeviceInfo?.SoftwareVersion) || v(d.Device?.DeviceInfo?.SoftwareVersion) || '?';
    console.log(`\n--- ${d._id}  firmware ${sw}  último inform ${d._lastInform || '-'}  marcas ${JSON.stringify(d._tags || [])}`);
    console.log(`    raízes que o ACS conhece: ${Object.keys(d).filter((k) => !k.startsWith('_') && k !== 'VirtualParameters' && k !== 'Tags').join(', ') || '-'}`);
    for (const n of ['dmk_pppoe', 'dmk_wifi_ssid', 'dmk_wan_ip', 'dmk_canal_24', 'dmk_canal_5']) {
      const x = d.VirtualParameters?.[n];
      console.log(`    ${n.padEnd(14)} ${x ? (v(x) ? 'preenchido' : 'VAZIO') : 'nunca lido'} (${ts(x)})`);
    }
    // Onde o roteador guarda o login PPPoE e se o ACS chegou a ler (sem mostrar o valor)
    for (const [p, x] of folhas(d, '', [], /(WANPPPConnection\.\d+\.Username|PPP\.Interface\.\d+\.Username|ManagementServer\.(URL|ConnectionRequestUsername|PeriodicInformInterval))$/))
      console.log(`    ${p}  ${v(x) !== undefined && v(x) !== '' ? 'lido' : 'sem valor'} (${ts(x)})`);
    const falhas = await get(`/faults/?query=${q({ device: d._id })}`);
    console.log(`    falhas guardadas: ${falhas.length}`);
    for (const f of falhas) console.log(`      [${f.channel}] ${f.code} "${f.message}" tentativas=${f.retries} em ${f.timestamp}\n        detalhe: ${JSON.stringify(f.detail || {}).slice(0, 400)}\n        provisions: ${JSON.stringify(f.provisions || '')}`);
    const tarefas = await get(`/tasks/?query=${q({ device: d._id })}`);
    console.log(`    tarefas na fila: ${tarefas.length}${tarefas.length ? ' -> ' + tarefas.map((t) => `${t.name}@${t.timestamp}`).join(', ') : ''}`);
  }
})().catch((e) => { console.error('Erro lendo o GenieACS:', e.message); process.exitCode = 1; });
JS

# ---------------------------------------------------------------- logs do GenieACS (últimos 7 dias)
titulo "Log do GenieACS (cwmp) - falhas dos roteadores $MODELO, últimos 7 dias"
journalctl -u dmk-acs-cwmp --since "7 days ago" --no-pager 2>/dev/null | grep -F -- "$(printf '%s' "$MODELO" | sed 's/-/%2D/g')" | grep -iE "fault|faulted|error|9003" | tail -40 || true

# ---------------------------------------------------------------- escuta TR-069 (opcional)
[ "$CAPTURA" -gt 0 ] 2>/dev/null || { echo; echo "(sem escuta: use --captura=SEGUNDOS para ver qual pedido gera a falha)"; exit 0; }
command -v tcpdump >/dev/null || { echo "Sem tcpdump nesta VPS: a escuta não roda (instalar é alteração; decida antes)." >&2; exit 1; }
titulo "Escutando a porta $PORTA_CWMP por $CAPTURA s (só ${MODELO}; nomes de métodos e parâmetros, sem valores)"
echo "  >>> AGORA: no painel, abra a ficha do ${MODELO} e clique em \"Atualizar dados\" (aba Equipamento) (ou reinicie o roteador)."
echo "  >>> Aguarde: a escuta mostra o andamento a cada minuto e termina sozinha com a linha \"(fim da escuta: ...)\"."
timeout "$CAPTURA" tcpdump -i any -U -s 0 -w - "tcp port $PORTA_CWMP" 2>/dev/null | MODELO="$MODELO" PORTA="$PORTA_CWMP" TOTAL="$CAPTURA" node -e '
// Lê pcap da entrada (Ethernet, Linux "any" SLL/SLL2), remonta cada sentido de cada conexão TCP e
// imprime os envelopes SOAP: pedido do ACS -> resposta/falha do roteador.
const PORTA = Number(process.env.PORTA), MODELO = process.env.MODELO;
let buf = Buffer.alloc(0), link = null, le = true;
const fluxos = new Map();   // "ip:porta" do roteador -> { ip, cpe, acs } (o que falta de cada sentido)
const porIp = new Map();    // ip do roteador -> { modelo, serial, ultimoPedido }
const outros = new Set(); let envelopes = 0;
const tag = (x, n) => { const m = new RegExp(`<(?:[\\w-]+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${n}>`).exec(x); return m ? m[1].trim() : ""; };
const todas = (x, n) => [...x.matchAll(new RegExp(`<(?:[\\w-]+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${n}>`, "g"))].map((m) => m[1].trim());
const hora = () => new Date().toISOString().slice(11, 23);
function resumo(env) {
  const corpo = tag(env, "Body");
  const m = /<(?:[\w-]+:)?(\w+)[\s>]/.exec(corpo); const nome = m ? m[1] : "(vazio)";
  if (nome === "Fault") return { nome, txt: `FALHA ${tag(corpo, "FaultCode")} ${tag(corpo, "FaultString")}${todas(corpo, "ParameterName").length ? " campos: " + todas(corpo, "ParameterName").join(", ") : ""}` };
  if (nome === "GetParameterNames") return { nome, txt: `GetParameterNames ParameterPath="${tag(corpo, "ParameterPath")}" NextLevel=${tag(corpo, "NextLevel")}` };
  if (nome === "GetParameterValues") { const l = todas(corpo, "string"); return { nome, txt: `GetParameterValues (${l.length}) ${l.slice(0, 6).join(", ")}${l.length > 6 ? ", ..." : ""}` }; }
  if (nome === "SetParameterValues") return { nome, txt: `SetParameterValues ${todas(corpo, "Name").join(", ")}` };
  if (nome === "Inform") return { nome, txt: `Inform [${todas(corpo, "EventCode").join(", ")}]`, modelo: tag(corpo, "ProductClass"), serial: tag(corpo, "SerialNumber") };
  return { nome, txt: nome };
}
function trecho(f, lado, dados) {
  f[lado] = Buffer.concat([f[lado], dados]);
  let s = f[lado].toString("latin1"), i;
  while ((i = s.search(/<\/(?:[\w-]+:)?Envelope>/i)) >= 0) {
    const fim = s.indexOf(">", i) + 1, env = s.slice(0, fim);
    f[lado] = f[lado].subarray(Buffer.byteLength(s.slice(0, fim), "latin1")); s = s.slice(fim);
    const r = resumo(env);
    envelopes++;
    // O roteador é reconhecido pelo IP de origem: há firmware que abre uma conexão TCP nova a cada
    // pedido HTTP, e só a 1ª (a do Inform) diz o modelo e o serial.
    const m = porIp.get(f.ip) || {};
    if (r.modelo) { m.modelo = r.modelo; m.serial = r.serial; porIp.set(f.ip, m); if (r.modelo !== MODELO) outros.add(r.modelo); }
    if (m.modelo !== MODELO) continue;
    if (lado === "acs") { m.ultimoPedido = r.txt; console.log(`${hora()} ${m.serial}  ACS -> ${r.txt}`); }
    else {
      console.log(`${hora()} ${m.serial}  roteador -> ${r.txt}`);
      if (r.nome === "Fault") console.log(`${" ".repeat(13)}>>> falha em resposta a: ${m.ultimoPedido || "(pedido não visto)"}`);
    }
  }
}
function pacote(p) {
  let o = 0, tipo;
  if (link === 1) { tipo = p.readUInt16BE(12); o = 14; if (tipo === 0x8100) { tipo = p.readUInt16BE(16); o = 18; } }
  else if (link === 113) { tipo = p.readUInt16BE(14); o = 16; }
  else if (link === 276) { tipo = p.readUInt16BE(0); o = 20; }
  else return;
  if (tipo !== 0x0800) return;   // só IPv4
  const ihl = (p[o] & 15) * 4, proto = p[o + 9], total = p.readUInt16BE(o + 2);
  if (proto !== 6) return;
  const src = p.subarray(o + 12, o + 16).join("."), dst = p.subarray(o + 16, o + 20).join(".");
  const t = o + ihl, sp = p.readUInt16BE(t), dp = p.readUInt16BE(t + 2), thl = (p[t + 12] >> 4) * 4;
  const dados = p.subarray(t + thl, o + total);
  if (!dados.length) return;
  const daCpe = dp === PORTA, chave = daCpe ? `${src}:${sp}` : `${dst}:${dp}`;
  if (!fluxos.has(chave)) fluxos.set(chave, { ip: daCpe ? src : dst, cpe: Buffer.alloc(0), acs: Buffer.alloc(0) });
  trecho(fluxos.get(chave), daCpe ? "cpe" : "acs", dados);
}
process.stdin.on("data", (c) => {
  buf = Buffer.concat([buf, c]);
  if (link === null) { if (buf.length < 24) return; le = buf.readUInt32LE(0) === 0xa1b2c3d4; link = le ? buf.readUInt32LE(20) : buf.readUInt32BE(20); buf = buf.subarray(24); }
  while (buf.length >= 16) {
    const n = le ? buf.readUInt32LE(8) : buf.readUInt32BE(8);
    if (buf.length < 16 + n) break;
    try { pacote(buf.subarray(16, 16 + n)); } catch { /* pacote cortado */ }
    buf = buf.subarray(16 + n);
  }
});
// Andamento a cada minuto (a escuta fica em silêncio até o roteador conversar com o ACS)
const inicio = Date.now(), TOTAL = Number(process.env.TOTAL) || 0;
const relogio = setInterval(() => {
  const min = Math.round((Date.now() - inicio) / 60000);
  const meus = [...porIp.values()].filter((m) => m.modelo === MODELO).length;
  console.log(`  ... ${min} de ${Math.ceil(TOTAL / 60)} min: ${fluxos.size} conexões, ${envelopes} mensagens TR-069, ${meus} ${MODELO} visto(s)`);
}, 60000);
process.stdin.on("end", () => {
  clearInterval(relogio);
  const meus = [...porIp.values()].filter((m) => m.modelo === MODELO).length;
  console.log(`\n(fim da escuta: ${fluxos.size} conexões, ${envelopes} mensagens TR-069, ${meus} roteador(es) ${MODELO} vistos; outros modelos: ${[...outros].join(", ") || "nenhum"})`);
  if (!fluxos.size) console.log("Nenhuma conexão na porta: confira se o tcpdump tem acesso à interface e se a porta CWMP é essa.");
  else if (!meus) console.log(`Nenhum Inform do ${MODELO} na escuta: force uma conexão dele (reiniciar ou "Atualizar dados") e rode de novo.`);
});
'
