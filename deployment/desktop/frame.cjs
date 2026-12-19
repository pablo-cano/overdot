const { ipcMain, nativeTheme } = require('electron');
const { dirname, join } = require('node:path');

const mac = process.platform === 'darwin';
const overlay = dark => ({ height: 32, color: '#00000000', symbolColor: dark ? '#eeeeee' : '#212124' });

function frame() {
  return {
    icon: process.platform === 'win32' ? join(dirname(process.execPath), 'overdot.ico') : join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: mac ? true : overlay(nativeTheme.shouldUseDarkColors),
  };
}

function decorate(target, locale) {
  target.removeMenu();
  const view = target.webContents;
  function update(event, dark, lang) {
    if (event.sender !== view || event.senderFrame !== view.mainFrame || typeof dark !== 'boolean') return;
    if (!mac) target.setTitleBarOverlay(overlay(dark));
    locale?.(lang);
  }
  ipcMain.on('desktop-frame', update);
  target.once('closed', () => ipcMain.off('desktop-frame', update));
  view.on('dom-ready', () => {
    const inset = mac ? 'padding-left: 92px' : 'padding-right: 158px';
    view.insertCSS(`
      body::before { content:""; position:fixed; top:0; left:0; right:0; height:10px; z-index:40; app-region:drag; }
      :is(#root>header,.landing>header,.archive-desktop-bar,.archive-mobile-bar,.archive-rail-brand-row) { app-region:drag }
      :is(a,button,input,textarea,select,summary,[role=button],[data-radix-popper-content-wrapper]) { app-region:no-drag }
      #root>header,.landing>header,.archive-desktop-bar,.archive-mobile-bar { ${inset} !important }
      ${mac ? '.archive-desktop-rail {padding-top:26px}' : ''}
      body:has(.studio-chat) .studio-chat {padding-top:32px}
      body:not(.splash):not(:has(.landing,.archive-workspace,#root)) {padding-top:32px}
      .splash::before {height:42px}
      .sheet-window {padding-top:16px}
    `).catch(() => {});
  });
}

module.exports = { frame, decorate };
