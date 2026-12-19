import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { checkModels } from '../../apps/worker/src/model-refresh.ts';
import { adapterRuntime } from '../../packages/agents/src/runtime.ts';

test('The Worker discovers and streams only the reviewed free model', async () => {
  const apiKey = randomBytes(32).toString('hex');
  const stop = new AbortController().signal;
  const catalog = await checkModels('openrouter',apiKey,stop,async (href,options) => {
    assert.equal(href,'https://openrouter.ai/api/v1/key');
    assert.equal(options.headers.Authorization,'Bearer '+apiKey);
    return Response.json({data:{label:'Overdot'}});
  });
  assert.deepEqual(catalog,{state:'ready',ids:['free']});
  assert.throws(()=>adapterRuntime({provider:'openrouter',model:'other',apiKey}));
  const runtime = adapterRuntime({provider:'openrouter',model:'free',apiKey,fetch:async (href,options) => {
    assert.equal(String(href),'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.redirect,'error');
    assert.equal(JSON.parse(options.body).model,'openrouter/free');
    const event = data => 'data: '+JSON.stringify({id:'demo',created:1,model:'example:free',object:'chat.completion.chunk',...data})+'\n\n';
    return new Response(event({choices:[{index:0,delta:{role:'assistant',content:'Hello'},finish_reason:null}]})+
      event({choices:[{index:0,delta:{},finish_reason:'stop'}],usage:{prompt_tokens:2,completion_tokens:1,total_tokens:3}})+
      'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
  }});
  let answer = '';
  for await (const event of runtime({prompt:'Hi',locale:'en',history:[],instructions:'Greet the user.'},stop))
    if (event.type === 'text') answer+=event.delta;
  assert.equal(answer,'Hello');
});
