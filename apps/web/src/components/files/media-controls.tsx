'use client';

import { locales, artifactPreviewSchema, isStillImage, mediaLanguage, mediaLimits, resourceIdSchema, type ArtifactMetadata, type MediaStatus } from '@overdot/core';
import { useLocale,useTranslations } from 'next-intl';
import { useId,useState } from 'react';
import { AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle,AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { SearchChoice } from '@/components/ui/choice';
import { Label } from '@/components/ui/fields';
import { post,workspaceMutationHeaders } from '@/lib/http-client';

export function ExtractionControl({file,transcription,change}:{file:ArtifactMetadata;transcription:boolean;change:(status:MediaStatus)=>void}){
  const t=useTranslations('Media'),common=useTranslations('Common'),locale=useLocale();
  const key=useId();
  const [language,setLanguage]=useState(locale);
  const [pending,setPending]=useState(false),[error,setError]=useState(false);
  const status=file.extraction;
  const path=`/api/files/${file.id}/extract`;
  const kind=file.format==='wav'?'transcribe':isStillImage(file.format)||file.pdf?.imagePages?'ocr':undefined;
  if(!kind||file.origin!=='upload')return null;
  async function launch(retry=false){
    if(pending||!kind)return;
    const parsed=mediaLanguage.safeParse(retry?status?.language:language);
    if(!parsed.success)return;
    setPending(true);setError(false);
    const result=await post(path,{kind,language:parsed.data,...(retry?{retry:true}:{})},resourceIdSchema);
    setPending(false);
    if('error' in result)setError(true);else change({kind,language:parsed.data,state:'queued',failure:null});
  }
  async function cancel(){
    if(pending||!status)return;
    setPending(true);setError(false);
    try{
      const response=await fetch(path,{method:'DELETE',headers:workspaceMutationHeaders()});
      if(!response.ok)throw new Error('Extraction no longer running.');
      change({...status,state:'cancelled',failure:null});
    } catch {setError(true);}
    finally {setPending(false);}
  }
  return <div className="grid min-w-0 gap-2">
    {status?<div className="flex flex-wrap items-center gap-2">
      <span role="status" className="text-xs text-muted-foreground">{t(`kind.${status.kind}`)} · {t(`language.${status.language}`)} · {t(`state.${status.state}`)}{status.failure?` · ${t(`failure.${status.failure}`)}`:''}</span>
      {status.retryable&&<Button type="button" size="sm" variant="outline" disabled={pending} onClick={()=>void launch(true)}>{t('retryOcr')}</Button>}
      {(status.state==='queued'||status.state==='running')&&<Button type="button" size="sm" variant="outline" disabled={pending} onClick={()=>void cancel()}>{t('cancelExtraction')}</Button>}
    </div>:kind==='transcribe'&&!transcription?<p className="text-xs text-muted-foreground">{t('transcriptionDisabled')}</p>:
      file.pdf&&file.pdf.imagePages>mediaLimits.ocrPages?<p className="text-xs text-muted-foreground">{t('pageBudget',{count:mediaLimits.ocrPages})}</p>:
        <div className="flex flex-wrap items-end gap-2"><div className="grid gap-1"><Label htmlFor={key}>{t('extractLanguage')}</Label>
          <SearchChoice id={key} value={language} onChange={(value)=>setLanguage(mediaLanguage.parse(value))} items={locales.map(value=>({value,label:t(`language.${value}`)}))} /></div>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button type="button" size="sm" variant="outline" disabled={pending}>{t(`kind.${kind}`)}</Button></AlertDialogTrigger>
            <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t(`kind.${kind}`)}</AlertDialogTitle><AlertDialogDescription>{t(kind==='ocr'?'ocrConsent':'transcribeConsent',{file:file.filename})}</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>{common('cancel')}</AlertDialogCancel><AlertDialogAction onClick={()=>void launch()}>{t('confirmExtraction')}</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>}
    {error&&<p role="alert" className="text-xs text-danger">{t('extractionError')}</p>}
  </div>;
}

export function TranscriptPicker({files,accept,disabled}:{files:ArtifactMetadata[];accept:(text:string)=>void;disabled:boolean}){
  const t=useTranslations('Media'),id=useId();
  const [file,setFile]=useState(''),[error,setError]=useState(false),[pending,setPending]=useState(false);
  const available=files.filter(({format,extraction})=>format==='wav'&&extraction?.state==='completed');
  if(!available.length)return null;
  async function loadTranscript(){
    if(!available.some(({id})=>id===file)||pending)return;
    setPending(true);setError(false);
    try {
      const response=await fetch(`/api/files/${file}?preview=1`,{cache:'no-store'});
      if(!response.ok)throw new Error('Transcript unavailable.');
      const text=artifactPreviewSchema.parse(await response.json()).content;
      if(!text)throw new Error('Transcript is empty.');
      accept(text);
    } catch {setError(true);}
    finally {setPending(false);}
  }
  return <div className="grid gap-1"><Label htmlFor={id}>{t('findTranscript')}</Label>
    <div className="flex flex-wrap items-center gap-2"><SearchChoice id={id} value={file} onChange={setFile} disabled={disabled||pending} items={available.map(({id,filename})=>({value:id,label:filename}))} />
      <Button type="button" size="sm" variant="outline" disabled={disabled||pending||!file} onClick={()=>void loadTranscript()}>{t('useTranscript')}</Button></div>
    <p className="text-xs text-muted-foreground">{t('reviewTranscript')}</p>{error&&<p role="alert" className="text-xs text-danger">{t('extractionError')}</p>}
  </div>;
}
