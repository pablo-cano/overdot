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
  const [partner,setPartner]=useState('');
  const [control,mode]=useState(false);
  const [objective,prompt]=useState('');
  const [expected,check]=useState('');
  const decided=results.filter(r=>r.matched!==null);
  const tracked=decided.filter(r=>r.adjusted!==null);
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
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 4000);
    return () => clearInterval(timer);
  }, [router, active]);
  const items = agents.map(a => ({value:a.id, label:a.name}));
  const others = items.filter(item => item.value !== first);
  return (
    <details className="min-w-0 rounded-2xl border bg-card p-4 text-sm" id="compare-agents">
      <summary className="cursor-pointer text-lg font-semibold">{t('Evaluate.title')}</summary>
      <p className="my-3 text-muted-foreground">{t('Evaluate.help')}</p>
      <p className="mb-3 text-muted-foreground">{t('Cases.help')}</p>
      {decided.length>0&&<div data-scores="" className="mb-4 grid gap-2 rounded-xl bg-muted p-4 sm:grid-cols-2">
        <p>{t('Cases.matches')} <strong>{decided.filter(r=>r.matched).length} / {decided.length}</strong></p>
        <p>{t('Cases.adjusted')} <strong>{tracked.length?tracked.filter(r=>r.adjusted).length+' / '+tracked.length:'—'}</strong></p>
      </div>}
      <Button variant="outline" type="button" className="mb-3 h-auto min-h-10 whitespace-normal py-2" aria-pressed={control} onClick={()=>mode(!control)}>{t('Cases.control')}</Button>
      {!control&&!others.length ? <Link className="underline" href="/workspace/agents/new">{t('Evaluate.add')}</Link> :
        <form className="grid gap-3" onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          run({action:'compare', id:crypto.randomUUID(), agent:first, other:control?first:String(form.get('other')),...(control&&{skillControl:true as const}),
            objective:String(form.get('objective')), expected:String(form.get('expected'))});
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="compare-a">{t('Flow.executor')} A</label>
              <Choice id="compare-a" items={items} value={first} onChange={choose} />
            </div>
            {control?<p className="rounded-xl bg-muted p-3">{t('Cases.scope')}</p>:<div className="min-w-0">
              <label htmlFor="compare-b">{t('Flow.executor')} B</label>
              <Choice id="compare-b" name="other" key={first+partner} items={others} defaultValue={others.find(o=>o.value===partner)?.value??others[0]?.value} />
            </div>}
          </div>
          <Button type="button" className="h-auto min-h-10 py-2 w-fit max-w-full whitespace-normal" variant="outline" onClick={()=>{prompt(t('Cases.prompt'));check('17');}}>{t('Cases.example')}</Button>
          <label>{t('Tasks.objective')}<Textarea value={objective} onChange={e=>prompt(e.target.value)} name="objective" required maxLength={4000} /></label>
          <label>{t('Evaluate.expected')}<Input name="expected" value={expected} onChange={e=>check(e.target.value)} required maxLength={160} /></label>
          <Button disabled={pending}>{t('Evaluate.run')}</Button>
        </form>}
      {error}
      {Array.from(new Set(results.map(r => r.id))).map(id => {
        const pair = results.filter(r => r.id === id);
        return <article key={id} className="mt-5 grid min-w-0 gap-3 border-t pt-4 [overflow-wrap:anywhere]">
          <h3 className="font-semibold">{pair[0]?.objective}</h3>
          <p>{t('Evaluate.expected')} · {pair[0]?.expected}</p>
          <Button className="h-auto min-h-10 py-2 w-fit max-w-full whitespace-normal" variant="outline" size="sm" onClick={()=>{
            prompt(pair[0]!.objective);check(pair[0]!.expected);choose(pair[0]!.agent);setPartner(pair[1]?.agent??'');mode(pair.some(r=>r.control));
            document.querySelector<HTMLTextAreaElement>('#compare-agents textarea[name=objective]')?.focus();
          }}>{t('Cases.reuse')}</Button>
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
            {pair.map(r => {
              const earlier=results.slice(results.indexOf(r)+1).find(p=>p.agent===r.agent&&p.control===r.control&&p.expected===r.expected&&p.objective===r.objective&&p.matched!==null);
              return <div key={r.task} className="grid min-w-0 content-start gap-3 rounded-xl bg-sidebar p-4">
              <Link className="font-semibold hover:underline" href={'/workspace/agents/'+r.agent}>
                {r.name ?? t('Agents.defaultName')} · {t('Evaluate.version',{n:r.revision})}
              </Link>
              <p>{t(`Agents.${r.provider}`)} {r.model}</p>
              <p className="text-muted-foreground">{r.control?t('Cases.without'):r.skills.map(s=>s.name+' · '+t('Evaluate.version',{n:s.revision})).join(', ')||t('Cases.none')}</p>
              <div className="flex flex-wrap gap-2 text-xs">
                {[t('Collaboration.modelRequests',{count:r.requests}),t('Cases.tokens')+' '+(r.tokens??'—'),r.duration===null?'—':r.duration+' ms'].map((v,i)=><span key={i} className="rounded-lg border bg-background px-2 py-1">{v}</span>)}
              </div>
              {r.adjusted&&<p>{t('Cases.reviewed')}</p>}
              {earlier&&r.matched!==null&&<Link className="underline" href={'/workspace/tasks/'+earlier.task}>
                {t(earlier.matched===r.matched?'Cases.steady':r.matched?'Cases.gain':'Cases.loss')} · {t('Evaluate.version',{n:earlier.revision})}
              </Link>}
              {r.matched === null ? <TaskStatus state={r.state}/> :
                <strong>{t(r.matched ? 'Reliability.checked' : 'Reliability.mismatch')}</strong>}
              {r.reply && <p className="max-h-44 overflow-auto whitespace-pre-wrap">{r.reply}</p>}
              <Link className="underline" href={'/workspace/tasks/'+r.task}>{t('Approvals.openTask')}</Link>
              {!r.control && r.matched === false && r.current === r.revision && <details id={'proposal-'+r.task}>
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
                  <Button disabled={pending} className="h-auto min-h-10 whitespace-normal py-2">{t('Evaluate.apply')}</Button>
                </form>
              </details>}
            </div>})}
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
  const [left,setLeft]=useState(String(versions[1]?.revision??''));
  const [right,setRight]=useState(String(current??''));
  const before=versions.find(v=>String(v.revision)===left);
  const after=versions.find(v=>String(v.revision)===right);
  const choices=versions.map(v=>({value:String(v.revision),label:t('Evaluate.version',{n:v.revision})}));
  const keys=['name','description','provider','model','reasoningEffort','instructions','knowledgeAccess','acceptDelegation','maxChildren','toolLimit','skillAssignmentsVersion'] as const;
  const names=[t('Agents.name'),t('Agents.description'),t('Agents.provider'),t('Models.providerModel'),t('Adopt.effort'),t('Agents.instructions'),t('Adopt.notes'),t('Adopt.delegate'),t('Adopt.children'),t('Adopt.tools'),t('Adopt.skills')];
  return <section className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 text-sm sm:p-6">
    <h2 className="text-xl font-semibold">{t('Evaluate.history')}</h2>
    <p>{t('Evaluate.scope')}</p>
    {before&&after&&<section data-profile-diff="" className="grid min-w-0 gap-3 rounded-xl bg-muted p-3">
      <h3 className="font-semibold">{t('Adopt.compare')}</h3>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {([before,after] as const).map(({profile,revision},i)=><div className="min-w-0 rounded-xl bg-background p-3" key={i}>
          <label htmlFor={'revision-'+i}>{t('Evaluate.version',{n:revision})} · {i?'B':'A'}</label>
          <Choice id={'revision-'+i} value={String(revision)} items={choices} onChange={i?setRight:setLeft}/>
          <dl className="mt-3 grid gap-2">
            {keys.map((key,n)=>{
              const v=profile[key],different=before.profile[key]!==after.profile[key];
              return <div key={key} className={different?'border-s-2 border-foreground ps-2':'text-muted-foreground'}>
                <dt className="text-xs font-medium">{names[n]}{different&&' · '+t('Adopt.changed')}</dt>
                <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{typeof v==='boolean'?t(v?'Adopt.yes':'Adopt.no'):key==='provider'?t(`Agents.${profile.provider}`):key==='reasoningEffort'&&profile.reasoningEffort?t(`Models.effort.${profile.reasoningEffort}`):v||v===0?v:'—'}</dd>
              </div>;
            })}
          </dl>
        </div>)}
      </div>
    </section>}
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
          <Button variant="outline" className="mt-3 h-auto min-h-10 whitespace-normal py-2" disabled={pending}
            onClick={()=>run({action:'restoreAgent',id,revision,current},()=>window.location.reload())}>
            {t('Evaluate.restore')}
          </Button>}
      </details>
    ))}
  </section>;
}
