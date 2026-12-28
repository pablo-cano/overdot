import {z} from 'zod';
import {blueprint,type Blueprint} from './blueprint';
import {matchesStep} from './conditions';
import {acceptsResult} from './verification';

export type Brief={
  name:string;goal:string;target:string;topic:Blueprint['topic'];
  roles:[string,string,string];inspect:string;confirm:string;repair:string;report:string;
};

export function numericReply(raw:string){
  if(!/^-?\d+(?:\.\d+)?$/u.test(raw)||raw.length>120)return;
  const result=Number(raw);
  if(!Number.isFinite(result)||Math.abs(result)>Number.MAX_SAFE_INTEGER)return;
  const normalize=(text:string)=>{
    const [whole,part='']=text.replace(/^-/,'').split('.');
    return whole!.replace(/^0+(?=\d)/,'')+'.'+part.replace(/0+$/,'');
  };
  if(normalize(raw)!==normalize(String(result)))return;
  return JSON.stringify({result});
}

export function buildProcess(b:Brief){
  if(!b.goal.trim()||!numericReply(b.target))return;
  const steps=b.roles.map((role,i)=>({
    role,review:i!==0,manual:false,independent:false,
    prompt:[b.goal+'\n'+b.inspect+'\n$input',b.goal+'\n'+b.confirm+'\n$input',b.report+'\n$input'][i],
    expect:i===0?'@json {"types":{"result":"number"}}':'',
    ...(i===1?{condition:{mode:'and',rules:[{path:'result',type:'number',op:'equals',value:b.target}]},otherwise:b.goal+'\n'+b.repair+'\n$input'}:{}),
  }));
  return blueprint.safeParse({name:b.name,description:b.goal,cap:6,format:'text',topic:b.topic,steps}).data;
}

export function inspectRoute(step:Blueprint['steps'][number],reply:string,prior:Blueprint['steps'][number]){
  if(!reply.trim()||reply.length>4000||!acceptsResult(reply,prior.expect,prior.independent))return 'blocked';
  const hit=matchesStep(step,reply);
  return hit===undefined?'blocked':hit?'primary':step.otherwise?'otherwise':'stopped';
}

export type Scenario={reply:string;expected:ReturnType<typeof inspectRoute>};
export function starterCases(step:Blueprint['steps'][number]):Scenario[]{
  const rule=step.condition?.rules[0];
  if(rule?.type!=='number'||rule.op!=='equals'||rule.path!=='result')return [{reply:'',expected:'primary'}];
  const n=Number(rule.value);
  return [
    {reply:JSON.stringify({result:n}),expected:'primary'},
    {reply:JSON.stringify({result:n===121?79:n===57?75:n===0?1:n<0?n+1:n-1}),expected:step.otherwise?'otherwise':'stopped'},
    {reply:'{}',expected:'blocked'},
  ];
}

export const scenarioFile=z.strictObject({
  version:z.literal(1),
  cases:z.array(z.strictObject({
    reply:z.string().min(1).max(4000).refine(v=>!!v.trim()&&!v.includes('\0')),
    expected:z.enum(['primary','otherwise','blocked','stopped']),
  })).min(1).max(12),
});
export const caseBytes=256*1024;

export function comparePlans(base:Blueprint,next:Blueprint){
  const changes:{index:number;key:keyof Blueprint|keyof Blueprint['steps'][number];before:string;after:string;risk:boolean}[]=[];
  const encode=(v:unknown):string=>v===undefined?'—':JSON.stringify(v,(_,item)=>
    item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item,2);
  for(const key of ['name','description','topic','format','cap','quorum','parameters'] as const){
    const before=encode(base[key]),after=encode(next[key]);
    if(before!==after)changes.push({index:-1,key,before,after,risk:key==='cap'||key==='quorum'});
  }
  for(let i=0;i<Math.max(base.steps.length,next.steps.length);i++){
    for(const key of ['role','prompt','review','source','independent','manual','alternative','condition','when','otherwise','expect','skill'] as const){
      const before=encode(base.steps[i]?.[key]),after=encode(next.steps[i]?.[key]);
      if(before!==after)changes.push({index:i,key,before,after,risk:['review','independent','manual','skill'].includes(key)});
    }
  }
  return changes;
}

export function suggestAgents(steps:Blueprint['steps'],eligible:string[][]){
  if(!steps.length||steps.length>8)return;
  const lists=steps.map((_,i)=>Array.from(new Set(eligible[i])).filter(Boolean).slice(0,steps.length));
  const result=steps.map(()=>''), reserved=new Set<string>();
  function search(i:number):boolean{
    if(i<0)return true;
    const choices=lists[i]!.filter(id=>!reserved.has(id));
    if(!choices.length)return false;
    if(!steps[i]!.independent){
      result[i]=choices.find(id=>!result.slice(i+1).includes(id))??choices[0]!;
      return search(i-1);
    }
    for(const id of choices){
      reserved.add(id);
      result[i]=id;
      if(lists.slice(0,i).every(list=>list.some(a=>!reserved.has(a)))&&search(i-1))return true;
      reserved.delete(id);
    }
    return false;
  }
  return search(steps.length-1)?result:undefined;
}

export async function portableId(id:string){
  const bytes=new TextEncoder().encode('overdot/blueprint/v2/'+z.uuid().parse(id));
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  digest[6]=(digest[6]!&15)|128;
  digest[8]=(digest[8]!&63)|128;
  const hex=Array.from(digest.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
