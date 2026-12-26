// Datenmodell: reine Funktionen, die geprüfte neue Daten zurückgeben oder einen UserError werfen.
// Das VLAN einer IP wird nie gespeichert, sondern immer aus dem Subnetz abgeleitet.
import { ipText, isEdge, normMac, parseCidr, parseIp } from './net.js'

export const STATUS = { aktiv: 'Aktiv', reserviert: 'Reserviert', dhcp: 'DHCP' }
const DEFAULT_TYPES = {
  server: 'Server', vm: 'VM / Container', switch: 'Switch', router: 'Router / Firewall', accesspoint: 'Access Point',
  nas: 'NAS', client: 'Client', drucker: 'Drucker', iot: 'IoT', andere: 'Andere',
}
/** Auffangtyp für Geräte, deren Typ gelöscht wird. */
export const FALLBACK_TYPE = 'andere'
export const SWITCH_TYPE = 'switch'
export const ROUTER_TYPE = 'router'
/** Fest im Programm: weder löschbar noch umbenennbar. */
export const LOCKED_TYPES = [SWITCH_TYPE, ROUTER_TYPE, 'accesspoint', FALLBACK_TYPE]
export const PROTOS = { tcp: 'TCP', udp: 'UDP', 'tcp+udp': 'TCP + UDP' }
export const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948']

export const LINKS = { '': 'Nicht angegeben', lan: 'LAN', wlan: 'WLAN', internet: 'Internet' }
export const SPEEDS = ['10 Mbit/s', '100 Mbit/s', '1 Gbit/s', '2.5 Gbit/s', '5 Gbit/s', '10 Gbit/s', '25 Gbit/s', '40 Gbit/s', '100 Gbit/s']
export const MAX_PORTS = 128

export class UserError extends Error {
  constructor(message, field) {
    super(message)
    this.field = field
  }
}

export const emptyData = () => ({ format: 'netdoku', version: 2, types: Object.entries(DEFAULT_TYPES).map(([id, name]) => ({ id, name })), vlans: [], devices: [], ips: [], switches: [] })

const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')
const str = (v) => String(v ?? '').trim()
const lower = (v) => str(v).toLowerCase()

function int(v, min, max, field, label) {
  const n = /^\d+$/.test(str(v)) ? Number(v) : NaN
  if (!(n >= min && n <= max)) throw new UserError(`${label} muss zwischen ${min} und ${max} liegen.`, field)
  return n
}
function oneOf(v, options, fallback, field, label) {
  const s = str(v) || fallback
  if (!Object.hasOwn(options, s)) throw new UserError(`${label} ist ungültig.`, field)
  return s
}
/** Anzeigename: Hostname, sonst Bezeichnung, erste IP oder MAC. */
export const deviceName = (d, ips) => d.hostname || d.label || ips.find((i) => i.deviceId === d.id)?.address || d.interfaces.find((i) => i.mac)?.mac || d.interfaces.find((i) => i.lastIp)?.lastIp || 'Unbenanntes Gerät'
export const ifaceTitle = (i, index) => i.name || `Interface ${index + 1}`

const put = (list, item) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item])
const vlanOf = (data, n) => data.vlans.find((v) => { const net = parseCidr(v.cidr); return n >= net.start && n <= net.end })

export function saveVlan(data, input, id = newId()) {
  const others = data.vlans.filter((v) => v.id !== id)
  const vid = int(input.vid, 1, 4094, 'vid', 'Die VLAN-ID')
  const sameVid = others.find((v) => v.vid === vid)
  if (sameVid) throw new UserError(`VLAN ${vid} gibt es schon («${sameVid.name}»).`, 'vid')
  const name = str(input.name)
  if (!name) throw new UserError('Der Name fehlt.', 'name')
  const net = parseCidr(input.cidr)
  if (!net) throw new UserError('Ungültiges Subnetz. Beispiel: 192.168.10.0/24 (Präfix /8 bis /32)', 'cidr')
  const overlap = others.find((v) => { const o = parseCidr(v.cidr); return o.start <= net.end && o.end >= net.start })
  if (overlap) throw new UserError(`${net.cidr} überschneidet sich mit VLAN ${overlap.vid} «${overlap.name}» (${overlap.cidr}).`, 'cidr')
  let gateway = ''
  if (str(input.gateway)) {
    const g = parseIp(input.gateway)
    if (g === null) throw new UserError('Das Gateway ist keine gültige IPv4-Adresse.', 'gateway')
    if (g < net.start || g > net.end || isEdge(net, g)) throw new UserError(`Das Gateway ist keine nutzbare Adresse in ${net.cidr}.`, 'gateway')
    gateway = ipText(g)
  }
  // DHCP: der Bereich ist freiwillig, aber nur ganz oder gar nicht
  const dhcp = Boolean(input.dhcp)
  let dhcpStart = ''
  let dhcpEnd = ''
  if (dhcp && (str(input.dhcpStart) || str(input.dhcpEnd))) {
    const [a, b] = ['dhcpStart', 'dhcpEnd'].map((key) => {
      const n = parseIp(input[key])
      if (n === null || n < net.start || n > net.end || isEdge(net, n)) throw new UserError(`Der DHCP-Bereich braucht als ${key === 'dhcpStart' ? 'Anfang' : 'Ende'} eine nutzbare Adresse in ${net.cidr}.`, key)
      return n
    })
    if (a > b) throw new UserError('Das Ende des DHCP-Bereichs liegt vor dem Anfang.', 'dhcpEnd')
    dhcpStart = ipText(a)
    dhcpEnd = ipText(b)
  }
  const color = str(input.color) || COLORS[0]
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new UserError('Ungültige Farbe.', 'color')
  return { ...data, vlans: put(data.vlans, { id, vid, name, cidr: net.cidr, gateway, dhcp, dhcpStart, dhcpEnd, color, note: str(input.note) }) }
}

function checkAddress(data, text, field) {
  const n = parseIp(text)
  if (n === null) throw new UserError(`«${str(text)}» ist keine gültige IPv4-Adresse.`, field)
  const v = vlanOf(data, n)
  if (v && isEdge(parseCidr(v.cidr), n)) throw new UserError(`${ipText(n)} ist die Netz- oder Broadcast-Adresse von ${v.cidr}.`, field)
  return ipText(n)
}

export function saveIp(data, input, id = newId(), { allowEdge = false } = {}) {
  const old = data.ips.find((i) => i.id === id)
  const n = parseIp(input.address)
  const unchanged = old && parseIp(old.address) === n
  const address = n !== null && (allowEdge || unchanged) ? ipText(n) : checkAddress(data, input.address, 'address')
  const deviceId = input.deviceId || null
  const device = data.devices.find((d) => d.id === deviceId)
  if (deviceId && !device) throw new UserError('Dieses Gerät gibt es nicht.', 'deviceId')
  const same = data.ips.find((i) => i.address === address && i.id !== id)
  if (same) {
    const owner = data.devices.find((d) => d.id === same.deviceId)
    throw new UserError(`${address} ist bereits erfasst${owner ? ` (${deviceName(owner, data.ips)})` : ''}.`, 'address')
  }
  const ifaceId = device ? (device.interfaces.find((i) => i.id === input.ifaceId) ?? device.interfaces[0]).id : null
  const status = oneOf(input.status, STATUS, 'aktiv', 'status', 'Der Status')
  return { ...data, ips: put(data.ips, { id, address, deviceId, ifaceId, status, note: str(input.note) }) }
}

function checkService(s) {
  const name = str(s.name)
  if (!name) throw new UserError('Der Name eines Dienstes fehlt.', 'services')
  const url = str(s.url)
  if (url && !(/^https?:\/\//i.test(url) && URL.canParse(url))) throw new UserError(`Die URL von «${name}» muss mit http:// oder https:// beginnen.`, 'services')
  return {
    name, url, note: str(s.note),
    port: str(s.port) ? int(s.port, 1, 65535, 'services', `Der Port von «${name}»`) : null,
    proto: oneOf(s.proto, PROTOS, 'tcp', 'services', `Das Protokoll von «${name}»`),
  }
}

/** DHCP: das VLAN steht beim Interface, die zuletzt gesehene IP ist nur eine Notiz und belegt keine Adresse. */
function checkDhcp(data, input) {
  if (!input.dhcp) return { dhcp: false, vlanId: '', lastIp: '', lastSeen: '' }
  const vlanId = str(input.vlanId)
  const vlan = data.vlans.find((v) => v.id === vlanId)
  if (vlanId && !vlan) throw new UserError('Dieses VLAN gibt es nicht.', 'vlanId')
  const n = parseIp(input.lastIp)
  const valid = n !== null && (!vlan || vlanOf(data, n) === vlan)
  return { dhcp: true, vlanId, lastIp: valid ? ipText(n) : '', lastSeen: valid ? str(input.lastSeen) : '' }
}

/** Bei LAN darf der Port offen bleiben, bei WLAN genügt die Angabe selbst. */
function checkLink(input) {
  const link = str(input.link)
  if (!Object.hasOwn(LINKS, link)) throw new UserError('Die Verbindung ist ungültig.', 'link')
  return { link, ssid: link === 'wlan' ? str(input.ssid) : '' }
}

const editPort = (switches, switchId, n, patch) => switches.map((s) => (s.id === switchId ? { ...s, ports: s.ports.map((p, i) => (i === n - 1 ? { ...p, ...patch } : p)) } : s))
const editPorts = (switches, fn) => switches.map((s) => ({ ...s, ports: s.ports.map(fn) }))

const isBusy = (data, i) => Boolean(i.peer) || data.switches.some((s) => s.ports.some((p) => p.ifaceId === i.id))
const editIface = (data, ifaceId, patch) => ({
  ...data, devices: data.devices.map((d) => (d.interfaces.some((i) => i.id === ifaceId) ? { ...d, interfaces: d.interfaces.map((i) => (i.id === ifaceId ? { ...i, ...patch } : i)) } : d)),
})
/** Löst ein Interface von seinem Switch-Port oder vom direkt verbundenen Gerät, auf beiden Seiten. */
function detach(data, ifaceId) {
  const hit = (i) => i.peer && (i.id === ifaceId || i.peer.ifaceId === ifaceId)
  return {
    ...data,
    switches: editPorts(data.switches, (p) => (p.ifaceId === ifaceId ? { ...p, deviceId: '', ifaceId: '' } : p)),
    devices: data.devices.map((d) => (d.interfaces.some(hit) ? { ...d, interfaces: d.interfaces.map((i) => (hit(i) ? { ...i, peer: null } : i)) } : d)),
  }
}

/** Freies Interface eines Geräts für ein Kabel. ifaceId: bestimmtes, 'new' für ein neues, leer für das erste freie. */
function pickIface(data, deviceId, ifaceId, field) {
  const device = data.devices.find((d) => d.id === deviceId)
  if (!device) throw new UserError('Dieses Gerät gibt es nicht.', field)
  const own = data.switches.find((s) => s.deviceId === deviceId)
  if (own) throw new UserError(`Dieses Gerät ist der Switch «${own.name}». Wähle dort einen Port aus.`, field)
  const list = device.interfaces
  let index = -1
  if (!ifaceId) {
    index = list.findIndex((i) => !isBusy(data, i) && !['wlan', 'internet'].includes(i.link))
    if (index < 0 && list.length === 1 && list[0].link === 'wlan') index = 0
  } else if (ifaceId !== 'new') {
    index = list.findIndex((i) => i.id === ifaceId)
    if (index < 0) throw new UserError('Dieses Interface gibt es nicht.', field)
    if (isBusy(data, list[index])) throw new UserError(`${ifaceTitle(list[index], index)} von «${deviceName(device, data.ips)}» ist schon verbunden.`, field)
  }
  let next = data
  let id = list[index]?.id
  if (!id) {
    id = newId()
    next = { ...data, devices: put(data.devices, { ...device, interfaces: [...list, { id, name: '', mac: '', ...checkLink({}), ...checkDhcp(data, {}), peer: null }] }) }
  }
  return { data: editIface(next, id, { link: 'lan', ssid: '' }), ifaceId: id }
}

/** Steckt ein Interface ein: an einen Switch-Port oder direkt an ein anderes Gerät. */
function connect(data, deviceId, ifaceId, to) {
  const own = data.switches.find((s) => s.deviceId === deviceId)
  if (own) throw new UserError(`Dieses Gerät ist der Switch «${own.name}». Verbinde es auf der Seite «Switches».`, 'port')
  if ('deviceId' in to) {
    if (!to.deviceId) throw new UserError('Wähle das Gerät am anderen Ende des Kabels.', 'peerId')
    if (to.deviceId === deviceId) throw new UserError('Ein Gerät kann nicht mit sich selbst verbunden sein.', 'peerId')
    const other = pickIface(data, to.deviceId, to.ifaceId, 'peerId')
    return editIface(editIface(other.data, ifaceId, { peer: { deviceId: to.deviceId, ifaceId: other.ifaceId } }), other.ifaceId, { peer: { deviceId, ifaceId } })
  }
  const s = data.switches.find((x) => x.id === to.switchId)
  const p = s?.ports[Number(to.port) - 1]
  if (!p) throw new UserError('Wähle einen Port aus.', 'port')
  if (isUsed(p) || p.disabled) throw new UserError(`${s.name}, Port ${to.port} ist nicht frei.`, 'port')
  return { ...data, switches: editPort(data.switches, s.id, Number(to.port), { deviceId, ifaceId }) }
}

/** input.interfaces: Liste mit name, mac, link, ssid, dhcp, vlanId und optional
 *    addresses: alle festen IPs des Interfaces; fehlende werden gelöscht und sind damit frei
 *    connect: { switchId, port }, { deviceId, ifaceId } oder null zum Trennen; ohne Angabe bleibt die Verbindung
 *  Ohne `interfaces` gelten mac, link, dhcp, addresses … für das erste Interface (auch Dateien bis Version 1). */
export function saveDevice(data, input, id = newId()) {
  const others = data.devices.filter((d) => d.id !== id)
  const old = data.devices.find((d) => d.id === id)?.interfaces ?? []
  const { name: _name, id: _id, ...flat } = input
  const rows = input.interfaces?.length ? input.interfaces : [{ ...flat, name: old[0]?.name, id: old[0]?.id }, ...old.slice(1)]
  const hostname = str(input.hostname)
  if (/\s/.test(hostname)) throw new UserError('Der Hostname darf keine Leerzeichen enthalten.', 'hostname')
  if (hostname && others.some((d) => lower(d.hostname) === lower(hostname))) throw new UserError(`Den Hostnamen «${hostname}» gibt es schon.`, 'hostname')
  const type = str(input.type) || FALLBACK_TYPE
  if (!data.types.some((t) => t.id === type)) throw new UserError('Diesen Gerätetyp gibt es nicht.', 'type')
  const names = new Set()
  const interfaces = rows.map((r) => {
    const name = str(r.name)
    if (name && names.has(lower(name))) throw new UserError(`Das Interface «${name}» kommt doppelt vor.`, 'ifname')
    names.add(lower(name))
    let mac = ''
    if (str(r.mac)) {
      mac = normMac(r.mac)
      if (!mac) throw new UserError(`Ungültige MAC-Adresse «${str(r.mac)}». Beispiel: aa:bb:cc:dd:ee:ff`, 'mac')
      // Innerhalb eines Geräts darf sich eine MAC wiederholen (Bridge, Bond)
      const same = others.find((d) => d.interfaces.some((i) => i.mac === mac))
      if (same) throw new UserError(`Diese MAC-Adresse gehört schon zu «${deviceName(same, data.ips)}».`, 'mac')
    }
    const foreign = others.some((d) => d.interfaces.some((i) => i.id === r.id))
    return { id: r.id && !foreign ? r.id : newId(), name, mac, ...checkLink(r), ...checkDhcp(data, r), peer: old.find((i) => i.id === r.id)?.peer ?? null }
  })
  // Ohne `addresses` (Laden, Scan übernehmen) keine Prüfung: dann stehen die IPs separat.
  if (!hostname && !str(input.label) && rows.some((r) => r.addresses) && !rows.some((r) => r.addresses?.length) && !interfaces.some((i) => i.mac || i.lastIp)) throw new UserError('Gib mindestens einen Hostnamen, eine Bezeichnung, eine MAC- oder eine IP-Adresse an.', 'hostname')

  let { ips } = data
  const keep = new Map()
  rows.forEach((r, k) => {
    const ifaceId = interfaces[k].id
    for (const text of r.addresses ?? []) {
      const n = parseIp(text)
      const row = n !== null && ips.find((i) => i.address === ipText(n))
      const owner = row && row.deviceId !== id && data.devices.find((d) => d.id === row.deviceId)
      if (owner) throw new UserError(`${row.address} gehört schon zu «${deviceName(owner, data.ips)}».`, 'addresses')
      const address = row ? row.address : checkAddress(data, text, 'addresses')
      if (keep.has(address) && keep.get(address) !== ifaceId) throw new UserError(`${address} ist bei zwei Interfaces eingetragen.`, 'addresses')
      keep.set(address, ifaceId)
      ips = row ? put(ips, { ...row, deviceId: id, ifaceId }) : [...ips, { id: newId(), address, deviceId: id, ifaceId, status: 'aktiv', note: '' }]
    }
  })
  const untouched = new Set(interfaces.filter((_, k) => !rows[k].addresses).map((i) => i.id))
  ips = ips.filter((i) => i.deviceId !== id || keep.has(i.address) || untouched.has(i.ifaceId))

  const device = { id, hostname, label: str(input.label), note: str(input.note), type, services: (input.services ?? []).map(checkService), interfaces }
  let next = { ...data, ips, devices: put(data.devices, device) }
  // Erst alles lösen, dann verbinden: so lassen sich Ports zwischen Interfaces tauschen
  for (const i of old) if (!interfaces.some((x) => x.id === i.id)) next = detach(next, i.id)
  const wired = (i) => !['wlan', 'internet'].includes(i.link)
  interfaces.forEach((i, k) => { if (rows[k].connect !== undefined || !wired(i)) next = detach(next, i.id) })
  interfaces.forEach((i, k) => { if (rows[k].connect && wired(i)) next = connect(next, id, i.id, rows[k].connect) })
  for (const i of next.devices.find((d) => d.id === id).interfaces) if (i.link !== 'lan' && isBusy(next, i)) next = editIface(next, i.id, { link: 'lan', ssid: '' })
  return next
}

const without = (list, id) => list.filter((x) => x.id !== id)

export function saveType(data, input, id = newId()) {
  if (LOCKED_TYPES.includes(id) && data.types.some((t) => t.id === id)) throw new UserError('Dieser Typ ist fest und lässt sich nicht ändern.', 'type')
  const name = str(input)
  if (!name) throw new UserError('Der Name des Typs fehlt.', 'type')
  if (data.types.some((t) => t.id !== id && lower(t.name) === lower(name))) throw new UserError(`Den Typ «${name}» gibt es schon.`, 'type')
  return { ...data, types: put(data.types, { id, name }) }
}
/** Geräte mit diesem Typ erhalten den Auffangtyp. */
export function removeType(data, id) {
  if (LOCKED_TYPES.includes(id)) throw new UserError('Dieser Typ ist fest und lässt sich nicht löschen.', 'type')
  return { ...data, types: without(data.types, id), devices: data.devices.map((d) => (d.type === id ? { ...d, type: FALLBACK_TYPE } : d)) }
}
export const removeVlan = (data, id) => ({ ...data, vlans: without(data.vlans, id),
  devices: data.devices.map((d) => ({ ...d, interfaces: d.interfaces.map((i) => (i.vlanId === id ? { ...i, vlanId: '' } : i)) })),
  switches: editPorts(data.switches, (p) => ({ ...p, vlanId: p.vlanId === id ? '' : p.vlanId, tagged: p.tagged.filter((t) => t !== id) })) })
export const removeIp = (data, id) => ({ ...data, ips: without(data.ips, id) })
export function removeDevice(data, id) {
  const next = data.devices.find((d) => d.id === id).interfaces.reduce((x, i) => detach(x, i.id), data)
  return {
    ...next,
    devices: without(next.devices, id),
    ips: next.ips.filter((i) => i.deviceId !== id),
    switches: next.switches.map((s) => (s.deviceId === id ? { ...s, deviceId: '' } : s)),
  }
}

/** Mehrere Geräte auf einmal auf LAN oder WLAN setzen. Bei mehreren Interfaces ist unklar, welches gemeint ist: überspringen. */
export const setLink = (data, ids, { link, ssid }) => ids.reduce((next, id) => {
  const d = next.devices.find((x) => x.id === id)
  return d.interfaces.length > 1 ? next : saveDevice(next, { ...d, interfaces: [{ ...d.interfaces[0], link, ssid }] }, id)
}, data)

const emptyPort = () => ({ label: '', mac: '', vlanId: '', tagged: [], tagAll: false, speed: '', poe: false, disabled: false, note: '', isUplink: false, deviceId: '', ifaceId: '', uplink: null })
const isUsed = (p) => Boolean(p.deviceId || p.uplink)
const isPlain = (p) => JSON.stringify(p) === JSON.stringify(emptyPort())

const BOTH_UPLINK = 'Beide Enden dieses Kabels sind als Uplink-Port markiert. Nur eines zeigt Richtung Internet.'

/** input.cables: { 'switchId:port': eigener Port } für Anschlüsse, die das verknüpfte Gerät schon hat. */
export function saveSwitch(data, input, id = newId()) {
  const others = data.switches.filter((s) => s.id !== id)
  const name = str(input.name)
  if (!name) throw new UserError('Der Name fehlt.', 'name')
  if (others.some((s) => lower(s.name) === lower(name))) throw new UserError(`Den Switch «${name}» gibt es schon.`, 'name')
  const count = int(input.count, 1, MAX_PORTS, 'count', 'Die Anzahl Ports')
  const deviceId = str(input.deviceId)
  if (deviceId) {
    if (!data.devices.some((d) => d.id === deviceId)) throw new UserError('Dieses Gerät gibt es nicht.', 'deviceId')
    const same = others.find((s) => s.deviceId === deviceId)
    if (same) throw new UserError(`Dieses Gerät gehört schon zum Switch «${same.name}».`, 'deviceId')
    if (data.switches.some((s) => s.id === id && s.ports.some((p) => p.deviceId === deviceId))) throw new UserError('Dieses Gerät ist an einem Port dieses Switches angeschlossen. Trenne es dort zuerst.', 'deviceId')
  }
  const peer = data.devices.find((d) => d.id === deviceId)?.interfaces.find((i) => i.peer)?.peer
  if (peer) throw new UserError(`Dieses Gerät ist direkt mit «${deviceName(data.devices.find((d) => d.id === peer.deviceId), data.ips)}» verbunden. Trenne das zuerst.`, 'deviceId')
  const old = data.switches.find((s) => s.id === id)?.ports ?? []
  const lost = old.flatMap((p, i) => (i >= count && !isPlain(p) ? [i + 1] : []))
  if (lost.length) throw new UserError(`Diese Ports würden wegfallen, sind aber belegt oder beschriftet: ${lost.join(', ')}.`, 'count')
  const ports = Array.from({ length: count }, (_, i) => old[i] ?? emptyPort())
  let switches = put(data.switches, { id, name, deviceId, note: str(input.note), ports })
  // Hängt das Gerät schon an einem anderen Switch, wird aus diesem Anschluss ein Uplink
  if (deviceId) for (const s of others) s.ports.forEach((p, i) => {
    if (p.deviceId !== deviceId) return
    const own = Number(input.cables?.[`${s.id}:${i + 1}`])
    const mine = switches.find((x) => x.id === id).ports[own - 1]
    if (!mine) throw new UserError(`Wähle, in welchem Port von «${name}» das Kabel zu «${s.name}», Port ${i + 1} steckt.`, 'cable')
    if (isUsed(mine) || mine.disabled) throw new UserError(`${name}, Port ${own} ist nicht frei.`, 'cable')
    if (mine.isUplink && p.isUplink) throw new UserError(BOTH_UPLINK, 'cable')
    switches = editPort(switches, id, own, { uplink: { switchId: s.id, port: i + 1 } })
    switches = editPort(switches, s.id, i + 1, { deviceId: '', ifaceId: '', uplink: { switchId: id, port: own } })
  })
  return { ...data, switches }
}

const clearUplinks = (switches, hit) => editPorts(switches, (p) => (p.uplink && hit(p.uplink) ? { ...p, uplink: null } : p))
export const removeSwitch = (data, id) => ({ ...data, switches: clearUplinks(without(data.switches, id), (u) => u.switchId === id) })

/** input.deviceId (mit ifaceId, siehe pickIface) oder input.uplink { switchId, port }; isUplink markiert den Port Richtung Internet. Bei einem Uplink wird die Gegenseite mitgeführt. */
export function savePort(data, switchId, n, input) {
  const self = data.switches.find((s) => s.id === switchId)
  if (!self?.ports[n - 1]) throw new UserError('Diesen Port gibt es nicht.')
  const vlanId = str(input.vlanId)
  // tagAll: alle VLANs erlaubt, auch später erfasste; eine Einzelauswahl braucht es dann nicht
  const tagAll = Boolean(input.tagAll)
  const tagged = tagAll ? [] : [...new Set(input.tagged ?? [])].filter((t) => t !== vlanId)
  if ([vlanId, ...tagged].some((v) => v && !data.vlans.some((x) => x.id === v))) throw new UserError('Dieses VLAN gibt es nicht.', 'vlanId')
  const speed = str(input.speed)
  if (speed && !SPEEDS.includes(speed)) throw new UserError('Die Geschwindigkeit ist ungültig.', 'speed')
  const mac = str(input.mac) ? normMac(input.mac) : ''
  if (mac === null) throw new UserError('Ungültige MAC-Adresse. Beispiel: aa:bb:cc:dd:ee:ff', 'mac')
  for (const s of data.switches) s.ports.forEach((p, i) => {
    if (mac && p.mac === mac && !(s.id === switchId && i === n - 1)) throw new UserError(`Diese MAC-Adresse steht schon bei ${s.name}, Port ${i + 1}.`, 'mac')
  })
  const deviceId = str(input.deviceId)
  const uplink = input.uplink ? { switchId: str(input.uplink.switchId), port: Number(input.uplink.port) } : null
  if (input.disabled && (deviceId || uplink)) throw new UserError('Ein deaktivierter Port kann nicht verbunden sein.', 'target')

  const before = self.ports[n - 1]
  let next = { ...data, switches: editPort(clearUplinks(data.switches, (u) => u.switchId === switchId && u.port === n), switchId, n, { deviceId: '', ifaceId: '' }) }
  let ifaceId = ''
  if (deviceId) {
    const wanted = input.ifaceId || (before.deviceId === deviceId ? before.ifaceId : '')
    ;({ data: next, ifaceId } = pickIface(next, deviceId, wanted, 'target'))
  }
  let { switches } = next
  if (deviceId) {
    // Verbindung steht unten beim Port
  } else if (uplink) {
    const other = switches.find((s) => s.id === uplink.switchId)
    const p = other?.ports[uplink.port - 1]
    if (!p) throw new UserError('Wähle den Port auf der Gegenseite.', 'uplinkPort')
    if (other.id === switchId) throw new UserError('Ein Switch kann nicht mit sich selbst verbunden sein.', 'target')
    if (isUsed(p) || p.disabled) throw new UserError(`${other.name}, Port ${uplink.port} ist nicht frei.`, 'uplinkPort')
    if (input.isUplink && p.isUplink) throw new UserError(BOTH_UPLINK, 'isUplink')
    switches = editPort(switches, other.id, uplink.port, { uplink: { switchId, port: n } })
  }
  switches = editPort(switches, switchId, n, {
    label: str(input.label), mac, vlanId, tagged, tagAll, speed, poe: Boolean(input.poe), disabled: Boolean(input.disabled), note: str(input.note), isUplink: Boolean(input.isUplink), deviceId, ifaceId, uplink: deviceId ? null : uplink,
  })
  return { ...next, switches }
}

/** Zieht das Kabel aus einem Port, auf beiden Seiten. Bezeichnung, VLANs und MAC des Ports bleiben. */
export const unplug = (data, switchId, n) => savePort(data, switchId, n, { ...data.switches.find((s) => s.id === switchId)?.ports[n - 1], deviceId: '', ifaceId: '', uplink: null })

/** Prüft eine geladene oder importierte Datei vollständig. Kennt auch Exporte der ersten Version (Gerät per Hostname). */
export function parseData(raw) {
  if (raw?.format !== 'netdoku') throw new UserError('Das ist keine NetDoku-Datei.')
  if (![1, 2].includes(raw.version)) throw new UserError('Diese Datei stammt aus einer neueren Version von NetDoku.')
  const rows = (key) => {
    const v = raw[key] ?? []
    if (!Array.isArray(v) || v.some((x) => !x || typeof x !== 'object')) throw new UserError(`Der Bereich «${key}» ist beschädigt.`)
    return v
  }
  const seen = new Set()
  const idOf = (x) => {
    const id = str(x.id) || newId()
    if (seen.has(id)) throw new UserError(`Die Kennung ${id} kommt doppelt vor.`)
    seen.add(id)
    return id
  }
  let data = emptyData()
  // Ältere Dateien ohne eigene Typen erhalten die Standardliste
  if (raw.types) {
    data = { ...data, types: [] }
    for (const t of rows('types')) data = saveType(data, t.name, idOf(t))
    // Feste Typen, die früher noch löschbar waren, kommen zurück, ausser ein eigener Typ trägt schon den Namen
    for (const id of LOCKED_TYPES) {
      const taken = data.types.some((t) => t.id === id || (id !== FALLBACK_TYPE && lower(t.name) === lower(DEFAULT_TYPES[id])))
      if (!taken) data = saveType(data, DEFAULT_TYPES[id], id)
    }
  }
  for (const v of rows('vlans')) data = saveVlan(data, v, idOf(v))
  for (const d of rows('devices')) {
    if (d.services != null && !Array.isArray(d.services)) throw new UserError(`Die Dienste von «${str(d.hostname)}» sind beschädigt.`)
    if (d.interfaces != null && (!Array.isArray(d.interfaces) || d.interfaces.some((i) => !i || typeof i !== 'object'))) throw new UserError(`Die Interfaces von «${str(d.hostname)}» sind beschädigt.`)
    const interfaces = d.interfaces?.map((i) => ({ ...i, id: idOf(i), addresses: undefined, connect: undefined }))
    data = saveDevice(data, { ...d, interfaces, addresses: undefined, connect: undefined }, idOf(d))
  }
  // Direkte Verbindungen erst, wenn alle Geräte da sind; beide Seiten müssen aufeinander zeigen
  const peers = rows('devices').flatMap((d) => (d.interfaces ?? []).filter((i) => i.peer).map((i) => ({ deviceId: d.id, ifaceId: i.id, peer: i.peer })))
  for (const a of peers) {
    if (a.deviceId === a.peer.deviceId || !peers.some((b) => b.deviceId === a.peer.deviceId && b.ifaceId === a.peer.ifaceId && b.peer.deviceId === a.deviceId && b.peer.ifaceId === a.ifaceId)) throw new UserError('Eine direkte Verbindung zwischen zwei Geräten ist widersprüchlich.')
    data = editIface(data, a.ifaceId, { link: 'lan', ssid: '', peer: { deviceId: a.peer.deviceId, ifaceId: a.peer.ifaceId } })
  }
  const switches = rows('switches').map((s) => {
    if (!Array.isArray(s.ports) || s.ports.some((p) => !p || typeof p !== 'object')) throw new UserError(`Die Ports von «${str(s.name)}» sind beschädigt.`)
    const id = idOf(s)
    data = saveSwitch(data, { ...s, count: s.ports.length }, id)
    return { id, ports: s.ports }
  })
  for (const s of switches) s.ports.forEach((p, i) => { if (!isPlain(p)) data = savePort(data, s.id, i + 1, p) })
  // Ein Uplink muss auf beiden Seiten gleich eingetragen sein
  for (const s of switches) s.ports.forEach((p, i) => {
    const now = data.switches.find((x) => x.id === s.id).ports[i]
    const same = (a, b) => (a?.switchId ?? '') === (b?.switchId ?? '') && Number(a?.port ?? 0) === Number(b?.port ?? 0)
    if (!same(now.uplink, p.uplink)) throw new UserError(`Die Verbindung an Port ${i + 1} von «${data.switches.find((x) => x.id === s.id).name}» ist widersprüchlich.`)
  })
  for (const i of rows('ips')) {
    let { deviceId } = i
    if (!deviceId && i.device) {
      deviceId = data.devices.find((d) => lower(d.hostname) === lower(i.device))?.id
      if (!deviceId) throw new UserError(`${str(i.address)} verweist auf das unbekannte Gerät «${str(i.device)}».`)
    }
    data = saveIp(data, { ...i, deviceId }, idOf(i), { allowEdge: true })
  }
  return data
}

/** Das VLAN des Ports passt nicht zu dem des Geräts oder Interfaces (nur ein Hinweis). */
export const vlanMismatch = (x, vlanIds) => vlanIds.length > 0 && x.vlans.length > 0 && !x.vlans.some((v) => vlanIds.includes(v.id))

/** Freie Ports eines Switches (aus derive). */
export const freePorts = (s) => s.ports.filter((p) => !p.used && !p.disabled)

/** Verknüpfte und sortierte Sicht für die Oberfläche. */
export function derive(data) {
  const vlans = data.vlans.map((v) => ({ ...v, net: parseCidr(v.cidr), pool: v.dhcpStart ? { start: parseIp(v.dhcpStart), end: parseIp(v.dhcpEnd) } : null, ips: [], leases: [] })).sort((a, b) => a.vid - b.vid)
  const devices = data.devices.map((d) => ({ ...d, ips: [], vlans: [], interfaces: d.interfaces.map((i, k) => ({ ...i, title: ifaceTitle(i, k), ips: [], vlans: [], vlan: null, at: null, peerTo: null })) }))
  const ifaceById = new Map(devices.flatMap((d) => d.interfaces.map((i) => [i.id, i])))
  const deviceById = new Map(devices.map((d) => [d.id, d]))
  const ips = data.ips.map((i) => ({ ...i, n: parseIp(i.address) })).sort((a, b) => a.n - b.n)
  for (const i of ips) {
    i.vlan = vlans.find((v) => i.n >= v.net.start && i.n <= v.net.end) ?? null
    i.device = deviceById.get(i.deviceId) ?? null
    i.vlan?.ips.push(i)
    i.device?.ips.push(i)
    i.iface = ifaceById.get(i.ifaceId) ?? null
    i.iface?.ips.push(i)
    if (i.vlan) for (const x of [i.device, i.iface]) if (x && !x.vlans.includes(i.vlan)) x.vlans.push(i.vlan)
  }
  for (const d of devices) {
    d.name = deviceName(d, d.ips)
    d.typeName = data.types.find((t) => t.id === d.type)?.name ?? ''
    d.mac = d.interfaces.find((i) => i.mac)?.mac ?? ''
    d.dhcp = d.interfaces.some((i) => i.dhcp)
    d.links = [...new Set(d.interfaces.map((i) => i.link).filter(Boolean))]
    for (const i of d.interfaces) {
      if (i.peer) i.peerTo = { device: deviceById.get(i.peer.deviceId), iface: ifaceById.get(i.peer.ifaceId) }
      i.vlan = vlans.find((v) => v.id === i.vlanId) ?? null
      i.vlan?.leases.push({ device: d, iface: i })
      if (i.vlan) for (const x of [d, i]) if (!x.vlans.includes(i.vlan)) x.vlans.push(i.vlan)
    }
  }
  // Aktuelle Adressen von DHCP-Geräten; ist die Adresse zusätzlich als IP erfasst, zählt nur jener Eintrag
  const known = new Set(ips.map((i) => i.address))
  const current = devices.flatMap((d) => d.interfaces.filter((i) => i.dhcp && i.lastIp && !known.has(i.lastIp)).map((i) => {
    const n = parseIp(i.lastIp)
    return { id: `lease:${i.id}`, lease: true, address: i.lastIp, n, status: 'dhcp', note: '', device: d, iface: i, vlan: i.vlan ?? vlans.find((v) => n >= v.net.start && n <= v.net.end) ?? null }
  }))
  const addresses = [...ips, ...current].sort((a, b) => a.n - b.n)
  for (const v of vlans) {
    v.fixedCount = v.ips.filter((i) => i.status !== 'dhcp').length
    v.dhcpCount = v.ips.length - v.fixedCount + v.leases.filter((x) => !known.has(x.iface.lastIp)).length
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })
  const vlanById = new Map(vlans.map((v) => [v.id, v]))
  const switches = data.switches.map((s) => ({
    ...s, device: deviceById.get(s.deviceId) ?? null,
    ports: s.ports.map((p, i) => ({ ...p, n: i + 1, vlan: vlanById.get(p.vlanId) ?? null, taggedVlans: vlans.filter((v) => (p.tagAll ? v.id !== p.vlanId : p.tagged.includes(v.id))), device: deviceById.get(p.deviceId) ?? null, iface: ifaceById.get(p.ifaceId) ?? null, used: isUsed(p) })),
  })).sort(byName)
  for (const d of devices) Object.assign(d, { switchPorts: [], asSwitch: null })
  for (const s of switches) {
    if (s.device) s.device.asSwitch = s
    s.used = s.ports.filter((p) => p.used).length
    for (const p of s.ports) {
      p.device?.switchPorts.push({ switch: s, n: p.n })
      if (p.iface) p.iface.at = { switch: s, n: p.n }
      if (p.uplink) p.uplink = { ...p.uplink, switch: switches.find((x) => x.id === p.uplink.switchId) }
    }
  }
  for (const d of devices) {
    for (const i of d.interfaces) {
      i.connection = i.at ? `${i.at.switch.name}, Port ${i.at.n}` : i.peerTo ? [i.peerTo.device.name, i.peerTo.iface.name].filter(Boolean).join(' ') : i.link ? LINKS[i.link] : ''
    }
    d.connection = d.asSwitch ? `Switch, ${d.asSwitch.ports.length} Ports` : d.interfaces.map((i) => i.connection).filter(Boolean).join(' + ')
  }
  devices.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))
  return { types: data.types, switches, vlans, devices, ips, addresses, serviceCount: devices.reduce((n, d) => n + d.services.length, 0) }
}

export const findVlan = (view, address) => {
  const n = parseIp(address)
  return n === null ? null : view.vlans.find((v) => n >= v.net.start && n <= v.net.end) ?? null
}

export const inPool = (vlan, n) => Boolean(vlan.pool) && n >= vlan.pool.start && n <= vlan.pool.end

/** Nächste freie Adresse eines VLANs (aus derive), Gateway, Netzadressen und DHCP-Bereich ausgenommen. */
export function nextFree(vlan, taken = []) {
  const used = new Set([...vlan.ips.map((i) => i.n), ...vlan.leases.map((x) => parseIp(x.iface.lastIp)), ...taken.map(parseIp), parseIp(vlan.gateway)])
  for (let n = vlan.net.start; n <= vlan.net.end; n++) if (!used.has(n) && !isEdge(vlan.net, n) && !inPool(vlan, n)) return ipText(n)
  return null
}

export const deviceText = (d) => [d.hostname, d.label, d.note, d.typeName, ...d.ips.map((i) => i.address), d.connection, ...d.interfaces.flatMap((i) => [i.name, i.mac, i.lastIp, i.dhcp && 'DHCP', i.ssid]), ...d.services.flatMap((s) => [s.name, s.port, s.url])].join(' ').toLowerCase()
