const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overdotSetup', {
  check: data => ipcRenderer.invoke('setup-check', data),
  start: data => ipcRenderer.invoke('setup-start', data),
  open: url => ipcRenderer.invoke('setup-site', url),
});
