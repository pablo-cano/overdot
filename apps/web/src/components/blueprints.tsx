'use client';
import {LocalDraft} from './local-draft';
import {useWorkspaceSession} from './workspace-session';
import {ReviewSheet} from './factory/sheet';
import {Board,Performance} from './factory/board';
import {Trail} from './factory/trail';
import {Changes} from './factory/changes';
import {RouteLab} from './factory/lab';
import {Criterion} from './factory/criterion';
import {RouteMap} from './factory/route-map';
import {WorkOrder} from './factory/brief';
import {BranchEditor,Simulation} from './branch-editor';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { portableId,suggestAgents,reviewedPackage,inspectPackage,blueprint, blueprintExport, blueprintSteps, portableBlueprint, type Blueprint } from '@overdot/core';
import type { blueprintView } from '@overdot/db/workspace';
import { Button } from './ui/button';
import { Input, Textarea } from './ui/fields';
import { useFlow } from './flows';
import { AtlasSteps } from './atlas-steps';

const select = 'block w-full min-w-0 rounded-lg border bg-background p-2';
type View = Awaited<ReturnType<typeof blueprintView>>;
type RecordRow = View['records'][number];
export function Blueprints({
  team, initial, standalone,
  data,
  agents,
  skills,
  source,
}: {
  initial?:string; standalone?:boolean; team:boolean;
  data: View;
  agents: { id: string; name: string }[];
  skills: { id: string; version: number; name: string }[];
  source?: string;
}) {
  const t = useTranslations('Blueprint'),
    all = useTranslations();
  const flow = useFlow();
  function example(topic: Blueprint['topic'], count = 2): Blueprint {
    return {
      topic,
      format: 'markdown',
      cap: 12,
      name: t(topic),
      description: t(`${topic}Prompt` as const),
      steps: Array.from({ length: count }, (_, i) => ({
        role: i ? all('Handoff.reviewer') : t(topic),
        prompt: (i ? t('verify') : t(`${topic}Prompt` as const)) + ' $input',
        review: i > 0,
        independent: false,
        expect: '',
        manual: false,
      })),
    };
  }
  function official(topic:Blueprint['topic']){
    const item=example(topic,topic==='research'?3:2);
    if(topic==='research'){
      item.steps[1]!.prompt=t('researchPrompt')+' $input';
      Object.assign(item.steps[2]!,{independent:true,expect:'@review'});
    }
    const sample={documents:'INV-17 · 2026-12-01 · 100 + 21 = 121 EUR',research:'A → 19/20 · B → 18/20',periodic:'W48 → 14/20 · W49 → 17/20',support:'INV-17 · 121 EUR × 2 ?',software:'function total(net, tax) { return net - tax }'};
    if(!load(item))return;
    fill(sample[topic]);
  }
  function from(id?: string) {
    const found = data.sources.find((r) => r.id === id);
    if (!found) return example('documents');
    const draft = example('documents', found.plan.length);
    return {
      ...draft,
      name: '',
      description: '',
      cap: found.requestCap,
      steps: draft.steps.map((s, i) => {
        const step = found.plan[i]!;
        return {
          ...s,
          review: i > 0 && step.review,
          independent: !!step.independent,
          source: step.source,
          expect: step.expect ?? '',
          prompt: step.prompt,
          condition:step.condition,
          when:step.when,
          otherwise:step.otherwise,
          alternative:step.alternative,
        };
      }),
    };
  }
  useEffect(()=>{if(location.hash==="#blueprints")document.querySelector("#blueprints")?.setAttribute("open","");},[]);
  const [origin, link] = useState(data.sources.find((r) => r.id === source)?.id);
  const {editors:drafts,drafts:messages}=useWorkspaceSession();
  const slot=(row?:RecordRow)=>'editor:'+JSON.stringify([standalone??false,source,row?.id,row?.revision]);
  const recent='recent:'+slot();
  const requested=initial??drafts.get(recent);
  const restored = data.records.find(r => requested === r.id + '-' + r.revision);
  const [resume]=useState(()=>drafts.get(slot(restored)) as {keys:string[];draft:Blueprint;selected:number;input:string;origin?:string;phase:Phase;incoming?:Awaited<ReturnType<typeof inspectPackage>>}|undefined);
  const [active, choose] = useState<RecordRow | undefined>(restored);
  const [draft, set] = useState<Blueprint>(() => resume?.draft ?? restored?.definition ?? from(source));
  function discardCases(key?:string){
    const edited=Array.from(document.querySelectorAll<HTMLElement>('#blueprints [data-unsaved]')).some(el=>!key||el.dataset.unsaved===key);
    return !edited||confirm(all('Factory.leaveCases'));
  }
  const [keys,track]=useState(()=>resume?.keys??draft.steps.map(()=>crypto.randomUUID()));
  const [scores,record]=useState<Record<string,string>>({});
  const report=useCallback((key:string,summary:string)=>record(previous=>
    previous[key]===summary?previous:{...previous,[key]:summary}),[]);
  const [created, finish] = useState('');
  const [invalid, warn] = useState(false);
  const [input, fill] = useState(resume?.input??'');
  const [values, setValues] = useState<string[]>([]);
  const [selected, selectStep] = useState(resume?.selected??0);
  useEffect(()=>{
    if(resume?.origin)link(resume.origin);
  },[resume]);
  useEffect(()=>{
    if(exercise)return;
    if(active)drafts.set(recent,active.id+'-'+active.revision);
    else drafts.delete(recent);
    const token=slot(active);
    drafts.set(token,{keys,draft,selected,input,origin,phase,incoming});
  });
  const router = useRouter();
  const runs = data.runs.filter((r) => r.blueprint === active?.id && r.revision === active.revision);
  const live = runs.find((r) => r.id === created) ?? runs[0];
  const running = (standalone?data.runs:runs).some(r=>r.status==='running'||r.status==='waiting');
  useEffect(() => {
    if (!running) return;
    const refresh = () => { if (!document.hidden && document.querySelector('#blueprints[open]')) router.refresh(); };
    const interval = setInterval(refresh, 5000);
    document.addEventListener('visibilitychange',refresh);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange',refresh); };
  }, [running, router]);
  const [file, review] = useState('');
  const [bindings, assign] = useState<string[]>([]);
  const [launchId, request] = useState('');
  const [consent, allow] = useState(false);
  const mapped = draft.steps.map((_, n) => bindings[n] ?? agents[0]?.id ?? '');
  const [incoming,inspect]=useState<Awaited<ReturnType<typeof inspectPackage>>|undefined>(resume?.incoming);

  const [search,filter]=useState('');
  const library=data.records.filter(row=>!data.records.some(r=>r.id===row.id&&r.revision>row.revision))
    .filter(r=>[r.definition.name,r.definition.description,t(r.definition.topic),...r.definition.steps.map(s=>s.role)].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const latest=data.records.filter(r=>r.id===active?.id).sort((a,b)=>b.revision-a.revision)[0];
  const mappedSkills=!incoming||incoming.requirements.every((v,i)=>!v||draft.steps[i]?.skill?.version===v);
  function load(spec: Blueprint, item?: RecordRow, original?: string, keepTests=false) {
    if(!keepTests&&!discardCases())return false;
    practice(false);
    drafts.delete(slot(active));
    if(!keepTests)for(const key of keys)drafts.delete('cases:'+key);
    inspect(undefined);if(!keepTests){record({});track(spec.steps.map(()=>crypto.randomUUID()));}
    const url = new URL(location.href);
    url.searchParams.delete('blueprint');
    url.hash='blueprints';
    if(item) url.searchParams.set('template',item.id+'-'+item.revision);
    else url.searchParams.delete('template');
    history.replaceState(null,'',url);
    link(original);
    setValues([]);
    selectStep(0);
    set(spec);
    choose(item);
    warn(false);
    allow(false);
    fill('');
    review('');
    assign([]);
    finish('');
    request(crypto.randomUUID());
    return true;
  }
  const patch = (n: number, change: Partial<Blueprint['steps'][number]>) => {
    set({ ...draft, steps: draft.steps.map((s, i) => (i === n ? { ...s, ...change } : s)) });
    allow(false);
  };
  function move(delta:number){
    const steps=draft.steps.slice();
    const target=selected+delta;
    const current=steps[selected];
    if(!current||!steps[target])return;
    steps[selected]=steps[target]!;
    steps[target]=current;
    const order=keys.slice();
    order[selected]=keys[target]!;
    order[target]=keys[selected]!;
    track(order);
    set({...draft,steps});
    selectStep(target);
    assign([]);
    allow(false);
  }
  const parsed = blueprint.safeParse(draft);
  const saved = !!active && parsed.success && JSON.stringify(blueprint.safeParse(active.definition).data) === JSON.stringify(parsed.data);
  const preview = blueprintSteps(draft, mapped, input, values);
  const params = draft.parameters ?? [];
  const eligible=draft.steps.map(({skill})=>agents.filter(agent=>!skill||data.assignments.some(a=>
    a.agent===agent.id&&a.skill===skill.id&&a.version===skill.version)).map(a=>a.id));
  const assignments=draft.steps.map((s,i)=>eligible[i]!.includes(mapped[i]!)&&(!s.independent||!mapped.slice(0,i).includes(mapped[i]!)));
  const validAgents=assignments.every(Boolean);
  const checks=[
    {label:all('Common.save')+(active?' · v'+active.revision:''),ok:saved&&parsed.success},
    {label:all('Factory.staff'),ok:saved&&validAgents&&agents.length>0&&mappedSkills},
    {label:all('Factory.stepMode'),ok:draft.steps.slice(1).every(s=>s.review||s.manual)},
    ...draft.steps.slice(1).map((step,i)=>{
      const result=scores[keys[i+1]!]??'—';
      const [passed,total]=result.split('/');
      return {label:(i+1)+' → '+(i+2)+' · '+step.role+' · '+result,ok:saved&&!!total&&passed===total,index:i+1};
    })
  ];
  const passed=checks.filter(check=>check.ok).length;
  const proposal=suggestAgents(draft.steps,eligible);
  const phases=['design','staffing','testing','launch','monitor','full'] as const;
  type Phase=typeof phases[number];
  const [welcomed]=useState(()=>standalone&&messages.has('first:tax'));
  const [exercise,practice]=useState(welcomed||standalone&&!resume&&!restored&&!source);
  const [phase,show]=useState<Phase>(welcomed?'design':resume?.phase??(standalone?'design':'full'));
  const visible=(...items:Phase[])=>phase==='full'||items.includes(phase)?'contents':'hidden';
  function changePhase(next:Phase){
    if(next==='testing'&&!selected)selectStep(1);
    if(next!=='design')practice(false);
    show(next);
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-phase="'+next+'"]')?.focus());
  }
  return (
    <details
      id="blueprints"
      open={standalone||!!source||!!restored||!!resume}
      className="mx-auto mt-5 w-full min-w-0 max-w-260 rounded-2xl border bg-card p-3 text-sm sm:p-5 [&_label]:min-w-0 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:h-auto [&_button]:min-h-10 [&_select]:max-w-full [overflow-wrap:anywhere]"
    >
      <summary className="cursor-pointer text-lg font-semibold">
        {t('title')} · {data.records.length}
        <span className="ms-2 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-medium">{all('Factory.title')}</span>
      </summary>
      <fieldset disabled={flow.pending} className="mt-4 grid min-w-0 grid-cols-1 gap-4">
        {standalone&&<header data-phases="" className="grid gap-3">
          <div className="flex flex-wrap gap-1 rounded-xl bg-sidebar p-1" role="group" aria-label={all('Factory.title')}>
            {phases.map((item,i)=><button type="button" className="min-h-11 grow rounded-lg px-2 text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground" key={item}
              data-phase={item} aria-pressed={phase===item} onClick={()=>changePhase(item)}>
              {i<5&&(i+1)+' · '}{all(`Factory.phase${item}`)}
            </button>)}
          </div>
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
            <strong>{draft.name}</strong>
            <span>{saved?'✓ v'+active?.revision:all('Factory.phaseunsavedPlan')}</span>
          </div>
          {!saved&&(phase==='staffing'||phase==='launch')&&<Button variant="outline" onClick={()=>changePhase('design')}>{all('Factory.phasependingSave')} →</Button>}
        </header>}
        <div className={visible('monitor')}>
        {standalone&&<Board runs={data.runs} agents={agents}/>}
        {standalone&&<Performance rows={data.metrics} agents={agents}/>}
        </div>
        <div className={visible('design')}>
        {phase==='design'&&<button type="button" className="justify-self-start py-2 font-semibold underline" onClick={()=>practice(!exercise)}>{exercise?all('Factory.phasedesign')+' · '+draft.name:all('Factory.tryIt')} →</button>}
        <div className={phase==='full'||exercise?'contents':'hidden'}>
        <WorkOrder standalone={standalone} apply={(plan,sample)=>{
          if((active||incoming||input||origin||JSON.stringify(draft)!==JSON.stringify(example('documents')))&&!confirm(all('Factory.replace')))return;
          if(!load(plan))return; fill(sample); selectStep(1);
          requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('#process-name')?.focus());
        }}/></div>
        </div>
        <div className={visible('testing')}>
        <section data-quality="" className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">{all('Factory.quality')} · {passed}/{checks.length}</h3>
          <div className="flex gap-1" aria-hidden>{checks.map((check,i)=><span key={i} className={'h-2 flex-1 rounded-full '+(check.ok?'bg-teal-500':'bg-amber-500')}/>)}</div>
          <p className="text-xs text-muted-foreground">{all('Factory.checklist')}</p>
          <ol className="grid gap-2">
            {checks.map((check,i)=><li key={i}>
              {i===3&&<h4 className="font-semibold">{all('Factory.ownCases')}</h4>}
              {check.ok?'✓ ':'○ '}
              {'index' in check?<button type="button" className="text-start underline" onClick={()=>{
                selectStep(check.index);
                requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-lab="'+check.index+'"]')?.focus());
              }}>{check.label}</button>:check.label}
            </li>)}
          </ol>
          <a className="justify-self-start underline" download="quality.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent([
            all('Factory.quality')+' · '+draft.name,all('Factory.checklist'),all('Factory.ownCases'),
            ...checks.map(c=>(c.ok?'✓ ':'○ ')+c.label)
          ].join('\n'))}>{all('Factory.qualitySheet')}</a>
        </section>
        </div>
        <div className={visible('design')}>
        <details open={phase==='full'} className="min-w-0 rounded-xl border p-3" data-templates="">
          <summary className="cursor-pointer font-semibold">{t('title')}</summary>
          <div className="mt-4 grid min-w-0 grid-cols-1 gap-4">
        <p className="text-muted-foreground">{t('safety')}</p>
        <label>{all('Common.searchOptions')}<Input value={search} onChange={e=>filter(e.target.value)}/></label>
        {standalone&&<details className="min-w-0 rounded-xl border p-3" data-library="">
          <summary className="cursor-pointer font-semibold">{all('Factory.library')} · {library.length}</summary>
          <p className="my-2 text-sm text-muted-foreground">{all('Factory.copyHint')}</p>
          <div className="grid max-h-96 gap-3 overflow-auto sm:grid-cols-2">
            {library.map(row=><article key={row.id} className="grid min-w-0 gap-2 rounded-lg bg-muted p-3">
              <strong>{row.definition.name} · v{row.revision}</strong>
              <p>{row.definition.description}</p>
              <span className="text-xs">{row.definition.steps.map(s=>s.role).join(' → ')}</span>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={()=>load(row.definition,row)}>{t('title')} · v{row.revision}</Button>
                <Button onClick={()=>{
                  if(!load(row.definition))return;
                  document.querySelector<HTMLInputElement>('#process-name')?.select();
                }}>{all('Factory.reuse')}</Button>
              </div>
            </article>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {blueprint.shape.topic.options.map(topic=><Button variant="outline" key={topic} onClick={()=>official(topic)}>{t(topic)}</Button>)}
          </div>
        </details>}
        <div className="grid gap-3 md:grid-cols-3">
          <label>
            {t('example')}
            <select
              value=""
              className={select}
              onChange={(e) => official(blueprint.shape.topic.parse(e.target.value))}
            >
              <option value="" disabled>
                —
              </option>
              {blueprint.shape.topic.options.filter(k=>t(k).toLowerCase().includes(search.toLowerCase())).map((k) => (
                <option key={k} value={k}>
                  {t(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('source')}
            <select
              className={select}
              value={origin ?? ''}
              onChange={(e) => load(from(e.target.value), undefined, e.target.value || undefined)}
            >
              <option value="">—</option>
              {data.sources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.plan[0]?.prompt.slice(0, 72)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('title')}
            <select
              className={select}
              value={active ? active.id + '-' + active.revision : ''}
              onChange={(e) => {
                const r = data.records.find((item) => item.id + '-' + item.revision === e.target.value);
                if (r) load(r.definition, r);
              }}
            >
              <option disabled value="">
                —
              </option>
              {data.records.filter(r=>[r.definition.name,r.definition.description,t(r.definition.topic)].join(" ").toLowerCase().includes(search.toLowerCase())).map((r) => (
                <option key={r.id + '-' + r.revision} value={r.id + '-' + r.revision}>
                  {r.definition.name} · v{r.revision}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label>
            {t('import')}
            <input
              className="block min-w-0 w-full max-w-full"
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  if (file.size > 65536) return warn(true);
                  const value=JSON.parse(await file.text());
                  if(value?.payload){
                    const item=await inspectPackage(value);
                    if(!load(item.local))return;inspect(item);
                    return;
                  }
                  const item = blueprintExport.parse(value);
                  const base = example(item.topic, item.steps.length);
                  load({
                    ...base,
                    quorum: item.quorum,
                    parameters: item.parameters,
                    cap: item.cap,
                    format: item.format,
                    steps: base.steps.map((s, i) => ({ ...s, ...item.steps[i]!, review: i > 0 })),
                  });
                } catch {
                  warn(true);
                }
              }}
            />
          </label>
          {parsed.success && (
            <a
              className="underline"
              download="blueprint.json"
              href={
                'data:application/json;charset=utf-8,' +
                encodeURIComponent(JSON.stringify(portableBlueprint(parsed.data)))
              }
            >
              {t('export')}
            </a>
          )}
          {parsed.success&&<details className="w-full min-w-0">
            <summary>{t('inspect')}</summary>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify({...parsed.data,steps:parsed.data.steps.map(({skill,...fields})=>({...fields,skillVersion:skill?.version}))},null,2)}</pre>
            {!saved&&<p>{all('Factory.saveExport')}</p>}
            <Button variant="outline" disabled={!saved} onClick={async()=>{
              if(!active||!saved)return;
              try {
                const item=await reviewedPackage(parsed.data,await portableId(active.id),active.revision);
                const link=document.createElement('a');
                link.download='blueprint-v2.json';
                link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(item));
                link.click();
              } catch {warn(true);}
            }}>{t('confirmExport')}</Button>
          </details>}
          {active&&<details className="w-full min-w-0">
            <summary>{t('compare')}</summary>
            {data.records.filter(r=>r.id===active.id).map(r=><div key={r.revision} className="grid gap-2">
              <strong>v{r.revision} · {r.definition.name} · {t('cap')} {r.definition.cap} · {all('Team.quorum')} {r.definition.quorum??1}</strong>
              <Changes base={r.definition} revision={r.revision} draft={draft}/>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(r.definition,null,2)}</pre>
              {r.revision!==latest?.revision&&<Button variant="outline" onClick={()=>load(r.definition,latest)}>{t('restore')}</Button>}
            </div>)}
            {latest&&<Button variant="outline" onClick={()=>{
              if(confirm(all('Flow.archive')+' · '+latest.definition.name))flow.run({action:'archiveBlueprint',id:latest.id,revision:latest.revision},()=>load(example('documents')));
            }}>{all('Flow.archive')}</Button>}
          </details>}
          {incoming&&<section className="grid w-full min-w-0 gap-2 rounded-xl border p-3">
            <strong>{t('version')} · {incoming.revision} · Overdot ≥ {incoming.minimum}</strong>
            <p>{t('safety')}</p>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(incoming.local,null,2)}</pre>
            {!mappedSkills&&<p role="alert">{t('dependencies')} · {incoming.requirements.map((n,i)=>n?(i+1)+' → v'+n:'').filter(Boolean).join(', ')}</p>}
          </section>}
          {active && (
            <Button variant="outline" onClick={() => load(draft)}>
              {t('duplicate')}
            </Button>
          )}
        </div>
          </div>
        </details>
        <div className={phase==='design'&&exercise?'hidden':'contents'}>
        <p className="text-xs text-muted-foreground">{t('privacy')}</p>
        {!!input&&!active&&<p>{t('exampleData')} · {input}</p>}
        {invalid && <p role="alert">{all('Errors.invalid')}</p>}
        <label>
          {t('name')}
          <Input id="process-name" value={draft.name} maxLength={80} onChange={(e) => set({ ...draft, name: e.target.value })} />

        </label>
          {selected>0&&<button type="button" className="mt-1 underline" onClick={()=>{if(standalone)show('testing');requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-lab="'+selected+'"]')?.focus())}}>{all('Factory.openLab')} ↓</button>}
        <label>
          {t('description')}
          <Textarea
            maxLength={300}
            value={draft.description}
            onChange={(e) => set({ ...draft, description: e.target.value })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('cap')}
            <Input
              value={draft.cap}
              type="number"
              min={1}
              max={48}
              onChange={(e) => set({ ...draft, cap: Number(e.target.value) })}
            />
          </label>
          <label>
            {t('format')}
            <select
              className={select}
              value={draft.format}
              onChange={(e) => set({ ...draft, format: e.target.value === 'text' ? 'text' : 'markdown' })}
            >
              <option value="text">{all('Fields.text')}</option>
              <option value="markdown">Markdown</option>
            </select>
          </label>
        </div>
        </div>
        </div>
        <section className={phase==='monitor'||phase==='design'&&!exercise||phase==='testing'||phase==='full'?'grid min-w-0 gap-3 rounded-xl border bg-sidebar p-4':'hidden'}>
        <div className={visible('design')}>
          <h3 className="font-semibold">Studio · {t('steps')}</h3>
          <details open={phase==='full'}><summary className="cursor-pointer">$value · {t('format')}</summary><div className="mt-3 grid gap-2">
          <p className="text-muted-foreground">{all('StudioPlan.inputs')}</p>
          {params.map((p, i) => (
            <div className="flex flex-wrap items-center gap-3" key={i}>
              <label>
                $value{i + 1}{' '}
                <select
                  className={select}
                  value={p.type}
                  onChange={(e) => {
                    const type = e.target.value as typeof p.type;
                    set({ ...draft, parameters: params.map((v, n) => (n === i ? { ...v, type } : v)) });
                    setValues([]);
                    allow(false);
                  }}
                >
                  {(['text', 'number', 'date'] as const).map((type) => (
                    <option value={type} key={type}>
                      {all(`StudioPlan.${type}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={p.required}
                  onChange={() => {
                    set({
                      ...draft,
                      parameters: params.map((v, n) => (n === i ? { ...v, required: !v.required } : v)),
                    });
                    allow(false);
                  }}
                />{' '}
                {all('StudioPlan.required')}
              </label>
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              variant="outline"
              aria-label={'+ $value · ' + all('StudioPlan.add')}
              disabled={params.length >= 4}
              onClick={() => set({ ...draft, parameters: [...params, { type: 'text', required: true }] })}
            >
              + $value
            </Button>
            {!!params.length && (
              <Button
                variant="outline"
                aria-label={'− $value · ' + all('StudioPlan.remove')}
                onClick={() => {
                  set({ ...draft, parameters: params.slice(0, -1) });
                  setValues([]);
                  allow(false);
                }}
              >
                − $value
              </Button>
            )}
          </div>
          </div></details>
          <ol className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {draft.steps.map((s, i) => (
              <li className="min-w-0" key={i}>
                <button
                  type="button"
                  className="grid h-full w-full content-start gap-1 rounded-xl border bg-card p-3 text-left [overflow-wrap:anywhere] aria-pressed:ring-2 aria-pressed:ring-primary"
                  aria-pressed={i === selected}
                  onClick={() => selectStep(i)}
                >
                  <span className="text-xs text-muted-foreground">
                    {i ? all('Handoff.from', { n: s.source ?? i }) : '$input'} → {i + 1}
                  </span>
                  <strong>{s.role}</strong>
                  <span className="line-clamp-2">{s.prompt}</span>
                  {s.skill && (
                    <span>
                      {all('Learn.skill')} · v{s.skill.version}
                    </span>
                  )}
                  {s.condition&&<span>{all('Branch.condition')} · {all(`Branch.${s.condition.mode}`)} → {s.otherwise??all('Flow.stopped')}</span>}
                  {s.when && (
                    <span>
                      {all('Flow.when')} · {s.when}
                    </span>
                  )}
                  {s.expect && <span>✓ {s.expect}</span>}
                  {i > 0 && (s.manual || s.review) && <span className="text-primary">{t('review')}</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className={visible('design')}>
          <div className="rounded-xl border p-3">
            <Button variant="outline" disabled={!!incoming||draft.steps.slice(1).every(s=>s.review||s.manual)}
              onClick={()=>{set({...draft,steps:draft.steps.map((s,i)=>i?{...s,review:true}:s)});allow(false);}}>
              {all('Factory.stepMode')}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">{all('Factory.stepHint')}</p>
          </div>
        </div>
        <div className={visible('testing')}>
          <details data-map-options="" open={phase==='full'}>
            <summary className="cursor-pointer font-semibold">{all('Factory.route')}</summary>
            <RouteMap draft={draft} index={selected} select={selectStep} team={team}/>
          </details>
          {draft.steps.map((_,i)=>i>0&&<div hidden={i!==selected} key={keys[i]}><RouteLab report={report} identity={keys[i]!} storage={active&&saved?'overdot:lab:1:'+active.id+':'+active.revision+':'+i:undefined} predecessor={keys[i-1]!} draft={draft} index={i}/></div>)}
        </div>
        <div className={visible('monitor')}>
          {active && saved && live && (
            <div className="grid gap-2" aria-live="polite">
              <AtlasSteps
                labels={draft.steps.map((s) => s.role)}
                current={live.position}
                completed={live.status === 'done'}
              />
              {runs.map((r) => (
                <div key={r.id} className="flex flex-wrap gap-3">
                  <a className="underline" href={'/workspace/tasks?view=office#flow-' + r.id}>
                    v{r.revision} · {r.id.slice(0, 8)} · {all(`Flow.${r.status}`)} · {r.position + 1}/
                    {draft.steps.length}
                  </a>
                  <a className="underline" href={'/workspace/tasks/' + r.task}>
                    {all('Approvals.openTask')}
                  </a>
                  <Trail run={r} steps={draft.steps}/>
                </div>
              ))}
            </div>
          )}
        </div>
        </section>

        <div className={phase==='design'&&exercise?'hidden':visible('design')}>
        <details open={phase==='full'} className="min-w-0 rounded-xl border p-3">
          <summary className="cursor-pointer font-semibold">{all('Factory.phasedetailsStep')} · {selected+1} · {draft.steps[selected]?.role}</summary>
          <div className="mt-3 grid gap-3">
        {(team || draft.quorum === 2) && <label>
          <input type="checkbox" checked={draft.quorum===2} onChange={e=>{allow(false);set({...draft,quorum:e.target.checked?2:1});}}/> {all('Team.quorum')}
        </label>}
        <p>{t('variable')}</p>
        <div className="grid min-w-0 gap-3">
          {draft.steps.map((s, i) => (
            <fieldset
              key={i}
              style={{ display: i === Math.min(selected, draft.steps.length - 1) ? 'grid' : 'none' }}
              className="grid min-w-0 content-start gap-3 rounded-xl border p-4 sm:grid-cols-2"
            >
              <legend>{all('Flow.step', { number: i + 1 })}</legend>
              <label>
                {t('role')}
                <Input value={s.role} maxLength={60} onChange={(e) => patch(i, { role: e.target.value })} />
              </label>
              <label>
                {all('Tasks.objective')}
                <Textarea
                  value={s.prompt}
                  maxLength={1200}
                  onChange={(e) => patch(i, { prompt: e.target.value })}
                />
              </label>
              <label>
                {all('Learn.skill')}
                <select
                  className={select}
                  value={s.skill?.id ?? ''}
                  onChange={(e) => {
                    const skill = skills.find((r) => r.id === e.target.value);
                    patch(i, { skill: skill ? { id: skill.id, version: skill.version } : undefined });
                  }}
                >
                  <option value="">—</option>
                  {skills.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} · v{k.version}
                    </option>
                  ))}
                </select>
              </label>
              {s.skill && (
                <span>
                  {all('Learn.skill')} · {s.skill.id.slice(0, 8)} v{s.skill.version}
                </span>
              )}
              <label>
                {all('CaseBook.expected')}
                <Input value={s.expect} maxLength={120} onChange={(e) => patch(i, { expect: e.target.value })} />
              </label>
              <Criterion key={keys[i]} apply={expect=>patch(i,{expect})}/>
              {!team&&<label>{all('Reliability.alternative')}
                <Textarea maxLength={1200} value={s.alternative??''} onChange={e=>patch(i,{alternative:e.target.value||undefined})}/>
              </label>}
              {!!i && (
                <>
                  {!s.when&&<BranchEditor value={s.condition} change={condition=>patch(i,{condition,...(!condition&&{otherwise:undefined})})}/>}
                  {!s.condition&&<label>
                    {all('Flow.when')}
                    <Input
                      value={s.when ?? ''}
                      maxLength={120}
                      onChange={(e) =>
                        patch(i, {
                          when: e.target.value || undefined,
                          ...(!e.target.value && { otherwise: undefined }),
                        })
                      }
                    />
                  </label>}
                  {(s.when||s.condition) && (
                    <label>
                      {all('Flow.otherwise')}
                      <Input
                        value={s.otherwise ?? ''}
                        maxLength={1200}
                        onChange={(e) => patch(i, { otherwise: e.target.value || undefined })}
                      />
                    </label>
                  )}
                  <label>
                    {all('Fields.source')}
                    <select
                      className={select}
                      value={s.source ?? i}
                      onChange={(e) => patch(i, { source: Number(e.target.value) })}
                    >
                      {draft.steps.slice(0, i).map((prior, j) => (
                        <option key={j} value={j + 1}>
                          {j + 1} · {prior.role}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={s.review}
                      onChange={(e) => patch(i, { review: e.target.checked })}
                    />{' '}
                    {t('review')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={s.independent}
                      onChange={(e) => patch(i, { independent: e.target.checked,expect:!e.target.checked&&s.expect==='@review'?'':s.expect })}
                    />{' '}
                    {t('independent')}
                  </label>
                  {s.independent&&<label><input type="checkbox" checked={s.expect==='@review'}
                    onChange={e=>patch(i,{expect:e.target.checked?'@review':''})}/> {all('Reliability.verdict')}</label>}
                </>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={s.manual}
                  onChange={(e) => patch(i, { manual: e.target.checked })}
                />{' '}
                {t('manual')}
              </label>
            </fieldset>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {[-1,1].map(delta=><Button variant="outline" key={delta}
            disabled={!!incoming||selected<1||selected+delta<1||!draft.steps[selected+delta]||draft.steps.some(s=>s.source!==undefined)}
            onClick={()=>move(delta)}>{all('Branch.move')} {delta<0?'↑':'↓'}</Button>)}
          <Button
            variant="outline"
            disabled={draft.steps.length >= 8}
            onClick={() => {track([...keys,crypto.randomUUID()]);set({ ...draft, steps: [...draft.steps, example(draft.topic).steps[1]!] });}}
          >
            {t('add')}
          </Button>
          <Button
            variant="outline"
            disabled={!!incoming||draft.steps.length <= 2}
            onClick={() => {if(!discardCases(keys.at(-1)))return;track(keys.slice(0,-1));selectStep(0);assign([]);allow(false);set({ ...draft, steps: draft.steps.slice(0, -1) });}}
          >
            {all('Fields.remove')} · {draft.steps.at(-1)?.role}
          </Button>
        </div></div></details></div>
        <div className={phase==='design'&&exercise?'hidden':visible('design','testing')}>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={flow.pending || !parsed.success || saved || !mappedSkills || !!active&&!!latest&&active.revision<latest.revision}
            onClick={() => {
              if (!parsed.success) return;
              const revision = active?.revision ?? 0;
              flow.run(
                {
                  action: 'saveBlueprint',
                  definition: parsed.data,
                  source: origin,
                  id: active?.id ?? crypto.randomUUID(),
                  revision,
                },
                (id) => {load(parsed.data, { id, definition: parsed.data, revision: revision + 1 },undefined,true);fill(input);selectStep(selected);},
              );
            }}
          >
            {all('Common.save')} · v{(active?.revision ?? 0) + 1}
          </Button>
        </div>
        <div className={visible('design')}>
        {!incoming&&<LocalDraft canSave={parsed.success} slot={slot(active)} value={JSON.stringify(draft)} restore={value=>{
          const restored=blueprint.safeParse(JSON.parse(value));
          if(!restored.success||!discardCases())return false;
          set(restored.data);track(restored.data.steps.map(()=>crypto.randomUUID()));record({});assign([]);allow(false);selectStep(0);
          return true;
        }}/>}
        {parsed.success&&<ReviewSheet draft={parsed.data} team={team}/>}
        </div>
        {active&&!saved&&<Changes base={active.definition} revision={active.revision} draft={draft}/>}
        {!parsed.success && <p role="status">{all('Errors.invalid')}</p>}
        </div>
        <div className={visible('staffing')}>
        {active&&saved&&<section data-staff="" className="grid min-w-0 gap-3 rounded-xl border p-4">
          <h4 className="font-semibold">{all('Factory.staff')}</h4>
          <p className="text-xs text-muted-foreground">{all('Factory.staffHint')}</p>
          <ol className="grid gap-2 sm:grid-cols-2">
            {draft.steps.map((step,i)=><li className="grid gap-1 rounded-lg bg-muted p-3" key={i}>
              <strong>{i+1} · {step.role}</strong>
              <span>{assignments[i]?'✓':'!'} {agents.find(a=>a.id===mapped[i])?.name??'—'}</span>
              {standalone&&phase!=='full'&&<select aria-label={step.role} className={select} value={mapped[i]} onChange={event=>{
                allow(false);
                assign(mapped.map((a,n)=>i===n?event.target.value:a));
              }}>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>}
              <span className="text-xs">{all('Factory.eligible')} · {eligible[i]!.length}</span>
              {step.independent&&<span>{t('independent')}</span>}
              {step.skill&&<span>{skills.find(s=>s.id===step.skill?.id)?.name??all('Learn.skill')} · v{step.skill.version}</span>}
            </li>)}
          </ol>
          {proposal?<Button variant="outline" onClick={()=>{assign(proposal);allow(false);}}>
            {all('Factory.assign')} · {proposal.map(id=>agents.find(a=>a.id===id)?.name).join(' → ')}
          </Button>:<p>{all('Factory.unassigned')}</p>}
        </section>}
        </div>
        <div className={visible('launch')}>
        {active && saved && (
          <div className="grid min-w-0 gap-3 rounded-xl border bg-sidebar p-4">
            <label>
              {all('CaseBook.prompt')} · $input
              <Textarea
                value={input}
                maxLength={1000}
                onChange={(e) => {
                  allow(false);
                  fill(e.target.value);
                }}
              />
            </label>
            <label>
              {all('Fields.title')}
              <select
                value={file}
                className={select}
                onChange={(e) => {
                  allow(false);
                  review(e.target.value);
                }}
              >
                <option value="">—</option>
                {data.reviews.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {r.page} · {r.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            {params.map((p, i) => (
              <label key={i}>
                $value{i + 1} · {all(`StudioPlan.${p.type}`)} {p.required ? '*' : ''}
                <Input
                  type={p.type}
                  required={p.required}
                  value={values[i] ?? ''}
                  onChange={(e) => {
                    const next = params.map((_, n) => (n === i ? e.target.value : (values[n] ?? '')));
                    setValues(next);
                    allow(false);
                  }}
                />
              </label>
            ))}
            <Simulation key={active.id+active.revision+JSON.stringify(values)+input} steps={preview} draft={draft} ready={validAgents&&!!agents.length&&!!input.trim()}/>
            {!validAgents&&<p role="status">{t('dependencies')} · {t('independent')}</p>}
            {(!preview || !validAgents) && <p role="status">{all('Errors.invalid')}</p>}
            {(preview ?? draft.steps).map((s, i) => (
              <label key={i} className="break-all">
                {i + 1} · {s.prompt}
                {s.otherwise&&<span className="block">{all('Flow.otherwise')} · {s.otherwise}</span>}
                {s.alternative&&<span className="block">{all('Reliability.alternative')} · {s.alternative}</span>}
                <select
                  className={select}
                  value={mapped[i]}
                  onChange={(e) => {
                    allow(false);
                    assign(mapped.map((a, n) => (i === n ? e.target.value : a)));
                  }}
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              <input type="checkbox" checked={consent} onChange={(e) => allow(e.target.checked)} />{' '}
              {all('CaseBook.confirm')}
            </label>
            {created ? (
              <a className="underline" href={'/workspace/tasks#flow-' + created}>
                {t('run')} ↗
              </a>
            ) : (
              <Button
                disabled={flow.pending || !preview || !validAgents || !consent || !input.trim() || !agents.length}
                onClick={() =>
                  flow.run(
                    {
                      action: 'useBlueprint',
                      template: active.id,
                      revision: active.revision,
                      id: launchId || crypto.randomUUID(),
                      input,
                      values,
                      agents: mapped,
                      reviewId: file || undefined,
                      confirm: true,
                    },
                    finish,
                  )
                }
              >
                {t('run')}
              </Button>
            )}
          </div>
        )}
        </div>
        {flow.error}
      </fieldset>
    </details>
  );
}
