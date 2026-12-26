import { useState } from 'react'
import { chooseLocation } from '../lib/storage.js'
import { Button, Card } from './ui.jsx'

/** Erster Start, oder die gemerkte Datei lässt sich nicht öffnen. */
export default function Setup({ file, reload }) {
  const [error, setError] = useState(null)
  const choose = async (mode, useDefault) => {
    setError(null)
    try { if (await chooseLocation(mode, useDefault)) await reload() } catch (e) { setError(e.message) }
  }
  return (
    <div className="mx-auto flex max-w-[600px] flex-col gap-5 px-6 py-[12vh]">
      <div className="flex items-center gap-3"><img src="./icon.svg" alt="" className="size-10" /><h1 className="text-[22px] font-semibold tracking-tight">{file.error ? 'Datei nicht verfügbar' : 'Wo sollen die Daten liegen?'}</h1></div>
      {file.error ? (
        <Card>
          <p className="text-[14px] text-bad [overflow-wrap:anywhere]">{file.error}</p>
          <p className="mt-2 mb-4 text-[14px] text-ink-2">Liegt die Datei auf einem Laufwerk, hänge es ein und versuche es erneut.</p>
          <Button variant="primary" onClick={reload}>Erneut versuchen</Button>
        </Card>
      ) : (
        <Card>
          <p className="text-[14px] text-ink-2">NetDoku speichert alles in einer Datei auf diesem Rechner. Du kannst den Ort später in den Einstellungen ändern.</p>
          <p className="my-4 rounded-lg bg-surface-2 px-3 py-2 font-mono text-[13px] [overflow-wrap:anywhere]">{file.defaultPath}</p>
          <Button variant="primary" onClick={() => choose('create', true)}>Hier anlegen</Button>
        </Card>
      )}
      {(error || file.startError) && <p role="alert" className="text-[14px] text-bad [overflow-wrap:anywhere]">{error || file.startError}</p>}
      <div className="flex gap-2">
        <Button onClick={() => choose('create')}>{file.error ? 'Neue Datei anlegen …' : 'Anderen Ort wählen …'}</Button>
        <Button onClick={() => choose('open')}>Bestehende Datei öffnen …</Button>
      </div>
    </div>
  )
}
