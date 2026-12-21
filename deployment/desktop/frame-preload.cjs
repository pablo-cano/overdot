const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame && location.protocol === 'http:') {
  contextBridge.exposeInMainWorld('overdotDesktop', {
    updateChecks: enabled => ipcRenderer.invoke('desktop-update-checks', enabled),
    localBackup: () => ipcRenderer.invoke('desktop-local-backup'),
    verify: () => ipcRenderer.send('desktop-command', 'verify'),
    backup: () => ipcRenderer.send('desktop-command', 'backup'),
    keys: () => ipcRenderer.send('desktop-command', 'keys'),
    menu: () => ipcRenderer.send('desktop-command', 'menu'),
  });
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-support]');
    if (!link || !event.isTrusted || link.protocol !== 'https:') return;
    event.preventDefault();
    ipcRenderer.send('desktop-support', link.href);
  }, true);
}

window.addEventListener('DOMContentLoaded', () => {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  function redraw() {
    const theme = document.documentElement.dataset.theme;
    ipcRenderer.send('desktop-frame', theme === 'dark' || theme !== 'light' && scheme.matches, document.documentElement.lang);
  }
  new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ['data-theme', 'lang'] });
  scheme.addEventListener('change', redraw);
  redraw();
});
