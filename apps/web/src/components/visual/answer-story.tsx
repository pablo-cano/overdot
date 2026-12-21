'use client';

import { useTranslations } from 'next-intl';
import { Story, type Frame } from './story';

export function AnswerStory({id,prompt,reply}:{id:string;prompt:string;reply:string}) {
  const t=useTranslations();
  const href='#turn-'+id;
  const cut=(s:string)=>s.length>480?s.slice(0,480)+'…':s;
  const parts=reply.trim().split(/\n(?:\s*\n|(?=\s*(?:#{1,4} |[-*] |\d+[.)] )))/u).filter(s=>s.trim());
  const frames:Frame[]=[{key:'question',kind:'fact',refs:[id],title:t('Visual.question'),text:cut(prompt),href}];
  for(const [index,part] of parts.slice(0,12).entries()){
    const heading=/^#{1,4} ([^\n]{1,80})\n/u.exec(part);
    frames.push({key:'reply-'+index,kind:'fact',refs:[id,String(index)],href,label:t('Visual.quote'),
      title:heading?.[1]??t('Visual.answer')+' · '+(index+1),
      text:cut(part.slice(heading?.[0].length??0))+(part.length>480 || index===11&&parts.length>12?'\n'+t('Visual.more'):'')});
  }
  return <div className="mt-3"><Story label={t('Visual.explain')} story={{schema:1,run:'answer-'+id,revision:1,frames}}/></div>;
}
