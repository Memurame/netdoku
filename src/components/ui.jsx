import { useEffect, useRef, useState } from 'react'

export function Card({ title, subtitle, actions, children, className = '', padded = true }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.04)] ${className}`}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-ink-3">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={padded ? `px-5 pb-5 ${title || actions ? '' : 'pt-5'}` : ''}>{children}</div>
    </section>
  )
}

export function Button({ children, variant = 'default', className = '', ...props }) {
  const styles = {
    default: 'border border-line bg-surface hover:bg-surface-2 text-ink',
    primary: 'bg-accent text-white hover:brightness-110 border border-transparent',
    danger: 'border border-line text-bad hover:bg-surface-2',
    destructive: 'border border-transparent bg-bad text-white hover:brightness-110',
  }
  return (
    <button type="button" className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition disabled:opacity-40 ${styles[variant]} ${className}`} {...props}>
      {children}
    </button>
  )
}

export function IconButton({ title, children, className = '', ...props }) {
  return (
    <button type="button" title={title} aria-label={title} className={`grid size-7 shrink-0 place-items-center rounded-md text-ink-3 transition hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-30 ${className}`} {...props}>
      {children}
    </button>
  )
}

export const LinkButton = ({ className = '', ...props }) => <button type="button" className={`text-left font-medium hover:text-accent hover:underline ${className}`} {...props} />

export function Stat({ label, value, hint, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col items-start rounded-2xl border border-line bg-surface px-5 py-4 text-left transition hover:bg-surface-2">
      <div className="text-[13px] text-ink-3">{label}</div>
      <div className="num mt-1 text-[26px] font-semibold tracking-tight">{value}</div>
      <div className="mt-0.5 text-[12px] text-ink-3">{hint}</div>
    </button>
  )
}

export const field = 'w-full min-w-0 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[14px] text-ink outline-none transition placeholder:text-ink-3 focus:border-accent aria-invalid:border-bad'

export function Field({ label, hint, wide, children }) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? 'col-span-2' : ''}`}>
      <span className="text-[13px] text-ink-2">{label}</span>
      {children}
      {hint !== undefined && <span className="min-h-[18px] text-[12px] text-ink-3">{hint}</span>}
    </label>
  )
}

export const Options = ({ of }) => Object.entries(of).map(([k, l]) => <option key={k} value={k}>{l}</option>)

/** Wann die DHCP-Adresse zuletzt gesehen wurde */
export const seen = (d) => new Date(d.lastSeen).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })

// Schwarz oder weiss, je nachdem was auf der VLAN-Farbe lesbar ist
export const inkOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#000' : '#fff'
}

export const Dot = ({ color }) => <span className="inline-block size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />

export const VlanLabel = ({ vlan }) => vlan
  ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Dot color={vlan.color} />{vlan.vid} {vlan.name}</span>
  : <span className="whitespace-nowrap text-warn">ohne VLAN</span>

export const Empty = ({ children, action }) => (
  <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-[14px] text-ink-3"><p>{children}</p>{action}</div>
)

export const Td = ({ children, className = '' }) => <td className={`px-5 py-2.5 align-top ${className}`}>{children}</td>
export const Table = ({ head, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-[14px]">
      <thead><tr>{head.map((x, i) => <th key={i} className="border-b border-line px-5 py-2 text-left text-[13px] font-medium whitespace-nowrap text-ink-3">{x}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  </div>
)

/** Natives <dialog>: Fokus bleibt im Fenster, Escape schliesst. */
export function Modal({ onClose, label, className = 'max-w-[680px]', children }) {
  const ref = useRef(null)
  useEffect(() => { if (!ref.current.open) ref.current.showModal() }, [])
  return (
    <dialog ref={ref} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose() }} onClose={onClose} className={`m-auto w-full overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/50 ${className}`}>
      <div className="max-h-[calc(100vh-50px)] overflow-y-auto">{children}</div>
    </dialog>
  )
}

// Lösch-Bestätigung wie im Budget-Planer: das Wort «löschen» muss eingetippt werden.
let openDelete = null
export const askDelete = (req) => new Promise((resolve) => openDelete({ ...req, resolve }))

export function DeleteDialogHost() {
  const [req, setReq] = useState(null)
  const [text, setText] = useState('')
  useEffect(() => { openDelete = (r) => { setText(''); setReq(r) } }, [])
  if (!req) return null
  const { word = 'löschen', action = 'Löschen' } = req
  const done = (ok) => { setReq(null); req.resolve(ok) }
  const ready = text.trim().toLowerCase() === word
  return (
    <Modal label={req.title} className="max-w-[440px]" onClose={() => done(false)}>
      <form className="flex flex-col gap-4 p-6" onSubmit={(e) => { e.preventDefault(); if (ready) done(true) }}>
        <h2 className="text-[17px] font-semibold tracking-tight">{req.title}</h2>
        <p className="text-[14px] text-ink-2">{req.message}</p>
        <Field label={`Zum Bestätigen «${word}» eintippen`}><input className={field} name="confirm" value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button onClick={() => done(false)}>Abbrechen</Button>
          <Button type="submit" variant="destructive" disabled={!ready}>{action}</Button>
        </div>
      </form>
    </Modal>
  )
}

const small = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }
const nav = { ...small, width: 18, height: 18, viewBox: '0 0 20 20', strokeWidth: 1.5 }
export const Icon = {
  plus: <svg {...small}><path d="M8 3v10M3 8h10" /></svg>,
  x: <svg {...small}><path d="M4 4l8 8M12 4l-8 8" /></svg>,
  left: <svg {...small}><path d="M10 4L6 8l4 4" /></svg>,
  right: <svg {...small}><path d="M6 4l4 4-4 4" /></svg>,
  search: <svg {...small}><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>,
  home: <svg {...nav}><path d="M3 9l7-6 7 6v8H3V9z" /><path d="M8 17v-5h4v5" /></svg>,
  vlan: <svg {...nav}><rect x="7" y="2.5" width="6" height="5" rx="1" /><rect x="2.5" y="12.5" width="5" height="5" rx="1" /><rect x="12.5" y="12.5" width="5" height="5" rx="1" /><path d="M10 7.5V10M5 12.5V10h10v2.5" /></svg>,
  topology: <svg {...nav}><circle cx="4.5" cy="10" r="2" /><circle cx="15.5" cy="4.5" r="2" /><circle cx="15.5" cy="15.5" r="2" /><path d="M6.3 9.1l7.4-3.7M6.3 10.9l7.4 3.7" /></svg>,
  ports: <svg {...nav}><rect x="2.5" y="5.5" width="15" height="9" rx="1.5" /><path d="M5.5 8.5v3M8.5 8.5v3M11.5 8.5v3M14.5 8.5v3" /></svg>,
  list: <svg {...nav}><path d="M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01" /></svg>,
  server: <svg {...nav}><rect x="3" y="3.5" width="14" height="5.5" rx="1.5" /><rect x="3" y="11" width="14" height="5.5" rx="1.5" /><path d="M6 6.2h.01M6 13.7h.01" /></svg>,
  gear: <svg {...nav}><circle cx="10" cy="10" r="2.5" /><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" /></svg>,
}
