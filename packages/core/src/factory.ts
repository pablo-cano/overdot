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
