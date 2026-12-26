import assert from 'node:assert/strict';
import test from 'node:test';
import { derive, emptyData, saveDevice, savePort, saveSwitch } from '../src/lib/model.js';
import { NODE, topology } from '../src/lib/topology.js';

const build = () => {
  let d = emptyData();
  for (const [id, type] of [['fw', 'router'], ['pc', 'client'], ['srv', 'server'], ['ap', 'accesspoint'], ['swdev', 'switch'], ['lose', 'client']]) d = saveDevice(d, { hostname: id, type, addresses: [] }, id);
  d = saveSwitch(d, { name: 'sw1', count: 8, deviceId: 'swdev' }, 's1');
  d = saveSwitch(d, { name: 'sw2', count: 8 }, 's2');
  d = savePort(d, 's1', 1, { deviceId: 'fw' });
  d = savePort(d, 's1', 8, { uplink: { switchId: 's2', port: 3 } });
  d = savePort(d, 's1', 2, { deviceId: 'srv' });
  d = savePort(d, 's1', 4, { deviceId: 'srv' });
  d = savePort(d, 's2', 5, { deviceId: 'ap' });
  d = saveDevice(d, { hostname: 'handy', link: 'wlan', addresses: [] }, 'handy');
  return saveDevice(d, { hostname: 'tv', link: 'wlan', addresses: [] }, 'tv');
};
const names = (t) => Object.fromEntries(t.links.map((l) => [`${l.from.name}>${l.to.name}`, l.label]));
const overlaps = (t) => t.nodes.some((a) => t.nodes.some((b) => a !== b && Math.abs(a.x - b.x) < NODE.w && Math.abs(a.y - b.y) < NODE.h));

test('Netzplan: Router als Wurzel, Ports beschriftet, WLAN als eigener Punkt', () => {
  const t = topology(derive(build()));
  assert.deepEqual(names(t), { 'fw>sw1': 'Port 1', 'sw1>srv': 'Port 2+4', 'sw1>sw2': '8 ↔ 3', 'sw2>ap': 'Port 5', 'WLAN>handy': '', 'WLAN>tv': '' });
  assert.deepEqual(t.loose.map((d) => d.name), ['lose', 'pc']);
  assert.equal(t.nodes.filter((n) => n.name === 'swdev').length, 0, 'Switch und sein Gerät sind ein Punkt');
  assert.equal(overlaps(t), false);
  assert.ok(t.nodes.every((n) => n.x + NODE.w <= t.width && n.y + NODE.h <= t.height));
});

test('Netzplan: Schleifen und leere Daten', () => {
  let d = saveSwitch(build(), { name: 'sw3', count: 4 }, 's3');
  d = savePort(d, 's3', 1, { uplink: { switchId: 's1', port: 6 } });
  d = savePort(d, 's3', 2, { uplink: { switchId: 's2', port: 6 } });
  const t = topology(derive(d));
  assert.deepEqual(t.links.filter((l) => l.extra).map((l) => [l.from.name, l.to.name].sort().join()), ['sw2,sw3']);
  assert.equal(overlaps(t), false);
  assert.deepEqual(topology(derive(emptyData())), { nodes: [], links: [], loose: [], width: 0, height: 0 });
});

test('Netzplan: Internet zuerst, beide Enden beschriftet, Uplink-Port bestimmt die Richtung', () => {
  let d = saveDevice(build(), { hostname: 'fw', type: 'router', interfaces: [{ name: 'WAN', link: 'internet' }, { name: 'LAN1', connect: { switchId: 's1', port: 1 } }, { name: 'LAN2', connect: { deviceId: 'pc' } }] }, 'fw');
  const n = names(topology(derive(d)));
  assert.deepEqual([n['Internet>fw'], n['fw>sw1'], n['fw>pc'], n['sw1>sw2']], ['WAN', 'LAN1 ↔ Port 1', 'LAN2', '8 ↔ 3']);
  // Ohne Router: der Switch mit Uplink-Port steht unter dem anderen, obwohl er mehr Verbindungen hat
  d = saveSwitch(emptyData(), { name: 'gross', count: 8 }, 'a');
  d = saveSwitch(d, { name: 'klein', count: 8 }, 'b');
  for (const k of [1, 2, 3]) { d = saveDevice(d, { hostname: `x${k}` }, `x${k}`); d = savePort(d, 'a', k, { deviceId: `x${k}` }); }
  const link = (isUplink) => names(topology(derive(savePort(d, 'a', 8, { uplink: { switchId: 'b', port: 1 }, isUplink }))));
  assert.ok('gross>klein' in link(false) && 'klein>gross' in link(true));
});
