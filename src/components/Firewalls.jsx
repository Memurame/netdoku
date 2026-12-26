import { ROUTER_TYPE } from '../lib/model.js'
import { Button, Card, Dot, Empty, LinkButton } from './ui.jsx'

/** Ein Anschluss der Firewall: Name, Gegenseite und Adressen. */
function Interface({ i, onClick }) {
  return (
    <button type="button" data-fw={i.title} onClick={onClick} className={`flex min-w-0 flex-col gap-1.5 rounded-xl border p-3.5 text-left text-[13px] transition hover:!border-ink ${i.connection ? 'border-line bg-surface-2' : 'border-dashed border-line'}`}>
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-[14px] font-semibold">{i.title}</span>
        <span className="flex shrink-0 gap-1">{i.vlans.map((v) => <Dot key={v.id} color={v.color} />)}</span>
      </span>
      <span className={i.connection ? 'text-ink' : 'text-ink-3'}>{i.connection ? `→ ${i.connection}` : 'Nicht verbunden'}</span>
      <span className="font-mono text-[12.5px]">
        {i.ips.map((x) => <span key={x.id} className="block">{x.address}</span>)}
        {i.dhcp && <span className="block">{i.lastIp} <span className="font-sans text-ink-3">DHCP</span></span>}
      </span>
      {i.mac && <span className="font-mono text-[12px] text-ink-3">{i.mac}</span>}
    </button>
  )
}

/** Firewalls und Router mit ihren Anschlüssen. */
export default function Firewalls({ app }) {
  const { devices, types } = app.view
  const list = devices.filter((d) => d.type === ROUTER_TYPE)
  const type = types.find((t) => t.id === ROUTER_TYPE)
  if (!list.length) {
    return type ? <Card padded={false}><Empty action={<Button variant="primary" onClick={() => app.open('device', { type: ROUTER_TYPE })}>Firewall erfassen</Button>}>Noch keine Firewall erfasst. Lege sie als Gerät vom Typ «{type.name}» an, mit einem Interface pro Anschluss.</Empty></Card> : null
  }
  return (
    <>
      {list.map((d) => {
        const show = () => app.go('devices', d.id)
        return (
          <Card key={d.id} title={<LinkButton className="!font-semibold" onClick={show}>{d.name}</LinkButton>} subtitle={[type.name, d.label !== d.name && d.label, d.interfaces.length === 1 ? '1 Interface' : `${d.interfaces.length} Interfaces`].filter(Boolean).join(', ')} actions={<Button onClick={() => app.open('device', { item: d })}>Bearbeiten</Button>}>
            <div data-firewall={d.name} className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] items-stretch gap-3">{d.interfaces.map((i) => <Interface key={i.id} i={i} onClick={show} />)}</div>
          </Card>
        )
      })}
    </>
  )
}
