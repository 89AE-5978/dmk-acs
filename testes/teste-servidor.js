'use strict';
/**
 * Teste de ponta a ponta do DMK ACS com um GenieACS IMITADO (NBI falsa em memória).
 * Roda sem rede e sem dependências:  node testes/teste-servidor.js
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dmkacs-teste-'));
const agora = new Date().toISOString();
const antigo = new Date(Date.now() - 3600e3).toISOString();
const dev = (id, tag, pppoe, ssid, inform = agora) => ({
  _id: id, _lastInform: inform, _tags: tag ? [tag] : [],
  _deviceId: { _Manufacturer: 'Huawei', _ProductClass: 'BM632w', _SerialNumber: id.slice(-6) },
  VirtualParameters: { dmk_pppoe: { _value: pppoe }, dmk_wifi_ssid: { _value: ssid } },
  InternetGatewayDevice: { ManagementServer: { ConnectionRequestURL: { _value: 'http://100.64.0.9:7547/' } } },
});
const DISP = [
  dev('A-1', 'dmk_127_0_0_1_starnet', 'starnet.joao', 'JOAO'),
  dev('A-2', 'dmk_127_0_0_1_starnet', 'starnet.maria', 'MARIA', antigo),
  dev('B-1', 'dmk_127_0_0_1_exemplo', 'exemplo.ana', 'ANA'),
  dev('X-1', 'dmk_127_0_0_1', '', 'SOLTO'),
  dev('B-2', 'dmk_127_0_0_1_exemplo', '', 'W4-CARLOS'),   // Intelbras em DHCP: sem PPPoE, com MAC e IP da WAN
  dev('B-3', 'dmk_127_0_0_1_exemplo', '', 'SEM-WAN'),     // sem WAN lida: só o IP de onde fala com o ACS
];
Object.assign(DISP[4].VirtualParameters, { dmk_wan_mac: { _value: 'AA:BB:CC:00:00:22' }, dmk_wan_ip: { _value: '100.65.1.90' } });
DISP[4].InternetGatewayDevice.ManagementServer.ConnectionRequestURL._value = 'http://100.65.1.90:7547/';
DISP[5].InternetGatewayDevice.ManagementServer.ConnectionRequestURL._value = 'http://100.64.7.7:7547/';
// A-1: IP de internet, canal 2,4 GHz automático (sem 5 GHz) e aparelhos já lidos
Object.assign(DISP[0].VirtualParameters, {
  dmk_wan_ip: { _value: '177.1.2.3' }, dmk_canal_24: { _value: 'auto|6|1-13' }, dmk_canal_5: { _value: '' },
  dmk_aparelhos: { _value: JSON.stringify([{ n: 'PC-Sala', m: 'bb:bb:bb:00:00:03', i: '192.168.1.20', c: 'cabo' }, { n: 'Celular-Ana', m: 'aa:aa:aa:00:00:01', i: '192.168.1.10', c: '24' }]), _timestamp: agora },
});
const gravados = {}; const tarefas = []; const apagados = [];
let informNoAcs = '// inform editado pelo provedor';   // texto da provision "inform" que já está no GenieACS
const valorDe = (d, k) => k.split('.').reduce((n, p) => n?.[p], d)?._value ?? k.split('.').reduce((n, p) => n?.[p], d);

const nbiFalsa = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => { corpo += c; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'PUT') { gravados[u.pathname] = corpo; res.end(); return; }
    if (req.method === 'GET' && u.pathname === '/devices/') {
      const q = JSON.parse(u.searchParams.get('query') || '{}');
      const r = DISP.filter((d) => Object.entries(q).every(([k, v]) => (k === '_tags' ? d._tags.includes(v) : String(valorDe(d, k)) === String(v))));
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(r)); return;
    }
    const m = /^\/devices\/([^/]+)\/tasks$/.exec(u.pathname);
    if (req.method === 'POST' && m) {
      const t = { id: decodeURIComponent(m[1]), ...JSON.parse(corpo) };
      tarefas.push(t);
      // A-2 não atende (fila); reboot no A-1 é RECUSADO (falha 9000, como o simulador)
      const recusa = t.id === 'A-1' && t.name === 'reboot';
      res.statusCode = t.id === 'A-2' || recusa ? 202 : 200;
      res.end(JSON.stringify({ _id: recusa ? 'tf1' : 'ok1' })); return;
    }
    const col = /^\/(provisions|presets)\/$/.exec(u.pathname);
    if (req.method === 'GET' && col) {   // "inform" já existe (não pode ser sobrescrito); o resto falta
      const q = JSON.parse(u.searchParams.get('query'));
      res.end(JSON.stringify(q._id === 'inform' ? [{ _id: 'inform', script: informNoAcs }] : [])); return;
    }
    if (req.method === 'GET' && u.pathname === '/faults/') {
      const q = JSON.parse(u.searchParams.get('query'));
      if (q.channel) { res.end(JSON.stringify(q.channel.$in.includes('dmk') ? [{ _id: 'A-1:dmk' }] : [])); return; }   // falha antiga do script
      res.end(JSON.stringify(q._id === 'A-1:task_tf1' ? [{ _id: 'A-1:task_tf1', code: 'cwmp.9000', message: 'Method not supported' }] : []));
      return;
    }
    if (req.method === 'DELETE') { apagados.push(u.pathname); res.end(); return; }
    res.statusCode = 404; res.end();
  });
});

(async () => {
  await new Promise((r) => nbiFalsa.listen(0, '127.0.0.1', r));
  // O teste não herda a configuração da VPS (o atualizador roda os testes com o acs.env carregado)
  for (const k of Object.keys(process.env)) if (k.startsWith('DMK_ACS_')) delete process.env[k];
  Object.assign(process.env, { DMK_ACS_NBI: `http://127.0.0.1:${nbiFalsa.address().port}`, DMK_ACS_DADOS: pasta, DMK_ACS_MODO: 'simulacao' });
  const { servidor, instalarScriptsNoAcs } = require('../servidor/servidor');
  const scripts = require('../servidor/lib/scripts-genieacs');
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;

  // Cliente HTTP com cookie (um "navegador" por pessoa)
  function navegador() {
    let ck = '';
    return async (metodo, caminho, corpo, cab = {}) => {
      const r = await fetch(base + caminho, { method: metodo, redirect: 'manual', headers: { ...(corpo ? { 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
      let json = null; try { json = await r.json(); } catch { /* sem json */ }
      return { status: r.status, json, location: r.headers.get('location') };
    };
  }
  async function entrar(nav, papel, provedor) {
    const { json } = await nav('POST', '/simulacao/entrar', { papel, provedor });
    const r = await nav('GET', '/' + json.caminho);
    assert.equal(r.status, 303); return json.caminho;
  }

  // 1) chave do endereço (mesma regra no painel e no provision)
  const ch = scripts.chaveDoEndereco;
  assert.equal(ch('http://acs.starnet.com.br:7547/'), 'dmk_acs_starnet_com_br');
  assert.equal(ch('HTTP://ACS.Starnet.com.br'), 'dmk_acs_starnet_com_br');
  assert.equal(ch('http://127.0.0.1:7547/starnet/'), 'dmk_127_0_0_1_starnet');
  assert.equal(ch('http://user:pw@acs.x.com:7547/a/b'), 'dmk_acs_x_com_a_b');
  assert.equal(ch(''), ''); assert.equal(ch('lixo'), '');

  // 2) scripts compilam e o provision marca a tag certa (declare imitado)
  const igual = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
  const declarados = [];
  const declareFalso = (caminho, quando, def) => {
    declarados.push([caminho, def]);
    if (caminho === 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') return Object.assign([{ path: caminho, value: ['1.0'] }], { size: 1 });
    if (caminho === 'InternetGatewayDevice.ManagementServer.URL') return [{ path: caminho, value: ['http://127.0.0.1:7547/starnet'] }];
    if (caminho === 'Tags.*') return [{ path: 'Tags.dmk_velho', value: [true] }, { path: 'Tags.outra', value: [true] }];
    return Object.assign([], { size: 0 });
  };
  vm.runInNewContext(scripts.PROVISION, { declare: declareFalso, Date: { now: () => 1 } });
  igual(declarados.find(([c]) => c === 'Tags.dmk_velho')[1], { value: false }, 'tag antiga sai');
  assert.ok(!declarados.some(([c, d]) => c === 'Tags.outra' && d), 'tag de outro sistema fica');
  igual(declarados.find(([c]) => c === 'Tags.dmk_127_0_0_1_starnet')[1], { value: true }, 'tag nova entra');
  assert.ok(!declarados.some(([c]) => c.startsWith('Device.')), 'TR-098: provision não procura Device.* (GetParameterNames vazio -> 9003 no W4-300F)');
  // TR-181: endereço lido de Device.ManagementServer.URL
  const decl181 = [];
  vm.runInNewContext(scripts.PROVISION, { Date: { now: () => 1 }, declare: (c, q, def) => {
    decl181.push([c, def]);
    if (c === 'Device.ManagementServer.URL') return [{ path: c, value: ['http://127.0.0.1:7547/exemplo'] }];
    return Object.assign([], { size: 0 });
  } });
  igual(decl181.find(([c]) => c === 'Tags.dmk_127_0_0_1_exemplo')[1], { value: true }, 'TR-181: tag pelo Device.ManagementServer.URL');
  for (const [nome, s] of Object.entries(scripts.VIRTUAIS)) new vm.Script(`(function(args, declare){${s}\n})`, { filename: nome });

  // dmk_wifi_senha: grava no 1º campo existente das redes escolhidas (principal + mesmo nome)
  const sets = [];
  const declSenha = (c, q, def) => {
    if (def) { sets.push([c, def.value]); return []; }
    if (c === 'InternetGatewayDevice.DeviceInfo.SoftwareVersion') return Object.assign([{}], { size: 1 });
    if (c === 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.*.SSID') return [
      { path: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID', value: ['CASA'] },
      { path: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID', value: ['CASA'] },
      { path: 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.SSID', value: ['VISITA'] }];
    if (c.endsWith('.1.KeyPassphrase') && !c.includes('PreSharedKey')) return Object.assign([{}], { size: 1 });
    if (c.endsWith('.5.PreSharedKey.1.PreSharedKey')) return Object.assign([{}], { size: 1 });
    return Object.assign([], { size: 0 });
  };
  const fnSenha = vm.runInNewContext(`(function(args, declare){${scripts.VIRTUAIS.dmk_wifi_senha}\n})`, { Date: { now: () => 1 } });
  const ret = fnSenha([{}, { value: ['segredo123', 'xsd:string'] }], declSenha);
  igual(sets, [['InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase', 'segredo123'], ['InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.PreSharedKey.1.PreSharedKey', 'segredo123']]);
  igual(ret.value, ['segredo123', 'xsd:string']);
  igual(fnSenha([{}, {}], declSenha).value, ['', 'xsd:string'], 'leitura da senha é vazia');

  // Frases das falhas: roteador (cwmp.*) x ACS (script, commits), com o campo recusado
  const { fraseDaFalha } = require('../servidor/lib/nbi');
  assert.equal(fraseDaFalha({ code: 'cwmp.9003', message: 'Invalid arguments' }), 'O roteador recusou o comando: o roteador não aceitou o pedido do ACS (Invalid arguments) (código 9003).');
  assert.match(fraseDaFalha({ code: 'cwmp.9003', message: 'Invalid arguments', detail: { setParameterValuesFault: [{ parameterName: 'X.KeyPassphrase', faultCode: '9007', faultString: 'Invalid parameter value' }] } }), /^O roteador recusou o comando: senha do Wi-Fi: valor recusado pelo roteador \(código 9003\)\. Tente uma senha mais forte/);
  assert.match(fraseDaFalha({ code: 'too_many_commits', message: 'Too many commit iterations' }), /^O ACS não conseguiu concluir o comando: .*repetiu demais/);
  assert.match(fraseDaFalha({ code: 'script.Error', message: 'Script execution timed out after 50ms' }), /^O ACS não conseguiu concluir o comando: o servidor demorou para processar\. Tente de novo/);
  assert.doesNotMatch(fraseDaFalha({ code: 'script.ReferenceError', message: 'x is not defined' }), /not defined/, 'texto técnico não vai para a tela');

  // 3) scripts gravados no "GenieACS"
  await instalarScriptsNoAcs();
  for (const k of ['/provisions/dmk', '/presets/dmk', '/virtual_parameters/dmk_pppoe', '/virtual_parameters/dmk_wifi_ssid', '/virtual_parameters/dmk_wifi_senha']) assert.ok(gravados[k], 'gravou ' + k);
  assert.equal(JSON.parse(gravados['/presets/dmk']).configurations[0].name, 'dmk');
  assert.ok(gravados['/provisions/bootstrap'] && gravados['/presets/default'], 'básico que faltava foi criado');
  assert.ok(!gravados['/provisions/inform'] && !gravados['/presets/inform'], 'o que já existia (editado) não foi sobrescrito');
  assert.ok(gravados['/virtual_parameters/dmk_wan_mac'], 'gravou o MAC da WAN');
  assert.deepEqual(apagados, ['/faults/A-1%3Admk'], 'falha antiga do canal dmk limpa (scripts novos rodam na próxima conexão)');
  apagados.length = 0;
  // "inform" ainda igual ao original do GenieACS: trocada pela versão que só usa a árvore do modelo
  informNoAcs = scripts.BASE_ANTIGAS.inform[0].split('\n').join('\r\n');   // GenieACS pode guardar com CRLF
  await instalarScriptsNoAcs();
  assert.ok(gravados['/provisions/inform'] && gravados['/provisions/inform'].includes('raiz + ".ManagementServer.ConnectionRequestUsername"'), 'inform original atualizada');
  assert.ok(!gravados['/provisions/inform'].includes('declare("Device.'), 'inform nova não procura Device.* em todo roteador');
  apagados.length = 0;

  // 4) Central: sem sessão não entra; cadastra provedores; endereço repetido é recusado
  const central = navegador();
  assert.equal((await central('GET', '/api/central/resumo')).status, 401);
  assert.equal(await entrar(central, 'central').then(() => 'ok'), 'ok');
  let r = await central('POST', '/api/central/provedores', { id: 'starnet', nome: 'Starnet', enderecoAcs: 'http://127.0.0.1:7547/starnet' });
  assert.equal(r.status, 201); assert.equal(r.json.nome, 'STARNET'); assert.equal(r.json.enderecoAcs, 'http://127.0.0.1:7547/starnet/');
  r = await central('POST', '/api/central/provedores', { id: 'exemplo', nome: 'Provedor Exemplo', enderecoAcs: '127.0.0.1:7547/exemplo' });
  assert.equal(r.status, 201);
  r = await central('POST', '/api/central/provedores', { id: 'copia', nome: 'Copia', enderecoAcs: 'http://127.0.0.1/starnet' });
  assert.equal(r.status, 400); assert.equal(r.json.campo, 'enderecoAcs');
  r = await central('POST', '/api/central/provedores', { id: 'Mal Formado', nome: 'X', enderecoAcs: 'a.com' });
  assert.equal(r.json.campo, 'id');
  r = await central('GET', '/api/central/resumo');
  const st = r.json.provedores.find((p) => p.id === 'starnet');
  assert.equal(st.total, 2); assert.equal(st.online, 1);
  assert.equal(r.json.semDono.total, 1, 'roteador com endereço sem dono');

  // 5) Provedor: só vê os dele; não mexe em roteador de outro provedor
  const starnet = navegador();
  await entrar(starnet, 'provedor', 'starnet');
  assert.equal((await starnet('GET', '/api/central/resumo')).status, 401, 'provedor não entra na Central');
  r = await starnet('GET', '/api/provedor/roteadores');
  assert.deepEqual(r.json.map((x) => x.id).sort(), ['A-1', 'A-2']);
  assert.equal(r.json.find((x) => x.id === 'A-1').ip, '177.1.2.3', 'IP de internet (WAN) do roteador');
  assert.equal(r.json.find((x) => x.id === 'A-2').ip, '100.64.0.9', 'sem WAN lido: IP de onde o roteador fala com o ACS');
  assert.deepEqual(r.json.find((x) => x.id === 'A-1').canal24, { auto: true, canal: 6, possiveis: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] });
  assert.equal(r.json.find((x) => x.id === 'A-1').canal5, null, 'sem 5 GHz');
  r = await starnet('POST', '/api/provedor/roteadores/B-1/wifi', { ssid: 'INVASAO', senha: '12345678' });
  assert.equal(r.status, 404, 'roteador de outro provedor');
  assert.equal(tarefas.length, 0);
  r = await starnet('POST', '/api/provedor/roteadores/A-1/wifi', { ssid: 'ação', senha: '12345678' });
  assert.equal(r.json.campo, 'ssid');
  r = await starnet('POST', '/api/provedor/roteadores/A-1/wifi', { ssid: 'NOVO', senha: '123' });
  assert.equal(r.json.campo, 'senha');
  r = await starnet('POST', '/api/provedor/roteadores/A-1/wifi', { ssid: 'CASA DO JOAO', senha: 'senhaforte1' });
  assert.equal(r.json.situacao, 'aplicado');
  assert.deepEqual(tarefas.at(-1), { id: 'A-1', name: 'setParameterValues', parameterValues: [['VirtualParameters.dmk_wifi_ssid', 'CASA DO JOAO', 'xsd:string'], ['VirtualParameters.dmk_wifi_senha', 'senhaforte1', 'xsd:string']] });
  r = await starnet('POST', '/api/provedor/roteadores/A-2/reiniciar');
  assert.equal(r.json.situacao, 'na-fila', 'roteador que não atende fica na fila');
  r = await starnet('POST', '/api/provedor/roteadores/A-1/reiniciar');
  assert.equal(r.status, 422, 'roteador recusou');
  assert.match(r.json.erro, /recusou.*não aceita esse comando \(código 9000\)/);
  assert.deepEqual(apagados, ['/tasks/tf1', '/faults/A-1%3Atask_tf1'], 'tarefa e falha limpas');
  // Canal do Wi-Fi e aparelhos conectados
  r = await starnet('POST', '/api/provedor/roteadores/A-1/canal', { faixa: '24', canal: 14 });
  assert.equal(r.status, 400); assert.equal(r.json.campo, 'canal', 'canal fora da lista do roteador');
  r = await starnet('POST', '/api/provedor/roteadores/A-1/canal', { faixa: '9', canal: 1 });
  assert.equal(r.json.campo, 'faixa');
  r = await starnet('POST', '/api/provedor/roteadores/A-1/canal', { faixa: '24', canal: 11 });
  assert.equal(r.json.situacao, 'aplicado');
  assert.deepEqual(tarefas.at(-1).parameterValues, [['VirtualParameters.dmk_canal_24', '11', 'xsd:string']]);
  r = await starnet('POST', '/api/provedor/roteadores/A-1/canal', { faixa: '5', canal: 'auto' });
  assert.deepEqual(tarefas.at(-1).parameterValues, [['VirtualParameters.dmk_canal_5', 'auto', 'xsd:string']]);
  r = await starnet('POST', '/api/provedor/roteadores/B-1/canal', { faixa: '24', canal: 1 });
  assert.equal(r.status, 404, 'canal de roteador de outro provedor');
  r = await starnet('POST', '/api/provedor/roteadores/A-1/aparelhos');
  assert.equal(r.json.situacao, 'aplicado');
  assert.deepEqual(tarefas.at(-1), { id: 'A-1', name: 'getParameterValues', parameterNames: ['VirtualParameters.dmk_aparelhos'] });
  assert.deepEqual(r.json.aparelhos.map((a) => [a.nome, a.conexao, a.mac]), [['Celular-Ana', 'Wi-Fi 2,4 GHz', 'AA:AA:AA:00:00:01'], ['PC-Sala', 'Cabo', 'BB:BB:BB:00:00:03']], 'Wi-Fi primeiro');
  assert.ok(r.json.lidoEm);

  // 6) Central desativa o provedor -> provedor bloqueado na hora
  await central('PUT', '/api/central/provedores/starnet', { ativo: false });
  r = await starnet('GET', '/api/provedor/roteadores');
  assert.equal(r.status, 403); assert.equal(r.json.desativado, true);
  r = await starnet('POST', '/api/provedor/roteadores/A-1/reiniciar');
  assert.equal(r.status, 403);
  await central('PUT', '/api/central/provedores/starnet', { ativo: true });
  assert.equal((await starnet('GET', '/api/provedor/roteadores')).status, 200);

  // 7) Tickets: reuso e adulteração recusados
  const outro = navegador();
  const { json: t } = await outro('POST', '/simulacao/entrar', { papel: 'central' });
  assert.equal((await outro('GET', '/' + t.caminho)).status, 303);
  assert.equal((await navegador()('GET', '/' + t.caminho)).status, 401, 'ticket usado de novo');
  const adulterado = t.caminho.replace(/ticket=./, 'ticket=Z');
  assert.equal((await navegador()('GET', '/' + adulterado)).status, 401);

  // 8) Integração servidor-a-servidor (DMK Prisma): segredo obrigatório; Wi-Fi pelo login PPPoE
  const segredo = fs.readFileSync(path.join(pasta, 'segredo-integracao.txt'), 'utf8').trim();
  const prisma = navegador();
  assert.equal((await prisma('GET', '/api/integracao/provedores', null, { Authorization: 'Bearer errado' })).status, 401);
  r = await prisma('GET', '/api/integracao/provedores', null, { Authorization: `Bearer ${segredo}`, 'X-Real-IP': '203.0.113.9' });
  assert.equal(r.status, 404, 'pela internet (via nginx) a API de integração não existe, mesmo com a chave certa');
  r = await prisma('GET', '/api/integracao/provedores', null, { Authorization: `Bearer ${segredo}` });
  assert.deepEqual(r.json.map((p) => p.id).sort(), ['exemplo', 'starnet']);
  r = await prisma('POST', '/api/integracao/wifi', { provedor: 'exemplo', pppoe: 'starnet.joao', ssid: 'X', senha: '12345678' }, { Authorization: `Bearer ${segredo}` });
  assert.equal(r.status, 404, 'PPPoE de outro provedor não é achado');
  r = await prisma('POST', '/api/integracao/wifi', { provedor: 'exemplo', pppoe: 'exemplo.ana', ssid: 'ANA 5G', senha: '' }, { Authorization: `Bearer ${segredo}` });
  assert.equal(r.json.situacao, 'aplicado');
  assert.deepEqual(tarefas.at(-1).parameterValues, [['VirtualParameters.dmk_wifi_ssid', 'ANA 5G', 'xsd:string']], 'sem senha troca só o nome');
  r = await prisma('POST', '/api/integracao/ticket', { papel: 'provedor', provedor: 'exemplo', nome: 'Op' }, { Authorization: `Bearer ${segredo}` });
  assert.match(r.json.caminho, /^entrar\?ticket=/);

  // 8b) Distribuição pelo Prisma: criar/ativar/desativar provedor, nomes dos clientes, roteador e reinício pelo PPPoE
  const B = { Authorization: `Bearer ${segredo}` };
  r = await prisma('GET', '/api/integracao/info', null, B);
  assert.equal(r.status, 200); assert.ok(r.json.versao);
  r = await prisma('GET', '/api/integracao/provedores', null, B);
  const ex = r.json.find((p) => p.id === 'exemplo');
  assert.ok(ex.roteadores >= 1 && typeof ex.online === 'number' && ex.enderecoAcs, 'lista traz endereço e contagem de roteadores');
  r = await prisma('PUT', '/api/integracao/provedores/novo-net', { nome: 'Novo Net' }, B);
  assert.equal(r.status, 400, 'sem endereço base nem enderecoAcs: recusa'); assert.equal(r.json.campo, 'enderecoAcs');
  r = await prisma('PUT', '/api/integracao/provedores/novo-net', { nome: 'Novo Net', enderecoAcs: 'acs.novonet.com.br' }, B);
  assert.equal(r.status, 201); assert.equal(r.json.enderecoAcs, 'http://acs.novonet.com.br:7547/'); assert.equal(r.json.ativo, true);
  r = await prisma('PUT', '/api/integracao/provedores/novo-net', { nome: 'Novo Net', ativo: false }, B);
  assert.equal(r.status, 200); assert.equal(r.json.ativo, false, 'repetir o PUT altera (desativa) sem duplicar');
  assert.equal(r.json.enderecoAcs, 'http://acs.novonet.com.br:7547/', 'endereço mantido');
  r = await prisma('POST', '/api/integracao/wifi', { provedor: 'novo-net', pppoe: 'x', ssid: 'Y' }, B);
  assert.equal(r.status, 403, 'provedor desativado não troca Wi-Fi');
  r = await prisma('PUT', '/api/integracao/provedores/exemplo/clientes', { clientes: { 'exemplo.ana': 'ANA PAULA SOUZA' } }, B);
  assert.equal(r.json.clientes, 1);
  r = await prisma('GET', '/api/integracao/roteador?provedor=exemplo&pppoe=exemplo.ana', null, B);
  assert.equal(r.status, 200); assert.equal(r.json.cliente, 'ANA PAULA SOUZA'); assert.equal(r.json.pppoe, 'exemplo.ana');
  r = await prisma('GET', '/api/integracao/roteador?provedor=starnet&pppoe=exemplo.ana', null, B);
  assert.equal(r.status, 404, 'login de outro provedor não aparece');
  r = await prisma('POST', '/api/integracao/canal', { provedor: 'exemplo', pppoe: 'exemplo.ana', faixa: '24', canal: 6 }, B);
  assert.equal(r.status, 200); assert.deepEqual(tarefas.at(-1).parameterValues, [['VirtualParameters.dmk_canal_24', '6', 'xsd:string']]);
  r = await prisma('GET', '/api/integracao/aparelhos?provedor=exemplo&pppoe=exemplo.ana', null, B);
  assert.equal(r.status, 200); assert.ok(Array.isArray(r.json.aparelhos));
  r = await prisma('POST', '/api/integracao/reiniciar', { provedor: 'exemplo', pppoe: 'exemplo.ana' }, B);
  assert.equal(r.status, 200); assert.equal(tarefas.at(-1).name, 'reboot');
  r = await prisma('POST', '/api/integracao/provedores/exemplo/roteadores/B-2/atualizar', null, B);
  assert.equal(r.status, 200, 'sincronizar roteador sem cliente'); assert.equal(tarefas.at(-1).name, 'getParameterValues');
  r = await prisma('POST', '/api/integracao/provedores/exemplo/roteadores/A-1/atualizar', null, B);
  assert.equal(r.status, 404, 'roteador de outro provedor não é sincronizado');

  // 8c) Vínculo pelo login PPPoE, MAC ou IP, que fica FIXO no cliente
  const get = (q) => prisma('GET', '/api/integracao/roteador?' + new URLSearchParams({ provedor: 'exemplo', ...q }), null, B);
  r = await get({ mac: 'aa-bb-cc-00-00-22', ip: '100.65.1.90', cliente: 'contrato-7', nome: 'Carlos  Lima' });
  assert.equal(r.status, 200); assert.equal(r.json.id, 'B-2', 'sem PPPoE: achou pelo MAC da WAN (qualquer formato)');
  assert.deepEqual(r.json.vinculo, { por: 'mac', cliente: 'contrato-7' }); assert.equal(r.json.cliente, 'Carlos Lima'); assert.equal(r.json.mac, 'AA:BB:CC:00:00:22');
  r = await get({ ip: '203.0.113.50', cliente: 'contrato-7' });
  assert.equal(r.json.id, 'B-2', 'vínculo fixo: IP novo do cliente não solta o roteador');
  r = await get({ ip: '100.65.1.90', cliente: 'contrato-8' });
  assert.equal(r.status, 404, 'roteador já fixo em outro cliente não é pego pelo IP');
  r = await get({ ip: '100.64.7.7', cliente: 'contrato-9', nome: 'BETO' });
  assert.equal(r.json.id, 'B-3'); assert.equal(r.json.vinculo.por, 'ip', 'sem WAN lida: pelo IP de onde o roteador fala com o ACS');
  r = await get({ mac: '11:22:33', cliente: 'x' });
  assert.equal(r.status, 400); assert.equal(r.json.campo, 'mac');
  r = await get({ ip: '999.1.1.1', cliente: 'x' });
  assert.equal(r.json.campo, 'ip');
  assert.equal((await get({})).status, 400, 'sem PPPoE, MAC, IP nem cliente');
  assert.equal((await get({ cliente: 'contrato-sem-roteador' })).status, 404, 'só a chave, sem vínculo: não acha');
  r = await prisma('GET', '/api/integracao/provedores/exemplo/roteadores', null, B);
  assert.deepEqual(r.json.map((x) => [x.id, x.vinculo && x.vinculo.por]).sort(), [['B-1', 'pppoe'], ['B-2', 'mac'], ['B-3', 'ip']]);
  r = await prisma('POST', '/api/integracao/wifi', { provedor: 'exemplo', cliente: 'contrato-7', ssid: 'CASA CARLOS' }, B);
  assert.equal(tarefas.at(-1).id, 'B-2', 'Wi-Fi pelo vínculo fixo');
  r = await prisma('POST', '/api/integracao/vincular', { provedor: 'exemplo', roteador: 'B-2', cliente: 'contrato-8', nome: 'DIANA' }, B);
  assert.equal(r.status, 409, 'vincular na mão roteador de outro cliente: recusa');
  r = await prisma('POST', '/api/integracao/vincular', { provedor: 'exemplo', roteador: 'B-1', cliente: 'contrato-8' }, B);
  assert.equal(r.status, 409, 'roteador com PPPoE de outro login: recusa');
  r = await prisma('POST', '/api/integracao/desvincular', { provedor: 'exemplo', cliente: 'contrato-7' }, B);
  assert.equal(r.json.desfeitos, 1);
  r = await prisma('POST', '/api/integracao/vincular', { provedor: 'exemplo', roteador: 'B-2', cliente: 'contrato-8', nome: 'DIANA' }, B);
  assert.equal(r.status, 200); assert.deepEqual(r.json.vinculo, { por: 'manual', cliente: 'contrato-8' }); assert.equal(r.json.cliente, 'DIANA');
  r = await get({ cliente: 'contrato-8', ip: '1.1.1.1' });
  assert.equal(r.json.id, 'B-2', 'vínculo manual vale nas consultas seguintes');
  r = await prisma('POST', '/api/integracao/vincular', { provedor: 'exemplo', roteador: 'A-1', cliente: 'contrato-8' }, B);
  assert.equal(r.status, 404, 'roteador de outro provedor não é vinculado');
  r = await starnet('GET', '/api/provedor/roteadores');
  assert.ok(r.json.every((x) => x.id.startsWith('A-')), 'vínculos de um provedor não vazam para outro');

  r = await prisma('DELETE', '/api/integracao/provedores/novo-net', null, B);
  assert.equal(r.status, 200);
  assert.equal((await prisma('GET', '/api/integracao/provedores/novo-net', null, B)).status, 404);
  assert.equal((await prisma('PUT', '/api/integracao/provedores/novo-net', { nome: 'X', enderecoAcs: 'a.b.com' }, { Authorization: 'Bearer errado' })).status, 401);

  // 9) Páginas e segurança
  r = await fetch(base + '/provedor/');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.equal((await fetch(base + '/assets/../servidor.js')).status, 404);
  // Personalização: ícones, barra verde, modo aplicativo e prévia de compartilhamento com endereço completo
  // fetch não deixa trocar o Host: pede pelo http do Node
  const pagina = (caminho, host) => new Promise((ok, erro) => {
    require('http').get(base + caminho, { headers: { Host: host } }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => ok(t)); }).on('error', erro);
  });
  let html = await pagina('/provedor/', 'acs.exemplo.com.br');
  assert.match(html, /<meta name="theme-color" content="#147e60">/);
  assert.match(html, /<link rel="icon" href="\.\.\/assets\/icone-acs\.svg"/);
  assert.match(html, /<link rel="manifest" href="\.\.\/painel\.webmanifest">/);
  assert.match(html, /<meta property="og:image" content="http:\/\/acs\.exemplo\.com\.br\/assets\/compartilhar-acs\.png">/, 'og:image absoluto');
  assert.ok(!html.includes('{{URL}}'), 'nenhum marcador sobrando');
  assert.match(html, /data-abertura/, 'tela de abertura');
  html = await pagina('/app/', 'x"><script>');
  assert.match(html, /<meta property="og:url" content="\/app\/">/, 'host estranho: endereço relativo, sem injetar nada');
  assert.match(html, /compartilhar-app\.png/);
  for (const a of ['/painel.webmanifest', '/app/manifest.webmanifest', '/favicon.ico', '/assets/icone-acs.svg', '/assets/icone-acs-192.png', '/assets/icone-acs-512.png', '/assets/icone-acs-180.png', '/assets/compartilhar-acs.png', '/assets/compartilhar-app.png', '/assets/tema.js', '/assets/favicon-app-32.png', '/assets/icone-app-180.png']) {
    r = await fetch(base + a);
    assert.equal(r.status, 200, a);
  }
  const man = await (await fetch(base + '/painel.webmanifest')).json();
  assert.equal(man.theme_color, '#147e60'); assert.equal(man.start_url, './admin/');
  for (const i of man.icons) assert.equal((await fetch(new URL(i.src, base + '/painel.webmanifest'))).status, 200, i.src);

  console.log('teste-servidor: OK (todos os passos)');
  servidor.close(); nbiFalsa.close();
  fs.rmSync(pasta, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
