import { useCallback, useEffect, useRef, useState } from 'react'
import { derive, saveDevice } from '../lib/model.js'
import { applyLeases, applySuggestions, suggest } from '../lib/scan.js'
import { cancelScan, discover, runScan } from '../lib/storage.js'
import { Button, Modal } from './ui.jsx'

const LABEL = { hostname: 'Hostname', mac: 'MAC-Adresse' }

function Row({ s, checked, onChange }) {
  const v = s.value
  return (
    <label className="flex items-start gap-3 px-4 py-2.5 text-[14px] hover:bg-surface-2">
      <input type="checkbox" className="mt-1 accent-(--accent)" checked={checked} onChange={onChange} />
      {s.kind === 'service'
        ? <span className="min-w-0"><span className="font-medium">{v.name}</span> <span className="num text-ink-3">{v.port}/{v.proto}</span><span className="block text-[12px] text-ink-3 [overflow-wrap:anywhere]">{[v.note, v.url].filter(Boolean).join(', ')}</span></span>
        : <span className="min-w-0"><span className="text-ink-3">{LABEL[s.kind]}{s.title && ` ${s.title}`}</span> <span className="font-medium [overflow-wrap:anywhere]">{v}</span>{s.old && <span className="block text-[12px] text-warn">ersetzt {s.old}</span>}</span>}
    </label>
  )
}

/** Scannt die IPs eines Geräts und schlägt vor, was sich übernehmen lässt. */
export default function ScanDialog({ app, deviceId, onClose }) {
  const device = app.view.devices.find((d) => d.id === deviceId)
  const addresses = device ? [...device.ips.map((i) => i.address), ...device.interfaces.map((i) => i.lastIp)].filter(Boolean) : []
  const [state, setState] = useState({ busy: true })
  const [off, setOff] = useState({})
  const [seconds, setSeconds] = useState(0)
  const started = useRef(false)
  const closed = useRef(false)

  const scan = useCallback(async (force) => {
    setState({ busy: true })
    setSeconds(0)
    try {
      // DHCP: zuerst die aktuelle IP im VLAN suchen
      let dev = device
      const now = new Date().toISOString()
      for (const vlan of new Set(device.interfaces.filter((i) => i.dhcp && i.vlan).map((i) => i.vlan))) {
        setState({ busy: true, step: `Suche die aktuelle IP in ${vlan.cidr} …` })
        const all = await discover(vlan.cidr)
        if (closed.current) return
        let next
        await app.commit((d) => { next = applyLeases(d, vlan.id, all, now); return next })
        dev = derive(next).devices.find((d) => d.id === deviceId)
        setState({ busy: true })
      }
      // Beim Internetanschluss vergibt der Anbieter die Adresse, die gibt es hier nicht zu suchen
      const leases = dev.interfaces.filter((i) => i.dhcp && i.link !== 'internet')
      const found = leases.filter((i) => i.lastSeen === now)
      const missing = leases.filter((i) => i.lastSeen !== now)
      const targets = [...dev.ips.map((i) => i.address), ...found.map((i) => i.lastIp)]
      const hosts = targets.length ? await runScan(targets, force || found.length > 0) : []
      const list = suggest(dev, hosts)
      setOff(Object.fromEntries(list.map((s) => [s.key, !s.on])))
      setState({ hosts, list, force, missing })
    } catch (e) { if (!closed.current) setState({ error: e.message }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (!started.current) { started.current = true; scan(false) } }, [scan])
  useEffect(() => {
    if (!state.busy) return undefined
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [state.busy])

  const close = () => { closed.current = true; if (state.busy) cancelScan(); onClose() }
  const { hosts = [], list = [], busy, error, force } = state
  const chosen = list.filter((s) => !off[s.key])
  const down = hosts.filter((h) => !h.up)
  const slow = hosts.filter((h) => h.timedOut)
  const apply = async () => {
    try {
      await app.commit((d) => saveDevice(d, applySuggestions(device, chosen), deviceId))
      onClose()
    } catch (e) { setState((s) => ({ ...s, applyError: e.message })) }
  }
  return (
    <Modal label="Gerät scannen" className="max-w-[520px]" onClose={close}>
      <div className="flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight">{device?.name} scannen</h2>
          <p className="mt-0.5 font-mono text-[13px] text-ink-3">{addresses.join(', ')}</p>
        </div>
        {busy && (
          <div role="status" className="flex flex-col gap-2 text-[14px] text-ink-2">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full w-1/3 animate-pulse rounded-full bg-accent" /></div>
            <p>{state.step ?? 'Suche offene Ports und Dienste …'} <span className="num text-ink-3">{seconds} s</span></p>
          </div>
        )}
        {error && <p role="alert" className="text-[14px] text-bad">{error}</p>}
        {state.missing?.map((i) => (
          <p key={i.id} className="text-[14px] text-warn">
            {device.interfaces.length > 1 && `${i.title}: `}
            {!i.vlan ? 'Beim Gerät ist kein VLAN gewählt, deshalb lässt sich die aktuelle IP nicht suchen.'
              : !i.mac && !device.hostname ? 'Trage beim Gerät die MAC-Adresse ein, damit sich seine aktuelle IP finden lässt.'
                : 'Keine aktuelle IP gefunden. Das Gerät ist aus, oder dein PC steht nicht im selben Netz und sieht die MAC nicht.'}
          </p>
        ))}
        {down.length > 0 && (
          <div className="flex flex-col items-start gap-2 text-[14px] text-ink-2">
            <p>Keine Antwort von <span className="font-mono text-[13px]">{down.map((h) => h.address).join(', ')}</span>. Das Gerät ist aus oder blockiert die Erkennung.</p>
            {!force && <Button onClick={() => scan(true)}>Trotzdem scannen (dauert länger)</Button>}
          </div>
        )}
        {slow.length > 0 && <p className="text-[14px] text-warn">Zeitlimit erreicht bei {slow.map((h) => h.address).join(', ')}, das Ergebnis ist unvollständig.</p>}
        {list.length > 0 && <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">{list.map((s) => <Row key={s.key} s={s} checked={!off[s.key]} onChange={() => setOff((o) => ({ ...o, [s.key]: !o[s.key] }))} />)}</div>}
        {!busy && !error && !list.length && down.length < hosts.length && <p className="text-[14px] text-ink-2">Nichts Neues gefunden.</p>}
        {state.applyError && <p role="alert" className="text-[14px] text-bad">{state.applyError}</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={close}>{busy ? 'Abbrechen' : list.length ? 'Nicht übernehmen' : 'Schliessen'}</Button>
          {error && <Button onClick={() => scan(false)}>Erneut versuchen</Button>}
          {list.length > 0 && <Button variant="primary" disabled={!chosen.length} onClick={apply}>Übernehmen</Button>}
        </div>
      </div>
    </Modal>
  )
}
