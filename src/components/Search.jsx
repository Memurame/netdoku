import { useState } from 'react'
import { STATUS, deviceText } from '../lib/model.js'
import { normMac } from '../lib/net.js'
import { Modal } from './ui.jsx'

function find(view, text) {
  const raw = text.trim().toLowerCase()
  if (!raw) return []
  const needles = [raw, normMac(raw)].filter(Boolean)
  const has = (t) => needles.some((n) => t.toLowerCase().includes(n))
  return [
    ...view.devices.filter((d) => has(deviceText(d))).map((d) => ({
      key: d.id, title: d.name, page: ['devices', d.id],
      sub: [...d.ips.map((i) => i.address), ...d.interfaces.filter((i) => i.dhcp).map((i) => `${i.lastIp} DHCP`.trim()), ...d.services.filter((s) => has(`${s.name} ${s.port ?? ''}`)).map((s) => s.name)].join(', ') || 'Gerät',
    })),
    ...view.vlans.filter((v) => has(`vlan ${v.vid} ${v.name} ${v.cidr} ${v.note}`)).map((v) => ({ key: v.id, title: v.name, sub: `VLAN ${v.vid}, ${v.cidr}`, page: ['vlans', v.id] })),
    ...view.switches.filter((s) => has(`switch ${s.name} ${s.note}`)).map((s) => ({ key: s.id, title: s.name, sub: `Switch, ${s.used} von ${s.ports.length} Ports belegt`, page: ['switches', s.id] })),
    ...view.switches.flatMap((s) => s.ports.filter((p) => has(`${p.label} ${p.mac} ${p.note}`)).map((p) => ({ key: `${s.id}:${p.n}`, title: p.label || `Port ${p.n}`, sub: `${s.name}, Port ${p.n}`, open: ['port', { switchId: s.id, n: p.n }] }))),
    ...view.ips.filter((i) => has(`${i.address} ${i.note}`)).map((i) => ({ key: i.id, title: i.address, sub: i.device?.name ?? (i.note || STATUS[i.status]), page: ['ips', i.id] })),
  ].slice(0, 40)
}

export default function Search({ app, onClose }) {
  const [text, setText] = useState('')
  const [sel, setSel] = useState(0)
  const hits = find(app.view, text)
  const pick = (hit) => {
    if (!hit) return
    onClose()
    if (hit.page) app.go(...hit.page)
    else app.open(...hit.open)
  }
  const onKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); pick(hits[sel]) }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && hits.length) { e.preventDefault(); setSel((sel + step + hits.length) % hits.length) }
  }
  return (
    <Modal label="Suche" onClose={onClose} className="!mt-[12vh] max-w-[600px]">
      <input name="search" aria-label="Suche" placeholder="Hostname, IP, MAC, Dienst oder VLAN" className="w-full border-b border-line bg-transparent px-5 py-4 text-[16px] outline-none placeholder:text-ink-3" value={text} onKeyDown={onKeyDown} onChange={(e) => { setText(e.target.value); setSel(0) }} />
      <div className="max-h-[50vh] overflow-y-auto p-2">
        {hits.map((x, i) => (
          <button type="button" key={x.key} data-hit ref={i === sel ? (el) => el?.scrollIntoView({ block: 'nearest' }) : null} onClick={() => pick(x)} className={`flex w-full justify-between gap-4 rounded-lg px-3 py-2 text-left text-[14px] hover:bg-surface-2 ${i === sel ? 'bg-surface-2' : ''}`}>
            <span className="font-medium">{x.title}</span><span className="truncate text-[13px] text-ink-3">{x.sub}</span>
          </button>
        ))}
        {!hits.length && <p className="px-3 py-8 text-center text-[14px] text-ink-3">{text.trim() ? 'Nichts gefunden.' : 'Tippe, um zu suchen.'}</p>}
      </div>
    </Modal>
  )
}
