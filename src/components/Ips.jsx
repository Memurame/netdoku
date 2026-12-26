import { useState } from 'react'
import { STATUS } from '../lib/model.js'
import { Button, Card, Empty, LinkButton, Options, Table, Td, VlanLabel, field } from './ui.jsx'

export function VlanCell({ app, vlan }) {
  return vlan ? <LinkButton className="!font-normal" onClick={() => app.go('vlans', vlan.id)}><VlanLabel vlan={vlan} /></LinkButton> : <VlanLabel />
}

/** Bezeichnung zuerst, der Hostname klein darunter. */
function DeviceCell({ app, device: d }) {
  return (
    <>
      <LinkButton onClick={() => app.go('devices', d.id)}>{d.label || d.name}</LinkButton>
      {d.label && d.hostname && <div className="text-[12px] text-ink-3">{d.hostname}</div>}
    </>
  )
}

export function IpTable({ app, rows, withVlan = true, withDevice = true }) {
  return (
    <Table head={['Adresse', ...(withVlan ? ['VLAN'] : []), ...(withDevice ? ['Gerät'] : []), 'Status', 'Notiz']}>
      {rows.map((i) => (
        <tr key={i.id}>
          <Td><LinkButton className="font-mono text-[13px]" onClick={() => (i.lease ? app.go('devices', i.device.id) : app.go('ips', i.id))}>{i.address}</LinkButton></Td>
          {withVlan && <Td><VlanCell app={app} vlan={i.vlan} /></Td>}
          {withDevice && <Td>{i.device ? <DeviceCell app={app} device={i.device} /> : <span className="text-ink-3">–</span>}</Td>}
          <Td>{STATUS[i.status]}</Td>
          <Td className="text-ink-2">{i.note}</Td>
        </tr>
      ))}
    </Table>
  )
}

export default function Ips({ app }) {
  const [q, setQ] = useState('')
  const [vlan, setVlan] = useState('')
  const [status, setStatus] = useState('')
  const needle = q.trim().toLowerCase()
  const rows = app.view.addresses.filter((i) => (!vlan || (vlan === 'none' ? !i.vlan : i.vlan?.id === vlan)) && (!status || i.status === status)
    && `${i.address} ${i.device?.name ?? ''} ${i.device?.label ?? ''} ${i.note}`.toLowerCase().includes(needle))
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <input type="search" name="q" aria-label="Filtern" placeholder="Adresse, Gerät oder Notiz filtern" className={field} value={q} onChange={(e) => setQ(e.target.value)} />
        <select name="vlan" aria-label="VLAN" className={`${field} !w-auto shrink-0`} value={vlan} onChange={(e) => setVlan(e.target.value)}>
          <option value="">Alle VLANs</option>
          {app.view.vlans.map((v) => <option key={v.id} value={v.id}>{v.vid} {v.name}</option>)}
          <option value="none">Ohne VLAN</option>
        </select>
        <select name="status" aria-label="Status" className={`${field} !w-auto shrink-0`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Jeder Status</option><Options of={STATUS} /></select>
      </div>
      <Card padded={false}>
        {rows.length ? <IpTable app={app} rows={rows} />
          : app.view.addresses.length ? <Empty>Kein Eintrag passt zu diesen Filtern.</Empty>
            : <Empty action={<Button variant="primary" onClick={() => app.open('ip')}>Erste IP erfassen</Button>}>Noch keine IP-Adressen erfasst.</Empty>}
      </Card>
    </div>
  )
}
