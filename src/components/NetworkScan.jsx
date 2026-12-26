import { useEffect, useRef, useState } from 'react'
import { isEdge, parseIp } from '../lib/net.js'
import { derive } from '../lib/model.js'
import { addFound, applyLeases, classify } from '../lib/scan.js'
import { cancelScan, discover, runScan } from '../lib/storage.js'
import { Button, Modal } from './ui.jsx'

const BATCH = 16

function Host({ h, busy, checked, onChange }) {
  return (
    <label className={`flex items-start gap-3 px-4 py-2.5 text-[14px] ${h.known ? 'opacity-60' : 'hover:bg-surface-2'}`}>
      <input type="checkbox" data-host={h.address} className="mt-1 accent-(--accent)" disabled={Boolean(h.known)} checked={checked} onChange={onChange} />
      <span className="min-w-0 flex-1">
        <span className="font-mono text-[13px] font-medium">{h.address}</span> {h.hostname && <span className="[overflow-wrap:anywhere]">{h.hostname}</span>}
        <span className="block text-[12px] text-ink-3">
          {h.known ? `Bereits erfasst: ${h.known.name}` : h.owner ? <span className="text-warn">Gleiche MAC wie «{h.owner.name}»{h.owner.interfaces.length > 1 && ` ${h.ownerIface.title}`}, die IP wird dort ergänzt</span> : h.services.map((s) => `${s.name} ${s.port}`).join(', ') || (h.checked ? 'Keine Dienste gefunden' : busy ? 'Dienste werden gesucht …' : <span className="text-warn">Dienste nicht geprüft</span>)}
        </span>
      </span>
      {h.mac && <span className="shrink-0 font-mono text-[12px] text-ink-3">{h.mac.toLowerCase()}</span>}
    </label>
  )
}

/** Sucht alle Geräte eines VLANs und legt die ausgewählten samt Diensten an. */
export default function NetworkScan({ app, vlan, onClose }) {
  const [phase, setPhase] = useState('search') // search | services | done
  const [hosts, setHosts] = useState([])
  const [progress, setProgress] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [picked, setPicked] = useState(() => new Set())
  const [error, setError] = useState(null)
  const [asDhcp, setAsDhcp] = useState(false)
  const started = useRef(false)
  const closed = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(async () => {
      try {
        let list = (await discover(vlan.cidr)).filter((h) => !isEdge(vlan.net, parseIp(h.address)))
        if (closed.current) return
        setHosts(list)
        setPhase('services')
        // Bei erfassten DHCP-Geräten gleich die aktuelle IP nachführen
        let view = app.view
        if (vlan.leases.length) await app.commit((d) => { const next = applyLeases(d, vlan.id, list, new Date().toISOString()); view = derive(next); return next })
        // Dienste nur bei Geräten suchen, die noch nicht erfasst sind
        const open = classify(view, list).filter((h) => !h.known).map((h) => h.address)
        for (let i = 0; i < open.length && !closed.current; i += BATCH) {
          setProgress(i / open.length)
          const found = new Map()
          // Fehlt ein Gerät im Ergebnis, einmal wiederholen
          for (let attempt = 0, todo = open.slice(i, i + BATCH); attempt < 2 && todo.length && !closed.current; attempt++) {
            for (const h of await runScan(todo, true, false)) if (h.up) found.set(h.address, h)
            todo = todo.filter((a) => !found.has(a))
          }
          list = list.map((h) => { const f = found.get(h.address); return f ? { ...h, checked: true, ports: f.ports, mac: h.mac || f.mac, timedOut: f.timedOut } : h })
          if (!closed.current) setHosts(list)
        }
      } catch (e) { if (!closed.current) setError(e.message) }
      if (!closed.current) setPhase('done')
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const busy = phase !== 'done'
  useEffect(() => {
    if (!busy) return undefined
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [busy])

  const rows = classify(app.view, hosts)
  const fresh = rows.filter((h) => !h.known)
  const chosen = fresh.filter((h) => picked.has(h.address))
  const slow = hosts.filter((h) => h.timedOut)
  const all = fresh.length > 0 && chosen.length === fresh.length
  const toggle = (a) => setPicked((p) => { const n = new Set(p); if (!n.delete(a)) n.add(a); return n })
  const close = () => { closed.current = true; if (busy) cancelScan(); onClose() }
  const add = async () => {
    setError(null)
    try {
      await app.commit((d) => addFound(d, chosen, vlan.gateway, asDhcp ? { vlanId: vlan.id, now: new Date().toISOString() } : null))
      onClose()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal label="Netzwerk scannen" className="max-w-[640px]" onClose={close}>
      <div className="flex max-h-[calc(100vh-50px)] flex-col gap-4 p-6">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight">{vlan.name} scannen</h2>
          <p className="mt-0.5 text-[13px] text-ink-3">VLAN {vlan.vid}, <span className="font-mono">{vlan.cidr}</span></p>
        </div>
        {busy && (
          <div role="status" className="flex flex-col gap-2 text-[14px] text-ink-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full animate-pulse rounded-full bg-accent transition-all" style={{ width: phase === 'search' ? '10%' : `${10 + progress * 90}%` }} /></div>
            <p>{phase === 'search' ? 'Suche erreichbare Geräte …' : `Gefunden: ${hosts.length}. Suche Dienste auf neuen Geräten …`} <span className="num text-ink-3">{seconds} s</span></p>
          </div>
        )}
        {rows.length > 0 && (
          <>
            <label className="flex items-center gap-3 px-4 text-[13px] text-ink-2">
              <input type="checkbox" name="all" className="accent-(--accent)" disabled={!fresh.length} checked={all} onChange={() => setPicked(new Set(all ? [] : fresh.map((h) => h.address)))} />
              Alle neuen auswählen ({fresh.length} neu, {rows.length - fresh.length} bereits erfasst)
            </label>
            <div className="min-h-[60px] divide-y divide-line overflow-y-auto rounded-xl border border-line">{rows.map((h) => <Host key={h.address} h={h} busy={busy} checked={!h.known && picked.has(h.address)} onChange={() => toggle(h.address)} />)}</div>
          </>
        )}
        {fresh.length > 0 && (
          <label className="flex items-start gap-3 px-4 text-[13px] text-ink-2">
            <input type="checkbox" name="dhcp" className="mt-0.5 accent-(--accent)" checked={asDhcp} onChange={(e) => setAsDhcp(e.target.checked)} />
            <span>Ausgewählte beziehen ihre IP per DHCP<span className="block text-[12px] text-ink-3">Die IP wird dann nicht fest eingetragen. Wiedergefunden werden die Geräte über MAC oder Hostname.</span></span>
          </label>
        )}
        {!busy && !error && !rows.length && <p className="text-[14px] text-ink-2">Keine Geräte gefunden. Ist dieses Netz von deinem PC aus erreichbar?</p>}
        {!busy && slow.length > 0 && <p className="text-[14px] text-warn">Zeitlimit erreicht bei {slow.map((h) => h.address).join(', ')}, dort fehlen eventuell Dienste.</p>}
        {error && <p role="alert" className="text-[14px] text-bad">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={close}>{busy || fresh.length ? 'Abbrechen' : 'Schliessen'}</Button>
          {fresh.length > 0 && <Button variant="primary" data-testid="add-found" disabled={busy || !chosen.length} onClick={add}>{chosen.length ? `${chosen.length} hinzufügen` : 'Hinzufügen'}</Button>}
        </div>
      </div>
    </Modal>
  )
}
