import { useEffect, useMemo, useRef, useState } from 'react'
import { NODE, topology } from '../lib/topology.js'
import { Button, Card, Dot, Empty, field } from './ui.jsx'

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

function path({ from, to, extra }) {
  const x1 = from.x + NODE.w
  const y1 = from.y + NODE.h / 2
  const y2 = to.y + NODE.h / 2
  if (!extra) return `M${x1} ${y1}H${x1 + 22}V${y2}H${to.x}`
  // Zusätzliche Verbindung (Redundanz, Schleife): Bogen, damit sie sich vom Baum abhebt
  if (to.x > from.x) return `M${x1} ${y1}C${x1 + 70} ${y1} ${to.x - 70} ${y2} ${to.x} ${y2}`
  return `M${x1} ${y1}C${x1 + 60} ${y1} ${x1 + 60} ${y2} ${x1} ${y2}`
}

export default function Topology({ app }) {
  const map = useMemo(() => topology(app.view), [app.view])
  const [vlan, setVlan] = useState('')
  const [zoom, setZoom] = useState(1)
  const frame = useRef(null)
  const drag = useRef(null)
  const fit = () => setZoom(Math.min(1, Math.max(0.3, (frame.current?.clientWidth ?? map.width) / map.width)))
  useEffect(() => { if (map.width) fit() }, [map.width])

  const open = (n) => (n.kind === 'switch' ? app.go('switches', n.item.id) : n.device && app.go('devices', n.device.id))
  const dim = (n) => Boolean(vlan) && n.kind === 'device' && !n.vlans.some((v) => v.id === vlan)
  const fixed = (n) => !n.item && !n.device // Internet und WLAN
  const step = (d) => setZoom((z) => Math.min(2, Math.max(0.3, Math.round((z + d) * 10) / 10)))
  const start = (e) => { if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, left: frame.current.scrollLeft, top: frame.current.scrollTop } }
  const move = (e) => {
    if (!drag.current || !e.buttons) return
    frame.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x)
    frame.current.scrollTop = drag.current.top - (e.clientY - drag.current.y)
  }
  const used = app.view.vlans.filter((v) => map.nodes.some((n) => n.vlans.includes(v)))

  return (
    <div className="flex flex-col gap-4">
      {map.nodes.length > 0 ? (
        <>
          <div className="flex items-center gap-2">
            <select name="vlan" aria-label="VLAN hervorheben" className={`${field} !w-auto`} value={vlan} onChange={(e) => setVlan(e.target.value)}>
              <option value="">Alle VLANs</option>
              {app.view.vlans.map((v) => <option key={v.id} value={v.id}>{v.vid} {v.name}</option>)}
            </select>
            <span className="flex-1" />
            <Button aria-label="Verkleinern" onClick={() => step(-0.1)}>−</Button>
            <span className="num w-12 text-center text-[13px] text-ink-2">{Math.round(zoom * 100)} %</span>
            <Button aria-label="Vergrössern" onClick={() => step(0.1)}>+</Button>
            <Button onClick={fit}>Einpassen</Button>
          </div>
          <Card padded={false}>
            <div ref={frame} className="max-h-[calc(100vh-240px)] cursor-grab overflow-auto select-none active:cursor-grabbing" onPointerDown={start} onPointerMove={move} onPointerUp={() => { drag.current = null }}>
              <svg data-testid="topology" width={map.width * zoom} height={map.height * zoom} viewBox={`0 0 ${map.width} ${map.height}`} className="block">
                {map.links.map((l) => (
                  <g key={`${l.from.id}-${l.to.id}`} data-link={`${l.from.name}>${l.to.name}`} opacity={dim(l.to) ? 0.25 : 1}>
                    <path d={path(l)} fill="none" strokeWidth="1.5" strokeDasharray={l.wlan ? '5 4' : undefined} className={l.extra ? 'stroke-accent' : 'stroke-ink-3'} />
                    {!l.extra && <text x={l.to.x - 6} y={l.to.y + NODE.h / 2 - 5} textAnchor="end" className="fill-ink-2 text-[11px]">{cut(l.label, 21)}</text>}
                    <title>{[l.label, l.port && 'Anklicken zum Bearbeiten oder Trennen'].filter(Boolean).join('\n')}</title>
                    {l.port && <path data-cable d={path(l)} fill="none" stroke="transparent" strokeWidth="14" pointerEvents="stroke" className="cursor-pointer" onClick={() => app.open('port', l.port)} />}
                  </g>
                ))}
                {map.nodes.map((n) => (
                  <g key={n.id} data-node={n.name} role={fixed(n) ? undefined : 'button'} tabIndex={fixed(n) ? undefined : 0} transform={`translate(${n.x} ${n.y})`} opacity={dim(n) ? 0.25 : 1}
                    className={fixed(n) ? '' : 'group cursor-pointer outline-none'} onClick={() => open(n)} onKeyDown={(e) => { if (e.key === 'Enter') open(n) }}>
                    <title>{[n.name, n.sub, ...n.vlans.map((v) => `VLAN ${v.vid} ${v.name}`)].filter(Boolean).join('\n')}</title>
                    <rect width={NODE.w} height={NODE.h} rx="8" strokeDasharray={n.kind === 'wlan' ? '5 4' : undefined} strokeWidth={n.router ? 2.5 : 1} data-router={n.router || undefined} className={`${n.router ? 'fill-surface stroke-bad' : n.kind === 'switch' ? 'fill-accent-soft stroke-accent' : 'fill-surface-2 stroke-line'} group-hover:stroke-ink group-focus-visible:stroke-ink`} />
                    {n.vlans.slice(0, 3).map((v, i) => <circle key={v.id} cx={NODE.w - 12 - i * 11} cy="14" r="4" fill={v.color} />)}
                    <text x="12" y={n.sub ? 18 : 26} className="fill-ink text-[13px] font-medium">{cut(n.name, 21)}</text>
                    <text x="12" y="33" className="fill-ink-2 text-[11px]">{cut(n.sub, 30)}</text>
                  </g>
                ))}
              </svg>
            </div>
          </Card>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-ink-2">
            <span>Durchgezogen: LAN</span><span>Gestrichelt: WLAN</span>
            {map.nodes.some((n) => n.router) && <span>Rot umrandet: Firewall, Router</span>}
            {map.links.some((l) => l.extra) && <span>Blauer Bogen: zusätzliche Verbindung</span>}
            {used.map((v) => <span key={v.id} className="flex items-center gap-1.5"><Dot color={v.color} />{v.vid} {v.name}</span>)}
          </div>
        </>
      ) : <Card padded={false}><Empty action={<Button variant="primary" onClick={() => app.go('switches')}>Zu den Switches</Button>}>Der Netzplan entsteht aus deinen Verbindungen. Trage beim Gerät ein, womit es verbunden ist: Switch, anderes Gerät, WLAN oder Internet.</Empty></Card>}
      {map.loose.length > 0 && (
        <Card title="Noch nicht im Plan" subtitle="Bei diesen Geräten fehlt die Angabe, womit sie verbunden sind.">
          <div className="flex flex-wrap gap-1.5">{map.loose.map((d) => <Button key={d.id} data-loose={d.name} className="!py-1" onClick={() => app.go('devices', d.id)}>{d.name}</Button>)}</div>
        </Card>
      )}
    </div>
  )
}
