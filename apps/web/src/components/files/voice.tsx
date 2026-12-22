'use client';

import { artifactMetadataSchema, mediaLimits, pcmWave, type ArtifactMetadata } from '@overdot/core';
import { Mic, Square, Volume2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { workspaceMutationHeaders } from '@/lib/http-client';

type RecordingTarget = {conversationId:string;onStored:(file:ArtifactMetadata)=>void;onTranscript?:never}
  | {conversationId?:never;onStored?:never;onTranscript:(text:string)=>void};
export function VoiceCapture({conversationId,onStored,disabled,onBusy,onTranscript}:RecordingTarget & {disabled:boolean;onBusy?:(busy:boolean)=>void}) {
  const ui=useTranslations('Dot');
  const attempt=useRef<string>(null);
  const t=useTranslations('Media');
  const live=useRef<{stop:()=>void}>(null);
  const [state,setState]=useState<'idle'|'opening'|'recording'|'review'|'saving'>('idle');
  const [recording,setRecording]=useState<{blob:Blob;url:string}>();
  const [error,setError]=useState(false);
  useEffect(()=>{onBusy?.(state!=='idle');},[state,onBusy]);
  useEffect(()=>()=>{live.current?.stop();live.current=null;},[]);
  useEffect(()=>()=>{if(recording)URL.revokeObjectURL(recording.url);},[recording]);

  async function start(){
    if(state!=='idle') return;
    setError(false);setState('opening');
    let stream:MediaStream|undefined,context:AudioContext|undefined,worklet:AudioWorkletNode|undefined;
    let timer:number|undefined;
    const capture={stop:()=>{
      window.clearTimeout(timer);
      if(worklet){worklet.port.onmessage=null;worklet.disconnect();worklet.port.close();}
      stream?.getTracks().forEach((track)=>track.stop());
      if(context) void context.close().catch(()=>undefined);
    }};
    live.current=capture;
    try {
      if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode) throw new Error('Review microphone support.');
      context=new AudioContext();
      const ready=context.resume().then(()=>true,()=>false);
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
      if(live.current!==capture){capture.stop();return;}
      const readyInTime=await Promise.race([ready,new Promise<boolean>((resolve)=>{timer=window.setTimeout(()=>resolve(false),5000);})]);
      window.clearTimeout(timer);
      if(live.current!==capture)return;
      if(!readyInTime)throw new Error('Audio context did not start.');
      await context.audioWorklet.addModule('/overdot-recorder.js');
      if(live.current!==capture){capture.stop();return;}
      if(context.sampleRate<mediaLimits.pcmRate||context.sampleRate>192000) throw new Error('Review recording sample rate.');
      const sampleRate=context.sampleRate;
      const pcm=new Float32Array(mediaLimits.audioSeconds*sampleRate);
      let count=0;
      worklet=new AudioWorkletNode(context,'overdot-recorder',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
      const finish=()=>{
        if(live.current!==capture)return;
        capture.stop();live.current=null;
        if(count<sampleRate/2){setState('idle');setError(true);return;}
        try {
          const bytes=pcmWave(pcm.subarray(0,count),sampleRate);
          const blob=new Blob([Uint8Array.from(bytes)],{type:'audio/wav'});
          setRecording({blob,url:URL.createObjectURL(blob)});setState('review');
        } catch {setError(true);setState('idle');}
      };
      worklet.port.onmessage=(event:MessageEvent<unknown>)=>{
        if(!(event.data instanceof Float32Array)||live.current!==capture)return;
        const addition=event.data.subarray(0,pcm.length-count);
        pcm.set(addition,count);count+=addition.length;
        if(count===pcm.length)finish();
      };
      worklet.port.start();
      stream.getAudioTracks().forEach((track)=>track.addEventListener('ended',finish,{once:true}));
      const quiet=context.createGain();quiet.gain.value=0;
      context.createMediaStreamSource(stream).connect(worklet).connect(quiet).connect(context.destination);
      timer=window.setTimeout(finish,mediaLimits.audioSeconds*1000);
      finishRef.current=finish;setState('recording');
    } catch {if(live.current===capture){capture.stop();live.current=null;setError(true);setState('idle');}}
  }
  const finishRef=useRef<()=>void>(null);
  function discard(){const capture=live.current;live.current=null;attempt.current=null;capture?.stop();finishRef.current=null;setRecording(undefined);setError(false);setState('idle');}
  async function save(){
    if(!recording||state!=='review')return;
    const cancel=new AbortController();live.current={stop:()=>cancel.abort()};
    setError(false);setState('saving');
    try {
      if(onTranscript){
        const path='/api/dot/dictation?id='+(attempt.current??=crypto.randomUUID());
        const headers=workspaceMutationHeaders();
        const signal=AbortSignal.any([cancel.signal,AbortSignal.timeout(60000)]);
        const submitted=await fetch(path,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream'},body:recording.blob,signal});
        if(!submitted.ok&&submitted.status!==409)throw Error();
        try {
          while(!signal.aborted){
            await new Promise(resolve=>setTimeout(resolve,750));
            const response=await fetch(path,{signal,headers,cache:'no-store'});
            if(!response.ok)throw Error();
            const result=await response.json();
            if(result.state==='done'&&typeof result.transcript==='string'){
              if(!signal.aborted){onTranscript(result.transcript);setRecording(undefined);setState('idle');}
              return;
            }
            if(result.state==='failed')throw Error();
          }
          throw Error();
        } finally {
          void fetch(path,{method:'DELETE',headers,keepalive:true}).catch(()=>undefined);
          attempt.current=null;
        }
      }
      const params=new URLSearchParams({conversationId,filename:`recording-${crypto.randomUUID().slice(0,8)}.wav`});
      const response=await fetch(`/api/files?${params}`,{method:'POST',headers:{'content-type':'application/octet-stream',...workspaceMutationHeaders()},body:recording.blob,signal:cancel.signal});
      if(!response.ok) throw new Error('Recording could not be stored.');
      const file=artifactMetadataSchema.parse(await response.json());
      if(!cancel.signal.aborted){onStored(file);setRecording(undefined);setState('idle');}
    } catch {if(!cancel.signal.aborted){setError(true);setState('review');}}
    finally {if(!cancel.signal.aborted)live.current=null;}
  }
  return <div className="grid min-w-0 gap-2 rounded-lg border p-3">
    <p className="text-xs text-muted-foreground">{t('recordHint',{seconds:mediaLimits.audioSeconds})}</p>
    <div className="flex flex-wrap gap-2">
      {state==='idle'&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>void start()}><Mic aria-hidden="true"/>{t('record')}</Button>}
      {state==='recording'&&<Button type="button" size="sm" onClick={()=>finishRef.current?.()}><Square aria-hidden="true"/>{t('stopRecording')}</Button>}
      {(state==='opening'||state==='recording'||state==='review')&&<Button type="button" size="sm" variant="ghost" onClick={discard}>{t('discard')}</Button>}
      {state==='review'&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>void save()}>{onTranscript?ui('transcribe'):t('saveRecording')}</Button>}
    </div>
    {recording&&<audio controls preload="none" className="w-full max-w-sm" src={recording.url} aria-label={t('reviewRecording')}/>}
    {state!=='idle'&&<p role="status" className="text-xs text-muted-foreground">{t(state)}</p>}
    {error&&<p role="alert" className="text-sm text-danger">{onTranscript&&recording?ui('voiceError'):t('recordError')}</p>}
  </div>;
}

export function SpeakReply({text}:{text:string}){
  const t=useTranslations('Media'),locale=useLocale();
  const [speaking,setSpeaking]=useState(false),[unavailable,setUnavailable]=useState(false);
  const playback=useRef<SpeechSynthesisUtterance>(null);
  useEffect(()=>()=>{if(playback.current){playback.current.onend=null;playback.current.onerror=null;window.speechSynthesis?.cancel();}},[]);
  function speak(){
    if(speaking){window.speechSynthesis.cancel();playback.current=null;setSpeaking(false);return;}
    const engine=window.speechSynthesis;
    const voice=engine?.getVoices().find((item)=>item.localService&&item.lang.toLowerCase().split(/[-_]/u)[0]===locale);
    if(!voice){setUnavailable(true);return;}
    setUnavailable(false);
    const message=new SpeechSynthesisUtterance(text.slice(0,6000));message.lang=voice.lang;message.voice=voice;
    const end=()=>{if(playback.current===message){playback.current=null;setSpeaking(false);}};
    message.onend=end;message.onerror=end;
    engine.cancel();playback.current=message;setSpeaking(true);engine.speak(message);
  }
  return <div className="mt-2 flex flex-wrap items-center gap-2"><Button size="sm" type="button" variant="ghost" onClick={speak}><Volume2 aria-hidden="true"/>{t(speaking?'stopSpeaking':'speak')}</Button>{unavailable&&<span role="status" className="text-xs text-muted-foreground">{t('noLocalVoice')}</span>}</div>;
}
