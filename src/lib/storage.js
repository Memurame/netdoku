// In Electron über die Preload-Brücke, im Browser (npm run dev) in localStorage.
const KEY = 'netdoku'
const browserApi = {
  load: () => ({ path: 'localStorage', defaultPath: 'localStorage', configPath: '–', error: null, data: JSON.parse(localStorage.getItem(KEY) ?? '{"format":"netdoku","version":2}') }),
  save: (data) => localStorage.setItem(KEY, JSON.stringify(data)),
}

async function call(name, ...args) {
  if (!window.netdokuApi) {
    if (!browserApi[name]) throw new Error('Nur in der Desktop-App verfügbar.')
    return browserApi[name](...args)
  }
  const res = await window.netdokuApi[name](...args)
  if (!res.ok) throw new Error(res.error)
  return res.value
}

export const loadFile = () => call('load')
export const saveFile = (data) => call('save', data)
export const chooseLocation = (mode, useDefault) => call('chooseLocation', mode, useDefault)
export const showInFolder = () => call('showInFolder')
export const exportFile = (data) => call('exportFile', data)
export const importFile = () => call('importFile')
export const runScan = (addresses, force, names) => call('runScan', addresses, force, names)
export const discover = (cidr) => call('discover', cidr)
export const cancelScan = () => call('cancelScan')
