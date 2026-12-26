import { useState } from 'react'
import { LINKS, deviceText, setLink } from '../lib/model.js'
import { Button, Card, Empty, LinkButton, Table, Td, VlanLabel, field, seen } from './ui.jsx'
import { VlanCell } from './Ips.jsx'

export function Service({ s }) {
  const cls = 'mr-1 mb-1 inline-block whitespace-nowrap rounded-md bg-surface-2 px-2 py-0.5 text-[12.5px]'
  const text = <>{s.name}{s.port && <span className="num text-ink-3"> {s.port}{s.proto !== 'tcp' && `/${s.proto}`}</span>}</>
  return s.url ? <a className={`${cls} text-accent hover:underline`} href={s.url} title={[s.note, s.url].filter(Boolean).join(', ')} target="_blank" rel="noreferrer">{text} ↗</a> : <span className={cls} title={s.note}>{text}</span>
}

/** Mehrere ausgewählte Geräte gemeinsam auf LAN oder WLAN setzen. */
function BulkBar({ app, ids, onDone }) {
  const [link, setLinkType] = useState('wlan')
  const [ssid, setSsid] = useState('')
  const [error, setError] = useState(null)
  const picked = app.view.devices.filter((d) => ids.includes(d.id))
  const many = picked.filter((d) => d.interfaces.length > 1).length
  const ports = link === 'wlan' ? picked.filter((d) => d.interfaces.length === 1 && d.switchPorts.length).length : 0
  const apply = async () => {
    setError(null)
    try { await app.commit((d) => setLink(d, ids, { link, ssid })); onDone() } catch (e) { setError(e.message) }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft px-4 py-2.5 text-[14px]">
      <span className="num mr-2 font-medium">{ids.length} ausgewählt</span>
      <select name="bulk-link" aria-label="Verbindung" className={`${field} !w-auto`} value={link} onChange={(e) => setLinkType(e.target.value)}><option value="wlan">WLAN</option><option value="lan">LAN</option></select>
      {link === 'wlan' && (
        <input aria-label="SSID" placeholder="SSID (optional)" className={`${field} !w-44`} value={ssid} onChange={(e) => setSsid(e.target.value)} />
      )}
      <Button variant="primary" data-testid="bulk" onClick={apply}>Verbindung setzen</Button>
      <Button onClick={onDone}>Auswahl aufheben</Button>
      {ports > 0 && <span className="w-full text-[13px] text-warn">Geräte mit Switch-Port: {ports}. Deren Ports werden frei.</span>}
      {many > 0 && <span className="w-full text-[13px] text-warn">Geräte mit mehreren Interfaces: {many}. Sie bleiben unverändert, stelle sie einzeln um.</span>}
      {error && <span role="alert" className="w-full text-bad">{error}</span>}
    </div>
  )
}

export default function Devices({ app }) {
  const [q, setQ] = useState('')
  const [vlan, setVlan] = useState('')
  const [type, setType] = useState('')
  const [link, setLinkFilter] = useState('')
  const [picked, setPicked] = useState([])
  const needle = q.trim().toLowerCase()
  const rows = app.view.devices.filter((d) => (!type || d.type === type) && (!link || (link === 'none' ? !d.links.length : d.links.includes(link))) && (!vlan || d.vlans.some((v) => v.id === vlan)) && deviceText(d).includes(needle))
  // Nur sichtbare Geräte gelten als ausgewählt
  const ids = rows.filter((d) => picked.includes(d.id)).map((d) => d.id)
  const all = ids.length > 0 && ids.length === rows.length
  const box = (props) => <input type="checkbox" className="mt-1 accent-(--accent)" {...props} />
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <input type="search" name="q" aria-label="Filtern" placeholder="Hostname, IP, MAC oder Dienst filtern" className={field} value={q} onChange={(e) => setQ(e.target.value)} />
        <select name="vlan" aria-label="VLAN" className={`${field} !w-auto shrink-0`} value={vlan} onChange={(e) => setVlan(e.target.value)}>
          <option value="">Alle VLANs</option>
          {app.view.vlans.map((v) => <option key={v.id} value={v.id}>{v.vid} {v.name}</option>)}
        </select>
        <select name="type" aria-label="Typ" className={`${field} !w-auto shrink-0`} value={type} onChange={(e) => setType(e.target.value)}><option value="">Alle Typen</option>{app.view.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <select name="link" aria-label="Verbindung" className={`${field} !w-auto shrink-0`} value={link} onChange={(e) => setLinkFilter(e.target.value)}><option value="">Alle Verbindungen</option><option value="lan">{LINKS.lan}</option><option value="wlan">{LINKS.wlan}</option><option value="internet">{LINKS.internet}</option><option value="none">{LINKS['']}</option></select>
      </div>
      {ids.length > 0 && <BulkBar app={app} ids={ids} onDone={() => setPicked([])} />}
      <Card padded={false}>
        {rows.length ? (
          <Table head={[box({ key: 'all', 'aria-label': 'Alle auswählen', checked: all, onChange: () => setPicked(all ? [] : rows.map((d) => d.id)) }), 'Gerät', 'IP / MAC', 'VLAN', 'Anschluss', 'Dienste', '']}>
            {rows.map((d) => (
              <tr key={d.id}>
                <Td className="!pr-0">{box({ 'data-pick': d.name, 'aria-label': `${d.name} auswählen`, checked: ids.includes(d.id), onChange: () => setPicked((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id])) })}</Td>
                <Td><LinkButton className="whitespace-nowrap" onClick={() => app.go('devices', d.id)}>{d.name}</LinkButton><div className="text-[12px] text-ink-3">{[d.label !== d.name && d.label, d.typeName].filter(Boolean).join(', ')}</div></Td>
                <Td className="font-mono text-[13px]">
                  {d.interfaces.map((i) => (
                    <div key={i.id} className={d.interfaces.length > 1 ? 'mb-1.5 last:mb-0' : ''}>
                      {d.interfaces.length > 1 && <div className="font-sans text-[12px] text-ink-2">{i.title}</div>}
                      {i.ips.map((x) => <div key={x.id}>{x.address}</div>)}
                      {i.dhcp && <div className="whitespace-nowrap" title={i.lastIp && `Zuletzt gesehen am ${seen(i)}`}>{i.lastIp} <span className="font-sans text-[12px] text-ink-3">DHCP</span></div>}
                      <div className="text-[12px] whitespace-nowrap text-ink-3">{i.mac}</div>
                    </div>
                  ))}
                </Td>
                <Td>{d.vlans.map((v) => <div key={v.id}><VlanCell app={app} vlan={v} /></div>)}{d.ips.some((i) => !i.vlan) && <VlanLabel />}</Td>
                <Td className="text-[13px]">
                  {d.asSwitch ? d.connection : d.interfaces.filter((i) => i.connection).map((i) => (
                    <div key={i.id}>{d.interfaces.length > 1 && <span className="text-ink-3">{i.title}: </span>}{i.connection}{i.ssid && <div className="text-[12px] text-ink-3">{i.ssid}</div>}</div>
                  ))}
                </Td>
                <Td>{d.services.map((s, i) => <Service key={i} s={s} />)}</Td>
                <Td className="text-right">{(d.ips.length > 0 || d.dhcp) && <Button data-scan={d.name} onClick={() => app.open('scan', { deviceId: d.id })}>Scannen</Button>}</Td>
              </tr>
            ))}
          </Table>
        ) : app.view.devices.length ? <Empty>Kein Gerät passt zu diesen Filtern.</Empty>
          : <Empty action={<Button variant="primary" onClick={() => app.open('device')}>Erstes Gerät erfassen</Button>}>Noch keine Geräte erfasst.</Empty>}
      </Card>
    </div>
  )
}
