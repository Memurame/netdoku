import { useState } from 'react'
import { parseData } from '../lib/model.js'
import { chooseLocation, exportFile, importFile, showInFolder } from '../lib/storage.js'
import DeviceTypes from './DeviceTypes.jsx'
import { Button, Card, Field, askDelete, field } from './ui.jsx'

export default function Settings({ app }) {
  const [message, setMessage] = useState(null)
  const run = async (fn) => {
    setMessage(null)
    try {
      const text = await fn()
      if (text) setMessage({ text })
    } catch (e) { setMessage({ text: e.message, bad: true }) }
  }
  const move = (mode, text) => run(async () => {
    if (!(await chooseLocation(mode))) return null
    await app.reload()
    return text
  })
  const doImport = () => run(async () => {
    const file = await importFile()
    if (!file) return null
    const next = parseData(file.data)
    const ok = await askDelete({
      title: `«${file.name}» importieren?`, word: 'ersetzen', action: 'Ersetzen',
      message: `Der jetzige Bestand wird ersetzt. Die Datei enthält VLANs: ${next.vlans.length}, Geräte: ${next.devices.length}, IP-Adressen: ${next.ips.length}.`,
    })
    if (!ok) return null
    await app.commit(() => next)
    return 'Import abgeschlossen.'
  })
  return (
    <div className="flex max-w-[820px] flex-col gap-5">
      {message && <p role="status" className={`rounded-xl px-4 py-3 text-[14px] ${message.bad ? 'border border-line bg-surface text-bad' : 'bg-accent-soft text-ink-2'}`}>{message.text}</p>}
      <Card title="Speicherort" subtitle="Alle Daten liegen in dieser Datei auf deinem Rechner.">
        <p data-testid="path" className="mb-4 rounded-lg bg-surface-2 px-3 py-2 font-mono text-[13px] [overflow-wrap:anywhere]">{app.file.path}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" data-testid="copy" onClick={() => move('copy', 'Speicherort geändert. Die alte Datei liegt noch am bisherigen Ort.')}>Ort ändern, Daten mitnehmen …</Button>
          <Button onClick={() => move('open', 'Datei geöffnet.')}>Andere Datei öffnen …</Button>
          <Button onClick={() => move('create', 'Leere Datei angelegt. Die bisherige Datei bleibt erhalten.')}>Leer beginnen …</Button>
          <Button onClick={() => run(showInFolder)}>Im Ordner zeigen</Button>
        </div>
        <p className="mt-4 text-[13px] text-ink-3">Vor der ersten Änderung jedes Tages wird eine Sicherung im Unterordner «backups» abgelegt. Die Datei ist nicht verschlüsselt, speichere keine Passwörter in Notizen.</p>
      </Card>
      <DeviceTypes app={app} />
      <Card title="Export und Import" subtitle="Alle VLANs, Geräte, IP-Adressen und Dienste als JSON">
        <div className="flex gap-2">
          <Button data-testid="export" onClick={() => run(async () => { const f = await exportFile(app.data); return f && `Exportiert nach ${f}` })}>Exportieren …</Button>
          <Button data-testid="import" onClick={doImport}>Importieren …</Button>
        </div>
      </Card>
      <Card title="Darstellung">
        <div className="max-w-[240px]">
          <Field label="Design"><select name="theme" className={field} value={app.theme.mode} onChange={(e) => app.theme.setMode(e.target.value)}><option value="system">Wie das System</option><option value="light">Hell</option><option value="dark">Dunkel</option></select></Field>
        </div>
      </Card>
    </div>
  )
}
