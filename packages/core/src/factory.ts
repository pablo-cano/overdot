import {z} from 'zod';
import {blueprint,type Blueprint} from './blueprint';
import {matchesStep} from './conditions';
import {acceptsResult} from './verification';

export type Brief={
  name:string;goal:string;target:string;topic:Blueprint['topic'];
  roles:[string,string,string];inspect:string;confirm:string;repair:string;report:string;
};

export function buildProcess(b:Brief){
  if(!/^-?\d+(?:\.\d+)?$/.test(b.target)||Math.abs(Number(b.target))>Number.MAX_SAFE_INTEGER)return;
  const steps=b.roles.map((role,i)=>({
    role,review:i!==0,manual:false,independent:false,
    prompt:[b.goal+'\n'+b.inspect+'\n$input',b.confirm,b.report+'\n$input'][i],
    expect:i===0?'@json {"types":{"result":"number"}}':'',
    ...(i===1?{condition:{mode:'and',rules:[{path:'result',type:'number',op:'equals',value:b.target}]},otherwise:b.repair}:{}),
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
    {reply:JSON.stringify({result:n===121?79:n===57?75:n===0?1:n-1}),expected:step.otherwise?'otherwise':'stopped'},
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
