import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { evaluations } from './flows';

export async function learningSignals(db:Database,owner:string) {
  const [preference]=(await db.execute<{enabled:boolean}>(sql`select enabled from learning_preference where owner_id=${owner}`)).rows;
  const suggestions:{task:string;previous:string;agent:string;name:string|null}[]=[];
  if (!preference?.enabled) return {enabled:false,suggestions,review:false};
  const [results,waiting]=await Promise.all([
    evaluations(db,owner),
    db.execute(sql`select 1 from atlas_run r join work_chain w on w.owner_id=r.owner_id and w.id=r.id
      where r.owner_id=${owner} and w.status='waiting' and not w.blocked and not w.held limit 1`),
  ]);
  const latest=new Map<string,typeof results>();
  for (const row of results) {
    if (row.control || row.revision!==row.current) continue;
    const key=JSON.stringify([row.agent,row.objective,row.expected]);
    const history=latest.get(key)??[];
    history.push(row);
    latest.set(key,history);
    if (history.length===2 && row.matched===false && history[0]?.matched===false)
      suggestions.push({task:history[0].task,previous:row.task,agent:row.agent,name:row.name});
  }
  return {enabled:true,suggestions,review:!!waiting.rowCount};
}
