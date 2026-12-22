const { frame, decorate } = require('./frame.cjs');
const platform = require('./platform.cjs');
const { app, BrowserWindow, dialog, ipcMain, shell, Menu, safeStorage, session } = require('electron');
const { fork, execFile } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { join, isAbsolute } = require('node:path');
const { gateway } = require('./gateway.cjs');
const labels = require('./messages.json');

process.umask(0o077);
app.setName('Overdot Community');
const modelId = 'dev.overdot.Community';
if (platform.windows && !process.windowsStore) app.setAppUserModelId(modelId);
const data = process.env.XDG_DATA_HOME;
const root = join(platform.windows ? process.env.LOCALAPPDATA : process.platform === 'darwin' ? app.getPath('appData') :
  data && isAbsolute(data) ? data : join(homedir(), '.local/share'), 'overdot-community-desktop');
let profile = join(root, 'personal');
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

const choiceFile = join(root, 'connection-mode');
const encryptedFile = join(root, 'connection-secret');
const chooseAgain = join(root, 'choose-on-start');
let selectedLanguage, selectedTheme, external, picker, pendingConfig, checking = false;

function setupSource(event) {
  return picker && event.sender === picker.webContents && event.senderFrame === picker.webContents.mainFrame;
}

function verifyDatabase(data, check) {
  return new Promise(resolve => {
    const dir = join(runtime, 'worker');
    const program = execFile(join(runtime, platform.node), ['--import', 'tsx', 'node_modules/@overdot/db/src/installation-cli.ts'], {
      cwd: dir, timeout: check ? 25000 : 180000, maxBuffer: 16384, windowsHide:true, env: { ...platform.base, NODE_ENV: 'production' },
    }, (error, output) => {
      try { resolve(error ? { ok:false, reason:'failed' } : JSON.parse(output)); }
      catch { resolve({ ok:false, reason:'failed' }); }
    });
    program.stdin.on('error', () => {});
    program.stdin.end(JSON.stringify({ ...data, check }));
  });
}

async function connectionWizard(lang) {
  let previous;
  if (existsSync(choiceFile)) {
    const mode = JSON.parse(readFileSync(choiceFile, 'utf8'));
    if (mode.id) previous = mode;
  }
  if (!existsSync(chooseAgain)) {
    if (!previous && existsSync(join(root, 'personal/store/profile.json'))) return;
    if (previous && secure && existsSync(encryptedFile)) {
      try {
        const { result } = await safeStorage.decryptStringAsync(readFileSync(encryptedFile));
        const cfg = JSON.parse(result);
        if (cfg.expected === previous.id && (await verifyDatabase(cfg, true)).ok) return { ...cfg, id: previous.id };
      } catch {}
    }
  }
  const codeFile = join(root, 'connection-owner');
  if (!existsSync(codeFile)) writePrivate(codeFile, hex());
  const code = readFileSync(codeFile, 'utf8');
  if (!/^[a-f0-9]{64}$/u.test(code)) throw Error('Invalid bootstrap state');
  picker = new BrowserWindow({ show: false, width: 990, height: 812, minWidth: 650, minHeight: 580, ...frame(),
    webPreferences: { partition: 'setup', contextIsolation: true,
      sandbox: true, nodeIntegration: false, devTools: false, spellcheck: false, preload: join(__dirname, 'setup-preload.cjs') } });
  decorate(picker);
  picker.maximize();
  picker.show();
  picker.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  picker.webContents.on('will-navigate', event => event.preventDefault());
  picker.webContents.session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  picker.on('close', event => {
    if (checking) event.preventDefault();
    else app.exit(0);
  });
  let helper, credential;
  const failed = {ok:false,reason:'aiFailed'};
  picker.on('closed',()=>helper?.kill());
  ipcMain.handle('setup-assistant',async(event,data)=>{
    if(!setupSource(event)||checking||!data) return failed;
    if(data.action==='cancel'){helper?.kill();return {ok:true};}
    if(helper||!['authorize','key','explain'].includes(data.action)||!Object.hasOwn(labels,data.locale))return failed;
    return new Promise(resolve=>{
      const proc=fork(join(__dirname,'assistant.cjs'),[],{execPath:join(runtime,platform.node),execArgv:[],windowsHide:true,
        env:platform.base,stdio:['ignore','ignore','ignore','ipc']});
      helper=proc;
      const timer=setTimeout(()=>proc.kill(),180000);
      const finish=result=>{
        clearTimeout(timer);
        if(helper===proc)helper=undefined;
        resolve(result);
      };
      proc.once('exit',()=>finish(failed));
      proc.once('error',()=>finish(failed));
      proc.on('message',data=>{
        if(proc!==helper)return;
        if(data.href?.startsWith('https://openrouter.ai/auth?')){
          shell.openExternal(data.href).catch(()=>proc.kill());
          return;
        }
        if(data.key)credential=data.key;
        finish(data.key||data.reply?{ok:true,reply:data.reply}:failed);
        proc.kill();
      });
      proc.send({action:data.action,locale:data.locale,topic:data.topic,back:labels[data.locale].returnToSetup,
        key:data.action==='key'?data.key:credential});
    });
  });
  ipcMain.handle('setup-site', (event, origin) => {
    if (!setupSource(event) || typeof origin !== 'string') return false;
    if (['https://openrouter.ai/pricing','https://openrouter.ai/settings/keys','https://dashboard.render.com/blueprints',
      'https://railway.com/dashboard','https://github.com/new','https://www.docker.com/products/docker-desktop/','https://vercel.com/new'].includes(origin))
      return shell.openExternal(origin).then(()=>true);
    const link = new URL(origin);
    if (link.protocol !== 'https:' || link.origin !== origin || link.username || link.password) return false;
    return shell.openExternal(link.origin + '/sign-in').then(() => true);
  });
  ipcMain.handle('setup-check', async (event, data) => {
    if (!setupSource(event) || checking || !['create','connect'].includes(data?.mode) ||
        typeof data.url !== 'string' || typeof data.ca !== 'string' || data.url.length > 8192 || data.ca.length > 32000)
      return {ok:false,reason:'invalid'};
    checking = true;
    pendingConfig = undefined;
    try {
      const cfg = { mode: data.mode, url: data.url, ca: data.ca, code, tasks: data.mode === 'create' || data.tasks === true };
      const result = await verifyDatabase(cfg, true);
      if (result.ok) pendingConfig = { ...cfg, expected: result.id };
      return result;
    } finally { checking = false; }
  });
  const selected = new Promise(resolve => {
    ipcMain.handle('setup-start', async (event, data) => {
      if (!setupSource(event) || checking) return { ok:false, reason:'invalid' };
      checking = true;
      try {
        let cfg;
        if (data.mode !== 'local') {
          if (!pendingConfig || data.mode !== pendingConfig.mode) return { ok:false, reason:'invalid' };
          const result = await verifyDatabase(pendingConfig, false);
          if (!result.ok || !result.id) return result;
          cfg = { ...pendingConfig, expected: result.id, id: result.id };
          if (secure) writePrivate(encryptedFile, await safeStorage.encryptStringAsync(JSON.stringify(cfg)));
        }
        if (!cfg && data.saveKey && secure && credential) {
          const keyPath=join(profile,'key-OPENROUTER');
          if (existsSync(keyPath) || existsSync(join(profile,'store/profile.json'))) return {ok:false,reason:'aiFailed'};
          writePrivate(keyPath,await safeStorage.encryptStringAsync(credential));
        }
        credential=undefined;
        selectedTheme=data.dark?'dark':'light';
        if ((!secure || !cfg) && existsSync(encryptedFile)) unlinkSync(encryptedFile);
        writePrivate(choiceFile, JSON.stringify({id:cfg?.id}));
        if (existsSync(chooseAgain)) unlinkSync(chooseAgain);
        pendingConfig = undefined;
        if (Object.hasOwn(labels, data.lang)) selectedLanguage = data.lang;
        picker.hide();
        resolve(cfg);
        return { ok:true };
      } catch { return { ok:false, reason:'failed' }; }
      finally { checking = false; }
    });
  });
  await picker.loadFile(join(__dirname,'setup.html'), { query: { lang, secure: secure ? '1' : '0', saveAI: secure && !existsSync(join(profile,'store/profile.json')) && !existsSync(join(profile,'key-OPENROUTER')) ? '1' : '0',
    previous: previous ? '1' : '0' } });
  return selected;
}

const providers = ['OPENAI', 'ANTHROPIC', 'GOOGLE', 'XAI', 'OPENROUTER'];
let tools, action, savedAction, secure, currentOrigin, saving = false;

function info(message) {
  return dialog.showMessageBox(window, { title: app.name, message, buttons: [t.proceed] });
}

async function authorized() {
  if (!server || !partition || stage !== 'ready' || quitting) return false;
  const cookies = await partition.cookies.get({ url: currentOrigin });
  const result = await fetch(currentOrigin + '/api/admin/models', {
    redirect: 'error', signal: AbortSignal.timeout(6000),
    headers: { 'X-Overdot-Desktop': capability, cookie: cookies.map(c => c.name + '=' + c.value).join('; ') },
  });
  await result.body?.cancel();
  return result.ok;
}

function checkState(name) {
  return new Promise(resolve => {
    const timeout = setTimeout(() => reply({ [name]: name === 'busy' }), 5500);
    function reply(message) {
      if (typeof message[name] !== 'boolean') return;
      clearTimeout(timeout);
      child.off('message', reply);
      resolve(message[name]);
    }
    child.on('message', reply);
    child.send(name);
  });
}

async function openTools(mode) {
  if (tools || stage !== 'ready' || quitting || confirming) return;
  if (mode === 'credentials' && !secure) return info(t.noVault);
  const allowed = mode === 'restore' ? await checkState('empty') : await authorized().catch(() => false);
  if (!allowed) return info(t.signedIn);
  if (tools || quitting) return;
  action = mode;
  tools = new BrowserWindow({ parent: window, modal: true, width: 510, height: 525, ...frame(),
    webPreferences: { partition: 'tools', contextIsolation: true, nodeIntegration: false, sandbox: true,
      devTools: false, spellcheck: false, preload: join(__dirname, 'tools-preload.cjs') } });
  decorate(tools);
  tools.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  tools.webContents.on('will-navigate', event => event.preventDefault());
  tools.once('closed', () => { tools = undefined; });
  await tools.loadFile(join(__dirname, 'tools.html'));
}

ipcMain.handle('desktop-tools-load', event => {
  if (event.sender !== tools?.webContents || event.senderFrame !== tools.webContents.mainFrame) return;
  return { action, t, saved: providers.filter(name => existsSync(join(profile, 'key-' + name))) };
});

ipcMain.handle('desktop-tools-save', async (event, data) => {
  if (event.sender !== tools?.webContents || event.senderFrame !== tools.webContents.mainFrame || saving || quitting) return;
  saving = true;
  try {
    const mode = action;
    const { provider, pass, remove } = data;
    if (mode === 'credentials') {
      if (!secure || !providers.includes(provider) || !await authorized()) return 'signedIn';
      const file = join(profile, 'key-' + provider);
      if (remove) unlinkSync(file);
      else {
        if (typeof pass !== 'string' || !/^[!-~]{8,4096}$/u.test(pass)) return 'failedAction';
        writePrivate(file, await safeStorage.encryptStringAsync(pass));
      }
      tools.destroy();
      await info(t.restartKey);
      return;
    }
    if (typeof pass !== 'string' || pass.length < 12 || pass.length > 256) return 'failedAction';
    const options = { filters: [{ name: 'Overdot', extensions: ['overdot'] }] };
    let path;
    if (mode === 'backup') {
      const result = await dialog.showSaveDialog(tools, { ...options, defaultPath: 'Overdot-' + app.getVersion() + '-' + new Date().toISOString().slice(0, 10) + '.overdot' });
      if (result.canceled) return;
      path = result.filePath;
      if (existsSync(path)) return 'failedAction';
      if (!await authorized()) return 'signedIn';
    } else {
      const result = await dialog.showOpenDialog(tools, { ...options, properties: ['openFile'] });
      if (result.canceled) return;
      path = result.filePaths[0];
      if (mode === 'verify') {
        if (external || !tools || quitting || !await authorized()) return 'signedIn';
        await require('./archive.cjs').verify(profile, path, pass, app.getVersion());
        return 'verified';
      }
      if (!await checkState('empty')) return 'signedIn';
    }
    if (await checkState('busy')) return 'busyAction';
    if (!tools || quitting) return;
    savedAction = { mode, path, pass };
    tools.destroy();
    stop();
  } catch { return 'failedAction'; }
  finally { saving = false; }
});

async function credentials() {
  const values = {};
  if (secure) for (const name of providers) {
    const path = join(profile, 'key-' + name);
    if (!existsSync(path)) continue;
    const { result } = await safeStorage.decryptStringAsync(readFileSync(path));
    if (!/^[!-~]{8,4096}$/u.test(result)) throw Error('Invalid credentials');
    values['OVERDOT_' + name + '_API_KEY'] = result;
  }
  return values;
}

function privateDirectory(path) {
  mkdirSync(path, { mode: 0o700, recursive: true });
  const stat = lstatSync(path);
  if (!stat.isDirectory() || !platform.windows && (stat.uid !== process.getuid() || (stat.mode & 0o077)) || realpathSync(path) !== path)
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
        (process.platform !== 'linux' || !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend()))) {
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
  const rows = stages.filter(item => item !== 'worker' || !external || external.tasks).map((item, index) => {
    const complete = index < stages.indexOf(current);
    return '<li class="' + (complete ? 'done' : item === current ? 'now' : '') + '"><i></i>' + (external && item === 'database' ? t.remoteDatabase : t[item]) + '</li>';
  }).join('');
  const scene = readFileSync(join(__dirname, 'scene.svg'), 'utf8');
  const page = `<!doctype html><html lang="${Object.keys(labels).find(key => labels[key] === t)}" data-theme="${selectedTheme || 'system'}"><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>Overdot Community</title><style>
    :root{color-scheme:light dark} [data-theme=dark]{color-scheme:dark} [data-theme=light]{color-scheme:light}
    body{display:grid;place-items:center;box-sizing:border-box;min-height:100dvh;padding:32px 0;margin:0;font:15px system-ui;background:radial-gradient(ellipse at 50% 30%,#6596ff14,transparent 58%),Canvas}
    main{width:min(90%,490px);text-align:center}svg{display:block;width:100%;height:auto;max-height:24dvh}
    h1{font-size:30px;letter-spacing:-1.3px;margin:12px 0 24px;text-wrap:balance}
    ul{display:grid;gap:8px;max-width:326px;margin:auto;padding:0}
    li{list-style:none;padding:11px 20px;opacity:.62;display:flex;align-items:center;gap:14px;border:1px solid transparent;border-radius:16px}
    i{display:block;width:12px;height:12px;border-radius:50%;border:2px solid currentColor}
    .done i{background:#269e70;border-color:#269e70}.now{background:Canvas;border-color:#458aff55;opacity:1;font-weight:600;box-shadow:0 6px 25px #5a85cc12}
    .now i{border-color:#458aff44;border-top-color:#458aff}
    @media(max-height:600px){h1{font-size:24px;margin:6px 0 14px}ul{gap:4px}li{padding-block:6px}svg{max-height:18dvh}}
    @media(prefers-reduced-motion:no-preference){svg{animation:drift 4s ease-in-out infinite}.now i{animation:spin 1s linear infinite}}
    @keyframes drift{50%{transform:translateY(-7px)}}@keyframes spin{to{transform:rotate(360deg)}}
    </style><body class="splash"><main>${scene}<h1>${current === 'closing' ? t.closing : t.preparing}</h1>
    ${current === 'closing' ? '' : '<ul>' + rows + '</ul>'}</main></body></html>`;
  window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page)).catch(() => {});
}

function protect(view, ses, origin) {
  const local = url => new URL(url).origin === origin;
  view.setWindowOpenHandler(({ url }) => {
    if (local(view.getURL()) && ['https://openrouter.ai/settings/keys', 'https://openrouter.ai/pricing'].includes(url))
      shell.openExternal(url).catch(() => info(t.failedAction));
    return { action: 'deny' };
  });
  for (const event of ['will-navigate', 'will-redirect']) view.on(event, (e, url) => {
    if (!local(url)) e.preventDefault();
  });
  view.on('will-attach-webview', event => event.preventDefault());
  function microphone(contents, permission, url) {
    if (quitting || stage !== 'ready' || contents !== view || view.isDestroyed() || permission !== 'media') return false;
    try {
      return local(url) && local(view.getURL()) && /^\/workspace(?:\/|$)/u.test(new URL(view.getURL()).pathname);
    } catch { return false; }
  }
  ses.setPermissionRequestHandler((contents, permission, answer, details) => {
    const frame = view.mainFrame;
    const current = () => microphone(contents, permission, details.requestingUrl) && frame === view.mainFrame;
    if (!current() || !details.isMainFrame || details.mediaTypes?.length !== 1 || details.mediaTypes[0] !== 'audio') return answer(false);
    dialog.showMessageBox(window, { type: 'question', message: t.microphone,
      buttons: [t.cancel, t.continue], defaultId: 0, cancelId: 0 }).then(({ response }) => answer(response === 1 && current()), () => answer(false));
  });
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
  if (!failure && savedAction) {
    const { mode, path, pass } = savedAction;
    try {
      await require('./archive.cjs')[mode](profile, path, pass, app.getVersion());
      await info(t.saved);
    } catch { failure = 'failedAction'; }
  }
  if (failure && t) {
    const result = await dialog.showMessageBox({
      type: 'error', title: app.name, message: t[failure], detail: t.failed,
      buttons: [t.quit, t.retry], defaultId: 1, cancelId: 0,
    });
    restart = result.response === 1;
    if (external && restart) writePrivate(chooseAgain, '1');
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
  const busy = await checkState('busy');
  if (busy && !done) {
    const result = await dialog.showMessageBox(window, { type: 'question', message: t.busy,
      buttons: [t.wait, t.quit], defaultId: 0, cancelId: 0 });
    if (result.response !== 1) { confirming = false; return; }
  }
  stop();
}

async function start() {
  Menu.setApplicationMenu(null);
  if (platform.windows && !process.windowsStore) {
    const shortcut = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Overdot Community.lnk');
    try {
      const link = shell.readShortcutLink(shortcut);
      if (link.target.toLowerCase() === process.execPath.toLowerCase() && link.appUserModelId !== modelId) {
        shell.writeShortcutLink(shortcut, 'update', { appUserModelId: modelId });
      }
    } catch {}
  }
  let locale = app.getLocale().split('-')[0];
  if (platform.windows) {
    locale = 'en';
    const preference = join(process.resourcesPath, 'setup-language.txt');
    if (existsSync(preference)) locale = readFileSync(preference, 'utf8').trim();
  }
  let lang = Object.hasOwn(labels, locale) ? locale : 'en';
  t = labels[lang];
  privateDirectory(profile);
  await require('./archive.cjs').recoverRestore(profile);
  const localAuth = await authSecret();
  secure = localAuth.remember;
  external = await connectionWizard(lang);
  if (selectedLanguage) { lang = selectedLanguage; t = labels[lang]; }
  if (external) {
    if (!/^[a-f0-9-]{36,64}$/u.test(external.id)) throw Error('Invalid profile');
    profile = join(root, 'external-' + external.id);
    privateDirectory(profile);
  }
  const statePath = join(profile, 'port');
  const preferred = existsSync(statePath) ? Number(readFileSync(statePath, 'utf8')) : 0;
  if (!Number.isInteger(preferred) || preferred < 0 || preferred > 65535 ||
      (preferred && (preferred < 1024 || !external && !existsSync(join(profile, 'store/profile.json'))))) throw Error('Profile mismatch');
  server = await gateway(preferred, capability, ownerKey);
  const { secret, remember } = external ? await authSecret() : localAuth;
  const partitionName = external ? 'db-' + external.id : 'personal';
  partition = session.fromPartition((remember ? 'persist:' : '') + partitionName, { cache: false });
  if (preferred && preferred !== server.port) await partition.clearStorageData();
  const url = server.origin;
  currentOrigin = url;
  secure = remember;
  const keys = await credentials().catch(() => ({}));
  const language = await partition.cookies.get({ url, name: 'overdot_locale' });
  if (!selectedTheme) selectedTheme = (await partition.cookies.get({ url, name: 'overdot_theme' }))[0]?.value;
  if (!['light', 'dark'].includes(selectedTheme)) selectedTheme = undefined;
  if (selectedTheme) await partition.cookies.set({url,name:'overdot_theme',value:selectedTheme,path:'/',httpOnly:true,sameSite:'lax',expirationDate:Date.now()/1000+31536000});
  if (!language.length || selectedLanguage) await partition.cookies.set({ url, name: 'overdot_locale', value: lang, path: '/',
    httpOnly: true, sameSite: 'lax', expirationDate: Date.now() / 1000 + 365 * 86400 });
  else if (Object.hasOwn(labels, language[0].value)) t = labels[language[0].value];
  window = new BrowserWindow({
    show: false, title: app.name, width: 1240, height: 830, minWidth: 720, minHeight: 610, ...frame(),
    webPreferences: { session: partition, preload: join(__dirname, 'frame-preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, webviewTag: false, devTools: false, spellcheck: false, navigateOnDragDrop: false },
  });
  window.maximize();
  window.show();
  if (picker) {
    picker.removeAllListeners('close');
    picker.destroy();
    picker = undefined;
    for (const name of ['setup-site','setup-check','setup-start','setup-assistant']) ipcMain.removeHandler(name);
  }
  protect(window.webContents, partition, url);
  window.on('close', event => { event.preventDefault(); requestClose(); });
  window.webContents.once('render-process-gone', () => {
    if (!quitting && !done) { failure = 'web'; stop(); }
  });
  Menu.setApplicationMenu(null);
  const commands = () => [
    ...['credentials', 'backup', 'restore'].map((mode, index) => ({
      label: t[mode], enabled: !external || (mode === 'credentials' && external.tasks), accelerator: ['Ctrl+Shift+K', 'Ctrl+Shift+B', 'Ctrl+Shift+R'][index],
      click: () => openTools(mode).catch(() => info(t.failedAction)),
    })),
    { type: 'separator' },
    { label: t.changeConnection, click: async () => {
      if (stage !== 'ready' || quitting) return;
      const result = await dialog.showMessageBox(window, { type: 'question', message: t.changeConnection,
        detail: t.changeDetail, buttons: [t.cancel, t.proceed], defaultId: 0, cancelId: 0 });
      if (result.response === 1) {
        writePrivate(chooseAgain, '1');
        restart = true;
        await requestClose();
        if (!quitting) {
          restart = false;
          if (existsSync(chooseAgain)) unlinkSync(chooseAgain);
        }
      }
    } },
    { label: t.services, accelerator: 'Ctrl+Shift+I', click: () => dialog.showMessageBox(window, {
      title: app.name, message: t.services + ' · v' + app.getVersion(),
      detail: stages.filter(item => item !== 'worker' || !external || external.tasks)
        .map(item => (external && item === 'database' ? t.remoteDatabase : t[item]) + '  ·  ' + (stage === 'ready' ? t.ready : t[stage])).join('\n') + '\n\n' + profile,
    }) },
    { label: t.quit, accelerator: 'Ctrl+Q', click: requestClose },
  ];
  decorate(window, lang => { if (typeof lang === 'string' && Object.hasOwn(labels, lang)) t = labels[lang]; });
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.isAutoRepeat) return;
    const chord = 'Ctrl+' + (input.shift ? 'Shift+' : '') + input.key.toUpperCase();
    const item = commands().find(item => item.accelerator === chord);
    if (!item || item.enabled === false) return;
    event.preventDefault();
    item.click();
  });
  const trusted = event => !quitting && stage === 'ready' && event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame && new URL(event.senderFrame.url).origin === url;
  ipcMain.on('desktop-command', (event, command) => {
    if (!trusted(event)) return;
    if (command === 'menu') Menu.buildFromTemplate(commands()).popup({ window });
    if (command === 'verify' && !external) openTools('verify').catch(() => info(t.failedAction));
    if (command === 'backup' && !external) openTools('backup').catch(() => info(t.failedAction));
    if (command === 'keys' && (!external || external.tasks)) openTools('credentials').catch(() => info(t.failedAction));
  });
  ipcMain.handle('desktop-local-backup', event => trusted(event) && !external);
  ipcMain.handle('desktop-update-checks', async (event, enabled) => {
    if (!trusted(event) || process.windowsStore) return false;
    const file = join(profile, 'daily-update-checks');
    try {
      if (enabled === true) writePrivate(file, '1');
      if (enabled === false && existsSync(file)) unlinkSync(file);
    } catch { await info(t.failedAction); }
    return existsSync(file);
  });
  ipcMain.on('desktop-support', async (event, href) => {
    if (!trusted(event) || typeof href !== 'string' || href.length > 320 || !URL.canParse(href)) return;
    const target = new URL(href);
    if (target.protocol !== 'https:' || target.username || target.password) return;
    const answer = await dialog.showMessageBox(window, { type: 'question', message: target.hostname, detail: target.href,
      buttons: [t.cancel, t.proceed], defaultId: 0, cancelId: 0 });
    if (answer.response === 1 && !quitting) shell.openExternal(target.href).catch(() => info(t.failedAction));
  });
  splash(stage);
  child = fork(join(runtime, 'services.mjs'), [], {
    cwd: runtime, execPath: join(runtime, platform.node), execArgv: [], windowsHide:true, env: { ...platform.base, PROFILE: profile },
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
  const desktopPackage = process.windowsStore ? 'store' : platform.windows ? 'windows' :
    process.platform === 'darwin' ? 'mac' : existsSync(join(process.resourcesPath, '../install.sh')) ? 'linux' : 'ubuntu';
  child.send({ origin: url, secret, ownerKey, remember, credentials: keys, external, desktopPackage });
}

privateDirectory(root);
app.setPath('userData', root);
app.setPath('sessionData', root);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (picker && !picker.isDestroyed()) picker.focus();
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
