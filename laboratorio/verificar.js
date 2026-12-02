'use strict';
/**
 * Aperta, pelo painel (como o operador do provedor), os botões da ficha de cada roteador
 * simulado e mostra o que o painel respondeu. Também confere a API do DMK Prisma.
 *
 *   node verificar.js            (com o laboratório no ar: node iniciar.js)
 *   node verificar.js --sem-gravar   só leituras (não troca Wi-Fi nem canal)
 */
const fs = require('node:fs');
const path = require('node:path');

const PAINEL = 'http://127.0.0.1:17580';
const semGravar = process.argv.includes('--sem-gravar');

function navegador() {
  let ck = '';
  return async (metodo, caminho, corpo, cab = {}) => {
    const r = await fetch(PAINEL + caminho, { method: metodo, redirect: 'manual', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    let json = null; try { json = await r.json(); } catch { /* sem json */ }
    return { status: r.status, json };
  };
}
const linha = (rotulo, r) => console.log(`  ${rotulo.padEnd(28)} ${r.status} ${r.json && (r.json.erro || r.json.situacao) ? (r.json.erro || r.json.situacao) : ''}`);

(async () => {
  for (const provedor of ['starnet', 'exemplo']) {
    const nav = navegador();
    const { json } = await nav('POST', '/simulacao/entrar', { papel: 'provedor', provedor });
    await nav('GET', '/' + json.caminho);
    const lista = await nav('GET', '/api/provedor/roteadores');
    console.log(`\n== ${provedor}: ${lista.json.length} roteador(es)`);
    for (const r of lista.json) {
      console.log(`- ${r.modelo} ${r.serial} | ${r.online ? 'online' : 'offline'} | PPPoE: ${r.pppoe || '(sem login PPPoE)'} | cliente: ${r.cliente || '-'} | Wi-Fi: ${r.ssid || '-'} | IP: ${r.ip || '-'} | canal 2,4: ${r.canal24 ? (r.canal24.auto ? 'auto' : r.canal24.canal) + ' (' + r.canal24.possiveis.length + ' possíveis)' : '-'} | canal 5: ${r.canal5 ? (r.canal5.auto ? 'auto' : r.canal5.canal) : '-'}`);
      const id = encodeURIComponent(r.id);
      const ler = await nav('POST', `/api/provedor/roteadores/${id}/atualizar`);
      linha('Ler dados agora', ler);
      if (ler.json && ler.json.roteador) console.log(`  ${''.padEnd(28)} -> PPPoE lido: ${ler.json.roteador.pppoe || '(vazio)'} | cliente: ${ler.json.roteador.cliente || '-'}`);
      const ap = await nav('POST', `/api/provedor/roteadores/${id}/aparelhos`);
      linha('Aparelhos', ap);
      if (ap.json && ap.json.aparelhos) console.log(`  ${''.padEnd(28)} -> ${ap.json.aparelhos.map((a) => `${a.nome || a.mac} (${a.conexao})`).join(', ') || 'nenhum'}`);
      if (!semGravar) {
        linha('Wi-Fi (nome + senha)', await nav('POST', `/api/provedor/roteadores/${id}/wifi`, { ssid: (r.ssid || 'TESTE') , senha: 'Teste2026lab' }));
        linha('Canal 2,4 GHz -> 11', await nav('POST', `/api/provedor/roteadores/${id}/canal`, { faixa: '24', canal: 11 }));
        linha('Canal 2,4 GHz -> automático', await nav('POST', `/api/provedor/roteadores/${id}/canal`, { faixa: '24', canal: 'auto' }));
      }
    }
  }
  // Integração DMK Prisma (servidor-a-servidor): roteador pelo login PPPoE
  const segredo = fs.readFileSync(path.join(__dirname, 'dados', 'painel', 'segredo-integracao.txt'), 'utf8').trim();
  const nav = navegador();
  console.log('\n== DMK Prisma (API de integração)');
  for (const [prov, login] of [['starnet', 'starnet.carlos'], ['starnet', 'starnet.joao'], ['exemplo', 'exemplo.ana']]) {
    const r = await nav('GET', `/api/integracao/roteador?provedor=${prov}&pppoe=${login}`, null, { Authorization: `Bearer ${segredo}` });
    console.log(`  roteador de ${login.padEnd(16)} ${r.status} ${r.json ? (r.json.erro || `${r.json.modelo} ${r.json.online ? 'online' : 'offline'} ${r.json.cliente}`) : ''}`);
  }
  const ps = await nav('GET', '/api/integracao/provedores', null, { Authorization: `Bearer ${segredo}` });
  console.log('  provedores:', ps.json.map((p) => `${p.id} (${p.roteadores} roteadores, ${p.online} online)`).join(' | '));
})().catch((e) => { console.error(e); process.exit(1); });
