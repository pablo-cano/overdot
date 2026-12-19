const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overdotSetup', {
  assistant: data => ipcRenderer.invoke('setup-assistant', data),
  check: data => ipcRenderer.invoke('setup-check', data),
  start: data => ipcRenderer.invoke('setup-start', data),
  open: url => ipcRenderer.invoke('setup-site', url),
});

window.addEventListener('DOMContentLoaded', () => {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  function update() {
    const theme = document.documentElement.dataset.theme;
    ipcRenderer.send('desktop-frame', theme === 'dark' || !theme && scheme.matches);
  }
  new MutationObserver(update).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  scheme.addEventListener('change', update);
  update();
});
