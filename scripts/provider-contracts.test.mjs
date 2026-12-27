import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { adapterRuntime, openAIRuntime, ProviderFailure } from '@overdot/agents';
import { modelProvider, supportedModels } from '@overdot/core';
import { collectAgentResult, resilientRuntime } from '../apps/worker/src/runtime.ts';

const input = { locale: 'en', prompt: 'Count three words', history: [], instructions: 'Be brief.' };
const collect = runtime => collectAgentResult(runtime, input, AbortSignal.timeout(10000), async () => true);
const stream = frames => new Response(frames.map(data => 'data: ' + JSON.stringify(data) + '\n\n').join(''), {
  headers: { 'content-type': 'text/event-stream' },
});

for (const model of supportedModels) {
  const provider = modelProvider(model);
  test(provider + ' ' + model.id + ' classifies failures and halts on incomplete streams', async () => {
    for (const [status, code] of [[401,'provider_authentication'],[402,'provider_billing'],[429,'provider_rate_limit'],
      [503,'provider_unavailable'],[200,'provider_error']]) {
      let calls = 0;
      const options = { provider, model: model.id, apiKey: randomUUID(), fetch: async (_, init) => {
        calls++;
        assert.equal(init.redirect,'error');
        if (status === 200) return new Response('data: {', {headers:{'content-type':'text/event-stream'}});
        return Response.json({error:{message:'unavailable',type:'provider_error',code:'denied'}},{status});
      }};
      const runtime = provider === 'openai' ? openAIRuntime(options) : adapterRuntime(options);
      await assert.rejects(collect(runtime), { code });
      assert.equal(calls,1);
    }
  });
}

test('A partial response is never accepted as a completed answer', async () => {
  for (const reason of [null,'length','content_filter']) {
    let calls = 0;
    const runtime = adapterRuntime({provider:'openrouter',model:'free',apiKey:randomUUID(),fetch: async () => {
      calls++;
      return stream([{id:'demo',created:1,model:'example:free',object:'chat.completion.chunk',
        choices:[{index:0,delta:{role:'assistant',content:'Partial'},finish_reason:reason}]}]);
    }});
    await assert.rejects(collect(runtime), {code:'provider_error'});
    assert.equal(calls,1);
  }
});

test('Fallback requires a safe initial failure and a committed switch', async () => {
  for (const [code, requests, partial, allowed] of [
    ['provider_rate_limit',1,false,true], ['provider_authentication',0,false,true], ['model_unavailable',0,false,true],
    ['provider_authentication',1,false,false], ['provider_unavailable',1,false,false], ['provider_billing',1,false,false],
    ['provider_rate_limit',2,false,false], ['provider_rate_limit',1,true,false], ['execution_budget',0,false,false],
  ]) {
    for (const consent of [true,false]) {
      let switches = 0, backups = 0;
      const runtime = resilientRuntime({model:'first',secondaryModel:'second'}, ({model}) => async function* (tracked) {
        if (model === 'second') {
          backups++;
          yield {type:'text',delta:'Done'};
          return;
        }
        for (let i=0;i<requests;i++) await tracked.reserveRequest();
        if (partial) yield {type:'text',delta:'Partial'};
        throw new ProviderFailure(code);
      }, async () => { switches++; return consent; });
      if (allowed && consent) assert.equal((await collect(runtime)).reply,'Done');
      else await assert.rejects(collect(runtime),{code});
      assert.equal(switches,Number(allowed));
      assert.equal(backups,Number(allowed && consent));
    }
  }
});

function completion(provider, model) {
  if (provider === 'anthropic') return [
    {type:'message_start',message:{id:'msg_1',type:'message',role:'assistant',content:[],model,
      stop_reason:null,stop_sequence:null,usage:{input_tokens:2,output_tokens:0}}},
    {type:'content_block_start',index:0,content_block:{type:'text',text:''}},
    {type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Hello'}},
    {type:'content_block_stop',index:0},
    {type:'message_delta',delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:1}},
    {type:'message_stop'},
  ];
  if (provider === 'google') return [{candidates:[{index:0,content:{role:'model',parts:[{text:'Hello'}]},finishReason:'STOP'}],
    usageMetadata:{promptTokenCount:2,candidatesTokenCount:1,totalTokenCount:3}}];
  const item = {id:'msg_1',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:'Hello',annotations:[]}]};
  const response = {id:'resp_1',model,created_at:1,object:'response',output:[],status:'in_progress'};
  return [
    {type:'response.created',response},
    {type:'response.output_item.added',output_index:0,item:{...item,status:'in_progress',content:[]}},
    {type:'response.output_text.delta',item_id:item.id,output_index:0,content_index:0,delta:'Hello'},
    {type:'response.output_item.done',output_index:0,item},
    {type:'response.completed',response:{...response,status:'completed',output:[item],
      usage:{input_tokens:2,output_tokens:1,total_tokens:3,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}}}},
  ];
}

for (const model of supportedModels) {
  const provider = modelProvider(model);
  if (provider === 'openrouter') continue;
  test(provider + ' ' + model.id + ' streams a complete text response and reports usage', async () => {
    let report;
    const options = {provider,model:model.id,apiKey:randomUUID(),onUsage:value=>{report=value;},
      fetch:async()=>stream(completion(provider,model.id))};
    const runtime = provider === 'openai' ? openAIRuntime(options) : adapterRuntime(options);
    assert.equal((await collect(runtime)).reply,'Hello');
    assert.equal(report.requests,1);
    assert.equal(report.inputTokens,2);
    assert.equal(report.outputTokens,1);
  });
}

test('Cancelled probes never reach an adapter transport',async()=>{
  for(const model of supportedModels){
    const provider=modelProvider(model);
    let calls=0;
    const options={provider,model:model.id,apiKey:randomUUID(),fetch:async()=>{calls++;throw Error();}};
    const runtime=provider==='openai'?openAIRuntime(options):adapterRuntime(options);
    await assert.rejects(collectAgentResult(runtime,input,AbortSignal.abort(),async()=>true));
    assert.equal(calls,0);
  }
});
