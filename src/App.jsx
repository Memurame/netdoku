import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { derive, parseData } from './lib/model.js'
import { loadFile, saveFile } from './lib/storage.js'
import { useTheme } from './lib/theme.js'
import { Button, Card, DeleteDialogHost, Dot, Empty, Icon, IconButton } from './components/ui.jsx'
import { DeviceForm, IpForm, VlanForm } from './components/Forms.jsx'
import { VlanDetail, VlanRows } from './components/Vlans.jsx'
import { DeviceDetail, IpDetail, SwitchDetail } from './components/Details.jsx'
import Overview from './components/Overview.jsx'
import Ips from './components/Ips.jsx'
import Devices from './components/Devices.jsx'
import Switches, { PortForm, SwitchForm } from './components/Switches.jsx'
import Topology from './components/Topology.jsx'
import Settings from './components/Settings.jsx'
import Setup from './components/Setup.jsx'
import Search from './components/Search.jsx'
import ScanDialog from './components/ScanDialog.jsx'
import NetworkScan from './components/NetworkScan.jsx'

const NAV = [
  { id: 'overview', label: 'Übersicht', icon: Icon.home },
  { id: 'vlans', label: 'VLANs', icon: Icon.vlan },
  { id: 'ips', label: 'IP-Adressen', icon: Icon.list },
  { id: 'devices', label: 'Geräte', icon: Icon.server },
  { id: 'switches', label: 'Switches', icon: Icon.ports },
  { id: 'topology', label: 'Netzplan', icon: Icon.topology },
  { id: 'settings', label: 'Einstellungen', icon: Icon.gear },
]
// Seiten mit Detailansicht: Einträge, Überschrift, Text falls es den Eintrag nicht mehr gibt
const DETAILS = {
  vlans: { title: (v) => <><Dot color={v.color} />{v.name}</>, gone: 'Dieses VLAN gibt es nicht mehr.', View: ({ app, item }) => <VlanDetail app={app} vlan={item} /> },
  ips: { title: (i) => i.address, gone: 'Diese IP-Adresse gibt es nicht mehr.', View: IpDetail },
  devices: { title: (d) => d.name, gone: 'Dieses Gerät gibt es nicht mehr.', View: DeviceDetail },
  switches: { title: (s) => s.name, gone: 'Diesen Switch gibt es nicht mehr.', View: SwitchDetail },
}
const FORMS = { vlan: VlanForm, ip: IpForm, device: DeviceForm, scan: ScanDialog, network: NetworkScan, switch: SwitchForm, port: PortForm }
const ACTIONS = { overview: ['device', 'Gerät erfassen'], vlans: ['vlan', 'VLAN erfassen'], ips: ['ip', 'IP erfassen'], devices: ['device', 'Gerät erfassen'], switches: ['switch', 'Switch erfassen'] }

export default function App() {
  const [file, setFile] = useState(null)
  const [data, setData] = useState(null)
  // Verlauf der Ansichten, die letzte ist sichtbar
  const [trail, setTrail] = useState([{ id: 'overview', item: null }])
  const page = trail.at(-1)
  const [form, setForm] = useState(null)
  const [searching, setSearching] = useState(false)
  const [saved, setSaved] = useState(false)
  const theme = useTheme()
  const current = useRef(null)

  const reload = useCallback(async () => {
    let res
    let next = null
    try {
      res = await loadFile()
      if (res.data) next = parseData(res.data)
    } catch (e) { res = { ...res, error: e.message } }
    current.current = next
    setSaved(false)
    setData(next)
    setFile(res)
  }, [])
  useEffect(() => { reload() }, [reload])

  // Erst auf die Platte, dann in die Oberfläche: Was angezeigt wird, ist auch gespeichert.
  const commit = async (fn) => {
    const next = fn(current.current)
    await saveFile(next)
    current.current = next
    setData(next)
    setSaved(true)
  }

  const ready = Boolean(data)
  useEffect(() => {
    const on = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (ready && !document.querySelector('dialog[open]')) setSearching(true)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [ready])

  const view = useMemo(() => data && derive(data), [data])
  if (!file) return null
  if (!data) return <Setup file={file} reload={reload} />

  const app = {
    data, view, file, theme, commit, reload,
    go: (id, item = null) => setTrail((t) => (t.at(-1).id === id && t.at(-1).item === item ? t : [...t, { id, item }])),
    open: (type, props = {}) => setForm({ type, props }),
  }
  const detail = page.item && DETAILS[page.id]
  const item = detail && view[page.id].find((x) => x.id === page.item)
  const label = NAV.find((n) => n.id === page.id).label
  // Zur vorherigen Ansicht; inzwischen gelöschte Einträge werden übersprungen
  const back = () => setTrail((t) => {
    const rest = t.slice(0, -1).filter((p) => !p.item || view[p.id].some((x) => x.id === p.item))
    return rest.length ? rest : [{ id: page.id, item: null }]
  })
  const Form = form && FORMS[form.type]
  const action = !page.item && ACTIONS[page.id]
  const counts = { vlans: view.vlans.length, ips: view.addresses.length, devices: view.devices.length, switches: view.switches.length }

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-surface px-3 py-5">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <img src="./icon.svg" alt="" className="size-8" />
          <div>
            <div className="text-[15px] leading-tight font-semibold">NetDoku</div>
            <div className="text-[12px] text-ink-3">Netzwerk-Dokumentation</div>
          </div>
        </div>
        <button type="button" onClick={() => setSearching(true)} className="mb-3 flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[13px] text-ink-3 hover:bg-surface-2">
          {Icon.search} Suchen <kbd className="ml-auto font-sans text-[11px]">Ctrl K</kbd>
        </button>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((n) => (
            <button type="button" key={n.id} data-nav={n.id} aria-current={page.id === n.id ? 'page' : undefined} onClick={() => setTrail([{ id: n.id, item: null }])}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition ${page.id === n.id ? 'bg-accent-soft font-medium text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`}>
              {n.icon}{n.label}<span className="num ml-auto text-[12px] font-normal text-ink-3">{counts[n.id]}</span>
            </button>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1 px-3 text-[12px] text-ink-3">
          {saved && <span>✓ Gespeichert</span>}
          <span>NetDoku v{__APP_VERSION__}</span>
        </div>
      </aside>

      <main key={`${page.id} ${page.item}`} className="min-w-0 flex-1 overflow-y-auto">
        <div className="px-8 py-7">
          <div className="mb-6 flex min-h-9 items-center gap-2">
            {detail && <IconButton title="Zurück" onClick={back}>{Icon.left}</IconButton>}
            <h1 className="flex items-center gap-2.5 text-[22px] font-semibold tracking-tight">{item ? detail.title(item) : label}</h1>
            {action && <Button variant="primary" className="ml-auto" data-testid="add" onClick={() => app.open(action[0])}>{Icon.plus} {action[1]}</Button>}
          </div>
          {file.startError && <p role="alert" className="mb-5 rounded-xl border border-line bg-surface px-4 py-3 text-[14px] text-bad">{file.startError}</p>}
          {detail && (item ? <detail.View app={app} item={item} /> : <Card><Empty>{detail.gone}</Empty></Card>)}
          {!detail && (
            <>
              {page.id === 'overview' && <Overview app={app} />}
              {page.id === 'vlans' && <Card padded={false}><VlanRows app={app} /></Card>}
              {page.id === 'ips' && <Ips app={app} />}
              {page.id === 'devices' && <Devices app={app} />}
              {page.id === 'switches' && <Switches app={app} />}
              {page.id === 'topology' && <Topology app={app} />}
              {page.id === 'settings' && <Settings app={app} />}
            </>
          )}
        </div>
      </main>

      {Form && <Form app={app} {...form.props} onClose={() => setForm(null)} />}
      {searching && <Search app={app} onClose={() => setSearching(false)} />}
      <DeleteDialogHost />
    </div>
  )
}
