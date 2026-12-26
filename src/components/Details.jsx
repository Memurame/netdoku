import { STATUS } from '../lib/model.js'
import { Button, Card, Empty, LinkButton, Table, Td, VlanLabel, seen } from './ui.jsx'
import { Service } from './Devices.jsx'
import { IpTable, VlanCell } from './Ips.jsx'
import { Front, PortList } from './Switches.jsx'

const none = <span className="text-ink-3">–</span>

/** Kopf wie bei der VLAN-Ansicht: Eckdaten links, Bearbeiten rechts, darunter die Notiz. */
function Head({ facts, note, onEdit }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-[14px] text-ink-2">
        {facts.filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}
        <span className="ml-auto"><Button data-testid="edit" onClick={onEdit}>Bearbeiten</Button></span>
      </div>
      {note && <p className="text-[14px] whitespace-pre-wrap">{note}</p>}
    </>
  )
}

/** Gegenseite eines Interfaces: Switch-Port, anderes Gerät, WLAN oder Internet. */
function Target({ app, iface: i }) {
  const go = i.at ? () => app.go('switches', i.at.switch.id) : i.peerTo ? () => app.go('devices', i.peerTo.device.id) : null
  return (
    <>
      {go ? <LinkButton onClick={go}>{i.connection}</LinkButton> : i.connection || none}
      {i.ssid && <div className="text-[12px] text-ink-3">{i.ssid}</div>}
    </>
  )
}

function Interfaces({ app, title, list }) {
  return (
    <Card title={title} padded={false}>
      <Table head={['Name', 'MAC', 'IP-Adresse', 'VLAN', 'Verbunden mit']}>
        {list.map((i) => (
          <tr key={i.id}>
            <Td>{i.title}</Td>
            <Td className="font-mono text-[13px] whitespace-nowrap">{i.mac || none}</Td>
            <Td className="font-mono text-[13px]">
              {i.ips.map((x) => <div key={x.id}><LinkButton onClick={() => app.go('ips', x.id)}>{x.address}</LinkButton></div>)}
              {i.dhcp && <div className="whitespace-nowrap" title={i.lastIp && `Zuletzt gesehen am ${seen(i)}`}>{i.lastIp} <span className="font-sans text-[12px] text-ink-3">DHCP</span></div>}
              {!i.ips.length && !i.dhcp && none}
            </Td>
            <Td>{i.vlans.length ? i.vlans.map((v) => <div key={v.id}><VlanCell app={app} vlan={v} /></div>) : none}</Td>
            <Td><Target app={app} iface={i} /></Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

export function DeviceDetail({ app, item: d }) {
  const s = d.asSwitch
  return (
    <div data-detail="device" className="flex flex-col gap-5">
      <Head facts={[d.typeName, d.hostname && d.hostname !== d.name && `Hostname ${d.hostname}`, d.label && d.label !== d.name && d.label]} note={d.note} onEdit={() => app.open('device', { item: d })} />
      {s && (
        <Card title="Switch" padded={false}>
          <Table head={['Name', 'Ports']}>
            <tr><Td><LinkButton onClick={() => app.go('switches', s.id)}>{s.name}</LinkButton></Td><Td>{s.used} von {s.ports.length} belegt</Td></tr>
          </Table>
        </Card>
      )}
      <Interfaces app={app} title="Interfaces" list={d.interfaces} />
      <Card title="IP-Adressen" padded={false}>{d.ips.length ? <IpTable app={app} rows={d.ips} withDevice={false} /> : <Empty>Keine feste IP-Adresse erfasst.</Empty>}</Card>
      <Card title="Dienste">{d.services.length ? d.services.map((x, i) => <Service key={i} s={x} />) : <p className="text-[14px] text-ink-3">Keine Dienste erfasst.</p>}</Card>
    </div>
  )
}

export function IpDetail({ app, item: i }) {
  const { vlan, device: d } = i
  return (
    <div data-detail="ip" className="flex flex-col gap-5">
      <Head facts={[STATUS[i.status]]} note={i.note} onEdit={() => app.open('ip', { item: i })} />
      <Card title="VLAN" padded={vlan ? false : undefined}>
        {vlan ? (
          <Table head={['Name', 'Subnetz', 'Gateway']}>
            <tr><Td><VlanCell app={app} vlan={vlan} /></Td><Td className="font-mono text-[13px]">{vlan.cidr}</Td><Td className="font-mono text-[13px]">{vlan.gateway || none}</Td></tr>
          </Table>
        ) : <VlanLabel />}
      </Card>
      <Card title="Gerät" padded={d ? false : undefined}>
        {d ? (
          <Table head={['Name', 'Typ', 'Interface', 'MAC', 'Verbunden mit']}>
            <tr>
              <Td><LinkButton onClick={() => app.go('devices', d.id)}>{d.label || d.name}</LinkButton>{d.label && d.hostname && <div className="text-[12px] text-ink-3">{d.hostname}</div>}</Td>
              <Td>{d.typeName}</Td>
              <Td>{i.iface?.title ?? none}</Td>
              <Td className="font-mono text-[13px]">{i.iface?.mac || none}</Td>
              <Td>{i.iface ? <Target app={app} iface={i.iface} /> : none}</Td>
            </tr>
          </Table>
        ) : <p className="text-[14px] text-ink-3">Kein Gerät verknüpft.</p>}
      </Card>
    </div>
  )
}

export function SwitchDetail({ app, item: s }) {
  const uplinks = s.ports.filter((p) => p.isUplink).map((p) => p.n)
  const d = s.device
  return (
    <div data-detail="switch" className="flex flex-col gap-5">
      <Head facts={[`${s.used} von ${s.ports.length} Ports belegt`, uplinks.length > 0 && `Uplink an Port ${uplinks.join(', ')}`]} note={s.note} onEdit={() => app.open('switch', { item: s })} />
      <Card title="Ports" padded={false}>
        <div className="px-5 pb-5"><Front app={app} item={s} /></div>
        <PortList app={app} item={s} open />
      </Card>
      {d ? (
        <Card title="Gerät" padded={false}>
          <Table head={['Name', 'IP-Adresse', 'VLAN', 'MAC']}>
            <tr>
              <Td><LinkButton onClick={() => app.go('devices', d.id)}>{d.name}</LinkButton></Td>
              <Td className="font-mono text-[13px]">{d.ips.length ? d.ips.map((x) => <div key={x.id}><LinkButton onClick={() => app.go('ips', x.id)}>{x.address}</LinkButton></div>) : none}</Td>
              <Td>{d.vlans.length ? d.vlans.map((v) => <div key={v.id}><VlanCell app={app} vlan={v} /></div>) : none}</Td>
              <Td className="font-mono text-[13px]">{d.mac || none}</Td>
            </tr>
          </Table>
        </Card>
      ) : <Card title="Gerät"><p className="text-[14px] text-ink-3">Kein Gerät verknüpft.</p></Card>}
    </div>
  )
}
