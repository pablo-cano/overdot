const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { get } = require('node:http');
const { test } = require('node:test');
const { handle } = require('./assistant.cjs');

const key = 'sk-or-v1-' + randomBytes(32).toString('hex');
const json = value => new Response(JSON.stringify(value));
const visit = (callback, path, host = callback.host) => new Promise((resolve,reject) => {
  get({ hostname:'127.0.0.1', port:callback.port, path, headers:{ host } }, res => {
    res.resume();
    resolve(res.statusCode);
  }).on('error',reject);
});

test('The browser returns an authorization code only to the per-request localhost callback', async () => {
  let challenge, browser;
  const open = href => {
    const url = new URL(href);
    assert.equal(url.origin + url.pathname,'https://openrouter.ai/auth');
    challenge = url.searchParams.get('code_challenge');
    assert.equal(url.searchParams.get('code_challenge_method'),'S256');
    const callback = new URL(url.searchParams.get('callback_url'));
    assert.equal(callback.hostname,'localhost');
    browser = (async () => {
      const path = callback.pathname + '?code=demo';
      assert.equal(await visit(callback,'/other?code=demo'),404);
      assert.equal(await visit(callback,path,'other.invalid'),404);
      assert.equal(await visit(callback,path),200);
    })();
  };
  const result = await handle({ action:'authorize', locale:'en', back:'Return to setup' },open,async (href,options) => {
    assert.equal(href,'https://openrouter.ai/api/v1/auth/keys');
    assert.equal(options.redirect,'error');
    const payload = JSON.parse(options.body);
    assert.equal(payload.code,'demo');
    assert.equal(createHash('sha256').update(payload.code_verifier).digest('base64url'),challenge);
    return json({key});
  });
  await browser;
  assert.equal(result.key,key);
});

test('Only reviewed topics can reach the free router, with no user input or database details', async () => {
  const request = { locale:'es', action:'explain', key, topic:'connect', url:'postgresql://private.invalid', prompt:'user-supplied-value' };
  const answer = await handle(request,null,async (url,options) => {
    assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization,'Bearer '+key);
    assert.equal(options.redirect,'error');
    assert.ok(!options.body.includes(key));
    assert.ok(!options.body.includes(request.url));
    assert.ok(!options.body.includes(request.prompt));
    const data = JSON.parse(options.body);
    assert.equal(data.model,'openrouter/free');
    assert.match(data.messages[0].content,/Spanish/u);
    return json({choices:[{message:{content:'Test'}}]});
  });
  assert.deepEqual(answer,{ reply:'Test' });
  await assert.rejects(handle({...request,topic:'invalid'},null,assert.fail),/Invalid request/u);
  await assert.rejects(handle({...request,key:'x'},null,assert.fail),/Missing credential/u);
  await assert.rejects(handle(request,null,async () => new Response(null,{status:429})),/Unavailable/u);
  await assert.rejects(handle(request,null,async () => json('x'.repeat(65536))),/too large/u);
});

test('Checking a manual key does not generate a completion', async () => {
  const result = await handle({ action:'key',locale:'de',key },null,async (url,options) => {
    assert.equal(url,'https://openrouter.ai/api/v1/key');
    assert.equal(options.body,undefined);
    return json({data:{label:'Overdot'}});
  });
  assert.equal(result.key,key);
});
