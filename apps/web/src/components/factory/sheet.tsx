import {useTranslations} from 'next-intl';
import type {Blueprint} from '@overdot/core';

export function ReviewSheet({draft,team}:{draft:Blueprint;team:boolean}){
  const t=useTranslations();
  const lines=[
    t('Factory.brief')+' · '+draft.name,draft.description,
    t('Blueprint.cap')+' · '+draft.cap,
    ...team?[t('Team.quorum')+' · '+(draft.quorum??1)]:[],
    draft.format,
  ];
  for(const [i,s] of draft.steps.entries()){
    lines.push('',(i+1)+' · '+s.role, i?t('Handoff.from',{n:s.source??i}):'$input');
    if(i&&(team||s.manual||s.review))lines.push('☐ '+t('Blueprint.review'));
    if(s.manual)lines.push('☐ '+t('Blueprint.manual'));
    if(s.independent)lines.push('☐ '+t('Blueprint.independent'));
    if(s.skill)lines.push(t('Learn.skill')+' · v'+s.skill.version);
    if(s.condition||s.when)lines.push(t('Factory.tests')+' '+i+' · '+(s.when??JSON.stringify(s.condition)));
    lines.push(s.prompt);
    if(s.condition||s.when)lines.push(t('Factory.miss')+' → '+(s.otherwise||t('Flow.stopped')));
    if(s.expect)lines.push('☐ '+t('CaseBook.expected')+' · '+s.expect);
    if(s.alternative)lines.push(t('Reliability.alternative')+' · '+s.alternative);
  }
  const text=lines.join('\n');
  return <details data-sheet="" className="min-w-0 rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">{t('Factory.brief')} · {draft.steps.length}</summary>
    <p className="my-3 text-muted-foreground">{t('Factory.privacy')}</p>
    <pre className="mb-3 max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3">{text}</pre>
    <a className="underline" download="overdot-review.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(text)))}>{t('Factory.download')} ↓</a>
  </details>;
}
