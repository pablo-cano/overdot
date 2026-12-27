import { z } from 'zod';
import { suitableLesson } from './learning';

export const operators = ['contains','notContains','equals','notEquals','startsWith','endsWith',
  'greaterThan','greaterThanOrEqual','lessThan','lessThanOrEqual','exists','isEmpty','booleanEquals'] as const;
export const formats = ['text','number','date','boolean'] as const;
const rule = z.strictObject({
  path:z.string().max(120).regex(/^(?:[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+){0,5})?$/u),
  type:z.enum(formats), op:z.enum(operators), value:z.string().max(120).refine(suitableLesson)
});
type Rule=z.infer<typeof rule>;
function scalar(value:unknown,type:Rule['type'],json=false) {
  if(type==='boolean'){
    if(typeof value==='boolean')return value;
    if(!json&&(value==='true'||value==='false'))return value==='true';
  } else if(type==='number'){
    if(typeof value==='number' || (!json&&typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value))){
      const n=Number(value);
      if(Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER)return n;
    }
  } else if(typeof value==='string'){
    if(type==='text')return value;
    if(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().startsWith(value))return Date.parse(value);
  }
}
function compatible({op,type,value}:Rule){
  if(op==='exists'||op==='isEmpty')return true;
  if(scalar(value,type)===undefined)return false;
  if(op==='equals'||op==='notEquals')return true;
  if(op==='booleanEquals')return type==='boolean';
  if(op.startsWith('greater')||op.startsWith('less'))return type==='number'||type==='date';
  return type==='text'&&!!value;
}
export const condition=z.strictObject({mode:z.enum(['and','or']),rules:z.array(rule.refine(compatible)).min(1).max(6)});
export type Condition=z.infer<typeof condition>;

function compare(r:Rule,reply:string){
  let raw:unknown=reply;
  if(r.path){
    try {raw=JSON.parse(reply);}catch{return;}
    for(const key of r.path.split('.')){
      if(!raw||typeof raw!=='object'||!Object.hasOwn(raw,key))return r.op==='exists'?false:undefined;
      raw=(raw as Record<string,unknown>)[key];
    }
  }
  if(r.op==='exists')return raw!=null;
  if(r.op==='isEmpty')return raw===null||typeof raw==='string'&&!raw.trim()||Array.isArray(raw)&&!raw.length;
  const a=scalar(raw,r.type,!!r.path), b=scalar(r.value,r.type);
  if(a===undefined||b===undefined)return;
  switch(r.op){
    case 'contains':return String(a).includes(r.value);
    case 'notContains':return !String(a).includes(r.value);
    case 'startsWith':return String(a).startsWith(r.value);
    case 'endsWith':return String(a).endsWith(r.value);
    case 'notEquals':return a!==b;
    case 'greaterThan':return a>b;
    case 'greaterThanOrEqual':return a>=b;
    case 'lessThan':return a<b;
    case 'lessThanOrEqual':return a<=b;
    default:return a===b;
  }
}
export function matchesStep(step:{when?:string;condition?:Condition}, reply:string, truncated=false){
  if(!step.condition)return !step.when||reply.toLowerCase().includes(step.when.toLowerCase());
  if(truncated||step.when||!condition.safeParse(step.condition).success)return;
  const results=step.condition.rules.map(r=>compare(r,reply));
  if(results.includes(undefined))return;
  return step.condition.mode==='and'?results.every(Boolean):results.some(Boolean);
}
