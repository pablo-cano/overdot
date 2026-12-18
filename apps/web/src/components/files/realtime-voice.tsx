'use client';

import { locales, localeSchema, realtimeModelSchema, voiceEventSchema, voiceLimits, voicePcm, type RealtimeModel, type VoiceAction, type VoiceEnd, type VoiceEvent } from '@overdot/core';
import { Mic, Square, VolumeX } from 'lucide-react';
import { useLocale,useTranslations } from 'next-intl';
import { useId,useEffect,useRef,useState } from 'react';
import { AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle,AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { SearchChoice } from '@/components/ui/choice';
import { Label } from '@/components/ui/fields';
import { workspaceMutationHeaders } from '@/lib/http-client';

type Phase='opening'|'listening'|'speaking'|'thinking'|'replying';
type Active={stop:(reason:VoiceEnd)=>void;interrupt:()=>void};

function player(engine:AudioContext){
  const scheduled=new Set<AudioBufferSourceNode>();let at=0;
  return {
    cut(){for(const source of scheduled)source.stop();scheduled.clear();at=0;},
    play(pcm:string){
      const raw=Uint8Array.from(atob(pcm),(value)=>value.charCodeAt(0)), view=new DataView(raw.buffer);
      if(raw.length%2||scheduled.size>=140||at-engine.currentTime>voiceLimits.outputSeconds)throw new Error('Review playback limit.');
      const decoded=engine.createBuffer(1,raw.length/2,voiceLimits.rate),data=decoded.getChannelData(0);
      for(let index=0;index<data.length;index++)data[index]=view.getInt16(index*2,true)/32768;
      const source=engine.createBufferSource();source.buffer=decoded;source.connect(engine.destination);
      const start=Math.max(engine.currentTime+0.026,at); at=start+decoded.duration;
      scheduled.add(source); source.onended=()=>{scheduled.delete(source);source.disconnect();};source.start(start);
    },
  };
}

export function RealtimeVoice({conversationId,models,disabled,onSaved,onActive}:{conversationId:string;models:readonly RealtimeModel[];disabled:boolean;onSaved:(turnId:string)=>void;onActive:(active:boolean)=>void}){
  const t=useTranslations('Realtime'),common=useTranslations('Common'),id=useId(),locale=useLocale();
  const names=useTranslations('Media.language');
  const [language,setLanguage]=useState(locale);
  const [model,setModel]=useState(models[0]);
  const [phase,setPhase]=useState<Phase>();
  const [end,setEnd]=useState<VoiceEnd>();
  const [caption,setCaption]=useState(''),[paused,setPaused]=useState(false),[saved,setSaved]=useState(0);
  const current=useRef<Active>(null);
  useEffect(()=>()=>{const old=current.current;current.current=null;old?.stop('stopped');},[]);

  async function start(){
    if(current.current||disabled||!model||!models.includes(model))return;
    setEnd(undefined);setCaption('');setSaved(0);setPaused(false);setPhase('opening');onActive(true);
    const controller=new AbortController(),{signal}=controller;
    const endpoint=`/api/conversations/${conversationId}/voice`,sessionId=crypto.randomUUID();
    const headers={'content-type':'application/json',...workspaceMutationHeaders()};
    let stream:MediaStream|undefined,engine:AudioContext|undefined,output:ReturnType<typeof player>|undefined,worklet:AudioWorkletNode|undefined;
    let timer:number|undefined,opened=false,micPaused=false,finishing=false,sending=false,sequence=0;
    const queue:string[]=[];
    const send=(action:VoiceAction,stopSignal:AbortSignal=signal)=>fetch(`${endpoint}/${sessionId}`,{method:'POST',headers,body:JSON.stringify(action),signal:stopSignal,cache:'no-store'});
    const endSession=(reason:VoiceEnd)=>{
      if(finishing)return;
      finishing=true;controller.abort();window.clearTimeout(timer);window.removeEventListener('pagehide',leave);
      queue.length=0;output?.cut();stream?.getTracks().forEach((track)=>track.stop());
      if(worklet){worklet.port.onmessage=null;worklet.port.close();worklet.disconnect();}
      if(engine)void engine.close().catch(()=>undefined);
      if(current.current===active){current.current=null;setPhase(undefined);setCaption('');setEnd(reason);onActive(false);}
    };
    const leave=()=>endSession('stopped');
    const active:Active={stop:endSession,interrupt:()=>{
      output?.cut();setCaption('');
      if(opened)void send({type:'interrupt'}).then((response)=>{if(!response.ok&&!signal.aborted)endSession('interrupted');}).catch(()=>{if(!signal.aborted)endSession('interrupted');});
    }};
    current.current=active;
    window.addEventListener('pagehide',leave,{once:true});
    async function flush(){
      if(sending||!opened||signal.aborted||micPaused)return;
      sending=true;
      try{
        while(queue.length&&!signal.aborted&&!micPaused){
          const response=await send({type:'audio',sequence:++sequence,pcm:queue.shift()!});
          if(!response.ok&&!micPaused)throw new Error('The audio stream was fenced.');
        }
      }catch{if(!signal.aborted)endSession('interrupted');}
      finally{sending=false;}
    }
    function notice(event:VoiceEvent){
      if(signal.aborted)return;
      if(event.type==='ready'){opened=true;setPhase('listening');void flush();}
      else if(event.type==='phase')setPhase(event.phase);
      else if(event.type==='cut'){output?.cut();setCaption('');}
      else if(event.type==='audio')output?.play(event.pcm);
      else if(event.type==='caption')setCaption(event.text);
      else if(event.type==='saved'){setSaved((count)=>count+1);setCaption('');onSaved(event.turnId);}
      else if(event.type==='inputPaused'){micPaused=true;queue.length=0;setPaused(true);stream?.getTracks().forEach((track)=>track.stop());}
      else endSession(event.reason);
    }
    try{
      if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode)throw new Error('Realtime microphone is unavailable.');
      engine=new AudioContext();
      const resumed=engine.resume().then(()=>true,()=>false);
      stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(signal.aborted){stream.getTracks().forEach((track)=>track.stop());return;}
      const ready=await Promise.race([resumed,new Promise<boolean>((resolve)=>{timer=window.setTimeout(()=>resolve(false),5000);})]);window.clearTimeout(timer);
      if(!ready||signal.aborted)throw new Error('Audio playback was blocked.');
      await engine.audioWorklet.addModule('/overdot-recorder.js');
      if(signal.aborted)return;
      output=player(engine);
      const rate=engine.sampleRate,block=rate>=48000?6144:rate>=32000?4096:2048;
      const samples=new Float32Array(block);let length=0;
      worklet=new AudioWorkletNode(engine,'overdot-recorder',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
      worklet.port.onmessage=(message:MessageEvent<unknown>)=>{
        if(signal.aborted||!opened||micPaused||!(message.data instanceof Float32Array))return;
        try{
          for(const sample of message.data){
            samples[length++]=sample;
            if(length<samples.length)continue;
            length=0;
            const bytes=voicePcm(samples,rate);
            let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
            queue.push(btoa(binary));
            if(queue.length>6){endSession('interrupted');return;}
            void flush();
          }
        }catch{endSession('unavailable');}
      };
      stream.getAudioTracks().forEach((track)=>track.addEventListener('ended',()=>{if(!micPaused)endSession('interrupted');},{once:true}));
      const quiet=engine.createGain();quiet.gain.value=0;
      engine.createMediaStreamSource(stream).connect(worklet).connect(quiet).connect(engine.destination);
      timer=window.setTimeout(()=>endSession('expired'),voiceLimits.lifetimeMs+3000);
      const response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({sessionId,model,language}),signal,cache:'no-store'});
      if(!response.ok||!response.body)throw new Error('Realtime voice admission failed.');
      const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let buffered='';
      try{
        while(!signal.aborted){
          const {value,done}=await reader.read();if(done)break;
          buffered+=decoder.decode(value,{stream:true});
          const lines=buffered.split('\n');buffered=lines.pop()??'';
          if(buffered.length>72000)throw new Error('The voice stream exceeded its frame limit.');
          for(const line of lines){if(line.length>72000)throw new Error('The voice stream exceeded its frame limit.');if(line)notice(voiceEventSchema.parse(JSON.parse(line)));}
        }
      }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
      if(!signal.aborted)endSession('interrupted');
    }catch{if(!signal.aborted)endSession('unavailable');}
  }
  return <section aria-labelledby={`${id}-voice`} className="space-y-3 rounded-xl border border-border bg-card p-4">
    <h3 id={`${id}-voice`} className="font-semibold">{t('heading')}</h3>
    {!phase&&<div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 space-y-1"><Label htmlFor={`${id}-model`}>{t('model')}</Label><SearchChoice id={`${id}-model`} value={model??''} onChange={(value)=>{const checked=realtimeModelSchema.safeParse(value);if(checked.success)setModel(checked.data);}} items={models.map((value)=>({value,label:value}))}/></div>
      <div className="min-w-0 flex-1 space-y-1"><Label htmlFor={`${id}-language`}>{t('language')}</Label><SearchChoice id={`${id}-language`} value={language} onChange={(value)=>setLanguage(localeSchema.parse(value))} items={locales.map(value=>({value,label:names(value)}))}/></div>
    </div>}
    <div className="flex flex-wrap gap-2">
      {!phase?<AlertDialog><AlertDialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={disabled||!model}><Mic aria-hidden="true"/>{t('start')}</Button></AlertDialogTrigger>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('start')}</AlertDialogTitle><AlertDialogDescription>{t('consent',{seconds:voiceLimits.inputSeconds,replies:voiceLimits.responses})}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>{common('cancel')}</AlertDialogCancel><AlertDialogAction onClick={()=>void start()}>{t('confirm')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>:<><Button type="button" size="sm" variant="outline" onClick={()=>current.current?.interrupt()} disabled={phase==='opening'}><VolumeX aria-hidden="true"/>{t('interrupt')}</Button><Button type="button" size="sm" onClick={()=>current.current?.stop('stopped')}><Square aria-hidden="true"/>{t('stop')}</Button></>}
    </div>
    {(phase||end)&&<p role="status" className="text-sm text-muted-foreground">{phase?t(`phase.${phase}`):t(`end.${end!}`)}</p>}
    {phase&&paused&&<p className="text-xs text-muted-foreground">{t('inputPaused')}</p>}
    {caption&&<p dir="auto" className="text-sm [overflow-wrap:anywhere]">{caption}</p>}
    {saved>0&&<p className="text-xs text-muted-foreground">{t('saved',{count:saved})}</p>}
  </section>;
}
