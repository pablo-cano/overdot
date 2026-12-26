'use client';
import {FieldReview,type FieldTools} from './field-review';
import {ActionDialog} from '../ui/action-dialog';

import { artifactListSchema, artifactMetadataSchema, artifactFormatFromName, artifactUploadFormatSchema, artifactUploadFormats, artifactMedia, artifactLimits, artifactPreviewSchema, isStillImage, mediaLimits, pdfQuerySchema, pdfSearchResultsSchema, resourceIdSchema, type ArtifactMetadata, type PdfSearchResult } from '@overdot/core';
import { Download, FileText, Image as ImageIcon, Volume2 } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ExtractionControl } from './media-controls';
import { LocalTimestamp } from '@/components/local-timestamp';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/fields';
import { post, workspaceMutationHeaders } from '@/lib/http-client';

export type FileScope = { projectId?: string; conversationId?: string; taskId?: string; turnId?: string };
export const fileQuery = (scope: FileScope) => new URLSearchParams(Object.entries(scope).filter((entry): entry is [string, string] => typeof entry[1] === 'string')).toString();

export function useScopedFiles(initial: ArtifactMetadata[], scope: FileScope, refresh = true) {
  const [files, setFiles] = useState(initial);
  const [loaded, setLoaded] = useState<{ query: string; error: boolean }>();
  const query = fileQuery(scope);
  useEffect(() => {
    if (!refresh || !query) return;
    const controller = new AbortController();
    const { signal } = controller;
    void fetch(`/api/files?${query}`, { cache: 'no-store', signal }).then(async (response) => {
      if (!response.ok) throw new Error('Artifact list unavailable.');
      const next = artifactListSchema.parse(await response.json());
      if (!signal.aborted) { setFiles(next); setLoaded({ query, error: false }); }
    }).catch(() => { if (!signal.aborted) setLoaded({ query, error: true }); });
    return () => controller.abort();
  }, [query, refresh]);
  return { files, setFiles, loading: refresh && !!query && loaded?.query !== query, unavailable: loaded?.query === query && loaded.error };
}

export function FileShelf({ tools, scope, files, change, manage, allowUpload = false, transcription = false, onTranscript }: { tools?:FieldTools; scope: FileScope; files: ArtifactMetadata[]; change: (files: ArtifactMetadata[]) => void; manage: boolean; allowUpload?: boolean;transcription?:boolean;onTranscript?:(text:string)=>void }) {
  const t = useTranslations('Files');
  const common = useTranslations('Common');
  const router = useRouter();
  const key = useId();
  const operation = useRef<{file:File;id:string}>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState<'stored' | 'removed'>();
  const [preview, setPreview] = useState<{ file: ArtifactMetadata; content: string | null; page?: number; imageOnly?: boolean;ocrLanguage?:import('@overdot/core').Locale|null }>();
  const [mediaPreview,setMediaPreview]=useState<{file:ArtifactMetadata;url:string;audio:boolean}>();
  useEffect(()=>()=>{if(mediaPreview)URL.revokeObjectURL(mediaPreview.url);},[mediaPreview]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PdfSearchResult[]>();
  const [saved, setSaved] = useState<string>();
  const changeRef=useRef(change);
  useEffect(()=>{changeRef.current=change;},[change]);
  const scopeQuery=fileQuery(scope);
  const [uploading,uploadDialog]=useState(false);
  const focus=useTranslations('Focus');
  const [filename,filterFiles]=useState('');
  const shown=files.filter(f=>f.filename.toLowerCase().includes(filename.trim().toLowerCase()));
  const pendingExtraction=files.some(({extraction})=>extraction?.state==='queued'||extraction?.state==='running');
  useEffect(()=>{
    if(!pendingExtraction)return;
    const controller=new AbortController();
    let inFlight=false;
    const timer=window.setInterval(async()=>{
      if(inFlight)return;
      inFlight=true;
      try {
        const response=await fetch(`/api/files?${scopeQuery}`,{cache:'no-store',signal:controller.signal});
        if(!response.ok)return;
        const next=artifactListSchema.parse(await response.json());
        if(!controller.signal.aborted){
          changeRef.current(next);
          if(next.every(({extraction})=>extraction?.state!=='queued'&&extraction?.state!=='running')) router.refresh();
        }
      } catch {} finally {inFlight=false;}
    },1500);
    return ()=>{window.clearInterval(timer);controller.abort();};
  },[pendingExtraction,router,scopeQuery]);
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (!file || !file.size || file.size > artifactLimits.bytes || !artifactUploadFormatSchema.safeParse(artifactFormatFromName(file.name)).success) { setError(true); return; }
    const params = new URLSearchParams(fileQuery(scope));
    params.set('filename', file.name);
    if(operation.current?.file!==file) operation.current={file,id:crypto.randomUUID()};
    params.set('requestId',operation.current.id);
    setError(false); setStatus(undefined); setPending(true);
    try {
      const response = await fetch(`/api/files?${params}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream',...workspaceMutationHeaders() }, body: file });
      if (!response.ok) throw new Error('Artifact upload unavailable.');
      const stored = artifactMetadataSchema.parse(await response.json());
      change([stored, ...files.filter(({ id }) => id !== stored.id)]);
      operation.current=null;
      if (inputRef.current) inputRef.current.value = '';
      uploadDialog(false);filterFiles('');setStatus('stored'); router.refresh();
    } catch { setError(true); }
    finally { setPending(false); }
  }
  async function show(file: ArtifactMetadata, page = file.pdf || isStillImage(file.format) ? 1 : undefined) {
    setPending(true); setError(false); setStatus(undefined); setSaved(undefined);setMediaPreview(undefined);
    try {
      const response = await fetch(`/api/files/${file.id}?preview=1${page ? `&page=${page}` : ''}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Artifact preview unavailable.');
      const parsed = artifactPreviewSchema.parse(await response.json());
      if (!page && !parsed.content) throw new Error('Artifact has no extracted preview.');
      setPreview({ file, content: parsed.content, page:parsed.page, imageOnly:parsed.imageOnly,ocrLanguage:parsed.ocrLanguage });
    } catch { setError(true); }
    finally { setPending(false); }
  }
  async function showMedia(file:ArtifactMetadata) {
    setError(false);setPending(true);setPreview(undefined);
    try {
      const audio=file.format==='wav';
      const response=await fetch(`/api/files/${file.id}?media=1`,{cache:'no-store'});
      if(!response.ok||response.headers.get('content-type')!==(audio?'audio/wav':'image/jpeg'))throw new Error('Review media preview.');
      const blob=await response.blob();
      if(blob.size>(audio?44+mediaLimits.audioSeconds*mediaLimits.pcmRate*2:mediaLimits.visualBytes))throw new Error('Media preview exceeds its budget.');
      setMediaPreview({file,audio,url:URL.createObjectURL(blob)});
    }catch{setError(true);}
    finally{setPending(false);}
  }
  async function search(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed=pdfQuerySchema.safeParse(query);
    if (!parsed.success || !scope.projectId || pending) return;
    setPending(true); setError(false);
    try {
      const params=new URLSearchParams({projectId:scope.projectId,q:parsed.data});
      const response=await fetch(`/api/files/search?${params}`,{cache:'no-store'});
      if (!response.ok) throw new Error('PDF search unavailable.');
      setResults(pdfSearchResultsSchema.parse(await response.json()));
    } catch { setError(true); }
    finally { setPending(false); }
  }
  async function savePage(file:ArtifactMetadata,page:number) {
    setPending(true); setSaved(undefined); setError(false);
    const result=await post(`/api/files/${file.id}/knowledge`,{page},resourceIdSchema);
    setPending(false);
    if ('error' in result) setError(true);
    else setSaved(result.data.id);
  }
  async function remove(file: ArtifactMetadata) {
    setPending(true); setError(false); setStatus(undefined);
    try {
      const response = await fetch(`/api/files/${file.id}`, { method: 'DELETE', headers:workspaceMutationHeaders() });
      if (!response.ok) throw new Error('Artifact removal unavailable.');
      change(files.filter(({ id }) => id !== file.id));
      if (preview?.file.id === file.id) setPreview(undefined);
      if (mediaPreview?.file.id === file.id) setMediaPreview(undefined);
      setResults(results?.filter(({id})=>id!==file.id));
      setStatus('removed'); router.refresh();
    } catch { setError(true); }
    finally { setPending(false); }
  }
  const uploadForm=<form onSubmit={upload} className="grid min-w-0 gap-2">
      <Label htmlFor={`${key}-upload`}>{t('uploadLabel')}</Label>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Input ref={inputRef} id={`${key}-upload`} type="file" accept={[...artifactUploadFormats.map((format) => `.${artifactMedia[format].extension}`),'.jpeg'].join(',')} aria-describedby={`${key}-upload-hint`} className="min-w-0 max-w-md" disabled={pending} />
        <Button type="submit" variant="outline" disabled={pending}>{t('upload')}</Button>
      </div>
      <p className="text-xs text-muted-foreground" id={`${key}-upload-hint`}>{t('uploadHint')}</p>
    </form>;
  return <div className="grid min-w-0 gap-4">
    {manage && allowUpload && (scope.projectId&&!scope.conversationId?<ActionDialog label={t('upload')} open={uploading} onOpenChange={v=>{uploadDialog(v);setError(false)}} busy={pending}>{uploadForm}{error&&<p role="alert">{t('unavailable')}</p>}</ActionDialog>:uploadForm)}
    {scope.projectId && !scope.conversationId && files.some(({pdf,format,extraction})=>pdf?.status==='text'||isStillImage(format)&&extraction?.state==='completed') && <form onSubmit={search} className="grid gap-2">
      <Label htmlFor={`${key}-pdf-query`}>{t('pdfSearch')}</Label>
      <div className="flex flex-wrap gap-2"><Input id={`${key}-pdf-query`} type="search" value={query} onChange={(event)=>setQuery(event.currentTarget.value)} maxLength={120} className="max-w-xs" />
        <Button type="submit" variant="outline" disabled={pending || !pdfQuerySchema.safeParse(query).success}>{t('pdfFind')}</Button></div>
      {results && (results.length ? <ul className="grid gap-2" aria-label={t('pdfSearch')}>
        {results.map(({id,page,filename,excerpt})=><li key={`${id}:${page}`} className="rounded-lg border border-border p-3"><Button type="button" variant="ghost" className="h-auto whitespace-normal" disabled={pending || !files.some((file)=>file.id===id)} onClick={()=>{const file=files.find((item)=>item.id===id); if (file) void show(file,page);}}>{filename} · {t('pdfPage',{page})}</Button>
          <p dir="auto" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{excerpt}</p></li>)}
      </ul> : <p role="status" className="text-sm text-muted-foreground">{t('pdfNoResults')}</p>)}
    </form>}
    {error && <p role="alert" className="text-sm text-danger">{t('unavailable')}</p>}
    {status && <p role="status" className="text-sm">{t(status)}</p>}
    {scope.projectId&&!scope.conversationId&&<Input type="search" placeholder={focus('fileSearch')} aria-label={focus('fileSearch')} value={filename} onChange={e=>filterFiles(e.target.value)}/>}
    {filename&&!shown.length&&<p role="status">{focus('empty')}</p>}
    {!!shown.length && <ul className="grid gap-2" aria-label={t('list')}>
      {shown.map((file) => <li key={file.id} className="grid min-w-0 gap-2 rounded-lg border border-border p-3">
        <div><p dir="auto" className="font-semibold [overflow-wrap:anywhere]">{file.filename}</p>
          <p className="text-xs text-muted-foreground">{t(`format.${file.format}`)} · {t(`origin.${file.origin}`)} · {t('bytes', { count: file.bytes })} · <LocalTimestamp value={file.createdAt} /></p>
          {file.pdf && <p className="text-xs text-muted-foreground">{t('pdfPages',{count:file.pdf.pageCount})}{file.pdf.status==='noText' ? ` · ${t(file.pdf.imagePages ? 'pdfOcr' : 'pdfNoText')}` : ''}</p>}
        </div>
        {manage && allowUpload && <ExtractionControl file={file} transcription={transcription} change={(extraction)=>change(files.map((item)=>item.id===file.id?{...item,extraction}:item))}/>}
        <details>
          <summary className="cursor-pointer text-xs text-muted-foreground">{t('metadata')}</summary>
          <p dir="ltr" className="font-mono text-xs [overflow-wrap:anywhere]">SHA-256 {file.sha256}</p>
          {file.provenance.map((source) => <p key={source.citation} dir="ltr" className="text-xs [overflow-wrap:anywhere]">[{source.citation}] {source.url}</p>)}
        </details>
        <div className="flex flex-wrap gap-2">
          {isStillImage(file.format)&&<Button type="button" size="sm" variant="outline" disabled={pending} onClick={()=>void showMedia(file)}><ImageIcon aria-hidden="true"/>{t('previewImage')}</Button>}
          {file.format==='wav'&&<Button type="button" size="sm" variant="outline" disabled={pending} onClick={()=>void showMedia(file)}><Volume2 aria-hidden="true"/>{t('previewAudio')}</Button>}
          {file.previewable && <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void show(file)}><FileText aria-hidden="true" />{t('preview')}</Button>}
          <Button size="sm" variant="outline" asChild><a href={`/api/files/${file.id}`} aria-label={t('downloadNamed', { name: file.filename })}><Download aria-hidden="true" />{t('download')}</a></Button>
          {manage && <AlertDialog>
            <AlertDialogTrigger asChild><Button type="button" size="sm" variant="ghost" disabled={pending} aria-label={t('removeNamed', { name: file.filename })}>{t('remove')}</Button></AlertDialogTrigger>
            <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('confirmRemove')}</AlertDialogTitle><AlertDialogDescription>{t('confirmHint', { name: file.filename })}</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>{common('cancel')}</AlertDialogCancel><AlertDialogAction onClick={() => void remove(file)}>{t('remove')}</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>}
        </div>
      </li>)}
    </ul>}
    {!files.length && allowUpload && <p className="text-sm text-muted-foreground">{t('empty')}</p>}
    {mediaPreview&&<section aria-labelledby={`${key}-media`} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 id={`${key}-media`} className="text-sm font-semibold [overflow-wrap:anywhere]">{t('mediaNamed',{name:mediaPreview.file.filename})}</h3><Button type="button" size="sm" variant="ghost" onClick={()=>setMediaPreview(undefined)}>{common('close')}</Button></div>
      {mediaPreview.audio?<audio src={mediaPreview.url} controls preload="none" className="w-full max-w-sm" aria-labelledby={`${key}-media`}/>:
        <Image unoptimized src={mediaPreview.url} alt={t('mediaNamed',{name:mediaPreview.file.filename})} width={1000} height={700} className="max-h-96 h-auto w-auto max-w-full rounded-lg border border-border object-contain"/>}
    </section>}
    {preview && <section aria-labelledby={`${key}-preview`} className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 id={`${key}-preview`} className="text-sm font-semibold [overflow-wrap:anywhere]">{t('previewNamed', { name: preview.file.filename })}</h3>
        <Button type="button" size="sm" variant="ghost" onClick={() => setPreview(undefined)}>{common('close')}</Button></div>
      {preview.page && preview.file.pdf && <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" type="button" size="sm" disabled={pending || preview.page<=1} onClick={()=>void show(preview.file,preview.page!-1)}>{t('pdfPrevious')}</Button>
        <span className="text-sm">{t('pdfPageOf',{page:preview.page,total:preview.file.pdf.pageCount})}</span>
        <Button variant="outline" type="button" size="sm" disabled={pending || preview.page>=preview.file.pdf.pageCount} onClick={()=>void show(preview.file,preview.page!+1)}>{t('pdfNext')}</Button>
      </div>}
      {manage && !!preview.content && !!preview.page && preview.file.projectId && <div className="flex flex-wrap items-center gap-2"><Button variant="outline" type="button" size="sm" disabled={pending || !!saved} onClick={()=>void savePage(preview.file,preview.page!)}>{t('pdfSave')}</Button>
        {saved && <a className="text-sm underline" href={`/workspace/projects/${preview.file.projectId}/knowledge/${saved}`}>{t('pdfSaved')}</a>}</div>}
      {tools&&preview.content&&preview.page&&preview.file.projectId&&<FieldReview key={preview.file.id+preview.page} tools={tools} file={preview.file.id} project={preview.file.projectId} digest={preview.file.sha256} text={preview.content} page={preview.page} ocr={!!preview.ocrLanguage}/>}
      {preview.ocrLanguage&&<p className="text-xs text-muted-foreground">{t('ocrWarning')}</p>}
      {preview.file.format==='wav'&&preview.content&&onTranscript&&<Button type="button" variant="outline" size="sm" className="w-fit" onClick={()=>onTranscript(preview.content!)}>{t('reviewTranscript')}</Button>}
      {preview.content ? <pre aria-labelledby={`${key}-preview`} tabIndex={0} className="max-h-80 overflow-auto rounded-lg border border-border bg-sidebar p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{preview.content}</pre> : <p className="text-sm text-muted-foreground">{t(preview.imageOnly ? 'pdfOcr' : 'pdfNoText')}</p>}
    </section>}
  </div>;
}

export function ProjectFiles({ tools, projectId, initial, manage, transcription }: { tools?:FieldTools; projectId: string; initial: ArtifactMetadata[];manage:boolean;transcription:boolean }) {
  const t = useTranslations('Files');
  const [files, setFiles] = useState(initial);
  return <section aria-labelledby="project-files" className="mt-6 grid gap-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2 id="project-files" className="text-2xl font-semibold tracking-tight">{t('heading')}</h2>
    <FileShelf tools={tools} scope={{ projectId }} files={files} change={setFiles} manage={manage} allowUpload transcription={transcription} />
  </section>;
}
