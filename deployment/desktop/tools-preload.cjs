const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  load: () => ipcRenderer.invoke('desktop-tools-load'),
  save: data => ipcRenderer.invoke('desktop-tools-save', data),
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
