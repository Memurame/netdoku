const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('netdokuApi', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  chooseLocation: (mode, useDefault = false) => ipcRenderer.invoke('data:location', mode, useDefault),
  showInFolder: () => ipcRenderer.invoke('data:show'),
  exportFile: (data) => ipcRenderer.invoke('data:export', data),
  importFile: () => ipcRenderer.invoke('data:import'),
  runScan: (addresses, force, names) => ipcRenderer.invoke('scan:run', addresses, force, names),
  discover: (cidr) => ipcRenderer.invoke('scan:discover', cidr),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
})
