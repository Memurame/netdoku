const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { createStorage, resolvePath, writeAtomic, explain } = require('./storage.cjs')
const { runScan, discover, cancelScan } = require('./scan.cjs')

const storage = createStorage({
  configPath: path.join(app.getPath('userData'), 'config.json'),
  defaultPath: path.join(app.getPath('documents'), 'NetDoku', 'netdoku.json'),
})
const JSON_FILTER = [{ name: 'NetDoku (JSON)', extensions: ['json'] }]
let win = null
let startError = null

// Fehler als Wert zurückgeben, damit die Oberfläche die reine Meldung anzeigen kann.
const handle = (channel, fn) => ipcMain.handle(channel, async (_e, ...args) => {
  try { return { ok: true, value: await fn(...args) } } catch (e) { return { ok: false, error: e.message } }
})

handle('data:load', () => {
  const res = storage.load()
  if (startError) { res.startError = startError; startError = null }
  return res
})
handle('data:save', (data) => storage.save(data))

handle('data:location', async (mode, useDefault) => {
  if (!['create', 'copy', 'open'].includes(mode)) throw new Error('Ungültige Auswahl')
  const defaultPath = storage.load().defaultPath
  let file = defaultPath
  if (!useDefault) {
    const res = mode === 'open'
      ? await dialog.showOpenDialog(win, { title: 'NetDoku-Datei öffnen', filters: JSON_FILTER, properties: ['openFile'] })
      : await dialog.showSaveDialog(win, { title: 'Speicherort der NetDoku-Datei', defaultPath, filters: JSON_FILTER, properties: ['createDirectory'] })
    file = mode === 'open' ? res.filePaths[0] : res.filePath
    if (res.canceled || !file) return false
    if (mode !== 'open') file = resolvePath(file)
  }
  storage.setLocation(mode, file)
  return true
})

handle('data:show', () => { if (storage.dataPath()) shell.showItemInFolder(storage.dataPath()) })

handle('data:export', async (data) => {
  const day = new Date().toISOString().slice(0, 10)
  const res = await dialog.showSaveDialog(win, {
    title: 'NetDoku exportieren', filters: JSON_FILTER, properties: ['createDirectory', 'showOverwriteConfirmation'],
    defaultPath: path.join(app.getPath('documents'), `netdoku-export-${day}.json`),
  })
  if (res.canceled || !res.filePath) return null
  const file = resolvePath(res.filePath)
  if (file === storage.dataPath()) throw new Error('Das ist die aktuelle Datei. Bitte einen anderen Namen wählen.')
  try { writeAtomic(file, `${JSON.stringify(data, null, 2)}\n`) } catch (e) { throw explain(e, file) }
  return file
})

handle('data:import', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'NetDoku-Export importieren', filters: JSON_FILTER, properties: ['openFile'] })
  const file = res.filePaths[0]
  if (res.canceled || !file) return null
  try { return { name: path.basename(file), data: JSON.parse(fs.readFileSync(file, 'utf8')) } } catch (e) { throw explain(e, file) }
})

handle('scan:run', (addresses, force, names) => runScan(addresses, force, names))
handle('scan:discover', (cidr) => discover(cidr))
handle('scan:cancel', () => { cancelScan() })

// --data PFAD oder --data=PFAD
function dataArgument(argv) {
  const i = argv.findIndex((a) => a === '--data' || a.startsWith('--data='))
  if (i < 0) return null
  const value = argv[i] === '--data' ? argv[i + 1] : argv[i].slice(7)
  if (!value || value.startsWith('--')) throw new Error('Nach --data fehlt der Pfad.')
  return resolvePath(value)
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    title: 'NetDoku',
    backgroundColor: '#f4f4f1',
    icon: path.join(__dirname, '..', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  // Externe Links im Standardbrowser öffnen, nie in der App
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  if (process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL)
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

// Nur ein Fenster: zwei gleichzeitig offene Kopien könnten sich gegenseitig überschreiben.
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  app.whenReady().then(() => {
    try {
      const file = dataArgument(process.argv)
      if (file) storage.startWith(file)
    } catch (e) { startError = e.message }
    Menu.setApplicationMenu(null)
    createWindow()
  })
  app.on('window-all-closed', () => { cancelScan(); app.quit() })
}
