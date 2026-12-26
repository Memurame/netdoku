// Macht aus einem Scan-Ergebnis Vorschläge für ein Gerät (Gerät aus derive).
import { FALLBACK_TYPE, derive, saveDevice } from './model.js'
import { normMac } from './net.js'

const NAMES = {
  ssh: 'SSH', http: 'HTTP', https: 'HTTPS', 'http-proxy': 'HTTP', 'http-alt': 'HTTP', 'https-alt': 'HTTPS', domain: 'DNS', 'microsoft-ds': 'SMB', 'netbios-ssn': 'NetBIOS',
  'ms-wbt-server': 'RDP', rpcbind: 'RPC', nfs: 'NFS', ftp: 'FTP', smtp: 'SMTP', imap: 'IMAP', imaps: 'IMAPS', mysql: 'MySQL', postgresql: 'PostgreSQL',
  ipp: 'IPP (Drucker)', jetdirect: 'JetDirect (Drucker)', vnc: 'VNC', telnet: 'Telnet', mqtt: 'MQTT', rtsp: 'RTSP',
}

function service(p, address) {
  const web = /^https?(-|$)/.test(p.service)
  const secure = web && (p.ssl || p.service.startsWith('https'))
  const name = secure ? 'HTTPS' : NAMES[p.service] ?? (p.service && !['unknown', 'tcpwrapped'].includes(p.service) ? p.service : `Port ${p.port}`)
  const suffix = p.port === (secure ? 443 : 80) ? '' : `:${p.port}`
  return { name, port: p.port, proto: p.proto, url: web ? `${secure ? 'https' : 'http'}://${address}${suffix}` : '', note: p.info }
}

/** Liefert nur, was beim Gerät noch fehlt oder anders ist. `on`: vorausgewählt; Vorhandenes wird nie ungefragt ersetzt. */
export function suggest(device, hosts) {
  const up = hosts.filter((h) => h.up)
  const list = []
  const hostname = up.find((h) => h.hostname)?.hostname
  if (hostname && hostname.toLowerCase() !== device.hostname.toLowerCase()) list.push({ key: 'hostname', kind: 'hostname', value: hostname, old: device.hostname, on: !device.hostname })
  // Jede gefundene MAC gehört zu dem Interface, das diese IP hat
  for (const h of up) {
    const mac = normMac(h.mac)
    const iface = device.interfaces.find((i) => i.lastIp === h.address || i.ips.some((x) => x.address === h.address))
    const key = `mac:${iface?.id}`
    if (!mac || !iface || device.interfaces.some((i) => i.mac === mac) || list.some((x) => x.key === key)) continue
    list.push({ key, kind: 'mac', iface: iface.id, title: device.interfaces.length > 1 ? iface.title : '', value: mac, old: iface.mac, on: !iface.mac })
  }
  const known = new Set(device.services.flatMap((s) => (s.proto === 'tcp+udp' ? ['tcp', 'udp'] : [s.proto]).map((p) => `${s.port}/${p}`)))
  for (const h of up) {
    for (const p of h.ports) {
      const key = `${p.port}/${p.proto}`
      if (known.has(key)) continue
      known.add(key)
      list.push({ key, kind: 'service', value: service(p, device.interfaces.some((i) => i.dhcp && i.lastIp === h.address) ? device.hostname || h.hostname || h.address : h.address), on: true })
    }
  }
  return list
}

/** Eingabe für saveDevice mit den ausgewählten Vorschlägen. */
export function applySuggestions(device, chosen) {
  return {
    ...device,
    hostname: chosen.find((c) => c.kind === 'hostname')?.value ?? device.hostname,
    interfaces: device.interfaces.map((i) => ({ ...i, mac: chosen.find((c) => c.kind === 'mac' && c.iface === i.id)?.value ?? i.mac })),
    services: [...device.services, ...chosen.filter((c) => c.kind === 'service').map((c) => c.value)],
  }
}

/** Ordnet gefundene Hosts dem Bestand zu: `known` ist das Gerät, das die IP schon hat, `owner` eines mit gleicher MAC. */
export function classify(view, hosts) {
  return hosts.map((h) => {
    const mac = normMac(h.mac)
    const owner = (mac && view.devices.find((d) => d.interfaces.some((i) => i.mac === mac))) || null
    const ownerIface = owner?.interfaces.find((i) => i.mac === mac) ?? null
    const lease = view.devices.find((d) => d.interfaces.some((i) => i.dhcp && i.lastIp === h.address && (!mac || !i.mac)))
    return {
      ...h,
      known: view.ips.find((i) => i.address === h.address)?.device ?? (ownerIface?.dhcp ? owner : lease) ?? null,
      owner, ownerIface,
      services: h.ports.map((p) => service(p, h.address)),
    }
  })
}

const firstLabel = (name) => name.toLowerCase().split('.')[0]

/** Trägt bei den DHCP-Interfaces eines VLANs die aktuelle IP ein: Zuordnung über die MAC, ohne MAC über den Hostnamen. */
export function applyLeases(data, vlanId, hosts, now) {
  let next = data
  const patch = (d, id, values) => { next = saveDevice(next, { ...d, interfaces: d.interfaces.map((i) => (i.id === id ? { ...i, ...values } : i)) }, d.id) }
  for (const { id } of data.devices) {
    const fixed = new Set(data.ips.filter((i) => i.deviceId === id).map((i) => i.address))
    const rest = hosts.filter((h) => !fixed.has(h.address))
    const leases = data.devices.find((d) => d.id === id).interfaces.filter((i) => i.dhcp && i.vlanId === vlanId)
    for (const i of leases) {
      const d = next.devices.find((x) => x.id === id)
      // Der Hostname sagt nichts darüber, welches von mehreren Interfaces gemeint ist
      const byName = (h) => leases.length === 1 && !(i.mac && h.mac) && d.hostname && h.hostname && firstLabel(h.hostname) === firstLabel(d.hostname)
      const hit = rest.find((h) => i.mac && normMac(h.mac) === i.mac) ?? rest.find(byName)
      if (hit) patch(d, i.id, { lastIp: hit.address, lastSeen: now })
    }
  }
  // Eine Adresse, die jetzt ein anderes Interface hat, beim früheren entfernen
  const current = new Set(next.devices.flatMap((d) => d.interfaces).filter((i) => i.lastSeen === now).map((i) => i.lastIp))
  for (const { id } of next.devices) for (const i of next.devices.find((d) => d.id === id).interfaces) {
    if (i.dhcp && i.lastSeen !== now && current.has(i.lastIp)) patch(next.devices.find((d) => d.id === id), i.id, { lastIp: '', lastSeen: '' })
  }
  return next
}

/** Legt die ausgewählten Hosts samt Diensten an, mit `dhcp` ohne feste IP. Bei bekannter MAC wird die IP beim passenden Interface ergänzt. */
export function addFound(data, hosts, gateway = '', dhcp = null) {
  const before = derive(data)
  let next = data
  for (const h of classify(before, hosts)) {
    if (h.known) continue
    if (h.owner) {
      const device = derive(next).devices.find((d) => d.id === h.owner.id)
      const extra = suggest(device, [{ ...h, up: true }]).filter((s) => s.kind === 'service')
      const merged = applySuggestions(device, extra)
      next = saveDevice(next, { ...merged, interfaces: merged.interfaces.map((i) => (i.id === h.ownerIface.id ? { ...i, addresses: [...i.ips.map((x) => x.address), h.address] } : i)) }, device.id)
      continue
    }
    // Hostname und MAC sind eindeutig: kommt etwas doppelt vor, bleibt das Feld leer bzw. wird zur Bezeichnung.
    const mac = normMac(h.mac) ?? ''
    const taken = next.devices.some((d) => d.hostname.toLowerCase() === h.hostname.toLowerCase())
    const type = h.address === gateway ? 'router' : h.ports.some((p) => p.port === 9100) ? 'drucker' : FALLBACK_TYPE
    next = saveDevice(next, {
      hostname: taken ? '' : h.hostname, label: taken ? h.hostname : '',
      mac: next.devices.some((d) => d.interfaces.some((i) => i.mac === mac)) ? '' : mac,
      type: next.types.some((t) => t.id === type) ? type : FALLBACK_TYPE,
      ...(dhcp ? { dhcp: true, vlanId: dhcp.vlanId, lastIp: h.address, lastSeen: dhcp.now, addresses: [], services: h.ports.map((p) => service(p, h.hostname || h.address)) }
        : { services: h.services, addresses: [h.address] }),
    })
  }
  return next
}
