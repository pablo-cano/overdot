const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  load: () => ipcRenderer.invoke('desktop-tools-load'),
  save: data => ipcRenderer.invoke('desktop-tools-save', data),
});
