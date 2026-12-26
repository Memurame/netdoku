// Netzplan aus der Sicht von derive(): Baum von links nach rechts, jede Verbindung kommt aus Switch-Ports und Interfaces.
import { ROUTER_TYPE } from './model.js'

export const NODE = { w: 190, h: 42 }
const COL = NODE.w + 156
const ROW = NODE.h + 12
const PAD = 16
const WLAN = 'wlan'
const INTERNET = 'internet'

export function topology(view) {
  const nodes = new Map()
  const links = new Map()
  const nodeOf = (d) => (d.asSwitch ? d.asSwitch.id : d.id)
  const add = (id, node) => { if (!nodes.has(id)) nodes.set(id, { id, vlans: [], ...node }); return id }
  const addDevice = (d) => add(nodeOf(d), { kind: 'device', name: d.name, sub: [d.typeName, d.ips[0]?.address ?? d.lastIp].filter(Boolean).join(', '), vlans: d.vlans, device: d, router: d.type === ROUTER_TYPE })
  // Mehrere Kabel zwischen denselben zwei Punkten ergeben eine Linie
  const link = (a, b, port, remote, wlan = false, at = null) => {
    const key = [a, b].sort().join('|')
    if (!links.has(key)) links.set(key, { a, b, ports: [], wlan, at: [] })
    if (at) links.get(key).at.push(at)
    links.get(key).ports.push(links.get(key).a === a ? [port, remote] : [remote, port])
  }

  for (const s of view.switches) add(s.id, { kind: 'switch', name: s.name, sub: [`${s.used} von ${s.ports.length} Ports`, s.device?.ips[0]?.address].filter(Boolean).join(', '), vlans: s.device?.vlans ?? [], device: s.device, item: s, router: s.device?.type === ROUTER_TYPE })
  for (const s of view.switches) for (const p of s.ports) {
    if (p.device) link(s.id, addDevice(p.device), p.n, p.iface?.name, false, { switchId: s.id, n: p.n })
    // Uplinks stehen auf beiden Seiten, nur einmal zeichnen
    if (p.uplink && s.id < p.uplink.switchId) link(s.id, p.uplink.switchId, p.n, p.uplink.port, false, { switchId: s.id, n: p.n })
  }
  for (const d of view.devices) for (const i of d.interfaces) {
    if (i.link === 'wlan') link(add(WLAN, { kind: 'wlan', name: 'WLAN', sub: 'Per WLAN verbunden' }), addDevice(d), undefined, i.name, true)
    if (i.link === 'internet') link(add(INTERNET, { kind: 'internet', name: 'Internet', sub: '' }), addDevice(d), undefined, i.name)
    if (i.peerTo && i.id < i.peer.ifaceId) link(addDevice(d), addDevice(i.peerTo.device), i.name, i.peerTo.iface.name)
  }

  const near = new Map([...nodes.keys()].map((id) => [id, []]))
  for (const l of links.values()) { near.get(l.a).push({ to: l.b, l }); near.get(l.b).push({ to: l.a, l }) }
  const portAt = ({ to, l }) => { const p = l.ports[0][l.b === to ? 0 : 1]; return typeof p === 'number' ? p : Infinity }
  for (const [, list] of near) list.sort((x, y) => (portAt(x) === portAt(y) ? nodes.get(x.to).name.localeCompare(nodes.get(y.to).name, 'de', { numeric: true }) : portAt(x) - portAt(y)))

  // Wurzel jedes Teilnetzes: Internet, Router, dann was am Uplink-Port eines Switches hängt, zuletzt das WLAN
  const above = new Set()
  const below = new Set()
  for (const s of view.switches) for (const p of s.ports) if (p.isUplink && p.used) { below.add(s.id); above.add(p.device ? nodeOf(p.device) : p.uplink.switchId) }
  const rank = (n) => (n.kind === 'internet' ? 7 : n.router ? 6 : above.has(n.id) && !below.has(n.id) ? 5 : n.kind === 'switch' ? (below.has(n.id) ? 3 : 4) : n.kind === 'wlan' ? 2 : 1)
  const order = [...nodes.values()].sort((a, b) => rank(b) - rank(a) || near.get(b.id).length - near.get(a.id).length || a.name.localeCompare(b.name, 'de', { numeric: true }))
  const placed = new Set()
  const tree = new Set()
  let row = 0
  let depthMax = 0
  const out = []
  for (const root of order) {
    if (placed.has(root.id)) continue
    placed.add(root.id)
    const children = new Map()
    const queue = [root.id]
    root.depth = 0
    for (const id of queue) {
      children.set(id, [])
      for (const { to, l } of near.get(id)) {
        if (placed.has(to)) continue
        placed.add(to); tree.add(l); queue.push(to); children.get(id).push(to)
        nodes.get(to).depth = nodes.get(id).depth + 1
        l.from = id
      }
    }
    const place = (id) => {
      const n = nodes.get(id)
      const ys = children.get(id).map(place)
      n.x = PAD + n.depth * COL
      n.y = ys.length ? (ys[0] + ys.at(-1)) / 2 : PAD + row++ * ROW
      depthMax = Math.max(depthMax, n.depth)
      return n.y
    }
    place(root.id)
    row += 0.5
  }
  for (const l of links.values()) {
    const extra = !tree.has(l)
    const from = extra ? (nodes.get(l.a).depth <= nodes.get(l.b).depth ? l.a : l.b) : l.from
    const pairs = l.ports.map((p) => (from === l.a ? p : [p[1], p[0]]))
    const side = (k) => pairs.map((p) => p[k]).filter(Boolean)
    const number = (k) => typeof side(k)[0] === 'number'
    const text = (k) => (side(k).length ? `${number(k) && !number(1 - k) ? 'Port ' : ''}${side(k).join('+')}` : '')
    const label = l.wlan ? '' : [text(0), text(1)].filter(Boolean).join(' ↔ ')
    out.push({ from: nodes.get(from), to: nodes.get(from === l.a ? l.b : l.a), label, wlan: l.wlan, extra, port: l.at.length === 1 ? l.at[0] : null })
  }
  return {
    nodes: [...nodes.values()], links: out,
    loose: view.devices.filter((d) => !nodes.has(nodeOf(d))),
    width: nodes.size ? 2 * PAD + depthMax * COL + NODE.w + (out.some((l) => l.extra) ? 60 : 0) : 0,
    height: nodes.size ? 2 * PAD + Math.max(...[...nodes.values()].map((n) => n.y)) - PAD + NODE.h : 0,
  }
}
