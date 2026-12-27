import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { evaluations, repeatedMisses } from './flows';

export async function learningSignals(db:Database,owner:string,loaded?:Awaited<ReturnType<typeof evaluations>>) {
  const [preference]=(await db.execute<{enabled:boolean;threshold:number}>(sql`select threshold,enabled from learning_preference where owner_id=${owner}`)).rows;
  if (!preference?.enabled) return {threshold:preference?.threshold??2,enabled:false,suggestions:[],review:false};
  const [results,waiting]=await Promise.all([
    loaded??evaluations(db,owner),
    db.execute(sql`select 1 from atlas_run r join work_chain w on w.owner_id=r.owner_id and w.id=r.id
      where r.owner_id=${owner} and w.status='waiting' and not w.blocked and not w.held limit 1`),
  ]);
  return {threshold:preference.threshold,enabled:true,suggestions:repeatedMisses(results,preference.threshold),review:!!waiting.rowCount};
}
