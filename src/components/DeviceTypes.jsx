import { useState } from 'react'
import { FALLBACK_TYPE, LOCKED_TYPES, removeType, saveType } from '../lib/model.js'
import { Button, Card, Icon, IconButton, askDelete, field } from './ui.jsx'

/** Name übernimmt bei Enter oder beim Verlassen, Escape verwirft. */
function TypeRow({ type, count, onRename, onRemove }) {
  const [text, setText] = useState(type.name)
  const locked = LOCKED_TYPES.includes(type.id)
  const commit = async () => { if (text.trim() !== type.name && !(await onRename(text))) setText(type.name) }
  return (
    <div className="flex items-center gap-3 py-1.5">
      <input data-type={type.id} disabled={locked} aria-label={`Typ ${type.name}`} className={`${field} max-w-[280px] disabled:opacity-60`} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setText(type.name) }} />
      <span className="num flex-1 text-[13px] text-ink-3">{count === 1 ? '1 Gerät' : `${count} Geräte`}</span>
      {locked ? <span className="text-[12px] text-ink-3">Gesperrt</span> : <IconButton title={`${type.name} löschen`} onClick={onRemove}>{Icon.x}</IconButton>}
    </div>
  )
}

export default function DeviceTypes({ app }) {
  const [name, setName] = useState('')
  const [error, setError] = useState(null)
  const { types, devices } = app.view
  const run = async (fn) => {
    setError(null)
    try { await app.commit(fn); return true } catch (e) { setError(e.message); return false }
  }
  const count = (id) => devices.filter((d) => d.type === id).length
  const remove = async (t) => {
    const n = count(t.id)
    const fallback = types.find((x) => x.id === FALLBACK_TYPE).name
    if (await askDelete({ title: `Typ «${t.name}» löschen?`, message: n ? `Betroffene Geräte: ${n}. Sie erhalten den Typ «${fallback}».` : 'Kein Gerät verwendet diesen Typ.' })) run((d) => removeType(d, t.id))
  }
  return (
    <Card title="Gerätetypen" subtitle="Diese Typen stehen beim Erfassen eines Geräts zur Auswahl.">
      <div className="divide-y divide-line">
        {types.map((t) => <TypeRow key={`${t.id}-${t.name}`} type={t} count={count(t.id)} onRename={(text) => run((d) => saveType(d, text, t.id))} onRemove={() => remove(t)} />)}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run((d) => saveType(d, name))) setName('') }}>
        <input name="newtype" aria-label="Neuer Typ" placeholder="Neuer Typ, z. B. Kamera" className={`${field} max-w-[280px]`} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={!name.trim()}>{Icon.plus} Hinzufügen</Button>
      </form>
      {error && <p role="alert" className="mt-3 text-[14px] text-bad">{error}</p>}
    </Card>
  )
}
