import test from 'node:test';
import assert from 'node:assert/strict';
import scan from '../electron/scan.cjs';
import { addFound, applyLeases, applySuggestions, classify, suggest } from '../src/lib/scan.js';
import { derive, emptyData, nextFree, parseData, removeVlan, saveDevice, saveIp, saveVlan } from '../src/lib/model.js';

const XML = `<nmaprun><host starttime="1" timedout="false"><status state="up" reason="syn-ack"/><address addr="10.0.1.5" addrtype="ipv4"/>
<hostnames><hostname name="srv1.lan" type="PTR"/></hostnames><ports><extraports state="closed" count="997"/>
<port protocol="tcp" portid="22"><state state="open" reason="syn-ack"/><service name="ssh" product="OpenSSH" version="10.0" method="probed"/></port>
<port protocol="tcp" portid="25"><state state="filtered"/><service name="smtp"/></port>
<port protocol="tcp" portid="8443"><state state="open"/><service name="http" product="A &amp; B &lt;x&gt;" tunnel="ssl"/></port>
<port protocol="tcp" portid="9999"><state state="open"/></port></ports></host>
<host><status state="down"/><address addr="10.0.1.6" addrtype="ipv4"/></host></nmaprun>`;

test('nmap-Ausgabe lesen', () => {
  const [a, b] = scan.parseNmap(XML);
  assert.deepEqual([a.address, a.up, a.hostname, a.ports.map((p) => p.port)], ['10.0.1.5', true, 'srv1.lan', [22, 8443, 9999]]);
  assert.equal(a.ports[1].info, 'A & B <x>');
  assert.equal(b.up, false);
  assert.deepEqual(scan.parseNmap(''), []);
});

test('ARP-Tabelle lesen', () => {
  const t = scan.parseArp('IP address HW type Flags HW address Mask Device\n10.0.1.5 0x1 0x2 aa:bb:cc:dd:ee:ff * eth0\n10.0.1.6 0x1 0x0 00:00:00:00:00:00 * eth0\n');
  assert.deepEqual([...t], [['10.0.1.5', 'aa:bb:cc:dd:ee:ff']]);
});

test('Nur IPv4-Adressen gelangen an nmap', async () => {
  for (const bad of [[], null, ['-oN/tmp/x'], ['10.0.0.0/8'], ['host.lan']]) await assert.rejects(scan.runScan(bad), /Keine gültige/);
});

test('Vorschläge ergänzen und ersetzen nichts ungefragt', () => {
  let d = saveDevice(emptyData(), { addresses: ['10.0.1.5'] }, 's');
  const dev = () => derive(d).devices[0];
  const hosts = [{ ...scan.parseNmap(XML)[0], mac: 'AA:BB:CC:DD:EE:FF' }];
  const list = suggest(dev(), hosts);
  assert.ok(list.every((s) => s.on));
  d = saveDevice(d, applySuggestions(dev(), list), 's');
  assert.equal(d.ips.length, 1, 'IP bleibt');
  assert.deepEqual([d.devices[0].hostname, d.devices[0].interfaces[0].mac], ['srv1.lan', 'aa:bb:cc:dd:ee:ff']);
  assert.deepEqual(d.devices[0].services.map((s) => [s.name, s.port, s.url]), [['SSH', 22, ''], ['HTTPS', 8443, 'https://10.0.1.5:8443'], ['Port 9999', 9999, '']]);
  assert.deepEqual(suggest(dev(), hosts), [], 'zweiter Scan bringt nichts Neues');
  d = saveDevice(d, { ...dev(), addresses: undefined, hostname: 'eigen' }, 's');
  assert.deepEqual(suggest(dev(), hosts).map((s) => [s.kind, s.on]), [['hostname', false]]);
});

test('Subnetz für die Suche wird geprüft', async () => {
  for (const bad of ['', '10.0.0.0', '-oN/tmp/x', '10.0.0.0/33', '10.0.0.0/24 -oN x']) await assert.rejects(scan.discover(bad), /Kein gültiges/);
  await assert.rejects(scan.discover('10.0.0.0/16'), /zu gross/);
});

test('Gefundene Geräte samt Diensten hinzufügen', () => {
  const host = (address, x = {}) => ({ address, up: true, hostname: '', mac: '', ports: [], ...x });
  const ssh = { port: 22, proto: 'tcp', service: 'ssh', ssl: false, info: 'OpenSSH 10' };
  let d = saveDevice(emptyData(), { hostname: 'alt', mac: 'aa:aa:aa:aa:aa:aa', addresses: ['10.0.1.2'], services: [{ name: 'SSH', port: 22 }] }, 'alt');
  d = saveIp(d, { address: '10.0.1.9', status: 'dhcp', note: 'bleibt' });
  const hosts = [
    host('10.0.1.1', { hostname: 'gw', ports: [ssh] }), host('10.0.1.2', { hostname: 'neu' }),
    host('10.0.1.3', { mac: 'AA:AA:AA:AA:AA:AA', ports: [ssh, { ...ssh, port: 80, service: 'http' }] }),
    host('10.0.1.4', { hostname: 'ALT', mac: 'BB:BB:BB:BB:BB:BB' }), host('10.0.1.5', { mac: 'BB:BB:BB:BB:BB:BB' }), host('10.0.1.9'),
  ];
  assert.deepEqual(classify(derive(d), hosts).map((h) => h.known?.name ?? null), [null, 'alt', null, null, null, null]);
  const next = addFound(d, hosts, '10.0.1.1');
  const by = Object.fromEntries(derive(next).ips.map((i) => [i.address, i]));
  assert.equal(next.devices.length, 5);
  assert.deepEqual([by['10.0.1.1'].device.type, by['10.0.1.1'].device.services[0].name], ['router', 'SSH']);
  assert.equal(by['10.0.1.3'].device.id, 'alt', 'gleiche MAC ergänzt das bestehende Gerät');
  assert.deepEqual(by['10.0.1.2'].device.services.map((s) => s.port), [22, 80]);
  assert.deepEqual([by['10.0.1.4'].device.hostname, by['10.0.1.4'].device.label], ['', 'ALT']);
  assert.equal(by['10.0.1.5'].device.mac, '');
  assert.deepEqual([by['10.0.1.9'].status, by['10.0.1.9'].note], ['dhcp', 'bleibt']);
});

test('DHCP-Geräte: VLAN ohne IP, aktuelle IP über MAC oder Hostname', () => {
  const host = (address, x = {}) => ({ address, up: true, hostname: '', mac: '', ports: [], ...x });
  let d = saveVlan(emptyData(), { vid: 20, name: 'Clients', cidr: '10.0.2.0/24' }, 'v');
  d = saveDevice(d, { hostname: 'laptop', mac: 'aa:aa:aa:aa:aa:aa', dhcp: true, vlanId: 'v', addresses: [] }, 'a');
  d = saveDevice(d, { hostname: 'handy', dhcp: true, vlanId: 'v', addresses: [] }, 'b');
  assert.throws(() => saveDevice(d, { hostname: 'x', dhcp: true, vlanId: 'weg' }), (e) => e.field === 'vlanId');
  assert.deepEqual(derive(d).devices.map((x) => x.vlans[0]?.vid), [20, 20]);
  d = applyLeases(d, 'v', [host('10.0.2.1', { mac: 'AA:AA:AA:AA:AA:AA' }), host('10.0.2.2', { hostname: 'handy.lan' })], 't1');
  const ip = (x) => Object.fromEntries(x.devices.map((y) => [y.hostname, y.interfaces[0].lastIp]));
  assert.deepEqual(ip(d), { laptop: '10.0.2.1', handy: '10.0.2.2' });
  assert.equal(d.ips.length, 0, 'keine feste IP');
  assert.equal(nextFree(derive(d).vlans[0]), '10.0.2.3');
  assert.deepEqual(parseData(JSON.parse(JSON.stringify(d))), d);
  assert.deepEqual(classify(derive(d), [host('10.0.2.7', { mac: 'aa:aa:aa:aa:aa:aa' }), host('10.0.2.1', { mac: 'cc:cc:cc:cc:cc:cc' }), host('10.0.2.2')]).map((h) => h.known?.hostname ?? null), ['laptop', null, 'handy']);
  const moved = applyLeases(d, 'v', [host('10.0.2.2', { mac: 'aa:aa:aa:aa:aa:aa' })], 't2');
  assert.deepEqual(ip(moved), { laptop: '10.0.2.2', handy: '' }, 'neu vergebene Adresse wandert');
  assert.deepEqual(ip(applyLeases(d, 'v', [], 't3')), ip(d), 'nicht gefunden: letzter Stand bleibt');
  assert.equal(removeVlan(d, 'v').devices[0].interfaces[0].vlanId, '');
  const added = addFound(d, [host('10.0.2.9', { mac: 'dd:dd:dd:dd:dd:dd' })], '', { vlanId: 'v', now: 't4' });
  assert.deepEqual([added.devices[2].interfaces[0].dhcp, added.devices[2].interfaces[0].lastIp, added.ips.length], [true, '10.0.2.9', 0]);
});

test('Scan ordnet MAC und IP dem richtigen Interface zu', () => {
  const host = (address, x = {}) => ({ address, up: true, hostname: '', mac: '', ports: [], ...x });
  let d = saveVlan(emptyData(), { vid: 20, name: 'Clients', cidr: '10.0.2.0/24' }, 'v');
  d = saveDevice(d, { hostname: 'nas', interfaces: [
    { id: 'e0', name: 'eth0', mac: 'aa:aa:aa:aa:aa:01', addresses: ['10.0.1.2'] }, { id: 'e1', name: 'eth1', addresses: ['10.0.1.3'] },
    { id: 'e2', name: 'eth2', mac: 'aa:aa:aa:aa:aa:03', dhcp: true, vlanId: 'v', addresses: [] }] }, 'nas');
  const dev = (x) => derive(x).devices[0];
  const list = suggest(dev(d), [host('10.0.1.2', { mac: 'aa:aa:aa:aa:aa:01' }), host('10.0.1.3', { mac: 'aa:aa:aa:aa:aa:02' })]);
  assert.deepEqual(list.map((s) => [s.iface, s.title, s.value, s.on]), [['e1', 'eth1', 'aa:aa:aa:aa:aa:02', true]]);
  assert.equal(saveDevice(d, applySuggestions(dev(d), list), 'nas').devices[0].interfaces[1].mac, 'aa:aa:aa:aa:aa:02');
  const found = addFound(d, [host('10.0.1.7', { mac: 'aa:aa:aa:aa:aa:01' })]);
  assert.deepEqual(dev(found).interfaces.map((i) => i.ips.map((x) => x.address)), [['10.0.1.2', '10.0.1.7'], ['10.0.1.3'], []]);
  const leased = applyLeases(d, 'v', [host('10.0.2.4', { mac: 'aa:aa:aa:aa:aa:03' })], 't');
  assert.deepEqual(leased.devices[0].interfaces.map((i) => i.lastIp), ['', '', '10.0.2.4']);
});
