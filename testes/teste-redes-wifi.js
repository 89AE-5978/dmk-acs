'use strict';
/**
 * Redes Wi-Fi uma a uma (SSIDs pelo caminho real), com um GenieACS IMITADO (NBI falsa em memória).
 * Dados fictícios. Roda sem rede e sem dependências:  node testes/teste-redes-wifi.js
 *
 * Cenários: ZTE H199A (TR-098) com oito SSIDs, nomes iguais e diferentes, redes desligadas, campo
 * somente leitura; TR-181 com AccessPoint fora da ordem dos SSIDs; roteador com uma rede só; tarefa
 * na fila (HTTP 202), recusada e aplicada na hora (HTTP 200) com confirmação pela leitura; isolamento
 * entre provedores; padronização dos nomes; redes principais (2,4 + 5 GHz unificada ou separada) usadas
 * pela troca simples do Wi-Fi; senha nunca em resposta, log, auditoria ou arquivo.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const SENHA = 'Senha-Teste-9876';
const SENHA2 = 'OutraSenha12345';
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dmkacs-redes-'));
const antigo = new Date(Date.now() - 3600e3).toISOString();
const agora = () => new Date().toISOString();
const v = (valor, w = true, tipo = typeof valor === 'boolean' ? 'xsd:boolean' : 'xsd:string') => ({ _value: valor, _type: tipo, _writable: w, _timestamp: antigo });
const oculto = (w = true) => ({ _value: '', _type: 'xsd:string', _writable: w, _timestamp: antigo });

// ------------------------------------------------------------------ roteadores fictícios
function wlan({ ssid, ativo, canal, possiveis, padrao, senha = 'KeyPassphrase', ssidGravavel = true }) {
  const o = { SSID: v(ssid, ssidGravavel), Enable: v(ativo), Channel: v(canal), PossibleChannels: v(possiveis, false), Standard: v(padrao) };
  if (senha === 'KeyPassphrase') o.KeyPassphrase = oculto();
  if (senha === 'PSK') o.PreSharedKey = { 1: { KeyPassphrase: oculto(), PreSharedKey: oculto() } };
  return o;
}
function zteH199a(id, tag) {
  // 1-4: 2,4 GHz; 5-8: 5 GHz. Rede 1 e 5 com o MESMO nome. Rede 8 com SSID somente leitura.
  const W = {
    1: wlan({ ssid: 'MARIA_CASA', ativo: true, canal: 6, possiveis: '1-13', padrao: 'b,g,n', senha: 'PSK' }),
    2: wlan({ ssid: 'MARIA_VISITA', ativo: false, canal: 6, possiveis: '1-13', padrao: 'b,g,n', senha: 'PSK' }),
    3: wlan({ ssid: 'SSID3', ativo: false, canal: 6, possiveis: '1-13', padrao: 'b,g,n', senha: 'PSK' }),
    4: wlan({ ssid: 'SSID4', ativo: false, canal: 6, possiveis: '1-13', padrao: 'b,g,n', senha: 'PSK' }),
    5: wlan({ ssid: 'MARIA_CASA', ativo: true, canal: 44, possiveis: '36,40,44,48,149,153,157,161', padrao: 'a,n,ac', senha: 'PSK' }),
    6: wlan({ ssid: 'SSID6', ativo: false, canal: 44, possiveis: '36,40,44,48', padrao: 'a,n,ac', senha: 'PSK' }),
    7: wlan({ ssid: 'SSID7', ativo: false, canal: 44, possiveis: '36,40,44,48', padrao: 'a,n,ac', senha: 'PSK' }),
    8: wlan({ ssid: 'SSID8', ativo: false, canal: 44, possiveis: '36,40,44,48', padrao: 'a,n,ac', senha: 'PSK', ssidGravavel: false }),
  };
  return { _id: id, _lastInform: agora(), _tags: [tag], _deviceId: { _Manufacturer: 'ZTE', _ProductClass: 'H199A', _SerialNumber: id },
    VirtualParameters: { dmk_pppoe: { _value: 'starnet.maria' }, dmk_wifi_ssid: { _value: 'MARIA_CASA' } },
    InternetGatewayDevice: { DeviceInfo: { SoftwareVersion: v('V9.0.10P1N12', false) }, LANDevice: { 1: { WLANConfiguration: W } } } };
}
function umaRede(id, tag) {
  return { _id: id, _lastInform: agora(), _tags: [tag], _deviceId: { _Manufacturer: 'Intelbras', _ProductClass: 'W4-300F', _SerialNumber: id },
    InternetGatewayDevice: { DeviceInfo: { SoftwareVersion: v('1.33.19', false) }, LANDevice: { 1: { WLANConfiguration: { 1: wlan({ ssid: 'CARLOS_2G', ativo: true, canal: 6, possiveis: '1-13', padrao: 'b,g,n' }) } } } } };
}
function tr181(id, tag) {
  return { _id: id, _lastInform: agora(), _tags: [tag], _deviceId: { _Manufacturer: 'Exemplo', _ProductClass: 'EX-AX3000', _SerialNumber: id },
    Device: { DeviceInfo: { SoftwareVersion: v('3.2.1', false) }, WiFi: {
      Radio: { 1: { OperatingFrequencyBand: v('2.4GHz', false) }, 2: { OperatingFrequencyBand: v('5GHz', false) } },
      SSID: { 1: { SSID: v('ANA_CASA'), Enable: v(true), LowerLayers: v('Device.WiFi.Radio.1.', false) },
        2: { SSID: v('ANA_CASA'), Enable: v(true), LowerLayers: v('Device.WiFi.Radio.2.', false) },
        3: { SSID: v('ANA_IOT'), Enable: v(false), LowerLayers: v('', false) } },
      // AccessPoint fora da ordem: o 1 aponta para o SSID 2 e o 2 para o SSID 1; SSID 3 sem AccessPoint
      AccessPoint: { 1: { SSIDReference: v('Device.WiFi.SSID.2.', false), Security: { KeyPassphrase: oculto() } },
        2: { SSIDReference: v('Device.WiFi.SSID.1.', false), Security: { KeyPassphrase: oculto() } } },
    } } };
}
const DISP = [zteH199a('ZTE-1', 'dmk_127_0_0_1_starnet'), umaRede('W4-1', 'dmk_127_0_0_1_starnet'), tr181('T181-1', 'dmk_127_0_0_1_starnet'), zteH199a('OUTRO-1', 'dmk_127_0_0_1_exemplo')];

// ------------------------------------------------------------------ GenieACS imitado
const modo = {};          // id -> 'fila' | 'aplica' | 'recusa'
const fila = new Map();   // idTarefa -> tarefa
const falhas = new Map(); // "<dev>:task_<id>" -> falha
const recebidas = [];
let seq = 0;
const no = (doc, c) => c.split('.').reduce((n, p) => (n == null ? n : n[p]), doc);
function aplicar(doc, t) {
  const ts = agora();
  if (t.name === 'setParameterValues') for (const [c, valor] of t.parameterValues) { const n = no(doc, c); if (n) { n._value = valor; n._timestamp = ts; } }
  if (t.name === 'getParameterValues') for (const c of t.parameterNames) { const n = no(doc, c); if (n) { if (/KeyPassphrase|PreSharedKey$/.test(c)) n._value = ''; n._timestamp = ts; } }
  if (t.name === 'refreshObject') {
    const marca = (o) => { for (const [k, x] of Object.entries(o || {})) if (x && typeof x === 'object') { if ('_value' in x) { x._timestamp = ts; if (/KeyPassphrase|PreSharedKey/.test(k)) x._value = ''; } else marca(x); } };
    marca(no(doc, t.objectName.replace(/\.$/, '')));
  }
  doc._lastInform = ts;
}
const nbi = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => { corpo += c; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const json = (x, st = 200) => { res.statusCode = st; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(x)); };
    if (req.method === 'PUT') return res.end();
    if (req.method === 'GET' && u.pathname === '/devices/') {
      const q = JSON.parse(u.searchParams.get('query') || '{}');
      const doId = (id) => !q._id || (q._id.$in ? q._id.$in.includes(id) : id === q._id);
      return json(DISP.filter((d) => doId(d._id) && (!q._tags || d._tags.includes(q._tags))));
    }
    const m = /^\/devices\/([^/]+)\/tasks$/.exec(u.pathname);
    if (req.method === 'POST' && m) {
      const id = decodeURIComponent(m[1]); const t = JSON.parse(corpo); const idT = 't' + (++seq);
      recebidas.push({ id, ...t, _id: idT });
      const doc = DISP.find((d) => d._id === id);
      if ((modo[id] || 'aplica') === 'aplica') { aplicar(doc, t); return json({ _id: idT, ...t }, 200); }
      fila.set(idT, { id, t });
      if (modo[id] === 'recusa' && t.name === 'setParameterValues') falhas.set(`${id}:task_${idT}`, { _id: `${id}:task_${idT}`, code: 'cwmp.9007', message: 'Invalid parameter value', detail: { setParameterValuesFault: [{ parameterName: t.parameterValues[0][0], faultCode: '9007', faultString: 'Invalid parameter value' }] } });
      return json({ _id: idT, ...t }, 202);
    }
    if (req.method === 'GET' && u.pathname === '/tasks/') { const q = JSON.parse(u.searchParams.get('query')); return json(fila.has(q._id) ? [{ _id: q._id }] : []); }
    if (req.method === 'GET' && u.pathname === '/faults/') { const q = JSON.parse(u.searchParams.get('query')); return json(q._id && falhas.has(q._id) ? [falhas.get(q._id)] : []); }
    if (req.method === 'GET' && /^\/(provisions|presets)\/$/.test(u.pathname)) return json([]);
    if (req.method === 'DELETE') { const t = decodeURIComponent(u.pathname.split('/').pop()); fila.delete(t); falhas.delete(t); return res.end(); }
    res.statusCode = 404; res.end();
  });
});
/** O roteador "entra em contato": roda as tarefas na fila dele (as recusadas ficam com a falha). */
function contato(id) {
  const doc = DISP.find((d) => d._id === id);
  for (const [idT, x] of [...fila]) if (x.id === id && ![...falhas.keys()].includes(`${id}:task_${idT}`)) { aplicar(doc, x.t); fila.delete(idT); }
}

(async () => {
  // ---------------------------------------------------------------- 1) padronização dos nomes
  const N = require('../servidor/publico/assets/nome-ssid');
  const cfg = (o) => ({ ativo: true, prefixo: 'TEC', separador: '_', capitalizacao: 'manter', capitalizarPrefixo: false, ...o });
  assert.equal(N.montarNome('Marta Silva', cfg({ capitalizacao: 'maiusculo' })), 'TEC_MARTA SILVA', 'exemplo do pedido');
  assert.equal(N.montarNome('  Márta  sIlva ', { ativo: false, prefixo: 'TEC', separador: '_', capitalizacao: 'maiusculo' }), '  Márta  sIlva ', 'desativada: exatamente o digitado');
  assert.equal(N.montarNome('TEC_Marta', cfg({ capitalizacao: 'maiusculo' })), 'TEC_MARTA', 'não duplica o prefixo');
  assert.equal(N.montarNome('tec_Marta', cfg()), 'TEC_Marta', 'prefixo já digitado em minúsculas não se repete');
  assert.equal(N.montarNome('marta SILVA', cfg({ capitalizacao: 'primeira_maiuscula' })), 'TEC_Marta SILVA', 'só a primeira letra maiúscula, resto preservado');
  assert.equal(N.montarNome('Marta SILVA', cfg({ capitalizacao: 'primeira_minuscula' })), 'TEC_marta SILVA', 'só a primeira letra minúscula, resto preservado');
  assert.equal(N.montarNome('2º Andar', cfg({ prefixo: '', separador: '', capitalizacao: 'primeira_minuscula' })), '2º andar', 'primeira LETRA (pula números)');
  assert.equal(N.montarNome('Marta', cfg({ capitalizacao: 'minusculo', capitalizarPrefixo: true })), 'tec_marta', 'capitalização também no prefixo');
  assert.equal(N.montarNome('Marta', cfg({ capitalizacao: 'minusculo' })), 'TEC_marta', 'prefixo preservado');
  assert.equal(N.erroDoNome('A'.repeat(32)), '');
  assert.match(N.erroDoNome('Ç'.repeat(17)), /34 bytes/, 'limite em bytes UTF-8');
  assert.match(N.erroDoNome('linha\nquebrada'), /inválido/);
  assert.match(N.erroDoNome('   '), /Informe/);

  // ---------------------------------------------------------------- 2) leitura das redes pelo caminho real
  const W = require('../servidor/lib/redes-wifi');
  const zte = W.redesDoDocumento(zteH199a('Z', 't'));
  assert.equal(zte.modelo, 'TR-098');
  assert.equal(zte.redes.length, 8, 'oito SSIDs, sem limite');
  assert.deepEqual(zte.redes.map((r) => r.faixa), ['2,4 GHz', '2,4 GHz', '2,4 GHz', '2,4 GHz', '5 GHz', '5 GHz', '5 GHz', '5 GHz'], 'faixa pelos dados de cada rede');
  assert.deepEqual(zte.redes.map((r) => r.habilitada), [true, false, false, false, true, false, false, false]);
  assert.equal(zte.redes[0].campos.senha.caminho, 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase');
  assert.equal(zte.redes[7].campos.nome.gravavel, false, 'SSID somente leitura');
  assert.ok(!JSON.stringify(zte).includes('_value'), 'nada de valor bruto (nem senha) na resposta');
  const t181 = W.redesDoDocumento(tr181('T', 't'));
  assert.equal(t181.modelo, 'TR-181');
  assert.deepEqual(t181.redes.map((r) => [r.caminho, r.faixa, r.campos.senha && r.campos.senha.caminho]), [
    ['Device.WiFi.SSID.1', '2,4 GHz', 'Device.WiFi.AccessPoint.2.Security.KeyPassphrase'],
    ['Device.WiFi.SSID.2', '5 GHz', 'Device.WiFi.AccessPoint.1.Security.KeyPassphrase'],
    ['Device.WiFi.SSID.3', '', null],
  ], 'senha no AccessPoint que aponta para o SSID (não pelo número); faixa vazia quando não informada');
  // Sem dados de faixa, nada de supor pelo número da rede
  assert.equal(W.faixaDosDados({}), '');

  // ---------------------------------------------------------------- 3) plano: só o selecionado, só o alterado
  const red = zte.redes;
  const C = (n) => `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${n}`;
  let p = W.planejar(red, { redes: [C(5)], nome: 'MARIA_5G' }, N.PADRAO);
  assert.deepEqual(p.valores, [[`${C(5)}.SSID`, 'MARIA_5G', 'xsd:string']], 'só a rede 5, mesmo com a 1 de nome igual');
  const falhaCom = (fn, re) => { try { fn(); } catch (e) { assert.equal(e.status, 400); assert.match(e.message, re); return e; } assert.fail('deveria recusar: ' + re); };
  falhaCom(() => W.planejar(red, { redes: [C(3)], nome: 'SSID3', senha: '' }, N.PADRAO), /Nada para alterar/);
    // Selecionar uma rede desligada e trocar só o nome não a liga
    p = W.planejar(red, { redes: [C(3)], nome: 'NOVA' }, N.PADRAO);
    assert.ok(!p.valores.some(([c]) => c.endsWith('.Enable')), 'selecionar não habilita');
    // Várias redes escolhidas explicitamente; senha só no campo que cada uma tem
    p = W.planejar(red, { redes: [C(1), C(5)], senha: 'Senha-Teste-9876', habilitada: true }, N.PADRAO);
    assert.deepEqual(p.valores.map(([c]) => c), [`${C(1)}.PreSharedKey.1.KeyPassphrase`, `${C(5)}.PreSharedKey.1.KeyPassphrase`], 'já habilitadas: só a senha');
    assert.ok(p.alvos.every((a) => a.esperado !== 'Senha-Teste-9876'), 'senha não fica nos alvos');
    falhaCom(() => W.planejar(red, { redes: [C(8)], nome: 'X' }, N.PADRAO), /somente leitura/);
    falhaCom(() => W.planejar(red, { redes: [C(8), C(2)], nome: 'X' }, N.PADRAO), /Nada foi enviado/);
    falhaCom(() => W.planejar(red, { redes: [C(9)], nome: 'X' }, N.PADRAO), /não pertence/);
    falhaCom(() => W.planejar(red, { redes: ['Device.WiFi.SSID.1'], nome: 'X' }, N.PADRAO), /não pertence/);
    falhaCom(() => W.planejar(red, { redes: [`${C(1)}.SSID`], nome: 'X' }, N.PADRAO), /não pertence/);
    falhaCom(() => W.planejar(red, { redes: [], nome: 'X' }, N.PADRAO), /Selecione/);
    falhaCom(() => W.planejar(red, { redes: [C(1)], senha: 'curta' }, N.PADRAO), /8 a 63/);
    falhaCom(() => W.planejar(red, { redes: [C(1)], nome: 'Ç'.repeat(20) }, N.PADRAO), /bytes/);
    p = W.planejar(red, { redes: [C(2)], nome: 'Marta Silva' }, { ativo: true, prefixo: 'TEC', separador: '_', capitalizacao: 'maiusculo' });
    assert.equal(p.valores[0][1], 'TEC_MARTA SILVA', 'padronização aplicada no servidor');
    // Sem campo de senha (TR-181 SSID 3): recusado sem enviar
    falhaCom(() => W.planejar(W.redesDoDocumento(tr181('T', 't')).redes, { redes: ['Device.WiFi.SSID.3'], senha: 'Senha-Teste-9876' }, N.PADRAO), /não informa o campo de senha/);

    // ---------------------------------------------------------------- 4) ponta a ponta no painel
    await new Promise((r) => nbi.listen(0, '127.0.0.1', r));
    for (const k of Object.keys(process.env)) if (k.startsWith('DMK_ACS_')) delete process.env[k];
    Object.assign(process.env, { DMK_ACS_NBI: `http://127.0.0.1:${nbi.address().port}`, DMK_ACS_DADOS: pasta, DMK_ACS_MODO: 'simulacao' });
    const saida = [];
    const logOriginal = console.log;
    console.log = (...a) => { saida.push(a.join(' ')); };
    const { servidor } = require('../servidor/servidor');
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${servidor.address().port}`;
    const respostas = [];
    function navegador() {
      let ck = '';
      return async (metodo, caminho, corpo) => {
        const r = await fetch(base + caminho, { method: metodo, redirect: 'manual', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
        const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
        const texto = await r.text(); respostas.push(texto);
        let json = null; try { json = JSON.parse(texto); } catch { /* texto */ }
        return { status: r.status, json };
      };
    }
    const central = navegador();
    const entrar = async (nav, papel, provedor) => { const { json } = await nav('POST', '/simulacao/entrar', { papel, provedor }); assert.equal((await nav('GET', '/' + json.caminho)).status, 303); };
    await entrar(central, 'central');
    assert.equal((await central('POST', '/api/central/provedores', { id: 'starnet', nome: 'Starnet', enderecoAcs: 'http://127.0.0.1:7547/starnet' })).status, 201);
    assert.equal((await central('POST', '/api/central/provedores', { id: 'exemplo', nome: 'Exemplo', enderecoAcs: 'http://127.0.0.1:7547/exemplo' })).status, 201);
    const st = navegador();
    await entrar(st, 'provedor', 'starnet');
    const url = (id) => `/api/provedor/roteadores/${id}/redes`;

    // Isolamento: roteador de outro provedor não existe para este
    assert.equal((await st('GET', url('OUTRO-1'))).status, 404);
    assert.equal((await st('POST', url('OUTRO-1'), { redes: [C(1)], nome: 'INVASAO' })).status, 404);
    assert.equal(recebidas.length, 0, 'nada chegou ao roteador do outro provedor');

    // Lista das oito redes do ZTE H199A
    let r = await st('GET', url('ZTE-1'));
    assert.equal(r.status, 200);
    assert.equal(r.json.redes.length, 8); assert.equal(r.json.modelo, 'TR-098'); assert.ok(r.json.lidoEm);
    assert.equal(r.json.padrao.ativo, false, 'padronização começa desligada');

    // Aplicado na hora (HTTP 200): edita só a rede 5 e confirma pela leitura posterior
    modo['ZTE-1'] = 'aplica';
    r = await st('POST', url('ZTE-1'), { redes: [C(5)], nome: 'MARIA_5G' });
    assert.equal(r.status, 200);
    assert.equal(r.json.comando.estado, 'confirmada', 'confirmada pela leitura do roteador');
    const set = recebidas.find((t) => t.name === 'setParameterValues');
    assert.deepEqual(set.parameterValues, [[`${C(5)}.SSID`, 'MARIA_5G', 'xsd:string']], 'só a rede escolhida');
    assert.deepEqual(recebidas.filter((t) => t.name === 'getParameterValues').pop().parameterNames, [`${C(5)}.SSID`], 'leitura de confirmação');
    assert.equal(r.json.redes[0].nome, 'MARIA_CASA', 'a rede 1 (mesmo nome antigo) ficou como estava');
    assert.equal(r.json.redes[4].nome, 'MARIA_5G');

    // Na fila (HTTP 202): tarefa agendada, NÃO alteração concluída
    modo['ZTE-1'] = 'fila';
    r = await st('POST', url('ZTE-1'), { redes: [C(2)], habilitada: true, senha: SENHA });
    assert.equal(r.json.comando.estado, 'aguardando');
    assert.match(r.json.comando.rotulo, /Aguardando contato/);
    assert.equal(r.json.redes[1].habilitada, false, 'ainda não mudou');
    r = await st('GET', url('ZTE-1'));
    assert.equal(r.json.comandos[0].estado, 'aguardando', 'continua aguardando sem contato do roteador');
    contato('ZTE-1');   // Inform periódico: o roteador busca e aplica
    r = await st('GET', url('ZTE-1'));
    assert.equal(r.json.comandos[0].estado, 'confirmada', 'confirmada depois do contato e da leitura');
    assert.match(r.json.comandos[0].mensagem, /não devolve senha/);
    assert.equal(r.json.redes[1].habilitada, true);

    // Recusada pelo roteador: erro com o motivo e a tarefa sai da fila
    modo['W4-1'] = 'recusa';
    r = await st('POST', url('W4-1'), { redes: [C(1)], nome: 'CARLOS_NOVO' });
    assert.equal(r.status, 422, 'recusa na hora');
    r = await st('GET', url('W4-1'));
    assert.equal(r.json.redes.length, 1, 'roteador com uma rede');
    assert.equal(r.json.comandos[0].estado, 'erro');
    assert.match(r.json.comandos[0].mensagem, /recusou/);
    assert.equal([...fila.values()].filter((x) => x.id === 'W4-1').length, 0, 'tarefa recusada não fica pendurada');

    // Campo somente leitura e caminho de outro roteador: nada é enviado
    const antes = recebidas.length;
    r = await st('POST', url('ZTE-1'), { redes: [C(8)], nome: 'X' });
    assert.equal(r.status, 400); assert.match(r.json.erro, /somente leitura/);
    r = await st('POST', url('ZTE-1'), { redes: ['Device.WiFi.SSID.1'], nome: 'X' });
    assert.equal(r.status, 400);
    assert.equal(recebidas.length, antes, 'nenhum comando incompatível foi enviado');

    // TR-181: senha vai para o AccessPoint que aponta para o SSID escolhido
    modo['T181-1'] = 'aplica';
    r = await st('POST', url('T181-1'), { redes: ['Device.WiFi.SSID.2'], senha: SENHA2 });
    assert.equal(r.json.comando.estado, 'confirmada');
    assert.deepEqual(recebidas.filter((t) => t.id === 'T181-1' && t.name === 'setParameterValues').pop().parameterValues.map(([c]) => c), ['Device.WiFi.AccessPoint.1.Security.KeyPassphrase']);
    assert.equal(no(DISP[2], 'Device.WiFi.AccessPoint.1.Security.KeyPassphrase')._value, '', 'leitura posterior troca a senha guardada no ACS pelo vazio do roteador');

    // Atualizar a lista pede a leitura de todas as redes do modelo
    r = await st('POST', `${url('T181-1')}/atualizar`);
    assert.equal(r.json.situacao, 'aplicado');
    assert.deepEqual(recebidas.filter((t) => t.id === 'T181-1' && t.name === 'refreshObject').map((t) => t.objectName), ['Device.WiFi.SSID.', 'Device.WiFi.AccessPoint.', 'Device.WiFi.Radio.']);

    // Padronização: gravar não renomeia nada; depois vale para o próximo nome enviado
    const n0 = recebidas.length;
    r = await st('PUT', '/api/provedor/padrao-ssid', { ativo: true, prefixo: 'TEC', separador: '_', capitalizacao: 'maiusculo' });
    assert.equal(r.status, 200); assert.equal(r.json.ativo, true);
    assert.equal(recebidas.length, n0, 'alterar a preferência não manda comando a roteador nenhum');
    assert.equal((await st('PUT', '/api/provedor/padrao-ssid', { ativo: true })).status, 400, 'ligada sem prefixo nem capitalização');
    modo['ZTE-1'] = 'aplica';
    r = await st('POST', url('ZTE-1'), { redes: [C(3)], nome: 'Marta Silva' });
    assert.equal(r.json.comando.nomeFinal, 'TEC_MARTA SILVA');
    assert.equal(r.json.redes[2].nome, 'TEC_MARTA SILVA');
    assert.equal(r.json.redes[2].habilitada, false, 'continua desabilitada');
    // O outro provedor não vê a preferência nem os comandos deste
    const ex = navegador();
    await entrar(ex, 'provedor', 'exemplo');
    assert.equal((await ex('GET', '/api/provedor/padrao-ssid')).json.ativo, false);
    r = await ex('GET', url('OUTRO-1'));
    assert.equal(r.json.comandos.length, 0);
    assert.equal((await ex('GET', url('ZTE-1'))).status, 404);

    // ---------------------------------------------------------------- 5) redes principais
    // Nomes: 5 GHz unificada (igual) ou separada (nome + separador do padrão ou espaço + sufixo)
    assert.deepEqual(W.nomesPrincipais({ r24: 'a', r5: 'b', modo5: 'separada', sufixo5: '5G' }, 'MARIA', null), { n24: 'MARIA', n5: 'MARIA 5G' });
    assert.deepEqual(W.nomesPrincipais({ r24: 'a', r5: 'b', modo5: 'separada', sufixo5: '5G' }, 'maria', { ativo: true, prefixo: 'TEC', separador: '_', capitalizacao: 'maiusculo' }), { n24: 'TEC_MARIA', n5: 'TEC_MARIA_5G' });
    assert.deepEqual(W.nomesPrincipais({ r24: 'a', r5: 'b', modo5: 'igual', sufixo5: '5G' }, 'MARIA', null), { n24: 'MARIA', n5: 'MARIA' });
    const redesZte = W.redesDoDocumento(DISP[0]).redes;
    assert.throws(() => W.planejarPrincipais(redesZte, { r24: C(2), r5: C(9), modo5: 'igual', sufixo5: '5G' }, { nome: 'X' }, null), /não aparece mais/, 'rede marcada que sumiu: nada é enviado');
    assert.throws(() => W.validarPrincipais(redesZte, { r24: C(2), r5: C(2) }), /diferentes/);
    assert.throws(() => W.validarPrincipais(redesZte, {}), /pelo menos uma/);

    const pr = (id) => `${url(id)}/principais`;
    const n1 = recebidas.length;
    assert.equal((await st('PUT', pr('ZTE-1'), { r24: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.99', r5: C(6) })).status, 400, 'rede que o roteador não tem');
    assert.equal((await st('PUT', pr('ZTE-1'), { r24: C(2), r5: C(6), sufixo5: 'com espaço' })).status, 400, 'sufixo inválido');
    r = await st('PUT', pr('ZTE-1'), { r24: C(2), r5: C(6), modo5: 'separada', sufixo5: '5G' });
    assert.equal(r.status, 200);
    assert.deepEqual([r.json.principais.r24, r.json.principais.r5, r.json.principais.modo5], [C(2), C(6), 'separada']);
    assert.equal(recebidas.length, n1, 'marcar as principais não manda nada ao roteador');
    // Isolamento: outro provedor não marca nem vê
    assert.equal((await ex('PUT', pr('ZTE-1'), { r24: C(1) })).status, 404);
    assert.equal((await ex('GET', url('OUTRO-1'))).json.principais, null);

    // Troca simples do Wi-Fi (a mesma do app/DMK Prisma): só a WLAN 2 e a WLAN 6, com o padrão do provedor
    modo['ZTE-1'] = 'aplica';
    r = await st('POST', '/api/provedor/roteadores/ZTE-1/wifi', { ssid: 'joao', senha: SENHA });
    assert.equal(r.status, 200); assert.equal(r.json.situacao, 'aplicado');
    let ultimo = recebidas.filter((t) => t.id === 'ZTE-1' && t.name === 'setParameterValues').pop();
    assert.deepEqual(ultimo.parameterValues.map(([c, x]) => [c, c.endsWith('SSID') ? x : '(senha)']), [
      [`${C(2)}.SSID`, 'TEC_JOAO'], [`${C(2)}.PreSharedKey.1.KeyPassphrase`, '(senha)'],
      [`${C(6)}.SSID`, 'TEC_JOAO_5G'], [`${C(6)}.PreSharedKey.1.KeyPassphrase`, '(senha)'],
    ], 'só as redes principais; nenhuma outra (nem as de mesmo nome)');
    assert.equal(no(DISP[0], `${C(1)}.SSID`)._value, 'MARIA_CASA', 'WLAN 1 intocada');
    assert.equal(no(DISP[0], `${C(5)}.SSID`)._value, 'MARIA_5G', 'WLAN 5 intocada');
    r = await st('GET', url('ZTE-1'));
    assert.equal(r.json.comandos[0].estado, 'confirmada');
    assert.equal(r.json.comandos[0].nomeFinal, 'TEC_JOAO" e "TEC_JOAO_5G');
    // A lista mostra o nome da rede principal (não o da primeira rede com nome)
    r = await st('GET', '/api/provedor/roteadores');
    assert.equal(r.json.find((x) => x.id === 'ZTE-1').ssid, 'TEC_JOAO');
    assert.equal(r.json.find((x) => x.id === "ZTE-1").redesPrincipais, "roteador");
    // Mesmo nome de novo e sem senha: nada a mudar, sem erro
    const n2 = recebidas.length;
    assert.equal((await st('POST', '/api/provedor/roteadores/ZTE-1/wifi', { ssid: 'joao' })).json.situacao, 'aplicado');
    assert.equal(recebidas.length, n2);

    // Unificada: as duas com o mesmo nome; painel com { principais: true }
    await st('PUT', pr('ZTE-1'), { r24: C(2), r5: C(6), modo5: 'igual' });
    r = await st('POST', url('ZTE-1'), { principais: true, nome: 'ana' });
    assert.equal(r.status, 200);
    assert.deepEqual(recebidas.filter((t) => t.id === 'ZTE-1' && t.name === 'setParameterValues').pop().parameterValues, [[`${C(2)}.SSID`, 'TEC_ANA', 'xsd:string'], [`${C(6)}.SSID`, 'TEC_ANA', 'xsd:string']]);
    // Na fila: o app/Prisma recebe "na-fila" e o comando fica acompanhado
    modo['ZTE-1'] = 'fila';
    assert.equal((await st('POST', '/api/provedor/roteadores/ZTE-1/wifi', { ssid: 'bia' })).json.situacao, 'na-fila');
    contato('ZTE-1');
    assert.equal((await st('GET', url('ZTE-1'))).json.comandos[0].estado, 'confirmada');
    modo['ZTE-1'] = 'aplica';

    // Sem marcação: volta ao comportamento de antes (parâmetro virtual dmk_wifi_ssid)
    r = await st('DELETE', pr('ZTE-1'));
    assert.equal(r.json.principais, null);
    await st('POST', '/api/provedor/roteadores/ZTE-1/wifi', { ssid: 'CASA' });
    assert.deepEqual(recebidas.filter((t) => t.id === 'ZTE-1' && t.name === 'setParameterValues').pop().parameterValues, [['VirtualParameters.dmk_wifi_ssid', 'CASA', 'xsd:string']]);

    // ---------------------------------------------------------------- 6) clientes avulsos: regra por modelo
    const scr = require('../servidor/lib/scripts-genieacs');
    assert.equal((await central('PUT', '/api/central/config', { enderecoAvulsos: 'http://127.0.0.1:7547' })).status, 200);
    const novoAvulso = async (nome, usuario) => (await central('POST', '/api/central/avulsos', { nome, usuario })).json;
    const ana = await novoAvulso('Ana Avulsa', 'ana.avulsa');
    const bia = await novoAvulso('Bia Avulsa', 'bia.avulsa');
    const tagAv = (c) => scr.chaveDoEndereco(`http://127.0.0.1:7547/c/${c.cliente.codigo}`);
    DISP.push(zteH199a('AV-ANA', tagAv(ana)), zteH199a('AV-BIA', tagAv(bia)), umaRede('AV-W4', tagAv(bia)));
    const avUrl = (c, id) => `/api/central/avulsos/${c.cliente.codigo}/roteadores/${id}/redes`;
    r = await central('GET', avUrl(ana, 'AV-ANA'));
    assert.equal(r.status, 200); assert.equal(r.json.redes.length, 8); assert.equal(r.json.principais, null);
    assert.equal((await central('GET', avUrl(ana, 'AV-BIA'))).status, 404, 'roteador de outro cliente avulso');
    // Marca no roteador da Ana como regra do modelo H199A: vale também para o da Bia (mesmo modelo)
    const n3 = recebidas.length;
    r = await central('PUT', `${avUrl(ana, 'AV-ANA')}/principais`, { r24: C(2), r5: C(6), modo5: 'separada', sufixo5: '5G', paraModelo: true });
    assert.equal(r.status, 200); assert.equal(r.json.principais.origem, 'modelo'); assert.equal(r.json.principais.modelo, 'H199A');
    assert.equal(recebidas.length, n3, 'criar a regra não manda nada a roteador nenhum');
    assert.deepEqual((await central('GET', '/api/central/regras-wifi')).json.map((x) => [x.modelo, x.r24, x.r5]), [['H199A', C(2), C(6)]]);
    assert.equal((await central('GET', avUrl(bia, 'AV-BIA'))).json.principais.origem, 'modelo');
    // App da Bia (senha provisória trocada antes): só WLAN 2 e WLAN 6, sem padrão de provedor
    const appBia = navegador();
    await appBia('POST', '/api/app/entrar', { usuario: 'bia.avulsa', senha: bia.senhaInicial });
    await appBia('POST', '/api/app/senha', { atual: bia.senhaInicial, nova: 'Bia#Casa2026x', confirmar: 'Bia#Casa2026x' });
    // 1.13.0: cliente novo começa com 1 roteador; o 2º fica fora do app até a Central aumentar o limite (1 a 5)
    r = await appBia('GET', '/api/app/eu');
    assert.deepEqual(r.json.roteadores.map((x) => x.id), ['AV-BIA']); assert.equal(r.json.acimaDoLimite, 1); assert.equal(r.json.limite, 1);
    r = await appBia('POST', '/api/app/roteadores/AV-W4/wifi', { ssid: 'BIA 2G' });
    assert.equal(r.status, 403, 'roteador acima do limite: o app não muda'); assert.match(r.json.erro, /limite/);
    const resumoAv = (await central('GET', '/api/central/resumo')).json.avulsos.find((x) => x.codigo === bia.cliente.codigo);
    assert.deepEqual(resumoAv.roteadores.map((x) => [x.id, x.liberado]), [['AV-BIA', true], ['AV-W4', false]]); assert.equal(resumoAv.acimaDoLimite, 1);
    for (const x of [0, 6, 'dois']) assert.equal((await central('PUT', `/api/central/avulsos/${bia.cliente.codigo}`, { limiteRoteadores: x })).json.campo, 'limiteRoteadores', `limite ${x} recusado`);
    r = await central('PUT', `/api/central/avulsos/${bia.cliente.codigo}`, { limiteRoteadores: '2' });
    assert.equal(r.status, 200); assert.equal(r.json.limiteRoteadores, 2);
    r = await appBia('GET', '/api/app/eu');
    assert.deepEqual(r.json.roteadores.map((x) => x.id).sort(), ['AV-BIA', 'AV-W4']); assert.equal(r.json.acimaDoLimite, 0);
    assert.ok(r.json.roteadores.find((x) => x.id === 'AV-BIA').ligadoDesde !== undefined);
    modo['AV-BIA'] = 'aplica';
    r = await appBia('POST', '/api/app/roteadores/AV-BIA/wifi', { ssid: 'CASA BIA', senha: SENHA2 });
    assert.equal(r.json.situacao, 'aplicado');
    assert.deepEqual(recebidas.filter((t) => t.id === 'AV-BIA' && t.name === 'setParameterValues').pop().parameterValues.map(([c, x]) => [c, c.endsWith('SSID') ? x : '(senha)']), [
      [`${C(2)}.SSID`, 'CASA BIA'], [`${C(2)}.PreSharedKey.1.KeyPassphrase`, '(senha)'],
      [`${C(6)}.SSID`, 'CASA BIA 5G'], [`${C(6)}.PreSharedKey.1.KeyPassphrase`, '(senha)'],
    ], 'regra do modelo: só as redes principais');
    r = await appBia('GET', '/api/app/eu');
    const rb = r.json.roteadores.find((x) => x.id === 'AV-BIA');
    assert.deepEqual([rb.ssid, rb.ssid24, rb.ssid5, rb.redesPrincipais], ['CASA BIA', 'CASA BIA', 'CASA BIA 5G', 'modelo']);
    // Rede principal desabilitada: app, lista da Central e ficha avisam; o app só liga se o cliente pedir
    const daBia = async () => (await appBia('GET', '/api/app/eu')).json.roteadores.find((x) => x.id === 'AV-BIA');
    const ultimaBia = () => recebidas.filter((t) => t.id === 'AV-BIA' && t.name === 'setParameterValues').pop().parameterValues.map(([c, x]) => [c, x]);
    await central('POST', avUrl(bia, 'AV-BIA'), { principais: true, nome: 'CASA BIA', habilitada: false });
    let eu = await daBia();
    assert.deepEqual([eu.ligada24, eu.ligada5], [false, false], 'app sabe que as redes estão desligadas');
    const contaDa = async (c) => (await central('GET', '/api/central/resumo')).json.avulsos.find((x) => x.codigo === c.cliente.codigo);
    const rAna = (await contaDa(ana)).roteador;
    assert.deepEqual([rAna.ssid, rAna.redesPrincipais], [rAna.ssid24, 'modelo'], 'lista da Central: nome da rede principal, igual à ficha');
    await appBia('POST', '/api/app/roteadores/AV-BIA/wifi', { ssid: 'CASA BIA 2' });
    assert.equal(ultimaBia().some(([c]) => c.endsWith('.Enable')), false, 'sem pedir, o app não liga rede');
    await appBia('POST', '/api/app/roteadores/AV-BIA/wifi', { ssid: 'CASA BIA', habilitar: true });
    assert.deepEqual(ultimaBia().filter(([c]) => c.endsWith('.Enable')), [[`${C(2)}.Enable`, true], [`${C(6)}.Enable`, true]], 'pedindo, liga só as principais');
    eu = await daBia();
    assert.deepEqual([eu.ligada24, eu.ligada5], [true, true]);
    // Outro modelo (W4-300F) sem regra: comportamento antigo
    modo['AV-W4'] = 'aplica';
    await appBia('POST', '/api/app/roteadores/AV-W4/wifi', { ssid: 'BIA 2G' });
    assert.deepEqual(recebidas.filter((t) => t.id === 'AV-W4' && t.name === 'setParameterValues').pop().parameterValues, [['VirtualParameters.dmk_wifi_ssid', 'BIA 2G', 'xsd:string']]);
    // Marcação própria do roteador vence a regra; removida, volta a regra
    r = await central('PUT', `${avUrl(bia, 'AV-BIA')}/principais`, { r24: C(1), r5: '', modo5: 'igual' });
    assert.equal(r.json.principais.origem, 'roteador');
    await appBia('POST', '/api/app/roteadores/AV-BIA/wifi', { ssid: 'SO 2G' });
    assert.deepEqual(recebidas.filter((t) => t.id === 'AV-BIA' && t.name === 'setParameterValues').pop().parameterValues, [[`${C(1)}.SSID`, 'SO 2G', 'xsd:string']]);
    r = await central('DELETE', `${avUrl(bia, 'AV-BIA')}/principais`);
    assert.equal(r.json.principais.origem, 'modelo');
    // Regra removida: todos voltam ao comportamento antigo
    assert.equal((await central('DELETE', '/api/central/regras-wifi/H199A')).status, 200);
    assert.equal((await central('GET', avUrl(ana, 'AV-ANA'))).json.principais, null);
    // Provedor não usa regra de avulso
    assert.equal((await st('GET', url('ZTE-1'))).json.principais, null);
    // Cliente do app não acessa as rotas da Central
    assert.equal((await appBia('GET', '/api/central/regras-wifi')).status, 401);

    // Senha em lugar nenhum: respostas, log, auditoria, comandos
    const tudo = [respostas.join('\n'), saida.join('\n'), ...fs.readdirSync(pasta).map((f) => { try { return fs.readFileSync(path.join(pasta, f), 'utf8'); } catch { return ''; } })].join('\n');
    for (const s of [SENHA, SENHA2]) assert.ok(!tudo.includes(s), 'senha não aparece em respostas, logs ou arquivos');

    // Provision: declara as redes só na árvore do modelo (TR-098 não procura Device.*)
    const scripts = require('../servidor/lib/scripts-genieacs');
    const decl = [];
    vm.runInNewContext(scripts.PROVISION, { Date: { now: () => 1 }, declare: (c, q) => {
      decl.push([c, q]);
      if (c === 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') return Object.assign([{}], { size: 1 });
      return Object.assign([], { size: 0 });
    } });
    assert.ok(decl.some(([c, q]) => c === 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.*.SSID' && q.writable), 'lê nomes e se são graváveis');
    assert.ok(decl.some(([c, q]) => c.endsWith('.PreSharedKey.1.KeyPassphrase') && !('value' in q)), 'campo de senha: só o caminho, nunca o valor');
    assert.ok(!decl.some(([c]) => c.startsWith('Device.')), 'TR-098 não procura Device.*');

    console.log = logOriginal;
    servidor.close(); nbi.close();
    fs.rmSync(pasta, { recursive: true, force: true });
    console.log('teste-redes-wifi: OK (todos os passos)');
})().catch((e) => { console.error(e); process.exit(1); });
