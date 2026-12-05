'use strict';
/**
 * Gera docs/INVENTARIO-MODELOS.md: o que cada roteador do laboratório informa no inventário, lido do
 * painel (Central) com o GenieACS real do laboratório no ar (node iniciar.js).
 *   node relatorio-modelos.js
 */
const fs = require('node:fs');
const path = require('node:path');

const PAINEL = 'http://127.0.0.1:17580';
const SIM = 'Informado', NAO = 'Não informado';
const tem = (c) => !!c && c.v !== null && c.v !== undefined && c.v !== '' && !(Array.isArray(c.v) && !c.v.length);

(async () => {
  let ck = '';
  const pedir = async (m, c, b) => {
    const r = await fetch(PAINEL + c, { method: m, redirect: 'manual', headers: { ...(b ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: b ? JSON.stringify(b) : undefined });
    const s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0];
    try { return await r.json(); } catch { return null; }
  };
  const t = await pedir('POST', '/simulacao/entrar', { papel: 'central' }); await pedir('GET', '/' + t.caminho);
  const linhas = [];
  for (const prov of ['starnet', 'exemplo']) {
    for (const r of await pedir('GET', `/api/central/provedores/${prov}/roteadores`)) {
      const d = await pedir('GET', `/api/central/roteadores/${encodeURIComponent(r.id)}/inventario`);
      const e = d.equipamento || {};
      const w = d.wans;
      const algum = (f) => w.some(f);
      linhas.push({
        modelo: `${r.fabricante} ${r.modelo}`, dados: d.modeloDados,
        itens: {
          'Identificação (fabricante, modelo, serial, hw, fw)': ['fabricante', 'modelo', 'serial', 'hardware', 'firmware'].every((k) => tem(e[k])) ? SIM : ['fabricante', 'modelo', 'serial', 'hardware', 'firmware'].filter((k) => tem(e[k])).join(', ') || NAO,
          'Tempo ligado / último reinício': tem(e.uptime) ? `${SIM}${e.reinicioEstimado ? ' (reinício estimado)' : ''}` : NAO,
          'Horário e fuso': tem(e.horario) || tem(e.fuso) ? SIM : NAO,
          'MACs (WAN / LAN / Wi-Fi)': ['WAN', 'LAN', 'Wi-Fi'].map((x) => `${x} ${(e.macs || []).filter((m) => m.tipo === x).length}`).join(' · '),
          'Conexões WAN': `${w.length}${w.length ? ` (${w.map((x) => (tem(x.tipo) ? x.tipo.v : '?')).join(', ')})` : ''}`,
          'WAN principal comprovada': d.resumo.wanPrincipal.id ? `Sim, por ${d.resumo.wanPrincipal.comprovadaPor}` : 'Não',
          'Estados (admin/link/conexão)': algum((x) => tem(x.estados.conexao)) ? (algum((x) => tem(x.estados.link)) ? SIM : 'Conexão sim; link não') : NAO,
          'IPv4 / gateway / DNS': algum((x) => tem(x.ipv4.endereco)) ? `IP sim; gateway ${algum((x) => tem(x.ipv4.gateway)) ? 'sim' : 'não'}; DNS ${algum((x) => tem(x.ipv4.dns)) ? 'sim' : 'não'}` : NAO,
          IPv6: algum((x) => (x.ipv6.enderecos || []).length || (x.ipv6.extras || []).length) ? (algum((x) => (x.ipv6.extras || []).length) ? 'Só parâmetros do fabricante' : SIM) : NAO,
          'Usuário PPPoE': algum((x) => tem(x.pppoeUsuario)) ? SIM : NAO,
          'MTU / MRU': algum((x) => tem(x.mtu)) ? SIM : NAO,
          'Serviços (INTERNET, TR069...)': algum((x) => tem(x.servicos)) ? SIM : NAO,
          'Interface do TR-069 identificada': algum((x) => x.gerenciamento.v) ? 'Sim' : 'Não identificada',
          VLAN: [...new Set(w.map((x) => ({ 'com-vlan': `VLAN ${x.vlan.id}`, 'sem-vlan': 'sem VLAN', indisponivel: 'indisponível' })[x.vlan.situacao]))].join(', ') || NAO,
          'Velocidade negociada': algum((x) => tem(x.velocidade)) ? SIM : NAO,
          'Contadores de tráfego': algum((x) => x.contadores) ? SIM : NAO,
          'LAN (IP, DHCP, portas)': tem(d.lan.ip) ? `IP sim; DHCP ${tem(d.lan.dhcp && d.lan.dhcp.inicio) ? 'sim' : 'não'}; portas ${d.lan.portas.length}` : NAO,
          'Redes Wi-Fi (faixa pelos dados)': `${d.wifi.length} rede(s)${d.wifi.length ? `; faixa ${d.wifi.every((x) => tem(x.faixa)) ? 'em todas' : 'em ' + d.wifi.filter((x) => tem(x.faixa)).length}` : ''}`,
        },
      });
    }
  }
  const chaves = Object.keys(linhas[0].itens);
  const md = `# O que cada modelo testado disponibiliza no inventário

Gerado por \`laboratorio/relatorio-modelos.js\` em ${new Date().toISOString().slice(0, 10)}, com o GenieACS 1.2.16 real do
laboratório e os roteadores **simulados** de \`laboratorio/cpe/perfis.js\` (dados fictícios). Os perfis
reproduzem a estrutura de parâmetros de cada família de equipamento; o roteador real pode informar mais
ou menos campos, conforme o firmware. O painel mostra só o que o equipamento informa e diz
"Não informado pelo equipamento" no resto.

| | ${linhas.map((l) => `${l.modelo} (${l.dados})`).join(' | ')} |
|---|${linhas.map(() => '---').join('|')}|
${chaves.map((k) => `| ${k} | ${linhas.map((l) => l.itens[k]).join(' | ')} |`).join('\n')}

## Observações por modelo

- **Intelbras W4-300F 1.33.19** (perfil baseado no equipamento real em produção, que informa o login PPPoE em
  \`WANConnectionDevice.1.WANPPPConnection.1.Username\`): não informa \`ConnectionType\` no perfil simulado,
  então o tipo aparece como "PPP (transporte não informado)"; sem objeto de VLAN nem lista de serviços.
  **Pendente:** conferir no equipamento real quais campos de WAN, LAN e VLAN o firmware disponibiliza.
- **Huawei EG8145V5**: TR-098 clássico; WAN PPPoE sem objeto de VLAN no perfil (VLAN "indisponível").
- **ZTE H199A**: 4 WANs com VLAN e prioridade no objeto do fabricante \`X_ZTE-COM_WANGponLinkConfig\` e serviços
  em \`X_ZTE-COM_ServiceList\`; IPv6 só em parâmetro do fabricante; WAN principal pelo \`DefaultConnectionService\`.
  **Pendente:** os nomes exatos dos parâmetros de fabricante devem ser confirmados num H199A real
  (\`vps/diagnostico-roteador.sh H199A\`); a coleta aceita variações (\`VLANID\`, \`VLANIDMark\`, \`X_..._VLAN\`, \`802-1pMark\`...).
- **TR-181 genérico (EX-AX3000)**: sem cadeia \`LowerLayers\` no perfil antigo, então a WAN não pode ser comprovada
  (aparece como "não classificada"); é o caso de equipamento TR-181 incompleto.
- **TR-181 completo (EX-BE9000)**: PPPoE sobre \`VLANTermination\` (VLAN 100), IPv6 padrão, rota padrão e LAN em bridge.
`;
  const destino = path.join(__dirname, '..', 'docs', 'INVENTARIO-MODELOS.md');
  fs.writeFileSync(destino, md);
  console.log(`gravado ${destino} (${linhas.length} modelos)`);
})().catch((e) => { console.error(e); process.exit(1); });
