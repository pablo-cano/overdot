'use client';
import { taskPolicy, type TaskPolicy } from '@overdot/core';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { post } from '@/lib/http-client';
import { Button } from './ui/button';
import { Input } from './ui/fields';
const fields = [
  'requests',
  'minutes',
  'retries',
  'children',
  'tools',
  'slots',
  'tokens',
  'cents',
  'rate',
  'inputTokens',
  'outputTokens',
  'sharedRequests',
  'recoveries',
] as const;
type Target = { id: string; name: string };
export function PolicyPanel({
  team,
  rows,
  agents,
  projects,
}: {
  team: boolean;
  rows: TaskPolicy[];
  agents: Target[];
  projects: Target[];
}) {
  const t = useTranslations();
  const [list, set] = useState(rows),
    [choice, pick] = useState('workspace:workspace'),
    [id, type] = useState(''),
    [msg, show] = useState('');
  const [workspace, agent, project, task] = t('Team.targets').split(' · ');
  const labels = (t('Team.fields') + ' · ' + t('Team.extended')).split(' · ');
  const [scope, value] = choice.split(':');
  const target = value || id;
  const current = list.find((r) => r.scope === scope && r.target === target);
  return (
    <details className="mb-4 rounded-xl border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{t('Team.title')}</summary>
      <p className="my-3 text-muted-foreground">{t('Team.help')}</p>
      <select
        aria-label={t('Team.title')}
        className="max-w-full rounded-lg border bg-card p-2"
        value={choice}
        onChange={(e) => {
          pick(e.target.value);
          show('');
        }}
      >
        <option value="workspace:workspace">{workspace}</option>
        {agents.map((a) => (
          <option key={a.id} value={'agent:' + a.id}>
            {agent} · {a.name}
          </option>
        ))}
        {projects.map((a) => (
          <option key={a.id} value={'project:' + a.id}>
            {project} · {a.name}
          </option>
        ))}
        <option value="task:">{task}</option>
        {['workflow', 'blueprint', 'application'].map((s, i) => (
          <option key={s} value={s + ':'}>
            {t('Team.extra').split(' · ')[i]}
          </option>
        ))}
      </select>
      {!value && (
        <label>
          ID
          <Input value={id} onChange={(e) => type(e.target.value.trim().toLowerCase())} />
        </label>
      )}
      <form
        className="mt-4 grid gap-3 sm:grid-cols-3"
        key={choice + target + current?.revision}
        onSubmit={async (e) => {
          e.preventDefault();
          const form=new FormData(e.currentTarget);
          const mode=form.get('mode');
          const limits={
            ...Object.fromEntries([...form].filter(([k,v])=>v!==''&&!['mode','candidate','currentRate','candidateRate'].includes(k)).map(([k,v])=>[k,Number(v)])),
            ...(mode && {routing:{mode,...(mode!=='manual'&&{candidate:form.get('candidate'),
              currentRate:form.get('currentRate')?Number(form.get('currentRate')):undefined,
              candidateRate:form.get('candidateRate')?Number(form.get('candidateRate')):undefined})}})
          };
          const result = await post(
            '/api/task-policy',
            { scope, target, revision: current?.revision ?? 0, limits },
            taskPolicy.array(),
          );
          if ('error' in result) return show(t(`Errors.${result.error}`));
          set(result.data);
          show('✓');
        }}
      >
        {fields.map((f, i) =>
          f === 'slots' && !value ? null : (
            <label key={f}>
              {labels[i]}{' '}
              {f === 'sharedRequests' && current?.limits.sharedRequests !== undefined && (
                <strong>
                  {current.reserved}/{current.limits.sharedRequests}
                </strong>
              )}
              <Input
                name={f}
                type="number"
                step={f === 'rate' ? 'any' : 1}
                min={0}
                defaultValue={current?.limits[f]}
              />
            </label>
          ),
        )}
        {(scope==='agent'||scope==='project')&&<fieldset className="grid gap-2 sm:col-span-3">
          <legend>{t('Team.routing')}</legend>
          <select aria-label={t('Team.routing')} name="mode" className="rounded-lg border bg-background p-2" defaultValue={current?.limits.routing?.mode??''}>
            <option value="">—</option>
            {['manual','quality','speed','cost','balanced'].map((m,i)=><option key={m} value={m}>{t('Team.mode').split(' · ')[i]}</option>)}
          </select>
          <label>{t('Team.candidate')}<Input name="candidate" defaultValue={current?.limits.routing?.candidate}/></label>
          <p>{t('Team.prices')}</p>
          {(['currentRate','candidateRate'] as const).map((name,i)=><label key={name}>{i+1} · {t('Team.prices')}
            <Input type="number" step="any" min={0} name={name} defaultValue={current?.limits.routing?.[name]}/></label>)}
        </fieldset>}
        {team && scope === 'workspace' && (
          <>
            <label>
              {t('Team.votes')}
              <Input name="quorum" type="number" min={1} max={2} defaultValue={current?.limits.quorum} />
            </label>
            <label>
              {t('Team.expiry')}
              <Input
                name="voteMinutes"
                type="number"
                min={1}
                max={43200}
                defaultValue={current?.limits.voteMinutes}
              />
            </label>
          </>
        )}
        <Button>{t('Team.save')}</Button>
        <output>{msg}</output>
      </form>
    </details>
  );
}
