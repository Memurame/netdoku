import test from 'node:test';
import assert from 'node:assert/strict';
import { derive, emptyData, freePorts, inPool, nextFree, parseData, removeDevice, removeSwitch, removeType, removeVlan, saveDevice, saveIp, savePort, saveSwitch, saveType, saveVlan, setLink, unplug, vlanMismatch } from '../src/lib/model.js';

const vlan = (vid, cidr, extra) => ({ vid, name: `V${vid}`, cidr, ...extra });
const rejects = (fn, field) => assert.throws(fn, (e) => { assert.equal(e.field, field, e.message); return e.name === 'Error' && Boolean(e.message); });

test('IPs folgen automatisch dem Subnetz', () => {
  const link = (d) => derive(d).ips[0].vlan?.vid ?? null;
  let d = saveIp(emptyData(), { address: '10.0.1.5' });
  assert.equal(link(d), null);
  d = saveVlan(d, vlan(10, '10.0.1.77/24'), 'v');
  assert.equal(d.vlans[0].cidr, '10.0.1.0/24');
  assert.equal(link(d), 10);
  assert.equal(link(saveVlan(d, vlan(10, '10.0.2.0/24'), 'v')), null);
  assert.equal(link(saveVlan(d, vlan(10, '10.0.0.0/16'), 'v')), 10);
  assert.equal(link(removeVlan(d, 'v')), null);
});

test('Ungültige und doppelte Werte werden abgelehnt', () => {
  let d = saveVlan(emptyData(), vlan(10, '10.0.1.0/24', { gateway: '10.0.1.1' }), 'a');
  d = saveVlan(d, vlan(20, '10.0.2.0/24'), 'b');
  d = saveDevice(d, { hostname: 'srv1', mac: 'AA-BB-CC-DD-EE-FF', addresses: ['10.0.1.5'] }, 's');
  rejects(() => saveVlan(d, vlan(10, '10.0.9.0/24')), 'vid');
  rejects(() => saveVlan(d, vlan(5000, '10.0.9.0/24')), 'vid');
  rejects(() => saveVlan(d, vlan(11, '10.0.0.0/16')), 'cidr');
  rejects(() => saveVlan(d, vlan(11, '10.0.1.128/25')), 'cidr');
  rejects(() => saveVlan(d, vlan(10, '10.0.0.0/22'), 'a'), 'cidr');
  rejects(() => saveVlan(d, vlan(12, '10.0.9.0/24', { gateway: '10.0.1.1' })), 'gateway');
  rejects(() => saveIp(d, { address: '10.0.1.5' }), 'address');
  rejects(() => saveIp(d, { address: '10.0.1.255' }), 'address');
  rejects(() => saveIp(d, { address: '10.0.1.999' }), 'address');
  rejects(() => saveIp(d, { address: '10.0.1.6', deviceId: 'weg' }), 'deviceId');
  rejects(() => saveDevice(d, { hostname: 'SRV1' }), 'hostname');
  rejects(() => saveDevice(d, { hostname: 'x', mac: 'aabb.ccdd.eeff' }), 'mac');
  rejects(() => saveDevice(d, { hostname: 'x', addresses: ['10.0.1.5'] }), 'addresses');
  rejects(() => saveDevice(d, { hostname: 'x', services: [{ name: 'web', port: 70000 }] }), 'services');
  rejects(() => saveDevice(d, { hostname: 'x', services: [{ name: 'web', url: 'javascript:alert(1)' }] }), 'services');
});

test('Gerät mit IPs und Diensten', () => {
  let d = saveIp(emptyData(), { address: '10.0.1.7', status: 'reserviert', note: 'merken' });
  const input = { hostname: 'srv1', mac: 'AABBCCDDEEFF', addresses: ['10.0.1.7', '10.0.1.8', '10.0.1.8'], services: [{ name: 'SSH', port: '22' }] };
  d = saveDevice(d, input, 's');
  assert.equal(d.devices[0].interfaces[0].mac, 'aa:bb:cc:dd:ee:ff');
  assert.deepEqual(d.ips.map((i) => [i.address, i.status, i.note]), [['10.0.1.7', 'reserviert', 'merken'], ['10.0.1.8', 'aktiv', '']]);
  const before = structuredClone(d);
  const less = saveDevice(d, { ...input, addresses: ['10.0.1.8'], services: [] }, 's');
  assert.deepEqual(d, before, 'Ausgangsdaten bleiben unverändert');
  assert.deepEqual(less.ips.map((i) => i.address), ['10.0.1.8']);
  assert.equal(less.devices[0].services.length, 0);
  assert.equal(removeDevice(less, 's').ips.length, 0);
});

test('Nächste freie Adresse', () => {
  let d = saveVlan(emptyData(), vlan(10, '10.0.1.0/29', { gateway: '10.0.1.1' }), 'v');
  d = saveIp(d, { address: '10.0.1.2' });
  const v = derive(d).vlans[0];
  assert.equal(nextFree(v), '10.0.1.3');
  assert.equal(nextFree(v, ['10.0.1.3', '']), '10.0.1.4');
  assert.equal(nextFree(v, ['10.0.1.3', '10.0.1.4', '10.0.1.5', '10.0.1.6']), null);
});

test('Datei prüfen und Export der ersten Version lesen', () => {
  let d = saveIp(emptyData(), { address: '10.0.1.0' });
  d = saveVlan(d, vlan(10, '10.0.1.0/24'));
  d = saveDevice(d, { hostname: 'srv1', addresses: ['10.0.1.5'], services: [{ name: 'SSH', port: 22 }, { name: 'Ping' }] });
  assert.deepEqual(parseData(JSON.parse(JSON.stringify(d))), d, 'jeder erlaubte Stand lässt sich wieder laden');
  const old = parseData({ format: 'netdoku', version: 1, vlans: [vlan(10, '10.0.1.0/24')], devices: [{ hostname: 'srv1', mac: '', services: [] }], ips: [{ address: '10.0.1.5', status: 'aktiv', note: '', device: 'srv1' }] });
  assert.equal(derive(old).devices[0].ips[0].address, '10.0.1.5');
  for (const bad of [null, {}, { ...d, version: 3 }, { ...d, ips: 'x' }, { ...d, ips: [{ address: 'x' }] }, { ...d, ips: [{ address: '1.2.3.4', device: 'fehlt' }] }, { ...d, vlans: [...d.vlans, ...d.vlans] }]) assert.throws(() => parseData(bad));
});

test('Hostname ist optional', () => {
  let d = saveDevice(emptyData(), { addresses: ['10.0.1.5'] }, 'a');
  d = saveDevice(d, { label: 'Kamera', addresses: [] }, 'b');
  d = saveDevice(d, { mac: 'aabbccddeeff', addresses: [] }, 'c');
  assert.deepEqual(derive(d).devices.map((x) => x.name), ['10.0.1.5', 'aa:bb:cc:dd:ee:ff', 'Kamera']);
  assert.deepEqual(parseData(d), d);
  rejects(() => saveDevice(d, { addresses: [] }), 'hostname');
});

test('Eigene Gerätetypen', () => {
  let d = saveType(emptyData(), ' Kamera ', 'cam');
  d = saveDevice(d, { hostname: 'k1', type: 'cam' }, 'k');
  assert.equal(derive(saveType(d, 'Webcam', 'cam')).devices[0].typeName, 'Webcam');
  rejects(() => saveType(d, 'kamera'), 'type');
  rejects(() => saveType(d, ' '), 'type');
  rejects(() => removeType(d, 'andere'), 'type');
  rejects(() => saveDevice(d, { hostname: 'x', type: 'weg' }), 'type');
  assert.deepEqual(parseData(d), d);
  const less = removeType(removeType(d, 'cam'), 'drucker');
  assert.equal(less.devices[0].type, 'andere');
  assert.deepEqual(parseData(less).types, less.types, 'gelöschte Standardtypen kommen nicht zurück');
  const { types, ...old } = saveDevice(emptyData(), { hostname: 'alt', type: 'nas' });
  assert.equal(parseData(old).types.length, 10, 'ältere Datei erhält die Standardliste');
});

const net = () => {
  let d = saveVlan(emptyData(), vlan(10, '10.0.1.0/24'), 'v10');
  d = saveVlan(d, vlan(20, '10.0.2.0/24'), 'v20');
  for (const n of ['pc', 'disk', 'ap', 'sw']) d = saveDevice(d, { hostname: n, addresses: [] }, n);
  d = saveSwitch(d, { name: 'sw1', count: '8', deviceId: 'sw' }, 's1');
  return saveSwitch(d, { name: 'sw2', count: 4 }, 's2');
};
const port = (d, s, n) => d.switches.find((x) => x.id === s).ports[n - 1];

test('Switch anlegen und Anzahl Ports ändern', () => {
  let d = net();
  rejects(() => saveSwitch(d, { name: 'SW1', count: 8 }), 'name');
  for (const count of [0, 129, '', 'x']) rejects(() => saveSwitch(d, { name: 'x', count }), 'count');
  rejects(() => saveSwitch(d, { name: 'x', count: 8, deviceId: 'sw' }), 'deviceId');
  d = savePort(d, 's1', 7, { label: 'Büro' });
  rejects(() => saveSwitch(d, { name: 'sw1', count: 6 }, 's1'), 'count');
  assert.equal(saveSwitch(d, { name: 'sw1', count: 7 }, 's1').switches[0].ports.length, 7);
  const more = saveSwitch(d, { name: 'neu', count: 24 }, 's1');
  assert.deepEqual([port(more, 's1', 7).label, more.switches[0].ports.length], ['Büro', 24]);
});

test('Ports, Uplinks und VLANs', () => {
  let d = savePort(net(), 's1', 1, { deviceId: 'pc', vlanId: 'v10', tagged: ['v10', 'v20', 'v20'], speed: '1 Gbit/s', poe: true });
  assert.deepEqual(port(d, 's1', 1).tagged, ['v20']);
  assert.equal(derive(d).devices.find((x) => x.id === 'pc').connection, 'sw1, Port 1');
  d = savePort(d, 's1', 8, { uplink: { switchId: 's2', port: 1 } });
  assert.deepEqual(port(d, 's2', 1).uplink, { switchId: 's1', port: 8 });
  assert.equal(freePorts(derive(d).switches[1]).length, 3);
  rejects(() => savePort(d, 's1', 2, { uplink: { switchId: 's2', port: 1 } }), 'uplinkPort');
  rejects(() => savePort(d, 's1', 2, { uplink: { switchId: 's1', port: 3 } }), 'target');
  rejects(() => savePort(d, 's1', 2, { deviceId: 'sw' }), 'target');
  rejects(() => savePort(d, 's1', 2, { deviceId: 'pc', disabled: true }), 'target');
  rejects(() => savePort(d, 's1', 2, { vlanId: 'weg' }), 'vlanId');
  rejects(() => saveSwitch(d, { ...d.switches[0], count: 8, deviceId: 'pc' }, 's1'), 'deviceId');
  assert.deepEqual(parseData(JSON.parse(JSON.stringify(d))), d);
  const moved = savePort(d, 's1', 8, { uplink: { switchId: 's2', port: 2 } });
  assert.deepEqual([port(moved, 's2', 1).uplink, port(moved, 's2', 2).uplink.port], [null, 8]);
  assert.equal(port(savePort(d, 's2', 1, {}), 's1', 8).uplink, null);
  assert.equal(port(removeSwitch(d, 's2'), 's1', 8).uplink, null);
  assert.deepEqual([port(removeVlan(d, 'v20'), 's1', 1).tagged, port(removeVlan(d, 'v10'), 's1', 1).vlanId], [[], '']);
  const gone = port(removeDevice(d, 'pc'), 's1', 1);
  assert.deepEqual([gone.deviceId, gone.vlanId], ['', 'v10']);
  const broken = structuredClone(d);
  broken.switches[1].ports[0].uplink = { switchId: 's1', port: 3 };
  assert.throws(() => parseData(broken));
});

test('LAN und WLAN', () => {
  let d = saveDevice(net(), { hostname: 'disk', interfaces: [{ connect: { switchId: 's1', port: 2 }, addresses: ['10.0.2.5'] }, { connect: { switchId: 's1', port: '3' }, addresses: [] }] }, 'disk');
  const dev = (id) => derive(d).devices.find((x) => x.id === id);
  assert.deepEqual([dev('disk').interfaces[1].link, dev('disk').switchPorts.map((p) => p.n)], ['lan', [2, 3]]);
  assert.ok(vlanMismatch(dev('disk'), ['v10']) && !vlanMismatch(dev('disk'), ['v10', 'v20']) && !vlanMismatch(dev('disk'), []));
  rejects(() => saveDevice(d, { hostname: 'pc', interfaces: [{ connect: { switchId: 's1', port: 2 } }] }, 'pc'), 'port');
  rejects(() => saveDevice(d, { hostname: 'sw', interfaces: [{ connect: { switchId: 's2', port: 2 } }] }, 'sw'), 'port');
  d = setLink(d, ['disk', 'pc'], { link: 'wlan', ssid: 'Heim' });
  assert.deepEqual([dev('disk').connection, dev('pc').interfaces[0].ssid, port(d, 's1', 2).deviceId], ['sw1, Port 2 + sw1, Port 3', 'Heim', 'disk'], 'mehrere Interfaces: unverändert');
  assert.equal(d.ips.length, 1, 'IPs bleiben');
  assert.deepEqual(parseData(d), d);
  d = savePort(d, 's1', 5, { deviceId: 'pc' });
  assert.deepEqual([dev('pc').interfaces[0].link, dev('pc').interfaces[0].ssid], ['lan', '']);
  // Dateien aus 1.5/1.6 mit zugewiesenem Access Point laden weiter, die Zuweisung entfällt
  const old = { ...d, devices: d.devices.map((x) => ({ ...x, apId: x.id === 'disk' ? 'ap' : '' })) };
  assert.deepEqual(parseData(old), d);
});

test('Angeschlossenes Gerät wird zum Switch: Anschluss wird Uplink', () => {
  const d = savePort(net(), 's1', 6, { deviceId: 'disk', label: 'Keller', vlanId: 'v10' });
  const make = (cables) => saveSwitch(d, { name: 'neu', count: 5, deviceId: 'disk', cables }, 's3');
  for (const bad of [undefined, {}, { 's1:6': '6' }, { 's1:6': '' }]) rejects(() => make(bad), 'cable');
  const done = make({ 's1:6': '5' });
  assert.deepEqual([port(done, 's1', 6).uplink, port(done, 's1', 6).deviceId, port(done, 's1', 6).label, port(done, 's1', 6).vlanId], [{ switchId: 's3', port: 5 }, '', 'Keller', 'v10']);
  assert.deepEqual(port(done, 's3', 5).uplink, { switchId: 's1', port: 6 });
  assert.deepEqual(parseData(done), done);
  assert.equal(port(d, 's1', 6).deviceId, 'disk', 'Ausgangsdaten unverändert');
  // Bestehenden Switch nachträglich verknüpfen: belegter Port wird abgelehnt
  const busy = savePort(d, 's2', 1, { deviceId: 'pc' });
  rejects(() => saveSwitch(busy, { name: 'sw2', count: 4, deviceId: 'disk', cables: { 's1:6': '1' } }, 's2'), 'cable');
  assert.equal(port(saveSwitch(busy, { name: 'sw2', count: 4, deviceId: 'disk', cables: { 's1:6': '2' } }, 's2'), 's1', 6).uplink.port, 2);
});

const firewall = () => saveDevice(net(), { hostname: 'fw', type: 'router', interfaces: [
  { name: 'WAN', mac: 'aa:00:00:00:00:01', link: 'internet', dhcp: true, addresses: [] },
  { name: 'LAN1', mac: 'aa:00:00:00:00:02', addresses: ['10.0.1.1', '10.0.2.1'], connect: { switchId: 's1', port: 1 } },
  { name: 'LAN2', mac: 'aa:00:00:00:00:03', addresses: ['10.0.3.1'], connect: { deviceId: 'disk' } },
] }, 'fw');

test('Mehrere Interfaces: MAC, IPs und Verbindung je Interface', () => {
  const d = firewall();
  const dev = (x, id) => derive(x).devices.find((y) => y.id === id);
  const fw = dev(d, 'fw');
  assert.deepEqual(fw.interfaces.map((i) => [i.name, i.link, i.connection, i.ips.map((x) => x.address)]), [['WAN', 'internet', 'Internet', []], ['LAN1', 'lan', 'sw1, Port 1', ['10.0.1.1', '10.0.2.1']], ['LAN2', 'lan', 'disk', ['10.0.3.1']]]);
  assert.deepEqual(fw.interfaces[1].vlans.map((v) => v.vid), [10, 20]);
  assert.equal(dev(d, 'disk').connection, 'fw LAN2', 'Gegenseite kennt die Verbindung');
  assert.deepEqual(parseData(JSON.parse(JSON.stringify(d))), d);
  const save = (interfaces, x = d) => saveDevice(x, { ...x.devices.find((y) => y.id === 'fw'), interfaces }, 'fw');
  const raw = d.devices.find((x) => x.id === 'fw').interfaces;
  // Ohne addresses/connect bleibt alles, Ports lassen sich zwischen Interfaces tauschen
  assert.deepEqual(save(raw), d);
  const swapped = save([raw[0], { ...raw[1], connect: { deviceId: 'disk' } }, { ...raw[2], connect: { switchId: 's1', port: 1 } }]);
  assert.deepEqual([port(swapped, 's1', 1).ifaceId, dev(swapped, 'disk').connection], [raw[2].id, 'fw LAN1']);
  // Interface entfernen: IPs, Port und Gegenseite werden frei
  const less = save([raw[0]]);
  assert.deepEqual([less.ips.length, port(less, 's1', 1).deviceId, dev(less, 'disk').interfaces[0].peer], [0, '', null]);
  const gone = removeDevice(d, 'fw');
  assert.deepEqual([gone.ips.length, port(gone, 's1', 1).ifaceId, dev(gone, 'disk').interfaces[0].peer], [0, '', null]);
  rejects(() => save([raw[0], { ...raw[1], name: 'wan' }]), 'ifname');
  rejects(() => save([{ ...raw[1], addresses: ['10.0.1.1'] }, { ...raw[2], addresses: ['10.0.1.1'] }]), 'addresses');
  rejects(() => save([{ ...raw[1], connect: { deviceId: 'fw' } }]), 'peerId');
  rejects(() => save([{ ...raw[1], connect: { deviceId: '' } }]), 'peerId');
  rejects(() => save([{ ...raw[1], connect: { deviceId: 'sw' } }]), 'peerId');
  rejects(() => saveDevice(d, { hostname: 'x', mac: 'aa:00:00:00:00:03' }), 'mac');
  rejects(() => saveSwitch(d, { name: 'x', count: 4, deviceId: 'disk' }), 'deviceId');
  const broken = structuredClone(d);
  broken.devices.find((x) => x.id === 'disk').interfaces[0].peer = null;
  assert.throws(() => parseData(broken), /widersprüchlich/);
});

test('Port wählt Interface: frei, bestimmt oder neu', () => {
  const d = firewall();
  const raw = d.devices.find((x) => x.id === 'fw').interfaces;
  rejects(() => savePort(d, 's1', 2, { deviceId: 'fw', ifaceId: raw[1].id }), 'target');
  const auto = savePort(d, 's1', 2, { deviceId: 'fw' });
  assert.equal(auto.devices.find((x) => x.id === 'fw').interfaces.length, 4, 'kein freies: neues Interface, WAN bleibt');
  assert.equal(savePort(d, 's1', 2, { deviceId: 'pc' }).devices.find((x) => x.id === 'pc').interfaces.length, 1);
  assert.equal(savePort(d, 's1', 2, { deviceId: 'pc', ifaceId: 'new' }).devices.find((x) => x.id === 'pc').interfaces.length, 2);
  const again = savePort(d, 's1', 1, { ...port(d, 's1', 1), label: 'neu' });
  assert.deepEqual([port(again, 's1', 1).ifaceId, port(again, 's1', 1).label], [raw[1].id, 'neu']);
});

test('Uplink-Port', () => {
  let d = savePort(firewall(), 's1', 1, { ...port(firewall(), 's1', 1), deviceId: '', isUplink: true });
  d = savePort(d, 's2', 4, { isUplink: true, uplink: { switchId: 's1', port: 8 } });
  assert.deepEqual([port(d, 's2', 4).isUplink, port(d, 's1', 8).isUplink], [true, false]);
  rejects(() => savePort(d, 's1', 8, { ...port(d, 's1', 8), isUplink: true }), 'isUplink');
  assert.deepEqual(parseData(d), d);
});

test('Datei aus Version 1: MAC, IPs und Ports kommen in Interfaces', () => {
  const p = (x) => ({ label: '', vlanId: '', tagged: [], speed: '', poe: false, disabled: false, note: '', deviceId: '', uplink: null, ...x });
  const d = parseData({ format: 'netdoku', version: 1, vlans: [{ ...vlan(10, '10.0.1.0/24'), id: 'v' }],
    devices: [{ id: 'n1', hostname: 'nas', mac: 'aa:00:00:00:00:01', link: 'lan', services: [] }, { id: 'tv', hostname: 'tv', link: 'wlan', ssid: 'Heim', dhcp: true, vlanId: 'v', lastIp: '10.0.1.9', lastSeen: 't', services: [] }],
    ips: [{ id: 'i', address: '10.0.1.5', deviceId: 'n1', status: 'aktiv', note: 'n' }],
    switches: [{ id: 's1', name: 'sw1', deviceId: '', note: '', ports: [p({ deviceId: 'n1', label: 'a' }), p({ deviceId: 'n1' }), p()] }] });
  const [nas, tv] = derive(d).devices;
  assert.equal(d.version, 2);
  assert.deepEqual(nas.interfaces.map((i) => [i.mac, i.ips.map((x) => x.address), i.connection]), [['aa:00:00:00:00:01', ['10.0.1.5'], 'sw1, Port 1'], ['', [], 'sw1, Port 2']]);
  assert.deepEqual([tv.interfaces[0].link, tv.interfaces[0].ssid, tv.interfaces[0].lastIp, tv.vlans[0].vid], ['wlan', 'Heim', '10.0.1.9', 10]);
  assert.deepEqual([d.ips[0].note, d.switches[0].ports[0].label], ['n', 'a']);
  assert.deepEqual(parseData(d), d);
});

test('DHCP-Bereich eines VLANs', () => {
  const save = (x) => saveVlan(emptyData(), vlan(10, '10.0.1.0/24', { gateway: '10.0.1.1', dhcp: true, ...x }), 'v');
  const d = save({ dhcpStart: '10.0.1.2', dhcpEnd: '10.0.1.99' });
  const v = derive(d).vlans[0];
  assert.deepEqual([1, 2, 99, 100].map((k) => inPool(v, v.net.start + k)), [false, true, true, false]);
  assert.equal(nextFree(v), '10.0.1.100', 'freie IP liegt ausserhalb');
  assert.deepEqual(parseData(d), d);
  assert.deepEqual([save({}).vlans[0].dhcp, derive(save({})).vlans[0].pool], [true, null], 'Bereich ist freiwillig');
  assert.equal(save({ dhcp: false, dhcpStart: '10.0.1.2', dhcpEnd: '10.0.1.99' }).vlans[0].dhcpStart, '');
  rejects(() => save({ dhcpStart: '10.0.1.50' }), 'dhcpEnd');
  rejects(() => save({ dhcpStart: '10.0.2.50', dhcpEnd: '10.0.1.99' }), 'dhcpStart');
  rejects(() => save({ dhcpStart: '10.0.1.50', dhcpEnd: '10.0.1.255' }), 'dhcpEnd');
  rejects(() => save({ dhcpStart: '10.0.1.50', dhcpEnd: '10.0.1.40' }), 'dhcpEnd');
});

test('Verbindung am Port trennen, MAC pro Port', () => {
  let d = savePort(net(), 's1', 1, { deviceId: 'pc', label: 'Büro', vlanId: 'v10', mac: 'AA0000000009' });
  d = savePort(d, 's1', 8, { uplink: { switchId: 's2', port: 1 } });
  const p = port(unplug(d, 's1', 1), 's1', 1);
  assert.deepEqual([p.deviceId, p.ifaceId, p.label, p.vlanId, p.mac], ['', '', 'Büro', 'v10', 'aa:00:00:00:00:09']);
  const cable = unplug(d, 's2', 1);
  assert.deepEqual([port(cable, 's1', 8).uplink, port(cable, 's2', 1).uplink], [null, null], 'beide Seiten');
  rejects(() => savePort(d, 's2', 2, { mac: 'aa:00:00:00:00:09' }), 'mac');
  rejects(() => savePort(d, 's2', 2, { mac: 'xx' }), 'mac');
  assert.deepEqual(parseData(d), d);
});

test('Port erlaubt alle VLANs, auch später erfasste', () => {
  let d = savePort(net(), 's1', 1, { vlanId: 'v10', tagged: ['v20'], tagAll: true });
  assert.deepEqual([port(d, 's1', 1).tagged, port(d, 's1', 1).tagAll], [[], true]);
  d = saveVlan(d, vlan(30, '10.0.3.0/24'), 'v30');
  assert.deepEqual(derive(d).switches[0].ports[0].taggedVlans.map((v) => v.vid), [20, 30]);
  assert.deepEqual(parseData(d), d);
});

test('Feste Gerätetypen', () => {
  const d = emptyData();
  for (const id of ['switch', 'router', 'accesspoint', 'andere']) {
    rejects(() => saveType(d, 'Neu', id), 'type');
    rejects(() => removeType(d, id), 'type');
  }
  const ids = (types) => parseData({ ...d, types }).types.map((t) => t.id);
  assert.deepEqual(ids([{ id: 'nas', name: 'NAS' }]), ['nas', 'switch', 'router', 'accesspoint', 'andere'], 'früher gelöschte kommen zurück');
  assert.deepEqual(ids([{ id: 'x', name: 'switch' }]), ['x', 'router', 'accesspoint', 'andere'], 'eigener Typ mit gleichem Namen blockiert das Laden nicht');
  assert.equal(parseData({ ...d, types: [{ id: 'router', name: 'Firewall' }] }).types[0].name, 'Firewall', 'früher umbenannte behalten ihren Namen');
});

test('DHCP-Geräte zählen im VLAN und in der IP-Liste', () => {
  let d = saveVlan(emptyData(), vlan(10, '10.0.1.0/24'), 'v');
  d = saveDevice(d, { hostname: 'a', dhcp: true, vlanId: 'v', lastIp: '10.0.1.50', lastSeen: '2026-01-01T00:00:00Z' }, 'a');
  d = saveDevice(d, { hostname: 'b', dhcp: true, vlanId: 'v' }, 'b');
  d = saveIp(d, { address: '10.0.1.60', status: 'aktiv' });
  d = saveIp(d, { address: '10.0.1.7', status: 'dhcp' });
  let v = derive(d);
  assert.deepEqual([v.vlans[0].fixedCount, v.vlans[0].dhcpCount], [1, 3]);
  assert.deepEqual(v.addresses.map((i) => [i.address, i.status, i.device?.id, i.vlan.vid]), [['10.0.1.7', 'dhcp', undefined, 10], ['10.0.1.50', 'dhcp', 'a', 10], ['10.0.1.60', 'aktiv', undefined, 10]]);
  assert.equal(v.ips.length, 2, 'gespeichert sind nur die erfassten');
  v = derive(saveIp(d, { address: '10.0.1.50', status: 'aktiv' }));
  assert.deepEqual([v.addresses.length, v.vlans[0].fixedCount, v.vlans[0].dhcpCount], [3, 2, 2], 'gleiche Adresse zählt nur einmal');
});
