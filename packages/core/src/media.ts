import { localeSchema } from './locales';
import { z } from 'zod';
import type { AgentModel } from './models';

export const stillImageFormats=['png','jpeg'] as const;
export const mediaFormats=[...stillImageFormats,'wav'] as const;
export type StillImageFormat=(typeof stillImageFormats)[number];
export const isStillImage=(value:string):value is StillImageFormat=>value==='png'||value==='jpeg';
export const mediaLimits={imagePixels:8_000_000,imageSide:4096,visualBytes:360_000,visualCount:2,pcmRate:16000,audioSeconds:20,ocrPages:8} as const;
export const nativeImageModels=['gpt-5.4-nano','gpt-5.4-mini','gpt-4.1-mini'] as const;
export const acceptsImages=(choice:AgentModel)=>choice.provider==='openai'&&!!choice.model&&nativeImageModels.some((id)=>id===choice.model);
export const mediaKind=z.enum(['ocr','transcribe']);
export const mediaLanguage=localeSchema;
export const mediaStates=z.enum(['queued','running','completed','noText','failed','cancelled']);
export const mediaFailures=z.enum(['rejected','unavailable','interrupted','scopeRevoked','executionBudget']);
export const mediaActionSchema=z.strictObject({kind:mediaKind,language:mediaLanguage,retry:z.literal(true).optional()}).refine((value)=>!value.retry||value.kind==='ocr');
export const mediaStatusSchema=z.strictObject({kind:mediaKind,language:mediaLanguage,state:mediaStates,failure:mediaFailures.nullable(),retryable:z.boolean().optional()});
export type MediaAction=z.infer<typeof mediaActionSchema>;
export type MediaStatus=z.infer<typeof mediaStatusSchema>;
export type VisualInput={filename:string;dataUrl:string;sha256:string};
export const mayUseAttachments=(choice:AgentModel,files:readonly {image?:StillImageFormat}[],expected:number)=>files.length===expected &&
  files.filter(({image})=>!!image).length<= (acceptsImages(choice)?mediaLimits.visualCount:0);

export function wavSamples(data:Uint8Array){
  if(data.byteLength<46 || data.byteLength>44+mediaLimits.pcmRate*2*mediaLimits.audioSeconds || data.byteLength%2) return undefined;
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  if(view.getUint32(0)!==0x52494646 || view.getUint32(8)!==0x57415645 || view.getUint32(12)!==0x666d7420 || view.getUint32(36)!==0x64617461) return undefined;
  if(view.getUint32(4,true)!==data.byteLength-8 || view.getUint32(16,true)!==16 || view.getUint16(20,true)!==1 || view.getUint16(22,true)!==1 || view.getUint32(24,true)!==mediaLimits.pcmRate ||
    view.getUint32(28,true)!==mediaLimits.pcmRate*2 || view.getUint16(32,true)!==2 || view.getUint16(34,true)!==16 || view.getUint32(40,true)!==data.byteLength-44) return undefined;
  return (data.byteLength-44)/2;
}

export function pcmWave(input:Float32Array,sampleRate:number) {
  const count=Math.floor(input.length/sampleRate*mediaLimits.pcmRate);
  if(!Number.isInteger(sampleRate)||sampleRate<mediaLimits.pcmRate || sampleRate>192000 || !Number.isSafeInteger(count) || count<1 || count>mediaLimits.pcmRate*mediaLimits.audioSeconds) throw new Error('Review audio length and sample rate.');
  const out=new Uint8Array(44+count*2),view=new DataView(out.buffer);
  view.setUint32(0,0x52494646);view.setUint32(4,out.length-8,true);view.setUint32(8,0x57415645);view.setUint32(12,0x666d7420);view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,mediaLimits.pcmRate,true);view.setUint32(28,mediaLimits.pcmRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);view.setUint32(36,0x64617461);view.setUint32(40,count*2,true);
  const ratio=sampleRate/mediaLimits.pcmRate;
  for(let i=0;i<count;i++){
    const begin=Math.floor(i*ratio), end=Math.floor((i+1)*ratio);
    let total=0;
    for(let n=begin;n<end;n++) total+=input[n]??0;
    const sample=Math.min(1,Math.max(-1,total/(end-begin)));
    view.setInt16(44+2*i,Math.round(sample*(sample<0?32768:32767)),true);
  }
  return out;
}
