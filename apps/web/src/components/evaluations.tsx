'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { isTaskActive } from '@overdot/core';
import { Story } from './visual/story';
import { useFlow } from './flows';
import { LocalTimestamp } from './local-timestamp';
import { TaskStatus } from './tasks/status';
import { Choice } from './ui/choice';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';

type Workspace = typeof import('@overdot/db/workspace');
type Results = Awaited<ReturnType<Workspace['evaluations']>>;
type Versions = Awaited<ReturnType<Workspace['agentVersions']>>;

export function EvaluationPanel({ agents, results }: { agents: { id: string; name: string }[]; results: Results }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, pending, error } = useFlow();
  const [first, choose] = useState(agents[0]?.id ?? '');
  useEffect(()=>{
    function inspect() {
      if (!/^#proposal-[a-f0-9-]{36}$/.test(location.hash)) return;
      const proposal=document.getElementById(location.hash.slice(1));
      if (!(proposal instanceof HTMLDetailsElement)) return;
      const comparisons=document.getElementById('compare-agents');
      if (comparisons instanceof HTMLDetailsElement) comparisons.open=true;
      proposal.open=true;
      proposal.querySelector('summary')?.focus();
      proposal.scrollIntoView({block:'center'});
    }
    inspect();
    window.addEventListener('hashchange',inspect);
    return ()=>window.removeEventListener('hashchange',inspect);
  },[]);
  const active = results.some(row => isTaskActive(row.state));
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [router, active]);
  const items = agents.map(a => ({value:a.id, label:a.name}));
  const others = items.filter(item => item.value !== first);
  return (
    <details className="min-w-0 rounded-2xl border bg-card p-4 text-sm" id="compare-agents">
      <summary className="cursor-pointer text-lg font-semibold">{t('Evaluate.title')}</summary>
      <p className="my-3 text-muted-foreground">{t('Evaluate.help')}</p>
      {!others.length ? <Link className="underline" href="/workspace/agents/new">{t('Evaluate.add')}</Link> :
        <form className="grid gap-3" onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          run({action:'compare', id:crypto.randomUUID(), agent:first, other:String(form.get('other')),
            objective:String(form.get('objective')), expected:String(form.get('expected'))});
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="compare-a">{t('Flow.executor')} A</label>
              <Choice id="compare-a" items={items} value={first} onChange={choose} />
            </div>
            <div className="min-w-0">
              <label htmlFor="compare-b">{t('Flow.executor')} B</label>
              <Choice id="compare-b" name="other" key={first} items={others} defaultValue={others[0]?.value} />
            </div>
          </div>
          <label>{t('Tasks.objective')}<Textarea name="objective" required maxLength={4000} /></label>
          <label>{t('Evaluate.expected')}<Input name="expected" required maxLength={160} /></label>
          <Button disabled={pending}>{t('Evaluate.run')}</Button>
        </form>}
      {error}
      {Array.from(new Set(results.map(r => r.id))).map(id => {
        const pair = results.filter(r => r.id === id);
        return <article key={id} className="mt-5 grid min-w-0 gap-3 border-t pt-4 [overflow-wrap:anywhere]">
          <h3 className="font-semibold">{pair[0]?.objective}</h3>
          <p>{t('Evaluate.expected')} · {pair[0]?.expected}</p>
          <Story label={t('Visual.learn')} key={pair.map(r=>r.task+r.state+r.current).join()} story={{
            schema:1,run:'evaluation-'+id,revision:pair[0]!.revision,
            frames:pair.map(r=>({
              key:r.task,kind:'fact',refs:[r.task,String(r.revision)],href:'/workspace/tasks/'+r.task+'#history',
              title:(r.name??t('Agents.defaultName'))+' · '+t('Evaluate.version',{n:r.revision}),
              label:r.matched===null?t('Visual.fact'):t(r.matched?'Reliability.checked':'Reliability.mismatch'),
              visual:<div className="grid gap-3 rounded-xl bg-muted/50 p-4">
                <div><strong>{t('Evaluate.expected')}</strong><p>{r.expected}</p></div>
                <div className={'border-s-2 ps-3 '+(r.matched===null?'border-muted-foreground':r.matched?'border-emerald-500':'border-amber-500')}>
                  <strong>{t('Visual.observed')}</strong>
                  <p className="max-h-44 overflow-auto whitespace-pre-wrap">{r.reply??'—'}</p>
                  <TaskStatus state={r.state}/>
                </div>
              </div>,
              text:t('Collaboration.modelRequests',{count:r.requests})
            }))
          }}/>
          <div className="grid gap-3 md:grid-cols-2">
            {pair.map(r => <div key={r.task} className="grid min-w-0 content-start gap-3 rounded-xl bg-sidebar p-4">
              <Link className="font-semibold hover:underline" href={'/workspace/agents/'+r.agent}>
                {r.name ?? t('Agents.defaultName')} · {t('Evaluate.version',{n:r.revision})}
              </Link>
              <p>{r.model ?? t('Agents.deterministic')} · {t('Collaboration.modelRequests',{count:r.requests})}</p>
              {r.matched === null ? <TaskStatus state={r.state}/> :
                <strong>{t(r.matched ? 'Reliability.checked' : 'Reliability.mismatch')}</strong>}
              {r.reply && <p className="max-h-44 overflow-auto whitespace-pre-wrap">{r.reply}</p>}
              <Link className="underline" href={'/workspace/tasks/'+r.task}>{t('Approvals.openTask')}</Link>
              {r.matched === false && r.current === r.revision && <details id={'proposal-'+r.task}>
                <summary className="cursor-pointer font-medium">{t('Evaluate.proposal')}</summary>
                <form className="mt-3 grid gap-2" onSubmit={e => {
                  e.preventDefault();
                  run({action:'improve',id:r.agent,current:r.current,task:r.task,
                    instructions:String(new FormData(e.currentTarget).get('instructions'))});
                }}>
                  <label>{t('Evaluate.review')}
                    <Textarea required name="instructions" rows={6} maxLength={3000}
                      defaultValue={[r.instructions,t('Evaluate.suggestion',{expected:r.expected})].filter(Boolean).join('\n\n')} />
                  </label>
                  <Button disabled={pending} className="h-auto whitespace-normal">{t('Evaluate.apply')}</Button>
                </form>
              </details>}
            </div>)}
          </div>
        </article>;
      })}
    </details>
  );
}

export function ProfileHistory({ id, versions }: { id: string; versions: Versions }) {
  const t = useTranslations();
  const { run, pending, error } = useFlow();
  const current = versions[0]?.revision;
  return <section className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 text-sm sm:p-6">
    <h2 className="text-xl font-semibold">{t('Evaluate.history')}</h2>
    <p>{t('Evaluate.scope')}</p>
    {error}
    {versions.map(({profile,revision,saved}) => (
      <details className="min-w-0 border-t pt-3 [overflow-wrap:anywhere]" key={revision}>
        <summary className="cursor-pointer font-semibold">
          {t('Evaluate.version',{n:revision})} · <LocalTimestamp value={saved} /> · {profile.name ?? t('Agents.defaultName')}
        </summary>
        <p className="mt-3">{profile.description}</p>
        <p className="my-2">{t(`Agents.${profile.provider}`)}{profile.model && ' · '+profile.model}</p>
        <p className="whitespace-pre-wrap">{profile.instructions || t('Agents.noInstructions')}</p>
        {current && revision < current &&
          <Button variant="outline" className="mt-3 h-auto whitespace-normal" disabled={pending}
            onClick={()=>run({action:'restoreAgent',id,revision,current},()=>window.location.reload())}>
            {t('Evaluate.restore')}
          </Button>}
      </details>
    ))}
  </section>;
}
