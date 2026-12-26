import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIp, ipText, parseCidr, normMac, isEdge, usable } from '../src/lib/net.js';

test('IPv4 lesen und schreiben', () => {
  for (const ip of ['0.0.0.0', '192.168.10.20', '255.255.255.255']) assert.equal(ipText(parseIp(ip)), ip);
  for (const bad of ['', '1.2.3', '1.2.3.256', '01.2.3.4', '1.2.3.4.5', 'a.b.c.d', null]) assert.equal(parseIp(bad), null);
});

test('Subnetz berechnen', () => {
  const n = parseCidr('192.168.10.77/26');
  assert.equal(n.cidr, '192.168.10.64/26');
  assert.equal(ipText(n.end), '192.168.10.127');
  assert.equal(usable(n), 62);
  assert.ok(isEdge(n, n.start) && isEdge(n, n.end) && !isEdge(n, n.start + 1));
  assert.equal(usable(parseCidr('10.0.0.0/31')), 2);
  for (const bad of ['10.0.0.0', '10.0.0.0/33', '10.0.0.0/7', 'x/24']) assert.equal(parseCidr(bad), null);
});

test('MAC vereinheitlichen', () => {
  for (const m of ['AA:BB:CC:DD:EE:0F', 'aa-bb-cc-dd-ee-0f', 'aabb.ccdd.ee0f', 'AABBCCDDEE0F']) assert.equal(normMac(m), 'aa:bb:cc:dd:ee:0f');
  for (const bad of ['', 'aa:bb', 'gg:bb:cc:dd:ee:ff', 'aa:bb:cc:dd:ee:ff:00']) assert.equal(normMac(bad), null);
});
