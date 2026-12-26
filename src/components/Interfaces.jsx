import { useState } from 'react'
import { freePorts } from '../lib/model.js'
import { normMac } from '../lib/net.js'
import { AddressHint, withKey } from './Forms.jsx'
import { Button, Field, Icon, IconButton, field, seen } from './ui.jsx'

/** Formularzeile aus einem Interface (aus derive) oder leer. */
export const ifaceRow = (i) => withKey({
  id: i?.id ?? '', name: i?.name ?? '', mac: i?.mac ?? '', dhcp: i?.dhcp ?? false, vlanId: i?.vlanId ?? '', lastIp: i?.lastIp ?? '', lastSeen: i?.lastSeen ?? '', ssid: i?.ssid ?? '',
  kind: i?.peerTo ? 'peer' : i?.link ?? '',
  switchId: i?.at?.switch.id ?? '', port: String(i?.at?.n ?? ''), peerId: i?.peer?.deviceId ?? '', peerIface: i?.peer?.ifaceId ?? '',
  ips: (i ? i.ips.map((x) => x.address) : ['']).map((address) => withKey({ address })),
})

/** Formularzeile als Eingabe für saveDevice. */
export const ifaceInput = ({ id, name, mac, dhcp, vlanId, lastIp, lastSeen, ssid, kind, ...r }, isSwitch) => ({
  id, name, mac, dhcp, vlanId, lastIp, lastSeen, ssid,
  link: kind === 'peer' ? 'lan' : kind,
  addresses: r.ips.map((i) => i.address.trim()).filter(Boolean),
  connect: isSwitch ? undefined : kind === 'peer' ? { deviceId: r.peerId, ifaceId: r.peerIface } : kind === 'lan' && r.switchId ? { switchId: r.switchId, port: r.port } : null,
})

/** Auswahl des Interfaces am anderen Ende. `mine`: das bereits damit verbundene. */
export function IfaceSelect({ device, mine, value, onChange, ...props }) {
  const free = device.interfaces.filter((i) => i.id === mine || (!i.at && !i.peerTo))
  return (
    <select className={field} value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      <option value="">{free.length ? 'Erstes freies Interface' : 'Neues Interface anlegen'}</option>
      {free.map((i) => <option key={i.id} value={i.id}>{[i.title, i.mac, i.link === 'wlan' && 'WLAN', i.link === 'internet' && 'Internet'].filter(Boolean).join(', ')}</option>)}
      {free.length > 0 && <option value="new">Neues Interface anlegen</option>}
    </select>
  )
}

/** Womit das Interface verbunden ist. Bei einem Kabel gehören immer beide Enden dazu. */
function Connection({ app, item, x, rows, set }) {
  const { switches, devices } = app.view
  const [ssids] = useState(() => [...new Set(devices.flatMap((d) => d.interfaces.map((i) => i.ssid)).filter(Boolean))])
  const s = switches.find((y) => y.id === x.switchId)
  const own = new Set(item?.interfaces.map((i) => i.id))
  const taken = rows.filter((r) => r.key !== x.key && r.kind === 'lan' && r.switchId === x.switchId).map((r) => Number(r.port))
  const ports = s ? s.ports.filter((p) => (freePorts(s).includes(p) || own.has(p.ifaceId)) && !taken.includes(p.n)) : []
  const peer = devices.find((d) => d.id === x.peerId)
  const before = item?.interfaces.find((i) => i.id === x.id)
  return (
    <>
      <Field label="Verbindung" wide>
        <select name="link" className={field} value={x.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Nicht angegeben</option>
          <option value="lan">LAN-Kabel zu einem Switch</option>
          <option value="peer">LAN-Kabel direkt zu einem Gerät</option>
          <option value="wlan">WLAN</option>
          <option value="internet">Internet (WAN)</option>
        </select>
      </Field>
      {x.kind === 'lan' && (switches.length > 0 ? (
        <>
          <Field label="Switch (optional)">
            <select name="switchId" className={field} value={x.switchId} onChange={(e) => set({ switchId: e.target.value, port: '' })}><option value="">Nicht angegeben</option>{switches.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select>
          </Field>
          <Field label="Port am Switch">
            <select name="port" className={field} disabled={!s} value={x.port} onChange={(e) => set({ port: e.target.value })}><option value="">{!s ? 'Zuerst Switch wählen' : ports.length ? 'Port wählen …' : 'Kein Port frei'}</option>{ports.map((p) => <option key={p.n} value={p.n}>Port {p.n}{p.label && ` (${p.label})`}</option>)}</select>
          </Field>
        </>
      ) : <p className="col-span-2 text-[12px] text-ink-3">Erfasse zuerst auf der Seite «Switches» einen Switch, dann kannst du hier den Port wählen.</p>)}
      {x.kind === 'peer' && (
        <>
          <Field label="Verbunden mit Gerät">
            <select name="peerId" className={field} value={x.peerId} onChange={(e) => set({ peerId: e.target.value, peerIface: '' })}><option value="">Gerät wählen …</option>{devices.filter((d) => d.id !== item?.id && !d.asSwitch).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </Field>
          <Field label="Interface an diesem Gerät">
            {peer ? <IfaceSelect name="peerIface" device={peer} mine={before?.peer?.ifaceId} value={x.peerIface} onChange={(v) => set({ peerIface: v })} /> : <select className={field} disabled><option>Zuerst Gerät wählen</option></select>}
          </Field>
        </>
      )}
      {x.kind === 'wlan' && (
        <Field label="WLAN-Name, SSID (optional)" wide>
          <input name="ssid" list="ssids" className={field} value={x.ssid} onChange={(e) => set({ ssid: e.target.value })} />
          <datalist id="ssids">{ssids.map((y) => <option key={y} value={y} />)}</datalist>
        </Field>
      )}
      {['wlan', 'internet'].includes(x.kind) && before?.at && <p className="col-span-2 text-[13px] text-warn">Beim Speichern wird {before.connection} frei.</p>}
    </>
  )
}

/** Feste IPs und DHCP. Das VLAN einer festen IP ergibt sich aus der Adresse, nur bei DHCP wählt man es. */
function Addresses({ app, x, set, hostname }) {
  const { vlans } = app.view
  const editIp = (key, address) => set((r) => ({ ips: r.ips.map((i) => (i.key === key ? { ...i, address } : i)) }))
  // Bei DHCP bleiben nur bereits eingetragene feste IPs sichtbar
  const ips = x.dhcp ? x.ips.filter((i) => i.address.trim()) : x.ips
  const vlan = vlans.find((v) => v.id === x.vlanId)
  return (
    <div className="col-span-2 flex flex-col gap-2">
      <span className="text-[13px] text-ink-2">IP-Adresse</span>
      <label className="flex items-center gap-2.5 text-[14px]"><input type="checkbox" name="dhcp" className="accent-(--accent)" checked={x.dhcp} onChange={(e) => set({ dhcp: e.target.checked })} />Bekommt seine IP per DHCP</label>
      {x.dhcp && x.kind !== 'internet' && (
        <>
          <select aria-label="VLAN" name="vlanId" className={field} value={x.vlanId} onChange={(e) => set({ vlanId: e.target.value })}>
            <option value="">VLAN wählen …</option>
            {vlans.map((v) => <option key={v.id} value={v.id}>{v.vid} {v.name}{v.pool ? ` (${v.dhcpStart} – ${v.dhcpEnd})` : ''}</option>)}
          </select>
          {vlan && !vlan.dhcp && <p className="text-[12px] text-warn">Bei diesem VLAN ist kein DHCP eingetragen.</p>}
          <p className="text-[12px] text-ink-3">{!x.mac && !hostname ? <span className="text-warn">Trage die MAC-Adresse ein, damit «Scannen» die aktuelle IP findet.</span> : x.lastIp ? `Zuletzt ${x.lastIp}, gesehen am ${seen(x)}` : 'Die aktuelle IP sucht «Scannen» in der Geräteliste.'}</p>
        </>
      )}
      {x.dhcp && ips.length > 0 && <span className="text-[13px] text-ink-2">Zusätzlich fest</span>}
      {ips.map((i) => (
        <div key={i.key} className="grid grid-cols-[180px_1fr_auto] items-center gap-3">
          <input name="ip" aria-label="IP-Adresse" className={`${field} font-mono`} placeholder="192.168.10.20" value={i.address} onChange={(e) => editIp(i.key, e.target.value)} />
          <span data-testid="hint" className="text-[13px] text-ink-3"><AddressHint view={app.view} value={i.address} /></span>
          <IconButton title="IP entfernen" onClick={() => set((r) => ({ ips: r.ips.filter((y) => y.key !== i.key) }))}>{Icon.x}</IconButton>
        </div>
      ))}
      {!x.dhcp && <div><Button className="!py-1 !text-[13px]" onClick={() => set((r) => ({ ips: [...r.ips, withKey({ address: '' })] }))}>{Icon.plus} {ips.length ? 'Weitere IP' : 'IP eintragen'}</Button></div>}
    </div>
  )
}

/** Alle Interfaces im Geräteformular. Bei einem Switch nur die Verwaltungsadresse. */
export function InterfaceList({ app, item, isSwitch, hostname, rows, setRows }) {
  const many = rows.length > 1
  const add = (kind) => setRows((list) => [...list, { ...ifaceRow(), kind }])
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-[14px] font-semibold">{isSwitch ? 'Verwaltungsadresse' : `Interfaces (${rows.length})`}</h3>
        {!isSwitch && <Button data-testid="add-iface" onClick={() => add('lan')}>{Icon.plus} LAN-Interface</Button>}
        {!isSwitch && <Button data-testid="add-wlan" onClick={() => add('wlan')}>{Icon.plus} WLAN-Interface</Button>}
      </div>
      <p className="text-[12px] text-ink-3">
        {isSwitch ? 'Unter welcher Adresse der Switch selbst erreichbar ist. Ports, Kabel und die MAC pro Port trägst du auf der Seite «Switches» ein.'
          : 'Jeder Anschluss des Geräts ist ein Interface mit eigener MAC. Ein Laptop mit Kabel und WLAN hat also zwei.'}
      </p>
      {rows.map((x, index) => {
        const set = (patch) => setRows((list) => list.map((r) => (r.key === x.key ? { ...r, ...(typeof patch === 'function' ? patch(r) : patch) } : r)))
        const plain = isSwitch && !many
        return (
          <div key={x.key} data-iface={index} className="rounded-xl border border-line p-4">
            {!plain && (
              <div className="mb-3 flex h-7 items-center justify-between">
                <h4 className="text-[14px] font-medium">{x.name.trim() || `Interface ${index + 1}`}</h4>
                {many && <IconButton title="Interface entfernen" onClick={() => setRows((list) => list.filter((r) => r.key !== x.key))}>{Icon.x}</IconButton>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              {!plain && <Field label="Name (optional)"><input className={field} placeholder={x.kind === 'wlan' ? 'wlan0' : `eth${index}`} name="ifname" value={x.name} onChange={(e) => set({ name: e.target.value })} /></Field>}
              <Field label="MAC-Adresse" wide={plain}><input className={`${field} font-mono`} placeholder="aa:bb:cc:dd:ee:ff" name="mac" value={x.mac} onChange={(e) => set({ mac: e.target.value })} onBlur={() => set((r) => ({ mac: normMac(r.mac) ?? r.mac }))} /></Field>
              <Addresses app={app} x={x} set={set} hostname={hostname} />
              {!isSwitch && <Connection app={app} item={item} x={x} rows={rows} set={set} />}
            </div>
          </div>
        )
      })}
      {item && <p className="text-[12px] text-ink-3">Entfernte IP-Adressen werden beim Speichern gelöscht und sind wieder frei.</p>}
    </section>
  )
}
