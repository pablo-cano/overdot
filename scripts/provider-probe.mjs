import {writeFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import {adapterRuntime,openAIRuntime} from '@overdot/agents';
import {modelProvider,supportedModels} from '@overdot/core';
import {collectAgentResult} from '../apps/worker/src/runtime.ts';

const [provider,id,marker,requests,tokens,rate,usd]=process.argv.slice(2);
const model=supportedModels.find(m=>m.id===id&&modelProvider(m)===provider);
const count=Number(requests), output=Number(tokens), price=Number(rate), budget=Number(usd);
const estimate=count*(12000+output)*price/1e6;
if(!model||!marker||!isAbsolute(marker)||!Number.isInteger(count)||count<1||count>3||
   !Number.isInteger(output)||output<16||output>512||![price,budget].every(n=>Number.isFinite(n)&&n>0)||
   estimate>budget||!process.env.OVERDOT_PROBE_KEY||process.env.OVERDOT_PROBE_APPROVAL!==provider+'/'+id){
  console.error('Probe refused. Check model, explicit approval, key, reservation path and limits.');
  process.exitCode=1;
}else{
  const signal=AbortSignal.any([AbortSignal.timeout(60000),interrupt()]);
  await writeFile(marker,JSON.stringify({provider,id,count,output,price,budget,estimate,time:new Date(),reservation:randomUUID()}),{flag:'wx',mode:0o600});
  for(let i=0;i<count;i++){
    let sent=false,usage;
    const options={provider,model:id,apiKey:process.env.OVERDOT_PROBE_KEY,onUsage:r=>{usage=r;},
      fetch:async(target,init)=>{
        if(sent||typeof init.body!=='string'||Buffer.byteLength(init.body)>12000)throw Error();
        const body=JSON.parse(init.body);
        const keys=['max_output_tokens','max_tokens','max_completion_tokens'].filter(k=>Object.hasOwn(body,k));
        if(provider==='google'&&body.generationConfig?.maxOutputTokens)body.generationConfig.maxOutputTokens=output;
        else if(keys.length===1)body[keys[0]]=output;
        else throw Error();
        sent=true;
        return fetch(target,{...init,body:JSON.stringify(body)});
      }};
    try{
      const runtime=provider==='openai'?openAIRuntime(options):adapterRuntime(options);
      const result=await collectAgentResult(runtime,{locale:'en',prompt:'Reply with the single word Hello.',history:[],instructions:'Do not call tools.'},signal,async()=>true);
      if(!sent||usage?.requests!==1||!Number.isInteger(usage.inputTokens)||!Number.isInteger(usage.outputTokens)||
         usage.inputTokens>12000||usage.outputTokens>output||!result.reply.trim())throw Error();
      console.log(JSON.stringify({provider,id,attempt:i+1,input:usage.inputTokens,output:usage.outputTokens,matched:result.reply.trim()==='Hello'}));
    }catch{
      console.error(JSON.stringify({provider,id,attempt:i+1,sent,inconclusive:true}));
      process.exitCode=1;
      break;
    }
  }
}
function interrupt(){
  const controller=new AbortController();
  for(const name of ['SIGINT','SIGTERM'])process.once(name,()=>controller.abort());
  return controller.signal;
}
