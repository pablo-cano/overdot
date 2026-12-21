async function load() {
  const { action, t, saved } = await window.desktop.load();
  const credentials = action === 'credentials';
  const get = selector => document.querySelector(selector);
  const pass = get('#pass'), repeat = get('#repeat'), provider = get('#providers');
  const selected = () => get('input[name=provider]:checked').value;
  get('h1').textContent = t[action];
  get('p').textContent = credentials ? t.credentialHint : action === 'backup' ? t.backupHint : action === 'verify' ? t.verifyHint : t.restoreHint;
  pass.parentNode.firstChild.textContent = credentials ? t.credentials : t.passphrase;
  pass.minLength = credentials ? 8 : 12;
  if (!credentials) pass.maxLength = 256;
  provider.hidden = !credentials;
  repeat.parentNode.hidden = action !== 'backup';
  repeat.parentNode.firstChild.textContent = t.confirmPass;
  get('#submit').textContent = credentials ? t.storeKey : t.proceed;
  get('#cancel').textContent = t.cancel;
  get('#cancel').onclick = () => window.close();
  get('#remove').textContent = t.removeKey;
  function refresh() {
    pass.value = '';
    get('#remove').hidden = !credentials || !saved.includes(selected());
  }
  provider.onchange = refresh;
  refresh();
  async function submit(remove) {
    if (action === 'backup' && pass.value !== repeat.value) {
      get('#status').textContent = t.confirmPass;
      return;
    }
    get('#submit').disabled = get('#remove').disabled = true;
    if (action === 'verify') get('#status').textContent = t.verifying;
    const result = await window.desktop.save({ provider: selected(), pass: remove ? '' : pass.value, remove });
    if (action === 'verify') pass.value = '';
    get('#status').textContent = result ? t[result] : '';
    get('#submit').disabled = get('#remove').disabled = false;
  }
  get('form').onsubmit = event => { event.preventDefault(); submit(false); };
  get('#remove').onclick = () => submit(true);
  pass.focus();
}
load();
