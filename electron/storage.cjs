// Dateizugriff ohne Electron-Abhängigkeit, damit er sich testen lässt.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const EMPTY = { format: 'netdoku', version: 2, vlans: [], devices: [], ips: [] }
const MESSAGES = {
  ENOENT: 'Datei nicht gefunden', EACCES: 'Keine Berechtigung', EPERM: 'Keine Berechtigung', EROFS: 'Der Ort ist schreibgeschützt',
  ENOSPC: 'Kein Speicherplatz mehr frei', EISDIR: 'Das ist ein Ordner', ENOTDIR: 'Ein Teil des Pfads ist kein Ordner',
}
const explain = (e, file) => new Error(e instanceof SyntaxError ? `Die Datei enthält kein gültiges JSON: ${file}` : MESSAGES[e.code] ? `${MESSAGES[e.code]}: ${file}` : e.message)

// Atomar schreiben: erst in eine temporäre Datei, dann umbenennen. Nur für den Benutzer lesbar.
function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const target = fs.existsSync(file) ? fs.realpathSync(file) : file
  const tmp = `${target}.tmp`
  fs.writeFileSync(tmp, content, { mode: 0o600, flush: true })
  fs.renameSync(tmp, target)
}

/** Pfadangabe auflösen: ~ ersetzen, bei Ordnern netdoku.json anhängen, sonst Endung .json sicherstellen. */
function resolvePath(input, cwd = process.cwd()) {
  let p = String(input)
  if (p === '~' || p.startsWith('~/')) p = os.homedir() + p.slice(1)
  const full = path.resolve(cwd, p)
  if (p.endsWith('/') || (fs.existsSync(full) && fs.statSync(full).isDirectory())) return path.join(full, 'netdoku.json')
  return full.endsWith('.json') ? full : `${full}.json`
}

function createStorage({ configPath, defaultPath }) {
  let loaded = null // zuletzt gelesener oder geschriebener Inhalt, erkennt Änderungen von aussen

  const readConfig = () => {
    try { return JSON.parse(fs.readFileSync(configPath, 'utf8')) ?? {} } catch { return {} }
  }
  const dataPath = () => readConfig().dataPath || null
  const setPath = (file) => {
    writeAtomic(configPath, JSON.stringify({ ...readConfig(), dataPath: file }, null, 2))
    loaded = null
  }

  function read(file) {
    try {
      const text = fs.readFileSync(file, 'utf8')
      const data = JSON.parse(text)
      if (data?.format !== 'netdoku') throw new Error(`Das ist keine NetDoku-Datei: ${file}`)
      return { text, data }
    } catch (e) { throw explain(e, file) }
  }

  /** Fehlt die Datei, wird das gemeldet und nie stillschweigend leer begonnen. */
  function load() {
    const file = dataPath()
    const info = { path: file, defaultPath, configPath }
    if (!file) return { ...info, data: null, error: null }
    try {
      const { text, data } = read(file)
      loaded = text
      return { ...info, data, error: null }
    } catch (e) { return { ...info, data: null, error: e.message } }
  }

  // Eine Sicherung pro Tag: der Stand vor der ersten Änderung des Tages.
  function backupOncePerDay(file) {
    const d = new Date()
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    const dir = path.join(path.dirname(file), 'backups')
    const target = path.join(dir, `${path.basename(file, '.json')}-${day}.json`)
    if (fs.existsSync(target)) return
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.copyFileSync(file, target)
    fs.chmodSync(target, 0o600)
  }

  // Vor dem Wechsel auf ein neues Dateiformat den alten Stand zusätzlich behalten.
  function backupBeforeUpgrade(file, version) {
    const old = JSON.parse(loaded).version
    if (!(old < version)) return
    const dir = path.join(path.dirname(file), 'backups')
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    writeAtomic(path.join(dir, `${path.basename(file, '.json')}-format${old}-${stamp}.json`), loaded)
  }

  function save(data) {
    const file = dataPath()
    if (!file || loaded === null) throw new Error('Es ist keine Datei geöffnet.')
    try {
      if (fs.readFileSync(file, 'utf8') !== loaded) throw new Error('Die Datei wurde ausserhalb von NetDoku geändert. Bitte neu laden.')
      backupOncePerDay(file)
      backupBeforeUpgrade(file, data.version)
      const text = `${JSON.stringify(data, null, 2)}\n`
      writeAtomic(file, text)
      loaded = text
    } catch (e) { throw explain(e, file) }
  }

  /** mode: 'create' (leer beginnen), 'copy' (Daten mitnehmen), 'open' (bestehende Datei) */
  function setLocation(mode, file) {
    if (mode === 'open') read(file)
    else {
      if (fs.existsSync(file)) throw new Error(`Dort liegt bereits eine Datei: ${file}. Wähle «Bestehende Datei öffnen» oder einen anderen Namen.`)
      const text = mode === 'copy' ? read(dataPath()).text : `${JSON.stringify(EMPTY, null, 2)}\n`
      try { writeAtomic(file, text) } catch (e) { throw explain(e, file) }
    }
    setPath(file)
  }

  /** Angabe beim Start (--data): öffnen oder neu anlegen. */
  const startWith = (file) => setLocation(fs.existsSync(file) ? 'open' : 'create', file)

  return { load, save, setLocation, startWith, dataPath }
}

module.exports = { createStorage, resolvePath, writeAtomic, explain }
