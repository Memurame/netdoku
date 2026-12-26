import { Button, Card, LinkButton, Stat } from './ui.jsx'
import { VlanRows } from './Vlans.jsx'

export default function Overview({ app }) {
  const { vlans, devices, ips, addresses, serviceCount } = app.view
  const orphans = ips.filter((i) => !i.vlan)
  const count = (s) => addresses.filter((i) => i.status === s).length
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-4 gap-4">
        <Stat label="VLANs" value={vlans.length} hint={`${vlans.filter((v) => v.ips.length).length} mit erfassten IPs`} onClick={() => app.go('vlans')} />
        <Stat label="IP-Adressen" value={addresses.length} hint={`${count('reserviert')} reserviert, ${count('dhcp')} DHCP`} onClick={() => app.go('ips')} />
        <Stat label="Geräte" value={devices.length} hint={`${devices.filter((d) => !d.ips.length && !d.dhcp).length} ohne IP`} onClick={() => app.go('devices')} />
        <Stat label="Dienste" value={serviceCount} hint={`Geräte mit Diensten: ${devices.filter((d) => d.services.length).length}`} onClick={() => app.go('devices')} />
      </div>
      <Card title="Belegung" subtitle="Lage der erfassten Adressen im jeweiligen Subnetz" padded={false}><VlanRows app={app} /></Card>
      {orphans.length > 0 && (
        <Card title={`${orphans.length} ${orphans.length === 1 ? 'IP-Adresse' : 'IP-Adressen'} ohne passendes Subnetz`} subtitle="Erfasse ein VLAN mit passendem Subnetz, dann werden sie automatisch zugeordnet.">
          <div className="flex flex-wrap items-center gap-2">
            {orphans.slice(0, 30).map((i) => <Button key={i.id} className="font-mono" onClick={() => app.go('ips', i.id)}>{i.address}</Button>)}
            {orphans.length > 30 && <LinkButton className="text-[13px]" onClick={() => app.go('ips')}>alle anzeigen</LinkButton>}
          </div>
        </Card>
      )}
    </div>
  )
}
