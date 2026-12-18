'use strict';

const byId = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const native = window.overdotSetup;
const kit = __KIT__ && !native && location.protocol === 'file:';
const locale = byId('locale');
const host = byId('host');
const tasks = byId('tasks');
const proceed = byId('proceed');
let connect = !!native && query.get('previous') === '1';
let external = connect;
let checked = false;
let busy = false;
let t;
const set = (id, value) => { byId(id).textContent = value; };
const show = (id, value) => { byId(id).hidden = !value; };
const press = (id, value) => byId(id).setAttribute('aria-pressed', String(value));
const hosts = ['desktop','docker','render','railway','vercel'];
locale.value = Object.hasOwn(dictionary, query.get('lang')) ? query.get('lang') : 'en';
host.value = !native && hosts.includes(query.get('host')) ? query.get('host') : '__DEFAULT_HOST__';
host.hidden = !!native;

function paragraphs(id, sections) {
  const box = byId(id);
  box.replaceChildren();
  for (const [title, content] of sections) {
    const heading = document.createElement('h3');
    const text = document.createElement('p');
    heading.textContent = title;
    text.textContent = content;
    box.append(heading, text);
  }
}

function download(file, title) {
  const link = document.createElement('a');
  link.href = './' + file;
  link.download = file;
  link.textContent = title;
  link.className = 'action';
  byId('links').append(link);
}

function status(message, error = false) {
  set('status', message);
  byId('status').classList.toggle('error', error);
}

function render() {
  const target = host.value;
  const desktop = target === 'desktop';
  const full = target === 'vercel';
  const site = connect && !external;
  const local = desktop && !connect && !external;
  const mode = connect ? 'connect' : 'create';
  const provider = byId('provider').value.toLowerCase();
  const labels = [t.desktop, 'Docker', 'Render', 'Railway', 'Vercel'];
  const name = labels[hosts.indexOf(target)];
  press('create', !connect);
  press('connect', connect);
  press('default', !external);
  press('external', external);
  set('default', connect ? t.company : desktop ? t.local : t.included);
  show('options', !full || connect);
  set('heading', site ? t.company : local ? t.local : external ? t[mode + 'Db'] : name);
  set('lead', site ? t.teamGuide : local && native ? t.localIntro : full ? t.vercelGuide : external ? t[mode + 'Hint'] : t[target + 'Guide']);
  show('site', site);
  show('db', external);
  show('private', native && external);
  show('hostTasks', connect);
  show('noKey', query.get('secure') !== '1');
  show('settings', !native && !desktop);
  set('info', (provider === 'postgres' ? '' : t.postgresHelp + ' ') + t[provider + 'Help']);
  set('variables', full ? 'OVERDOT_DATABASE_URL\nOVERDOT_DATABASE_MODE=' + mode + '\nOVERDOT_DATABASE_CA\nOVERDOT_APP_URL\nOVERDOT_AUTH_SECRET\nOVERDOT_INVITE_CODE\nOVERDOT_SETUP_TOKEN\nOVERDOT_STORAGE=s3' :
    'OVERDOT_DATABASE_MODE=' + mode + '\nOVERDOT_DATABASE_URL\nOVERDOT_DATABASE_CA\nOVERDOT_AUTH_SECRET\nOVERDOT_OWNER_CODE' +
    (connect ? '\nOVERDOT_RUN_WORKER=0' : ''));
  set('where', site ? t.company : local ? t.local : full ? 'PostgreSQL + S3' : external ? byId('provider').selectedOptions[0].textContent : name + ' + PostgreSQL');
  set('storage', site ? t.siteData : local ? t.localFiles : full ? t.fullData : t.dbFiles);
  set('worker', site || full ? t.cloudTasks : local || native && (!connect || tasks.checked) ? t.localTasks :
    connect ? t.remoteTasks : target === 'docker' ? t.dockerTasks : t.cloudTasks);
  set('access', site || full ? t.user : connect ? t.owner : local ? t.account : t.activationHelp);
  show('proceed', native || site || !kit || full);
  proceed.textContent = site ? t.signIn : !native ? t.guide : !external ? t.start : checked ? t[mode] : t.test;
  byId('links').replaceChildren();
  if (kit && !site && !full) {
    if (desktop) {
      download('Overdot-0.3.0-ubuntu-26.04-amd64.deb', 'Ubuntu 26.04 · .deb');
      download('Overdot-0.3.0-linux-x64.tar.gz', 'Linux x64 · .tar.gz');
    } else if (target === 'docker') download('Overdot-Docker-Desktop.zip', 'Docker Desktop · ZIP');
    else download('Overdot-Hosting.zip', 'Render + Railway · ZIP');
  }
  paragraphs('instructions', [
    ...hosts.map((key,i) => [labels[i], t[key + 'Guide']]),
    [t.access, t.activationHelp], [t.postgres, t.hostHelp], [t.provider, [t.postgresHelp,t.supabaseHelp,t.neonHelp].join(' ')],
    [t.company, t.teamGuide], [t.tools, t.toolGuide], [t.backup, t.backupGuide],
  ]);
  paragraphs('architecture', [[t.local,t.localPlan],[t.jobs,t.schedule],[t.postgres,t.dbPlan],[t.full,t.teamPlan],[t.access,t.privacy]]);
}

function reset() {
  checked = false;
  status('');
  t = dictionary[locale.value];
  document.documentElement.lang = locale.value;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t];
  host.setAttribute('aria-label', t.host);
  locale.setAttribute('aria-label', t.language);
  render();
}

function select(existing, advanced) {
  connect = existing;
  external = advanced || (!existing && host.value === 'vercel');
  tasks.checked = false;
  byId('dsn').value = byId('ca').value = '';
  reset();
}
byId('create').onclick = () => select(false,false);
byId('connect').onclick = () => select(true,false);
byId('default').onclick = () => select(connect,false);
byId('external').onclick = () => select(connect,true);
host.onchange = () => select(connect,false);
locale.onchange = reset;
byId('provider').onchange = reset;
for (const id of ['dsn','ca','tasks','url']) byId(id).oninput = () => {
  checked = false;
  status('');
  render();
};

proceed.onclick = async () => {
  if (busy) return;
  if (connect && !external) {
    try {
      const url = new URL(byId('url').value);
      if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
        throw Error();
      if (native) {
        if (!await native.open(url.origin)) throw Error();
      } else location.assign(url.origin + '/sign-in');
    } catch { status(t.badSite,true); }
    return;
  }
  if (!native) {
    byId('manual').open = true;
    byId('manual').scrollIntoView();
    return;
  }
  const mode = !external ? 'local' : connect ? 'connect' : 'create';
  const controls = document.querySelectorAll('button,input,textarea,select');
  busy = true;
  controls.forEach(el => { el.disabled = true; });
  status(t.waiting);
  try {
    const test = external && !checked;
    const result = await (test ?
      native.check({mode, url: byId('dsn').value.trim(), ca: byId('ca').value.trim(), tasks: tasks.checked}) :
      native.start({mode, lang:locale.value}));
    checked = test && result.ok;
    if (!result.ok) status(t[result.reason] || t.failed, true);
    else if (test) status(result.kind === 'empty' ? t.readyCreate : t.readyConnect);
  } catch { checked = false; status(t.failed,true); }
  finally {
    busy = false;
    controls.forEach(el => { el.disabled = false; });
    render();
  }
};
select(connect,external);
