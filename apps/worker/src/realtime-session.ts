import { voiceLimits, usageSchema, type ModelUsage, type VoiceAction, type VoiceEnd, type VoiceEvent, type VoiceOpen } from '@overdot/core';
import { realtimeReply,voiceOutputTokens,voiceSessionProfile,type RealtimeCommand,type RealtimePort,type RealtimeTransport } from '@overdot/agents/realtime';
import { z } from 'zod';

type Pair={prompt:string;reply:string;usage?:ModelUsage};
export type VoiceLedger={ reserve:()=>Promise<number|undefined>; save:(ordinal:number,pair:Pair)=>Promise<string|undefined>; current:()=>Promise<boolean>; close:()=>Promise<unknown> };
const itemId=z.string().regex(/^[A-Za-z0-9_-]{1,120}$/u);
const frame=z.object({type:z.string().max(120)}).passthrough();
const base64=z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/u).min(4).max(65536);
const safetyAck=z.object({type:z.literal('realtime'),model:z.string(),tool_choice:z.literal('none'),tools:z.tuple([]),max_output_tokens:z.literal(voiceOutputTokens),
  audio:z.object({input:z.object({format:z.object({type:z.literal('audio/pcm'),rate:z.literal(24000)}),turn_detection:z.object({type:z.literal('server_vad'),create_response:z.literal(false),interrupt_response:z.literal(false)})}),
    output:z.object({format:z.object({type:z.literal('audio/pcm'),rate:z.literal(24000)})})})
});
const responseStatus=z.object({id:itemId,status:z.string(),output:z.array(z.object({type:z.string(),role:z.string().optional(),content:z.array(z.object({type:z.string(),transcript:z.string().max(voiceLimits.result).optional()})).max(4).optional()})).max(4),usage:z.object({input_tokens:z.int().nonnegative(),output_tokens:z.int().nonnegative(),input_token_details:z.object({cached_tokens:z.int().nonnegative().optional()}).optional(),output_token_details:z.object({reasoning_tokens:z.int().nonnegative().optional()}).optional()}).optional()});
const cleaned=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu,'').trim().slice(0,voiceLimits.result);

export function startRealtimeSession(input:VoiceOpen,instructions:string,ledger:VoiceLedger,transport:RealtimeTransport,write:(event:VoiceEvent)=>boolean,maxResponses:number=voiceLimits.responses){
  const started=Date.now();
  let port:RealtimePort|undefined,ready=false,updated=false,closed=false;
  let bytes=0,sequence=0,queued=0,checking=false,reserving=false;
  const pending:string[]=[];
  let answer:{item:string;ordinal:number;id?:string;discard:boolean;cancelSent:boolean;final?:string;usage?:ModelUsage;done:boolean;bytes:number;caption:string}|undefined;
  const seen=new Set<string>(),transcripts=new Map<string,string>(),history:Pair[]=[];
  let work=Promise.resolve();
  let checked=Promise.resolve();
  const end=(reason:VoiceEnd)=>{
    if(closed)return;
    closed=true;clearTimeout(timer);clearInterval(watch);
    try{port?.close();}catch{}
    try{write({type:'end',reason});}catch{}
    void ledger.close().catch(()=>undefined);
  };
  function emit(event:VoiceEvent){if(!closed&&!write(event))end('interrupted');}
  function send(command:RealtimeCommand){
    if(closed||!port)return;
    try{port.send(command);}catch{end('unavailable');}
  }
  function interrupt(){
    emit({type:'cut'});
    if(!answer)return;
    answer.discard=true;
    if(answer.done){work=work.then(save).catch(()=>end('unavailable'));return;}
    if(answer.id&&!answer.cancelSent){answer.cancelSent=true;send({type:'response.cancel',response_id:answer.id});}
  }
  async function next(){
    if(closed||answer||reserving)return;
    const item=pending.shift();
    if(!item)return;
    reserving=true;
    const ordinal=await ledger.reserve().finally(()=>{reserving=false;});
    if(closed)return;
    if(!ordinal||ordinal>maxResponses){end('budget');return;}
    answer={item,ordinal,discard:false,cancelSent:false,done:false,bytes:0,caption:''};
    emit({type:'phase',phase:'thinking'});
    send(realtimeReply(item,history));
  }
  async function save(){
    const exchange=answer;
    if(!exchange?.done||!exchange.final)return;
    if(exchange.discard){answer=undefined;await next();return;}
    const prompt=transcripts.get(exchange.item);
    if(!prompt)return;
    const pair={prompt,reply:exchange.final,usage:exchange.usage};
    const turnId=await ledger.save(exchange.ordinal,pair);
    if(closed)return;
    if(!turnId){end('revoked');return;}
    if(answer===exchange)answer=undefined;
    if(!exchange.discard)history.push(pair);
    emit({type:'saved',turnId,prompt});
    emit({type:'phase',phase:'listening'});
    await next();
  }
  async function receive(value:unknown){
    if(closed)return;
    const e=frame.safeParse(value).data;
    if(!e){end('invalidStream');return;}
    const item=z.object({type:z.string()}).safeParse(e.item).data;
    if(e.type.startsWith('response.function_call')||e.type.startsWith('response.mcp')||item?.type.includes('function_call')||item?.type.includes('mcp')){end('invalidStream');return;}
    switch(e.type){
      case 'session.created': {
        if(updated){end('invalidStream');break;}
        updated=true;send({type:'session.update',session:voiceSessionProfile(input.model,input.language,instructions)});break;
      }
      case 'session.updated': {
        const ack=safetyAck.safeParse(e.session).data;
        if(ready||!updated||!ack||(ack.model!==input.model&&!new RegExp(`^${input.model.replaceAll('.','\\.')}-\\d{4}-\\d{2}-\\d{2}$`,'u').test(ack.model))){end('invalidStream');break;}
        ready=true;emit({type:'ready'});break;
      }
      case 'input_audio_buffer.speech_started': if(ready){interrupt();emit({type:'phase',phase:'speaking'});} break;
      case 'input_audio_buffer.committed': {
        const item=itemId.safeParse(e.item_id).data;
        if(!ready||!item||!bytes){end('invalidStream');break;}
        if(seen.has(item))break;
        if(seen.size>=maxResponses){end('budget');break;}
        seen.add(item);pending.push(item);
        if(seen.size===maxResponses)emit({type:'inputPaused'});
        await next();break;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const item=itemId.safeParse(e.item_id).data;
        if(!item||typeof e.transcript!=='string'||e.transcript.length>12000||transcripts.size>maxResponses+1){end('invalidStream');break;}
        const text=cleaned(e.transcript);
        if(!text){if(item===answer?.item||pending.includes(item))end('invalidStream');break;}
        transcripts.set(item,text);await save();break;
      }
      case 'conversation.item.input_audio_transcription.failed': end('unavailable');break;
      case 'response.created': {
        const id=z.object({id:itemId}).safeParse(e.response).data?.id;
        if(!answer||answer.id||!id){end('invalidStream');break;}
        answer.id=id;
        if(answer.discard)interrupt();else emit({type:'phase',phase:'replying'});
        break;
      }
      case 'response.output_audio.delta': {
        if(!answer||!answer.id||answer.id!==e.response_id){end('invalidStream');break;}
        if(answer.discard||answer.done)break;
        const audio=base64.safeParse(e.delta).data;
        if(!audio||audio.length%4){end('invalidStream');break;}
        const decoded=Buffer.from(audio,'base64');
        answer.bytes+=decoded.length;
        if(decoded.length%2||decoded.toString('base64')!==audio||answer.bytes>voiceLimits.rate*2*voiceLimits.outputSeconds){end('budget');break;}
        emit({type:'audio',pcm:audio});break;
      }
      case 'response.output_audio_transcript.delta': {
        if(answer?.id&&answer.id===e.response_id&&!answer.discard&&!answer.done&&typeof e.delta==='string'){
          answer.caption=cleaned(answer.caption+e.delta);emit({type:'caption',text:answer.caption});
        }
        break;
      }
      case 'response.done': {
        const result=responseStatus.safeParse(e.response).data;
        if(!answer||!result||result.id!==answer.id||answer.done){end('invalidStream');break;}
        if(result.output.some((item)=>item.type!=='message'||item.role!=='assistant')){end('invalidStream');break;}
        if(answer.discard){answer=undefined;emit({type:'phase',phase:'listening'});await next();break;}
        if(result.status!=='completed'){end('unavailable');break;}
        const final=cleaned(result.output.flatMap((item)=>item.content??[]).filter((part)=>part.type==='output_audio').map((part)=>part.transcript??'').join('\n'));
        if(!answer.bytes||!final){end('invalidStream');break;}
        answer.done=true;answer.final=final;
        const usage=result.usage;
        if(usage)answer.usage=usageSchema.safeParse({inputTokens:usage.input_tokens,outputTokens:usage.output_tokens,cachedInputTokens:usage.input_token_details?.cached_tokens??null,reasoningTokens:usage.output_token_details?.reasoning_tokens??null}).data;
        await save();break;
      }
      case 'error': end('unavailable'); break;
    }
  }
  function observe(event:unknown){
    if(closed)return;
    if(++queued>80){end('budget');return;}
    work=work.then(()=>receive(event)).catch(()=>end('unavailable')).finally(()=>{queued--;});
  }
  const timer=setTimeout(()=>end(ready?'expired':'unavailable'),voiceLimits.lifetimeMs);
  const watch=setInterval(()=>{
    if(closed||checking)return;
    if(!ready&&Date.now()-started>8500){end('unavailable');return;}
    checking=true;
    checked=ledger.current().then((allowed)=>{if(!allowed)end('revoked');}).catch(()=>end('unavailable')).finally(()=>{checking=false;});
  },420);
  try{port=transport(input.model,input.workspaceId,observe,()=>end('unavailable'));if(closed)port.close();}
  catch{end('unavailable');}
  return {
    async idle(){await work;await checked;},
    close:end,
    act(action:VoiceAction){
      if(closed)return false;
      if(action.type==='stop'){end('stopped');return true;}
      if(action.type==='interrupt'){interrupt();return true;}
      if(!ready||action.sequence!==sequence+1)return false;
      if(seen.size>=maxResponses){sequence=action.sequence;return true;}
      const audio=Buffer.from(action.pcm,'base64');
      if(audio.length<2||audio.length%2||audio.length>voiceLimits.frameBytes||audio.toString('base64')!==action.pcm)return false;
      bytes+=audio.length;sequence=action.sequence;
      if(bytes>voiceLimits.rate*2*voiceLimits.inputSeconds||bytes>voiceLimits.rate*2*(Date.now()-started+550)/1000){end('budget');return false;}
      send({type:'input_audio_buffer.append',audio:action.pcm});
      return !closed;
    },
  };
}
