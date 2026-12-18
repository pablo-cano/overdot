'use client';

import { researchReviewResult,type ResearchSource,type SearchEvidence } from '@overdot/core';
import { useTranslations } from 'next-intl';
import { useId,useRef,useState } from 'react';
import Link from 'next/link';
import { LocalTimestamp } from '@/components/local-timestamp';
import { AlertDialog,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { post } from '@/lib/http-client';
import { cn } from '@/lib/utils';

export function ResearchResults({ sources, search, save, configuredTimeZone, compact }: { sources: ResearchSource[]; search?: SearchEvidence | null; save?: { lane: 'task' | 'turn'; id: string }; configuredTimeZone?: string; compact?: boolean }) {
  const t = useTranslations('Research'),common=useTranslations('Common');
  const heading=useId(),reviewButton=useRef<HTMLButtonElement>(null),savedLink=useRef<HTMLAnchorElement>(null);
  const [record, setRecord] = useState<{id:string;projectId:string}>();
  const [review,setReview]=useState<{title:string;body:string;digest:string}>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function reviewFindings(digest?:string) {
    if (!save || pending) return;
    setPending(true);
    setError(false);
    const result=await post('/api/research/knowledge',{...save,...(digest?{action:'save',digest}:{action:'preview'})},researchReviewResult);
    if('error' in result){setReview(undefined);setError(true);}
    else if(result.data.state==='draft')setReview(result.data);
    else{setRecord(result.data);setReview(undefined);}
    setPending(false);
  }
  return <section aria-labelledby={heading} className={cn('min-w-0 rounded-xl border border-border bg-card', compact ? 'p-3' : 'mb-5 p-5 sm:p-6')}>
    {compact ? <h3 id={heading} className="font-semibold">{t('results')}</h3> : <h2 id={heading} className="text-xl font-semibold">{t('results')}</h2>}
    <p className="mt-1 text-sm text-muted-foreground">{t('trust')}</p>
    {search && <div className="mt-4 grid gap-2 text-sm">
      <p dir="auto" className="[overflow-wrap:anywhere]"><strong>{t('query')}</strong> {search.query}</p>
      <p role="status">{t(`searchState.${search.state}`)}{search.error ? ` · ${t(`searchError.${search.error}`)}` : ''}</p>
      {!!search.hits.length && <details>
        <summary className="cursor-pointer font-medium">{t('discovered', { count: search.hits.length })}</summary>
        <ul className="mt-2 grid list-disc gap-2 pl-4">{search.hits.map(({ url, title }) => <li key={url} className="[overflow-wrap:anywhere]"><p dir="auto">{title}</p><p dir="ltr" className="font-mono text-xs text-muted-foreground">{url}</p></li>)}</ul>
      </details>}
    </div>}
    {!!sources.length && <ol className="mt-4 grid gap-2">
      {sources.map(({ citation, url, state, content }) => <li key={citation} className="min-w-0 rounded-lg border border-border p-3">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium"><span>[{citation}]</span><Badge variant="outline">{t(`state.${state}`)}</Badge></p>
        <p className="mt-1 font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]" dir="ltr">{url}</p>
        {content && <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-medium">{t('excerpt', { citation })}</summary>
          {content.title && <p dir="auto" className="mt-2 font-semibold [overflow-wrap:anywhere]">{content.title}</p>}
          <p dir="auto" className="mt-2 leading-6 [overflow-wrap:anywhere]">{content.excerpt}</p>
          <div className="mt-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {content.finalUrl && content.finalUrl !== url && <p>{t('finalUrl')} · <span dir="ltr">{content.finalUrl}</span></p>}
            {content.publishedAt && <p>{t('published')} · {content.publishedAt}</p>}
            <p>{t('retrieved')} · <LocalTimestamp value={content.fetchedAt} configuredTimeZone={configuredTimeZone} /></p>
            <p dir="ltr">{content.media} · SHA-256 <code>{content.sha256}</code></p>
          </div>
        </details>}
      </li>)}
    </ol>}
    {save&&(!search||search.state==='completed')&&sources.some((source)=>source.content)&&<div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      {record?<Link ref={savedLink} className="underline" href={`/workspace/projects/${record.projectId}/knowledge/${record.id}`}>{t('savedFindings')}</Link>:<Button ref={reviewButton} type="button" size="sm" variant="outline" disabled={pending} onClick={()=>void reviewFindings()}>{t('reviewFindings')}</Button>}
      {error&&<p role="alert" className="text-danger">{t('saveFailed')}</p>}
    </div>}
    <AlertDialog open={!!review} onOpenChange={(open)=>{if(!open&&!pending)setReview(undefined);}}><AlertDialogContent onCloseAutoFocus={(event)=>{event.preventDefault();(reviewButton.current??savedLink.current)?.focus();}}>
      <AlertDialogHeader><AlertDialogTitle>{t('reviewFindings')}</AlertDialogTitle><AlertDialogDescription>{t('reviewHint')}</AlertDialogDescription></AlertDialogHeader>
      {review&&<div className="grid min-w-0 gap-2"><h3 dir="auto" className="font-medium [overflow-wrap:anywhere]">{review.title}</h3><pre tabIndex={0} dir="auto" className="max-h-[45vh] overflow-auto rounded-md border border-border p-3 text-xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">{review.body}</pre></div>}
      <AlertDialogFooter><AlertDialogCancel disabled={pending}>{common('cancel')}</AlertDialogCancel><Button type="button" disabled={pending||!review} onClick={()=>void reviewFindings(review?.digest)}>{t('saveFindings')}</Button></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}
