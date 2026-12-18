const { app, BrowserWindow, dialog, Menu, safeStorage, session } = require('electron');
const { fork } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, isAbsolute } = require('node:path');
const { gateway } = require('./gateway.cjs');
const labels = require('./messages.json');

process.umask(0o077);
app.setName('Overdot Community');
const data = process.env.XDG_DATA_HOME;
const root = join(data && isAbsolute(data) ? data : join(homedir(), '.local/share'), 'overdot-community-desktop');
const profile = join(root, 'personal');
const runtime = join(process.resourcesPath, 'runtime');
const hex = () => randomBytes(32).toString('hex');
const capability = hex();
const ownerKey = hex();
let window, server, child, partition, t;
let stage = 'preparing';
let failure;
let quitting = false;
let confirming = false;
let restart = false;
let done = false;

function privateDirectory(path) {
  mkdirSync(path, { mode: 0o700, recursive: true });
  const stat = lstatSync(path);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077) || realpathSync(path) !== path)
    throw Error('Invalid private directory');
}

function writePrivate(path, contents) {
  const part = path + '.' + hex();
  writeFileSync(part, contents, { flag: 'wx', mode: 0o600 });
  renameSync(part, path);
}

async function authSecret() {
  const file = join(profile, 'session-key');
  try {
    if (await safeStorage.isAsyncEncryptionAvailable() &&
        !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend())) {
      if (existsSync(file)) {
        const { result } = await safeStorage.decryptStringAsync(readFileSync(file));
        if (/^[a-f0-9]{64}$/u.test(result)) return { secret: result, remember: true };
      } else {
        const secret = hex();
        writePrivate(file, await safeStorage.encryptStringAsync(secret));
        return { secret, remember: true };
      }
    }
  } catch {}
  return { secret: hex(), remember: false };
}

const stages = ['database', 'files', 'web', 'worker'];
function splash(current) {
  if (!window || window.isDestroyed()) return;
  const rows = stages.map((item, index) => {
    const complete = index < stages.indexOf(current);
    return '<li class="' + (complete ? 'done' : item === current ? 'now' : '') + '"><i></i>' + t[item] + '</li>';
  }).join('');
  const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>Overdot Community</title><style>
    :root{color-scheme:light dark}body{display:grid;place-items:center;min-height:100vh;margin:0;font:15px system-ui}
    main{width:330px}strong{font-size:23px;letter-spacing:-1px;display:flex;align-items:center;gap:9px}
    strong:before{content:'••';text-align:center;line-height:28px;letter-spacing:1px;color:Canvas;background:CanvasText;width:28px;height:28px;border-radius:100%;font-size:16px}
    h1{font-size:24px;letter-spacing:-.7px;margin:32px 0 16px}ul{padding:0}li{list-style:none;padding:9px 0;opacity:.62;display:flex;align-items:center;gap:12px}
    i{display:block;width:9px;height:9px;border-radius:50%;border:1px solid currentColor}.done i{background:#269e70;border-color:#269e70}.now{opacity:1;font-weight:650}.now i{background:currentColor}
    </style><main><strong>overdot</strong><h1>${current === 'closing' ? t.closing : t.preparing}</h1>
    ${current === 'closing' ? '' : '<ul>' + rows + '</ul>'}</main>`;
  window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page)).catch(() => {});
}

function protect(view, ses, origin) {
  const local = url => new URL(url).origin === origin;
  view.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const event of ['will-navigate', 'will-redirect']) view.on(event, (e, url) => {
    if (!local(url)) e.preventDefault();
  });
  view.on('will-attach-webview', event => event.preventDefault());
  ses.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest((details, answer) => {
    const url = new URL(details.url);
    answer({ cancel: !local(details.url) && !['data:', 'about:'].includes(url.protocol) });
  });
  ses.webRequest.onBeforeSendHeaders((details, answer) => {
    if (details.url.startsWith('data:') || details.url === 'about:blank') return answer({});
    if (!local(details.url) || details.webContentsId !== view.id || quitting) return answer({ cancel: true });
    const headers = details.requestHeaders;
    headers['X-Overdot-Desktop'] = capability;
    answer({ requestHeaders: headers });
  });
  ses.on('will-download', (event, item, source) => {
    if (source !== view || !local(item.getURL()) || !local(source.getURL())) event.preventDefault();
  });
}

function stop() {
  if (quitting) return;
  quitting = true;
  stage = 'closing';
  splash(stage);
  if (child?.connected) child.send('stop');
  else finish();
}

async function finish() {
  if (done) return;
  done = true;
  if (failure && t) {
    const result = await dialog.showMessageBox({
      type: 'error', title: app.name, message: t[failure], detail: t.failed,
      buttons: [t.quit, t.retry], defaultId: 1, cancelId: 0,
    });
    restart = result.response === 1;
  }
  if (partition) await partition.cookies.flushStore().catch(() => {});
  if (window && !window.isDestroyed()) window.destroy();
  server?.close();
  if (restart) app.relaunch();
  app.exit(failure ? 1 : 0);
}

async function requestClose() {
  if (confirming || quitting || done) return;
  if (stage !== 'ready' || !child?.connected) return stop();
  confirming = true;
  const busy = await new Promise(resolve => {
    const timer = setTimeout(() => reply({ busy: true }), 5500);
    function reply(message) {
      if (typeof message.busy !== 'boolean') return;
      clearTimeout(timer);
      child.off('message', reply);
      resolve(message.busy);
    }
    child.on('message', reply);
    child.send('busy');
  });
  if (busy && !done) {
    const result = await dialog.showMessageBox(window, { type: 'question', message: t.busy,
      buttons: [t.wait, t.quit], defaultId: 0, cancelId: 0 });
    if (result.response !== 1) { confirming = false; return; }
  }
  stop();
}

async function start() {
  const locale = app.getLocale().split('-')[0];
  const lang = labels[locale] ? locale : 'en';
  t = labels[lang];
  privateDirectory(profile);
  const statePath = join(profile, 'port');
  const preferred = existsSync(statePath) ? Number(readFileSync(statePath, 'utf8')) : 0;
  if (!Number.isInteger(preferred) || preferred < 0 || preferred > 65535 ||
      (preferred && (preferred < 1024 || !existsSync(join(profile, 'store/profile.json'))))) throw Error('Profile mismatch');
  server = await gateway(preferred, capability, ownerKey);
  const { secret, remember } = await authSecret();
  partition = session.fromPartition(remember ? 'persist:personal' : 'personal', { cache: false });
  if (preferred && preferred !== server.port) await partition.clearStorageData();
  const url = server.origin;
  const language = await partition.cookies.get({ url, name: 'overdot_locale' });
  if (!language.length) await partition.cookies.set({ url, name: 'overdot_locale', value: lang, path: '/',
    httpOnly: true, sameSite: 'lax', expirationDate: Date.now() / 1000 + 365 * 86400 });
  else if (Object.hasOwn(labels, language[0].value)) t = labels[language[0].value];
  window = new BrowserWindow({
    title: app.name, width: 1240, height: 830, minWidth: 720, minHeight: 610, autoHideMenuBar: true,
    icon: join(__dirname, 'icon.png'),
    webPreferences: { session: partition, nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, webviewTag: false, devTools: false, spellcheck: false, navigateOnDragDrop: false },
  });
  protect(window.webContents, partition, url);
  window.on('close', event => { event.preventDefault(); requestClose(); });
  window.webContents.once('render-process-gone', () => {
    if (!quitting && !done) { failure = 'web'; stop(); }
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Overdot', submenu: [
    { label: t.services, accelerator: 'Ctrl+Shift+I', click: () => dialog.showMessageBox(window, {
      title: app.name, message: t.services,
      detail: stages.map(item => t[item] + '  ·  ' + (stage === 'ready' ? t.ready : t[stage])).join('\n') + '\n\n' + profile,
    }) },
    { label: t.quit, accelerator: 'Ctrl+Q', click: requestClose },
  ] }]));
  splash(stage);
  child = fork(join(runtime, 'services.mjs'), [], {
    cwd: runtime, execPath: join(runtime, 'node'), execArgv: [], env: { PROFILE: profile },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  child.on('error', () => { failure = 'preparing'; if (child.pid) stop(); else finish(); });
  child.once('exit', code => {
    if (!quitting || code) failure ??= stages.includes(stage) ? stage : 'database';
    finish();
  });
  child.on('message', message => {
    if (message.failure) {
      failure = message.failure;
      quitting = true;
      splash('closing');
      return;
    }
    if (quitting || !message.stage) return;
    stage = message.stage;
    if (stage !== 'ready') return splash(stage);
    try {
      writePrivate(statePath, String(server.port));
      server.connect(message.webSocket);
      window.loadURL(url + '/sign-in').catch(() => { if (!quitting) { failure = 'web'; stop(); } });
    } catch { failure = 'web'; stop(); }
  });
  child.send({ origin: url, secret, ownerKey, remember });
}

privateDirectory(root);
app.setPath('userData', root);
app.setPath('sessionData', root);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });
  app.on('before-quit', event => { if (!done) { event.preventDefault(); requestClose(); } });
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  app.whenReady().then(start).catch(() => { failure = 'preparing'; stop(); });
}
