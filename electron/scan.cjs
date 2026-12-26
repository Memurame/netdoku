// nmap-Scan ohne Root-Rechte: offene TCP-Ports, Dienste und DNS-Name. Die MAC kommt aus der ARP-Tabelle.
const { execFile } = require('node:child_process')
const dns = require('node:dns').promises
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')

const decode = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(lt|gt|amp|quot|apos));/gi, (_m, dec, hex, name) =>
  name ? { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[name.toLowerCase()] : String.fromCodePoint(Math.min(dec ? Number(dec) : parseInt(hex, 16), 0x10ffff)))
const attrs = (tag = '') => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]))
const tag = (xml, name) => attrs(xml.match(new RegExp(`<${name}\\s[^>]*>`))?.[0])

/** Liest die XML-Ausgabe von nmap (-oX). Nur offene Ports. */
function parseNmap(xml) {
  return [...xml.matchAll(/<host[\s>][\s\S]*?<\/host>/g)].map(([host]) => {
    const addresses = [...host.matchAll(/<address\s[^>]*>/g)].map((m) => attrs(m[0]))
    return {
      address: addresses.find((a) => a.addrtype === 'ipv4')?.addr,
      mac: addresses.find((a) => a.addrtype === 'mac')?.addr ?? '',
      up: tag(host, 'status').state === 'up',
      timedOut: tag(host, 'host').timedout === 'true',
      hostname: tag(host, 'hostname').name ?? '',
      ports: [...host.matchAll(/<port\s[\s\S]*?<\/port>/g)].map(([p]) => {
        const s = tag(p, 'service')
        return {
          port: Number(tag(p, 'port').portid), proto: tag(p, 'port').protocol, state: tag(p, 'state').state,
          service: s.name ?? '', ssl: s.tunnel === 'ssl', info: [s.product, s.version].filter(Boolean).join(' '),
        }
      }).filter((p) => p.state === 'open'),
    }
  }).filter((h) => h.address)
}

function parseArp(text) {
  const rows = text.trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/))
  return new Map(rows.filter((c) => c[3] && c[2] !== '0x0' && c[3] !== '00:00:00:00:00:00').map((c) => [c[0], c[3]]))
}

function macTable() {
  let table = new Map()
  try { table = parseArp(fs.readFileSync('/proc/net/arp', 'utf8')) } catch { /* ohne ARP-Tabelle geht es auch */ }
  for (const i of Object.values(os.networkInterfaces()).flat()) if (i.family === 'IPv4' && !i.internal) table.set(i.address, i.mac)
  return table
}

const PROBE = '-PS22,80,443,445,3389,8080'
let running = null
const cancelScan = () => running?.kill()

function nmap(args, timeout) {
  if (running) throw new Error('Es läuft bereits ein Scan.')
  return new Promise((resolve, reject) => {
    const child = execFile('nmap', ['-n', ...args, '-oX', '-'], { timeout, maxBuffer: 50e6 }, (e, stdout, stderr) => {
      running = null
      if (e?.code === 'ENOENT') return reject(new Error('nmap ist nicht installiert. Im Terminal: sudo pacman -S nmap'))
      if (child.killed) return reject(new Error('Der Scan wurde abgebrochen oder hat zu lange gedauert.'))
      if (e) return reject(new Error(`nmap ist fehlgeschlagen: ${stderr.trim().split('\n').pop() || e.message}`))
      resolve(parseNmap(stdout))
    })
    running = child
  })
}

// Namen löst das System auf, nicht nmap: dessen Auflösung stürzt ab, wenn kein DNS-Server erreichbar ist.
async function addNames(hosts) {
  const limit = new Promise((r) => { setTimeout(r, 8000).unref?.() })
  await Promise.all(hosts.filter((h) => h.up).map((h) => Promise.race([limit, dns.lookupService(h.address, 0).then(
    ({ hostname }) => { if (!net.isIP(hostname)) h.hostname = hostname }, () => {})])))
  return hosts.map((h) => ({ ...h }))
}

/** force: auch scannen, wenn das Gerät nicht auf die Erkennung antwortet (dauert länger). */
async function runScan(addresses, force = false, names = true) {
  if (!Array.isArray(addresses) || !addresses.length || addresses.length > 32 || !addresses.every((a) => net.isIPv4(a))) throw new Error('Keine gültige IP-Adresse zum Scannen.')
  const hosts = await nmap(['-sT', '-sV', '--version-light', '-T4', '--host-timeout', '120s', force ? '-Pn' : PROBE, ...addresses], 300000)
  const found = new Map(hosts.map((h) => [h.address, h]))
  const macs = macTable()
  const result = addresses.map((address) => {
    const h = found.get(address) ?? { address, up: false, timedOut: false, hostname: '', mac: '', ports: [] }
    return { ...h, mac: h.mac || (h.up ? macs.get(address) : '') || '' }
  })
  return names ? addNames(result) : result
}

/** Sucht erreichbare Geräte in einem Subnetz, noch ohne Dienste. */
async function discover(cidr) {
  const [base, prefix] = String(cidr).split('/')
  if (!net.isIPv4(base) || !/^\d{1,2}$/.test(prefix) || Number(prefix) > 32) throw new Error('Kein gültiges Subnetz zum Scannen.')
  if (Number(prefix) < 20) throw new Error('Das Subnetz ist zu gross für einen Scan. Möglich sind höchstens 4096 Adressen (/20).')
  const hosts = (await nmap(['-sn', '-T4', PROBE, `${base}/${prefix}`], 600000)).filter((h) => h.up)
  // Geräte mit Firewall antworten oft nur auf ARP. Sie stehen nach der Suche trotzdem in der ARP-Tabelle.
  const range = new net.BlockList()
  range.addSubnet(base, Number(prefix))
  const macs = macTable()
  const seen = new Set(hosts.map((h) => h.address))
  for (const address of macs.keys()) if (!seen.has(address) && range.check(address)) hosts.push({ address, up: true, timedOut: false, hostname: '', mac: '', ports: [] })
  const order = (h) => h.address.split('.').reduce((n, x) => n * 256 + Number(x), 0)
  return addNames(hosts.map((h) => ({ ...h, mac: h.mac || macs.get(h.address) || '' })).sort((a, b) => order(a) - order(b)))
}

module.exports = { parseNmap, parseArp, runScan, discover, cancelScan }
