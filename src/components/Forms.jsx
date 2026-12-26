import { useRef, useState } from 'react'
import { COLORS, PROTOS, FALLBACK_TYPE, STATUS, SWITCH_TYPE, findVlan, inPool, removeDevice, removeIp, removeVlan, saveDevice, saveIp, saveVlan } from '../lib/model.js'
import { parseCidr, parseIp, usable } from '../lib/net.js'
import { InterfaceList, ifaceInput, ifaceRow } from './Interfaces.jsx'
import { Button, Field, Icon, IconButton, Modal, Options, VlanLabel, askDelete, field } from './ui.jsx'

/** Gemeinsamer Rahmen: speichern, Fehler beim Feld anzeigen, löschen. `extra`: weitere Aktion { label, fn }, `wide`: grosses Fenster mit fester Fusszeile. */
export function FormDialog({ title, app, onClose, onSave, onRemove, removeInfo, extra, wide, children }) {
  const [error, setError] = useState(null)
  const form = useRef(null)
  const run = async (fn) => {
    form.current.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'))
    try {
      await app.commit(fn)
      onClose()
    } catch (e) {
      setError(e.message)
      const bad = e.field && form.current.elements[e.field]
      // Bei mehreren gleichnamigen Feldern sagt die Meldung selbst, welcher Wert gemeint ist
      if (bad?.focus) { bad.setAttribute('aria-invalid', 'true'); bad.focus() }
    }
  }
  return (
    <Modal label={title} onClose={onClose} className={wide ? 'max-w-[min(1280px,calc(100vw-48px))]' : undefined}>
      <form ref={form} noValidate className={`flex flex-col gap-5 p-6 ${wide ? 'min-h-[min(820px,calc(100vh-50px))]' : ''}`} onSubmit={(e) => { e.preventDefault(); run(onSave) }}>
        <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
        {children}
        <div className={`flex flex-col gap-3 ${wide ? 'sticky bottom-0 -mx-6 mt-auto -mb-6 border-t border-line bg-surface px-6 py-4' : ''}`}>
          {error && <p role="alert" className="text-[14px] text-bad">{error}</p>}
          <div className="flex gap-2">
            {onRemove && <Button variant="danger" onClick={async () => { if (await askDelete(removeInfo)) run(onRemove) }}>Löschen</Button>}
            {extra && <Button variant="danger" onClick={() => run(extra.fn)}>{extra.label}</Button>}
            <Button className="ml-auto" onClick={onClose}>Abbrechen</Button>
            <Button type="submit" variant="primary">Speichern</Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export function useForm(initial) {
  const [f, setF] = useState(initial)
  const bind = (name) => ({ name, value: f[name], onChange: (e) => setF((p) => ({ ...p, [name]: e.target.value })) })
  return [f, setF, bind]
}

export function AddressHint({ view, value }) {
  if (!value.trim()) return null
  if (parseIp(value) === null) return 'unvollständige Adresse'
  const v = findVlan(view, value)
  if (v && inPool(v, parseIp(value))) return <span className="text-warn">{v.name}, liegt im DHCP-Bereich</span>
  return v ? <VlanLabel vlan={v} /> : <span className="text-warn">kein passendes Subnetz</span>
}

export function VlanForm({ app, item, onClose }) {
  const [f, setF, bind] = useForm({ vid: '', name: '', cidr: '', gateway: '', dhcp: false, dhcpStart: '', dhcpEnd: '', color: COLORS[app.view.vlans.length % COLORS.length], note: '', ...item })
  const net = parseCidr(f.cidr)
  const hits = net ? app.view.ips.filter((i) => i.n >= net.start && i.n <= net.end).length : 0
  return (
    <FormDialog title={item ? 'VLAN bearbeiten' : 'VLAN erfassen'} app={app} onClose={onClose}
      onSave={(d) => saveVlan(d, f, item?.id)} onRemove={item && ((d) => removeVlan(d, item.id))}
      removeInfo={item && { title: `VLAN «${item.name}» löschen?`, message: 'Die IP-Adressen bleiben erhalten, haben dann aber kein VLAN mehr.' }}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label="VLAN-ID"><input inputMode="numeric" className={field} placeholder="10" {...bind('vid')} /></Field>
        <Field label="Name"><input className={field} placeholder="Server" {...bind('name')} /></Field>
        <Field label="Subnetz" hint={net ? `${usable(net)} nutzbare Adressen${hits ? `, ${hits} davon erfasst` : ''}` : ''}><input className={`${field} font-mono`} placeholder="192.168.10.0/24" {...bind('cidr')} /></Field>
        <Field label="Gateway (optional)"><input className={`${field} font-mono`} placeholder="192.168.10.1" {...bind('gateway')} /></Field>
        <label className="col-span-2 flex items-center gap-2.5 text-[14px]"><input type="checkbox" name="dhcp" className="accent-(--accent)" checked={f.dhcp} onChange={(e) => setF((p) => ({ ...p, dhcp: e.target.checked }))} />In diesem VLAN gibt es DHCP</label>
        {f.dhcp && (
          <>
            <Field label="DHCP-Bereich von"><input className={`${field} font-mono`} placeholder="192.168.10.100" {...bind('dhcpStart')} /></Field>
            <Field label="bis"><input className={`${field} font-mono`} placeholder="192.168.10.199" {...bind('dhcpEnd')} /></Field>
          </>
        )}
        <Field label="Farbe"><input type="color" className="h-9 w-full rounded-lg border border-line bg-bg p-1" {...bind('color')} /></Field>
        <Field label="Beschreibung" wide><textarea rows="2" className={field} {...bind('note')} /></Field>
      </div>
    </FormDialog>
  )
}

export function IpForm({ app, item, address = '', onClose }) {
  const [f, , bind] = useForm({ address, status: 'aktiv', note: '', ...item, deviceId: item?.deviceId ?? '', ifaceId: item?.ifaceId ?? '' })
  const device = app.view.devices.find((d) => d.id === f.deviceId)
  return (
    <FormDialog title={item ? 'IP-Adresse bearbeiten' : 'IP-Adresse erfassen'} app={app} onClose={onClose}
      onSave={(d) => saveIp(d, f, item?.id)} onRemove={item && ((d) => removeIp(d, item.id))}
      removeInfo={item && { title: `${item.address} löschen?`, message: 'Die Adresse gilt danach wieder als frei.' }}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label="Adresse" hint={<AddressHint view={app.view} value={f.address} />}><input className={`${field} font-mono`} placeholder="192.168.10.20" {...bind('address')} /></Field>
        <Field label="Status"><select className={field} {...bind('status')}><Options of={STATUS} /></select></Field>
        <Field label="Gerät" wide>
          <select className={field} {...bind('deviceId')}>
            <option value="">Kein Gerät</option>
            {app.view.devices.map((d) => <option key={d.id} value={d.id}>{d.name}{d.label && d.label !== d.name && ` (${d.label})`}</option>)}
          </select>
        </Field>
        {device?.interfaces.length > 1 && <Field label="Interface" wide><select className={field} name="ifaceId" value={device.interfaces.some((i) => i.id === f.ifaceId) ? f.ifaceId : device.interfaces[0].id} onChange={bind('ifaceId').onChange}>{device.interfaces.map((i) => <option key={i.id} value={i.id}>{[i.title, i.mac].filter(Boolean).join(', ')}</option>)}</select></Field>}
        <Field label="Notiz" wide><textarea rows="2" className={field} {...bind('note')} /></Field>
      </div>
    </FormDialog>
  )
}

const NEW_SERVICE = { name: '', port: '', proto: 'tcp', url: '', note: '' }
let lastKey = 0
export const withKey = (x) => ({ ...x, key: ++lastKey })

export function DeviceForm({ app, item, type, onClose }) {
  const [f, setF, bind] = useForm(() => ({
    hostname: '', label: '', type: type ?? (app.view.types.some((t) => t.id === 'server') ? 'server' : FALLBACK_TYPE), note: '', ...item,
    interfaces: item ? item.interfaces.map(ifaceRow) : [ifaceRow()],
    services: (item?.services ?? []).map((s) => withKey({ ...s, port: s.port ?? '' })),
  }))
  const add = (list, x) => { const row = withKey(x); setF((p) => ({ ...p, [list]: [...p[list], row] })) }
  const edit = (list, key, patch) => setF((p) => ({ ...p, [list]: p[list].map((x) => (x.key === key ? { ...x, ...patch } : x)) }))
  const drop = (list, key) => setF((p) => ({ ...p, [list]: p[list].filter((x) => x.key !== key) }))
  // Bei Switches gehören Ports und Kabel auf die Seite «Switches», hier zählt nur die Verwaltungsadresse
  const isSwitch = f.type === SWITCH_TYPE || Boolean(item?.asSwitch)
  const input = () => ({
    ...f,
    interfaces: f.interfaces.map((i) => ifaceInput(i, isSwitch)),
    services: f.services.filter((s) => `${s.name}${s.port}${s.url}`.trim()),
  })
  return (
    <FormDialog wide title={item ? 'Gerät bearbeiten' : 'Gerät erfassen'} app={app} onClose={onClose}
      onSave={(d) => saveDevice(d, input(), item?.id)} onRemove={item && ((d) => removeDevice(d, item.id))}
      removeInfo={item && { title: `Gerät «${item.name}» löschen?`, message: 'Seine Dienste und IP-Einträge samt Notizen werden ebenfalls gelöscht. Die Adressen sind danach frei.' }}>
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label="Bezeichnung"><input className={field} placeholder="Webserver im Keller" {...bind('label')} /></Field>
        <Field label="Hostname (optional)"><input className={field} placeholder="srv-web01" {...bind('hostname')} /></Field>
        <Field label="Typ" wide><select className={field} {...bind('type')}>{app.view.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-[14px] font-semibold">Dienste</h3>
        {f.services.map((s) => {
          const on = (name) => ({ name: `s_${name}`, value: s[name], onChange: (e) => edit('services', s.key, { [name]: e.target.value }), className: field })
          return (
            <div key={s.key} className="grid grid-cols-[1.1fr_68px_104px_1.5fr_auto] items-center gap-2">
              <input aria-label="Dienst" placeholder="Name" {...on('name')} />
              <input aria-label="Port" placeholder="Port" inputMode="numeric" {...on('port')} />
              <select aria-label="Protokoll" {...on('proto')}><Options of={PROTOS} /></select>
              <input aria-label="URL" placeholder="https://… (optional)" {...on('url')} />
              <IconButton title="Dienst entfernen" onClick={() => drop('services', s.key)}>{Icon.x}</IconButton>
            </div>
          )
        })}
        <div><Button data-testid="add-service" onClick={() => add('services', NEW_SERVICE)}>{Icon.plus} Dienst hinzufügen</Button></div>
      </section>

      <Field label="Notiz"><textarea rows="4" className={field} {...bind('note')} /></Field>
        </div>
      <InterfaceList app={app} item={item} isSwitch={isSwitch} hostname={f.hostname} rows={f.interfaces} setRows={(fn) => setF((p) => ({ ...p, interfaces: fn(p.interfaces) }))} />
      </div>
    </FormDialog>
  )
}
