import { useEffect, useRef, useState } from 'react'
import { MAX_PORTS, SPEEDS, SWITCH_TYPE, removeSwitch, savePort, saveSwitch, unplug, vlanMismatch } from '../lib/model.js'
import { normMac } from '../lib/net.js'
import { FormDialog, useForm } from './Forms.jsx'
import Firewalls from './Firewalls.jsx'
import { IfaceSelect } from './Interfaces.jsx'
import { VlanCell } from './Ips.jsx'
import { Button, Card, Dot, Empty, Field, LinkButton, Table, Td, field, inkOn } from './ui.jsx'

const PER_BLOCK = 48
const target = (p) => (p.device ? [p.device.name, p.iface?.name].filter(Boolean).join(' ') : p.uplink ? `${p.uplink.switch.name}, Port ${p.uplink.port}` : '')

const taggedText = (p) => (p.tagAll ? 'alle VLANs' : p.taggedVlans.map((v) => v.vid).join(', '))

/** Ports wie an der Front: ungerade oben, gerade unten. */
export function Front({ app, item }) {
  const blocks = []
  for (let i = 0; i < item.ports.length; i += PER_BLOCK) blocks.push(item.ports.slice(i, i + PER_BLOCK))
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((ports) => {
        const two = item.ports.length > 8
        const cols = two ? Math.ceil(ports.length / 2) : ports.length
        const roomy = cols <= 12
        return (
          <div key={ports[0].n} className="grid gap-1" style={{ gridAutoFlow: two ? 'column' : 'row', gridTemplateRows: two ? 'repeat(2, auto)' : undefined, gridTemplateColumns: `repeat(${cols}, minmax(0, ${roomy ? 104 : 56}px))` }}>
            {ports.map((p) => {
              const color = p.vlan?.color ?? '#85847e'
              const state = p.disabled ? 'aus' : p.used ? 'belegt' : 'frei'
              const info = [`Port ${p.n}`, p.isUplink && 'Uplink-Port', p.label, target(p) || (p.disabled ? 'deaktiviert' : 'frei'), p.vlan && `VLAN ${p.vlan.vid} ${p.vlan.name}`, taggedText(p) && `tagged ${taggedText(p)}`, p.speed, p.poe && 'PoE', p.mac && `MAC ${p.mac}`, p.note].filter(Boolean).join(', ')
              return (
                <button type="button" key={p.n} data-port={`${item.name}:${p.n}`} data-state={state} data-uplink={p.isUplink || undefined} title={info} aria-label={info} onClick={() => app.open('port', { switchId: item.id, n: p.n })}
                  style={state === 'belegt' ? { background: color, color: inkOn(color) } : p.vlan && state === 'frei' ? { borderColor: color } : undefined}
                  className={`num min-w-0 rounded-md border px-1 text-[12px] transition hover:!border-ink ${roomy ? 'h-11' : 'h-8'} ${state === 'aus' ? 'border-dashed border-line text-ink-3 line-through' : state === 'frei' ? 'border-line bg-surface-2 text-ink-3' : 'border-transparent font-medium'}`}>
                  {p.n}{p.isUplink && ' ↑'}{p.uplink && ' ⇄'}
                  {roomy && <span className="block truncate text-[11px] leading-tight font-normal">{target(p) || p.label}</span>}
                </button>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

export function PortList({ app, item, open = false }) {
  const rows = item.ports.filter((p) => p.used || p.label || p.vlan || taggedText(p) || p.note || p.disabled || p.isUplink || p.mac)
  if (!rows.length) return null
  return (
    <details open={open} className="border-t border-line">
      <summary className="cursor-pointer px-5 py-3 text-[13px] text-ink-2 hover:text-ink">Portliste</summary>
      <Table head={['Port', 'Bezeichnung', 'Verbunden mit', 'VLAN', 'MAC', 'Details']}>
        {rows.map((p) => (
          <tr key={p.n}>
            <Td><LinkButton className="num" onClick={() => app.open('port', { switchId: item.id, n: p.n })}>{p.n}</LinkButton></Td>
            <Td>{p.label}</Td>
            <Td>{p.device ? <LinkButton onClick={() => app.go('devices', p.device.id)}>{target(p)}</LinkButton> : p.uplink ? <LinkButton onClick={() => app.go('switches', p.uplink.switchId)}>{target(p)}</LinkButton> : <span className="text-ink-3">{p.disabled ? 'deaktiviert' : 'frei'}</span>}</Td>
            <Td>{p.vlan && <VlanCell app={app} vlan={p.vlan} />}{taggedText(p) && <div className="text-[12px] text-ink-3">tagged {taggedText(p)}</div>}</Td>
            <Td className="font-mono text-[13px]">{p.mac}</Td>
            <Td className="text-[13px] text-ink-2">{[p.isUplink && 'Uplink-Port', p.speed, p.poe && 'PoE', p.note].filter(Boolean).join(', ')}</Td>
          </tr>
        ))}
      </Table>
    </details>
  )
}

export default function Switches({ app }) {
  const { switches, devices } = app.view
  const wlan = devices.filter((d) => d.links.includes('wlan'))
  return (
    <div className="flex flex-col gap-5">
      <Firewalls app={app} />
      {!switches.length && <Card padded={false}><Empty action={<Button variant="primary" onClick={() => app.open('switch')}>Ersten Switch erfassen</Button>}>Erfasse einen Switch mit seiner Anzahl Ports. Danach verbindest du die Ports mit deinen Geräten.</Empty></Card>}
      {switches.map((s) => (
        <Card key={s.id} padded={false} title={<LinkButton className="!font-semibold" data-switch={s.name} onClick={() => app.go('switches', s.id)}>{s.name}</LinkButton>} subtitle={[`${s.used} von ${s.ports.length} Ports belegt`, s.ports.some((p) => p.isUplink) && `Uplink an Port ${s.ports.filter((p) => p.isUplink).map((p) => p.n).join(', ')}`, s.device && s.device.name !== s.name && s.device.name, s.device?.ips[0]?.address, s.note].filter(Boolean).join(', ')}
          actions={<>{s.device && <Button onClick={() => app.go('devices', s.device.id)}>Gerät</Button>}<Button onClick={() => app.open('switch', { item: s })}>Bearbeiten</Button></>}>
          <div className="px-5 pb-5"><Front app={app} item={s} /></div>
          <PortList app={app} item={s} />
        </Card>
      ))}
      {switches.length > 0 && <p className="text-[12px] text-ink-3">Belegte Ports haben die Farbe ihres VLANs, ohne VLAN sind sie grau. Freie Ports mit VLAN haben einen farbigen Rand. ↑ ist der Uplink-Port Richtung Firewall oder Internet, ⇄ die Verbindung zu einem anderen Switch.</p>}
      {wlan.length > 0 && (
        <Card title="WLAN" subtitle="Geräte, die per WLAN verbunden sind">
          <div data-testid="wlan" className="flex flex-wrap gap-1.5">{wlan.map((d) => <Button key={d.id} className="!py-1" title={d.interfaces.map((i) => i.ssid).filter(Boolean).join(', ')} onClick={() => app.go('devices', d.id)}>{d.name}</Button>)}</div>
        </Card>
      )}
    </div>
  )
}

export function SwitchForm({ app, item, onClose }) {
  const [f, setF, bind] = useForm({ name: '', deviceId: '', note: '', count: 24, cables: {}, ...item, ...(item && { count: item.ports.length }) })
  const type = app.view.types.find((t) => t.id === SWITCH_TYPE)
  const usable = app.view.devices.filter((d) => d.id === item?.deviceId || (!d.asSwitch && (!type || d.type === SWITCH_TYPE)))
  const cables = usable.find((d) => d.id === f.deviceId)?.switchPorts.filter((p) => p.switch.id !== item?.id) ?? []
  const own = Array.from({ length: Math.min(MAX_PORTS, Math.max(0, Number(f.count) || 0)) }, (_, i) => i + 1).filter((n) => !item?.ports[n - 1]?.used && !item?.ports[n - 1]?.disabled)
  const pick = (e) => {
    const d = usable.find((x) => x.id === e.target.value)
    setF((p) => ({ ...p, deviceId: e.target.value, name: p.name || d?.name || '' }))
  }
  return (
    <FormDialog title={item ? 'Switch bearbeiten' : 'Switch erfassen'} app={app} onClose={onClose}
      onSave={(d) => saveSwitch(d, f, item?.id)} onRemove={item && ((d) => removeSwitch(d, item.id))}
      removeInfo={item && { title: `Switch «${item.name}» löschen?`, message: `Alle ${item.ports.length} Ports samt Bezeichnungen und Verbindungen werden gelöscht. Die Geräte bleiben erhalten.` }}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label="Name"><input className={field} placeholder="sw-core" {...bind('name')} /></Field>
        <Field label={`Anzahl Ports (1 bis ${MAX_PORTS})`}><input type="number" min="1" max={MAX_PORTS} className={field} {...bind('count')} /></Field>
        <Field label="Erfasstes Gerät (optional)" hint={usable.length || !type ? 'Verknüpft den Switch mit IP, MAC und Diensten des Geräts.' : `Es gibt kein weiteres Gerät vom Typ «${type.name}». Den Typ stellst du beim Gerät ein.`} wide>
          <select className={field} name="deviceId" value={f.deviceId} onChange={pick}><option value="">Kein Gerät</option>{usable.map((d) => <option key={d.id} value={d.id}>{d.name}{d.label && d.label !== d.name && ` (${d.label})`}</option>)}</select>
        </Field>
        {cables.map((c) => {
          const key = `${c.switch.id}:${c.n}`
          return (
            <Field key={key} label={`Kabel zu ${c.switch.name}, Port ${c.n}: Port an diesem Switch`} hint="Die Verbindung wird als Switch-Verbindung übernommen." wide>
              <select className={field} name="cable" value={f.cables[key] ?? ''} onChange={(e) => setF((p) => ({ ...p, cables: { ...p.cables, [key]: e.target.value } }))}><option value="">Port wählen …</option>{own.map((n) => <option key={n} value={n}>Port {n}</option>)}</select>
            </Field>
          )
        })}
        <Field label="Modell oder Notiz" wide><input className={field} {...bind('note')} /></Field>
      </div>
    </FormDialog>
  )
}

/** Mehrfachauswahl der tagged VLANs als aufklappbare Liste. `all`: alle erlaubt, auch künftige. */
function TaggedVlans({ vlans, all, value, onChange }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  const picked = vlans.filter((v) => value.includes(v.id))
  const item = 'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[14px] hover:bg-surface-2'
  const toggle = (id) => onChange({ tagged: value.includes(id) ? value.filter((x) => x !== id) : [...value, id] })
  return (
    <div ref={box} className="relative col-span-2 flex flex-col gap-1" onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) } }}>
      <span className="text-[13px] text-ink-2">Weitere VLANs (tagged)</span>
      <button type="button" data-testid="tagged" aria-expanded={open} onClick={() => setOpen(!open)} className={`${field} flex items-center justify-between gap-3 text-left`}>
        <span className="truncate">{all ? 'Alle VLANs erlaubt' : picked.length ? picked.map((v) => `${v.vid} ${v.name}`).join(', ') : 'Keine'}</span>
        <span aria-hidden="true" className="text-[11px] text-ink-3">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="absolute inset-x-0 bottom-full z-10 mb-1 flex max-h-72 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <div className="border-b border-line p-1.5">
            <label className={item}><input type="checkbox" name="tagAll" className="accent-(--accent)" checked={all} onChange={(e) => onChange({ tagAll: e.target.checked })} /><span>Alle VLANs erlaubt <span className="text-[12px] text-ink-3">auch später erfasste</span></span></label>
          </div>
          {!all && (
            <>
              <div className="flex gap-2 border-b border-line px-4 py-2 text-[13px]">
                <button type="button" data-testid="tag-every" className="text-accent hover:underline" onClick={() => onChange({ tagged: vlans.map((v) => v.id) })}>Alle markieren</button>
                <span className="text-ink-3">·</span>
                <button type="button" className="text-accent hover:underline" onClick={() => onChange({ tagged: [] })}>Keine</button>
              </div>
              <div className="overflow-y-auto p-1.5">
                {vlans.map((v) => <label key={v.id} className={item}><input type="checkbox" name="tagged" className="accent-(--accent)" checked={value.includes(v.id)} onChange={() => toggle(v.id)} /><Dot color={v.color} />{v.vid} {v.name}</label>)}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function PortForm({ app, switchId, n, onClose }) {
  const { view } = app
  const self = view.switches.find((s) => s.id === switchId)
  const port = self.ports[n - 1]
  const [f, setF, bind] = useForm(() => ({ ...port, target: port.deviceId ? `d:${port.deviceId}` : port.uplink ? `s:${port.uplink.switchId}` : '', uplinkPort: String(port.uplink?.port ?? '') }))
  const kind = f.target[0]
  const id = f.target.slice(2)
  const device = kind === 'd' ? view.devices.find((d) => d.id === id) : null
  const mine = device?.id === port.deviceId ? port.ifaceId : ''
  const free = device?.interfaces.filter((i) => i.id === mine || (!i.at && !i.peerTo)) ?? []
  const chosen = device?.interfaces.find((i) => i.id === f.ifaceId) ?? (device?.interfaces.length === 1 ? free[0] : null)
  const other = kind === 's' ? view.switches.find((s) => s.id === id) : null
  const remote = other ? other.ports.filter((p) => (!p.used && !p.disabled) || (p.uplink?.switchId === switchId && p.uplink.port === n)) : []
  const check = (name) => ({ type: 'checkbox', name, className: 'accent-(--accent)', checked: f[name], onChange: (e) => setF((p) => ({ ...p, [name]: e.target.checked })) })
  const input = { ...f, deviceId: device ? id : '', uplink: kind === 's' ? { switchId: id, port: f.uplinkPort } : null }
  // Häufige Verwechslung: hier gehört die MAC des Switches hin, nicht die des angeschlossenen Geräts
  const mac = normMac(f.mac)
  const foreign = mac && view.devices.find((d) => d !== self.device && d.interfaces.some((i) => i.mac === mac))
  return (
    <FormDialog title={`${self.name}, Port ${n}`} app={app} onClose={onClose} extra={port.used && { label: 'Verbindung trennen', fn: (d) => unplug(d, switchId, n) }} onSave={(d) => savePort(d, switchId, n, input)}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label="Verbunden mit" wide={!other && !(device && (device.interfaces.length > 1 || !free.length))}>
          <select className={field} name="target" value={f.target} onChange={(e) => setF((p) => ({ ...p, target: e.target.value, uplinkPort: '', ifaceId: e.target.value === `d:${port.deviceId}` ? port.ifaceId : '' }))}>
            <option value="">Nichts, Port ist frei</option>
            <optgroup label="Geräte">{view.devices.filter((d) => !d.asSwitch).map((d) => <option key={d.id} value={`d:${d.id}`}>{d.name}{d.connection && d.id !== port.deviceId && ` (${d.connection})`}</option>)}</optgroup>
            {view.switches.length > 1 && <optgroup label="Switches">{view.switches.filter((s) => s.id !== switchId).map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}</optgroup>}
          </select>
        </Field>
        {other && <Field label={`Port auf ${other.name}`}><select className={field} {...bind('uplinkPort')}><option value="">Port wählen …</option>{remote.map((p) => <option key={p.n} value={p.n}>{p.n}{p.label && ` (${p.label})`}</option>)}</select></Field>}
        {device && (device.interfaces.length > 1 || !free.length) && <Field label={`Interface von ${device.name}`}><IfaceSelect name="ifaceId" device={device} mine={mine} value={f.ifaceId} onChange={(v) => setF((p) => ({ ...p, ifaceId: v }))} /></Field>}
        {['wlan', 'internet'].includes(chosen?.link) && <p className="col-span-2 text-[13px] text-warn">Dieses Interface ist bisher als {chosen.link === 'wlan' ? 'WLAN' : 'Internet'} erfasst und wird auf LAN umgestellt.</p>}
        {chosen && !f.tagAll && vlanMismatch(chosen, [f.vlanId, ...f.tagged].filter(Boolean)) && <p className="col-span-2 text-[13px] text-warn">{device.name} gehört hier zu {chosen.vlans.map((v) => `VLAN ${v.vid}`).join(' und ')}, dieser Port führt es nicht.</p>}
        <label className="col-span-2 flex items-center gap-2 text-[14px]"><input {...check('isUplink')} />Uplink-Port (Richtung Firewall oder Internet)</label>
        <Field label="Bezeichnung"><input className={field} placeholder="Dose Büro 2" {...bind('label')} /></Field>
        <Field label="MAC-Adresse dieses Ports (optional)"><input className={`${field} font-mono`} placeholder="aa:bb:cc:dd:ee:ff" {...bind('mac')} onBlur={() => setF((p) => ({ ...p, mac: normMac(p.mac) ?? p.mac }))} /></Field>
        {foreign && <p className="col-span-2 text-[13px] text-warn">Diese MAC gehört zu «{foreign.name}». Hier steht die MAC des Switch-Ports, die des Geräts trägst du beim Gerät ein.</p>}
        <Field label="Geschwindigkeit"><select className={field} {...bind('speed')}><option value="">Nicht angegeben</option>{SPEEDS.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="VLAN (untagged)"><select className={field} {...bind('vlanId')}><option value="">Keines</option>{view.vlans.map((v) => <option key={v.id} value={v.id}>{v.vid} {v.name}</option>)}</select></Field>
        <div className="flex items-end gap-5 pb-1.5 text-[14px]">
          <label className="flex items-center gap-2"><input {...check('poe')} />PoE</label>
          <label className="flex items-center gap-2"><input {...check('disabled')} />Port deaktiviert</label>
        </div>
        {view.vlans.length > 0 && <TaggedVlans vlans={view.vlans.filter((v) => v.id !== f.vlanId)} all={f.tagAll} value={f.tagged} onChange={(patch) => setF((p) => ({ ...p, ...patch }))} />}
        <Field label="Notiz" wide><textarea rows="2" className={field} {...bind('note')} /></Field>
      </div>
    </FormDialog>
  )
}
