'use strict';
/**
 * Configuração completa dos 4 modelos da 1.13.0 (Intelbras W4-300F e W6-1500, ZTE H199A e F6600P), sem rede:
 *   node testes/teste-config-completa.js
 *
 * Usa os roteadores simulados do laboratório (laboratorio/cpe/perfis.js) como documento do GenieACS.
 * Cenários: reconhecimento sem confundir modelos parecidos (W4-300F x W6-1500, H199A x F6600P, ProductClass
 * genérico), mapa coerente (lista com tradução, hipótese só de campo mapeado), todos os campos do mapa
 * informados pelo perfil, validações novas (concessão do DHCP, VLAN, opções da lista), opção que o modelo
 * não tem, segurança em dois parâmetros, avisos da VLAN e do rádio do Wi-Fi, leitura de volta.
 */
const assert = require('node:assert/strict');
const { MAPA, acharMapa } = require('../servidor/lib/mapa-marcas');
const { planejar, normalizar, camposDoDocumento, CAMPOS } = require('../servidor/lib/config-roteador');
const perfis = require('../laboratorio/cpe/perfis');

const ok = (t) => console.log(`ok  ${t}`);
const id = (x) => (acharMapa(x) || {}).id || null;

/** Perfil do simulador -> documento como o GenieACS guarda (senha sem valor). */
function doc(perfil) {
  const d = { _id: perfil.deviceId.SerialNumber, _deviceId: { _Manufacturer: perfil.deviceId.Manufacturer, _ProductClass: perfil.deviceId.ProductClass } };
  for (const [k, x] of Object.entries(perfil.params)) {
    const partes = k.split('.');
    let n = d;
    for (const p of partes.slice(0, -1)) n = n[p] ||= {};
    n[partes.at(-1)] = { _value: x.oculto ? '' : x.v, _type: x.t, _writable: x.w, _timestamp: new Date().toISOString() };
  }
  return d;
}
const mapaDoc = (d) => acharMapa({ fabricante: d._deviceId._Manufacturer, produto: d._deviceId._ProductClass, nomeModelo: d.InternetGatewayDevice.DeviceInfo.ModelName?._value, hardware: d.InternetGatewayDevice.DeviceInfo.HardwareVersion?._value, dados: 'TR-098' });
const erro = (fn) => { try { fn(); } catch (e) { return e; } assert.fail('deveria recusar'); };

// ------------------------------------------------ 1) reconhecimento sem confundir
assert.equal(id({ fabricante: 'Intelbras', produto: 'W4-300F', dados: 'TR-098' }), 'intelbras-w4-300f');
assert.equal(id({ fabricante: 'Intelbras', produto: 'W6-1500', dados: 'TR-098' }), 'intelbras-w6-1500');
assert.equal(id({ fabricante: 'Intelbras', produto: 'w6 1500' }), 'intelbras-w6-1500', 'variação de escrita');
assert.equal(id({ fabricante: 'Intelbras', produto: 'IGD', nomeModelo: 'W6-1500' }), 'intelbras-w6-1500', 'ProductClass genérico + ModelName');
assert.equal(id({ fabricante: 'Intelbras', produto: 'IGD', nomeModelo: 'W4-300F' }), null, 'W4-300F com "IGD" não vira W6-1500');
assert.equal(id({ fabricante: 'Intelbras', produto: 'IGD' }), null, 'genérico sem ModelName fica fora');
assert.equal(id({ fabricante: 'Intelbras', produto: 'W6-1500', dados: 'TR-181' }), null, 'firmware TR-181 fica fora (o mapa é TR-098)');
assert.equal(id({ fabricante: 'Intelbras', produto: 'W6-3000' }), null);
assert.equal(id({ fabricante: 'TP-Link', produto: 'W6-1500' }), null, 'fabricante conta');
assert.equal(id({ fabricante: 'ZTE', produto: 'H199A' }), 'zte-h199a');
assert.equal(id({ fabricante: 'ZTE', produto: 'ZXHN H199A' }), 'zte-h199a', 'como o H199A real aparece na Central');
assert.equal(id({ fabricante: 'ZTE', produto: 'ZXHN H199' }), null);
assert.equal(id({ fabricante: 'ZTE', produto: 'ZXHN F6600P' }), 'zte-f6600p');
assert.equal(id({ fabricante: 'ZTE', produto: 'F6600P' }), 'zte-f6600p');
assert.equal(id({ fabricante: 'ZTE', produto: 'F6600' }), null, 'F6600 (sem P) não é o F6600P');
assert.equal(id({ fabricante: 'ZTE', produto: 'IGD', nomeModelo: 'ZXHN F6600P' }), 'zte-f6600p');
assert.equal(id({ fabricante: 'ZTE', produto: 'IGD', nomeModelo: 'H199A' }), null, 'H199A com "IGD" não vira F6600P');
assert.equal(id({ fabricante: 'TP-Link', produto: 'IGD', nomeModelo: 'Archer C20', hardware: 'Archer C20 v5 0000' }), 'tplink-archer-c20-v5', 'Archer C20 continua');
for (const [f, esperado] of [[perfis.w4300f, 'intelbras-w4-300f'], [perfis.w6_1500, 'intelbras-w6-1500'], [perfis.zteH199a, 'zte-h199a'], [perfis.zteF6600p, 'zte-f6600p']]) {
  assert.equal(mapaDoc(doc(f())).id, esperado, `perfil do laboratório reconhecido: ${esperado}`);
}
assert.equal(mapaDoc(doc(perfis.w6_1500({ produto: 'IGD' }))).id, 'intelbras-w6-1500', 'W6-1500 do laboratório com ProductClass genérico');
ok('reconhecimento: W4-300F x W6-1500, H199A x F6600P, ProductClass genérico só com ModelName');

// ------------------------------------------------ 2) mapa coerente
const PORID = Object.fromEntries(CAMPOS.map((c) => [c.id, c]));
for (const m of MAPA) {
  for (const k of Object.keys(m.caminhos)) assert.ok(PORID[k], `${m.id}: campo ${k} existe`);
  for (const c of CAMPOS.filter((x) => x.tipo === 'lista' && m.caminhos[x.id])) {
    const tr = (m.traducao || {})[c.id];
    assert.ok(tr && Object.keys(tr).length, `${m.id}: ${c.id} tem tradução`);
    for (const k of Object.keys(tr)) assert.ok(c.opcoes.some(([o]) => o === k), `${m.id}: ${c.id} = ${k} é opção do painel`);
    if (typeof m.caminhos[c.id] === 'object') for (const x of Object.values(tr)) assert.deepEqual(Object.keys(x).sort(), Object.keys(m.caminhos[c.id]).sort(), `${m.id}: ${c.id} traduz todas as partes`);
  }
  for (const h of m.hipoteses || []) assert.ok(m.caminhos[h], `${m.id}: hipótese ${h} é campo mapeado`);
}
const w6 = MAPA.find((m) => m.id === 'intelbras-w6-1500'), f66 = MAPA.find((m) => m.id === 'zte-f6600p');
assert.ok(!('160' in w6.traducao.wifi5Largura), 'AX1500 sem 160 MHz');
assert.ok('160' in f66.traducao.wifi5Largura && 'wpa3' in f66.traducao.wifi5Seguranca, 'F6600P com 160 MHz e WPA3');
assert.equal(MAPA.find((m) => m.id === 'zte-h199a').caminhos.wifi24Modo, undefined, 'H199A (Wi-Fi 5) sem modo');
ok('mapa coerente: toda lista com tradução, hipóteses só de campos mapeados, limites de cada modelo');

// ------------------------------------------------ 3) perfis informam tudo o que o mapa pede
const docs = { w4: doc(perfis.w4300f()), w6: doc(perfis.w6_1500()), h199: doc(perfis.zteH199a()), f66: doc(perfis.zteF6600p()), c20: doc(perfis.archerC20()) };
for (const [k, d] of Object.entries(docs)) {
  assert.ok(mapaDoc(d), `${k}: perfil reconhecido`);
  const cs = camposDoDocumento(d, mapaDoc(d));
  const falta = cs.filter((c) => c.mapeado && !(c.informado && c.gravavel)).map((c) => c.id);
  assert.deepEqual(falta, [], `${k}: todos os campos do mapa informados e graváveis`);
}
const campos = (d) => Object.fromEntries(camposDoDocumento(d, mapaDoc(d)).map((c) => [c.id, c]));
const c6 = campos(docs.w6);
assert.equal(c6.wifi5Largura.valor, '80', 'leitura traduzida: 20/40/80MHz -> 80');
assert.deepEqual(c6.wifi5Largura.opcoes, ['20', '40', '80'], 'só as opções do modelo');
assert.equal(c6.wifi24Modo.valor, 'bgnax');
assert.equal(c6.wifi5Seguranca.valor, 'wpa2');
assert.equal(c6.upnp.valor, true);
assert.equal(c6.dhcpConcessao.valor, 86400);
assert.equal(c6.acessoSenha.valor, null, 'senha nunca volta');
const cf = campos(docs.f66);
assert.equal(cf.wifi5Seguranca.valor, 'wpa2-wpa3', 'segurança em dois parâmetros lida de volta');
assert.equal(cf.wanVlan.valor, 100);
assert.equal(cf.wifi5Largura.valor, '160');
const c4 = campos(docs.w4);
assert.equal(c4.wifi5Largura.mapeado, false, 'W4-300F só 2,4 GHz');
assert.deepEqual(c4.wifi24Seguranca.opcoes, ['wpa2']);
const cc = campos(docs.c20);
assert.equal(cc.wifi5Largura.valor, '80'); assert.equal(cc.wifi24Seguranca.valor, 'wpa2'); assert.equal(cc.upnp.valor, true);
assert.equal(cc.wifi5Modo.mapeado, false, 'Archer C20 (Wi-Fi 5) sem modo');
ok('perfis do laboratório informam todos os campos do mapa; leitura traduz para as opções do painel');

// ------------------------------------------------ 4) validações novas
assert.equal(normalizar('dhcpConcessao', '3600'), 3600);
for (const x of ['60', '604801', 'abc', '1.5']) assert.equal(erro(() => normalizar('dhcpConcessao', x)).campo, 'dhcpConcessao', `concessão ${x} recusada`);
assert.equal(normalizar('wanVlan', 4094), 4094);
for (const x of ['0', '4095', 'dez']) assert.equal(erro(() => normalizar('wanVlan', x)).campo, 'wanVlan', `VLAN ${x} recusada`);
assert.equal(normalizar('wifi5Largura', '80'), '80');
assert.equal(erro(() => normalizar('wifi5Largura', '80MHz')).campo, 'wifi5Largura', 'valor do roteador não vale como opção do painel');
assert.equal(erro(() => normalizar('wifi24Seguranca', 'wep')).campo, 'wifi24Seguranca');
assert.equal(erro(() => normalizar('upnp', 'talvez')).campo, 'upnp');
ok('validações: concessão do DHCP, VLAN, opções da lista, booleano');

// ------------------------------------------------ 5) plano: tradução, opção do modelo, avisos
const wifiOk = { confirmarWifi: true };
let e = erro(() => planejar(docs.w6, w6, { wifi5Largura: '160' }, wifiOk));
assert.equal(e.campo, 'wifi5Largura'); assert.match(e.message, /não aceita "160 MHz".*20 MHz, 40 MHz, 80 MHz/, 'explica as opções do modelo');
e = erro(() => planejar(docs.w6, w6, { wifi5Seguranca: 'wpa3' }, wifiOk));
assert.match(e.message, /WPA2 \(AES\), WPA2\/WPA3/);
e = erro(() => planejar(docs.w6, w6, { wifi5Largura: '40' }));
assert.equal(e.confirmar, 'wifi', 'rádio do Wi-Fi pede o aviso');
let p = planejar(docs.w6, w6, { wifi5Largura: '40', wifi24Seguranca: 'wpa2-wpa3', wifi5Visivel: false, upnp: false, wanIpv6: true, dhcpConcessao: 7200 }, wifiOk);
const valor = (cam) => (p.valores.find(([c]) => c === cam) || [])[1];
const W = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration';
assert.equal(valor(`${W}.1.Bandwidth`), '20/40MHz', '5 GHz é a WLAN 1 no W6-1500');
assert.equal(valor(`${W}.2.X_ITBS_PasswordCrypto`), 'WPA2/WPA3', '2,4 GHz é a WLAN 2');
assert.equal(valor(`${W}.1.SSIDAdvertisementEnabled`), 'false');
assert.ok(p.valores.some(([c, v, t]) => /X_ITBS_EnabledUpnpp$/.test(c) && v === 'false' && t === 'xsd:boolean'));
assert.ok(p.valores.some(([c, v, t]) => /DHCPLeaseTime$/.test(c) && v === '7200' && t === 'xsd:unsignedInt'));
assert.deepEqual(p.mudancas.find((x) => x.campo === 'wifi5Largura'), { campo: 'wifi5Largura', de: '80', para: '40' });
assert.equal(erro(() => planejar(docs.w6, w6, { wifi5Largura: '80', upnp: true }, wifiOk)).nada, true, 'nada para mudar');
// F6600P: WPA3 vai em dois parâmetros; VLAN pede o aviso da internet
const f = mapaDoc(docs.f66);
p = planejar(docs.f66, f, { wifi24Seguranca: 'wpa3' }, wifiOk);
assert.deepEqual(p.valores.map(([c, v]) => [c.split('.').pop(), v]), [['BeaconType', '11i'], ['IEEE11iAuthenticationMode', 'SAEAuthentication']]);
assert.equal(p.alvos.length, 2, 'as duas partes conferidas na leitura');
e = erro(() => planejar(docs.f66, f, { wanVlan: 200 }));
assert.equal(e.confirmar, 'wan'); assert.match(e.message, /VLAN/);
p = planejar(docs.f66, f, { wanVlan: 200 }, { confirmarWan: true });
assert.deepEqual(p.valores, [['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_ZTE-COM_VLANID', '200', 'xsd:unsignedInt']]);
assert.equal(erro(() => planejar(docs.f66, f, { wanVlan: 100 })).nada, true, 'mesma VLAN: nada a fazer, sem aviso');
// H199A: só WPA2; W4-300F: nada de 5 GHz, UPnP no caminho do manual
assert.match(erro(() => planejar(docs.h199, mapaDoc(docs.h199), { wifi5Seguranca: 'wpa2-wpa3' }, wifiOk)).message, /não aceita/);
assert.match(erro(() => planejar(docs.w4, mapaDoc(docs.w4), { wifi5Largura: '20' }, wifiOk)).message, /não tem esse campo no mapa/);
assert.ok(planejar(docs.w4, mapaDoc(docs.w4), { upnp: false }).valores[0][0].endsWith('WANIPConnection.1.X_ITBS_EnabledUpnpp'));
ok('plano: tradução por modelo, opção que o modelo não tem, segurança em 2 parâmetros, avisos da VLAN e do Wi-Fi');

console.log('teste-config-completa: OK');
