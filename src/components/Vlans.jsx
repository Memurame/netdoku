import { useState } from 'react'
import { STATUS, inPool, nextFree } from '../lib/model.js'
import { ipText, isEdge, parseIp, usable } from '../lib/net.js'
import { Button, Card, Dot, Empty, Icon, IconButton, LinkButton, Table, Td, inkOn, seen } from './ui.jsx'
import { IpTable } from './Ips.jsx'

/** Zeigt, wo im Subnetz die belegten Adressen liegen. */
function Strip({ vlan }) {
  const slots = Math.min(64, vlan.net.size)
  const taken = [...vlan.ips.map((i) => i.n), ...vlan.leases.filter((x) => x.iface.lastIp).map((x) => parseIp(x.iface.lastIp))]
  const on = new Set(taken.map((n) => Math.floor(((n - vlan.net.start) / vlan.net.size) * slots)))
  return (
    <svg className="h-5 w-full rounded bg-surface-2" viewBox={`0 0 ${slots} 1`} preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
      {[...on].map((x) => <rect key={x} x={x} width="1" height="1" fill={vlan.color} />)}
    </svg>
  )
}

const counts = (v) => `${v.fixedCount} fest, ${v.dhcpCount} DHCP`

export function VlanRows({ app }) {
  if (!app.view.vlans.length) {
    return <Empty action={<Button variant="primary" onClick={() => app.open('vlan')}>Erstes VLAN erfassen</Button>}>Beginne mit einem VLAN und seinem Subnetz. IP-Adressen werden danach automatisch zugeordnet.</Empty>
  }
  return (
    <div className="divide-y divide-line">
      {app.view.vlans.map((v) => (
        <div key={v.id} className="flex items-center pr-5 transition last:rounded-b-2xl hover:bg-surface-2">
          <button type="button" data-vlan={v.vid} onClick={() => app.go('vlans', v.id)} className="grid min-w-0 flex-1 grid-cols-[minmax(130px,1fr)_150px_minmax(100px,2fr)_120px] items-center gap-5 px-5 py-3 text-left text-[14px]">
          <span className="min-w-0"><span className="flex items-center gap-2 font-medium"><Dot color={v.color} /><span className="truncate">{v.name}</span></span><span className="text-[12px] text-ink-3">VLAN {v.vid}{v.dhcp && ', DHCP'}</span></span>
          <span className="font-mono text-[13px]">{v.cidr}</span>
          <Strip vlan={v} />
          <span data-count={v.vid} className="num text-right text-[13px]"><span className="font-medium whitespace-nowrap">{counts(v)}</span><span className="block text-[12px] text-ink-3">von {usable(v.net)}</span></span>
        </button>
        <Button data-network={v.vid} title={`${v.cidr} nach Geräten durchsuchen`} onClick={() => app.open('network', { vlan: v })}>Scannen</Button>
        </div>
      ))}
    </div>
  )
}

const cellStyle = (status, color) => ({
  aktiv: { background: color, color: inkOn(color) },
  reserviert: { background: 'transparent', borderColor: color },
  dhcp: { background: `repeating-linear-gradient(135deg, color-mix(in srgb, ${color} 40%, var(--surface)) 0 4px, var(--surface) 4px 8px)` },
}[status])
const poolStyle = (color) => ({ background: `color-mix(in srgb, ${color} 14%, var(--surface))` })
const CELL = 'rounded-md border border-transparent font-mono text-[12.5px]'

const Legend = ({ children, style, className = '' }) => <span className="flex items-center gap-1.5"><i style={style} className={`${CELL} size-4 ${className}`} />{children}</span>

function Grid({ app, vlan }) {
  const [page, setPage] = useState(0)
  const { net } = vlan
  const pages = Math.ceil(net.size / 256)
  const p = Math.min(page, pages - 1)
  const from = net.start + p * 256
  const to = Math.min(net.end, from + 255)
  const gateway = parseIp(vlan.gateway)
  const byAddress = new Map(vlan.ips.map((i) => [i.n, i]))
  const leases = new Map(vlan.leases.filter((x) => x.iface.lastIp).map((x) => [parseIp(x.iface.lastIp), x.device]))
  const cells = []
  for (let n = from; n <= to; n++) {
    const ip = byAddress.get(n)
    const lease = !ip && leases.get(n)
    const status = ip?.status ?? (lease ? 'dhcp' : null)
    const edge = isEdge(net, n) && !ip
    const pool = !status && inPool(vlan, n)
    const address = ipText(n)
    const state = lease ? 'zuletzt per DHCP' : ip ? STATUS[ip.status] : edge ? (n === net.start ? 'Netzadresse' : 'Broadcast') : pool ? 'DHCP-Bereich' : 'nicht erfasst'
    const info = [address, n === gateway && 'Gateway', ip?.device?.name ?? lease?.name, state, ip?.note].filter(Boolean).join(', ')
    cells.push(edge
      ? <span key={n} title={info} className={`${CELL} grid place-items-center border-dashed !border-line text-ink-3`}>{n % 256}</span>
      : (
        <button type="button" key={n} title={info} aria-label={info} data-address={address} data-status={status ?? 'frei'} data-pool={pool || undefined} style={status ? cellStyle(status, vlan.color) : pool ? poolStyle(vlan.color) : undefined}
          onClick={() => (lease ? app.go('devices', lease.id) : ip ? app.go('ips', ip.id) : app.open('ip', { address }))}
          className={`${CELL} py-1.5 transition hover:!border-ink ${status ? '' : pool ? 'text-ink-2' : 'bg-surface-2 text-ink-3'} ${n === gateway ? 'ring-2 ring-ink ring-inset' : ''}`}>
          {n % 256}
        </button>
      ))
  }
  return (
    <Card title={counts(vlan)} subtitle={`${usable(net)} nutzbare Adressen`} actions={pages > 1 && (
      <>
        <IconButton title="Vorheriger Block" disabled={p === 0} onClick={() => setPage(p - 1)}>{Icon.left}</IconButton>
        <span className="font-mono text-[13px]">{ipText(from)} – {ipText(to)}</span>
        <IconButton title="Nächster Block" disabled={p === pages - 1} onClick={() => setPage(p + 1)}>{Icon.right}</IconButton>
      </>
    )}>
      <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1">{cells}</div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-ink-3">
        <Legend style={cellStyle('aktiv', vlan.color)}>Aktiv</Legend>
        <Legend style={cellStyle('reserviert', vlan.color)}>Reserviert</Legend>
        <Legend style={cellStyle('dhcp', vlan.color)}>DHCP</Legend>
        {vlan.pool && <Legend style={poolStyle(vlan.color)}>DHCP-Bereich, frei</Legend>}
        <Legend className="bg-surface-2">Frei, anklicken zum Erfassen</Legend>
        <Legend className="ring-2 ring-ink ring-inset">Gateway</Legend>
      </div>
    </Card>
  )
}

export function VlanDetail({ app, vlan }) {
  const free = nextFree(vlan)
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-[14px] whitespace-nowrap text-ink-2">
        <span>VLAN {vlan.vid}</span><span className="font-mono text-[13px]">{vlan.cidr}</span>
        {vlan.gateway && <span>Gateway <span className="font-mono text-[13px]">{vlan.gateway}</span></span>}
        <span data-testid="dhcp">{vlan.dhcp ? <>DHCP {vlan.pool ? <span className="font-mono text-[13px]">{vlan.dhcpStart} – {vlan.dhcpEnd}</span> : 'aktiv'}</> : 'Kein DHCP'}</span>
        <span className="ml-auto flex gap-2">
          <Button onClick={() => app.open('vlan', { item: vlan })}>Bearbeiten</Button>
          <Button onClick={() => app.open('network', { vlan })}>Netzwerk scannen</Button>
          <Button variant="primary" disabled={!free} onClick={() => app.open('ip', { address: free })}>{free ? 'Nächste freie IP' : 'Keine Adresse frei'}</Button>
        </span>
      </div>
      {vlan.note && <p className="text-[14px] whitespace-pre-wrap">{vlan.note}</p>}
      <Grid key={vlan.id} app={app} vlan={vlan} />
      {vlan.leases.length > 0 && (
        <Card title="Geräte mit DHCP" padded={false}>
          <Table head={['Gerät', 'Aktuelle IP', 'Zuletzt gesehen', 'MAC']}>
            {vlan.leases.map(({ device: d, iface: i }) => (
              <tr key={i.id}>
                <Td><LinkButton onClick={() => app.go('devices', d.id)}>{d.name}</LinkButton>{d.interfaces.length > 1 && <span className="text-ink-3"> {i.title}</span>}</Td>
                <Td className="font-mono text-[13px]">{i.lastIp || '–'}</Td>
                <Td>{i.lastIp ? seen(i) : <span className="text-ink-3">noch nie</span>}</Td>
                <Td className="font-mono text-[13px]">{i.mac}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      <Card title="IP-Adressen" padded={false}>{vlan.ips.length ? <IpTable app={app} rows={vlan.ips} withVlan={false} /> : <Empty>In diesem Subnetz ist noch keine Adresse erfasst.</Empty>}</Card>
    </div>
  )
}
