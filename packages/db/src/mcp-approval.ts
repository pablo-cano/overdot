import { sql } from 'drizzle-orm';
import type { Database } from './database';
import { lockWorkspaceManager } from './workspace-authority';

export async function loginState(db: Database, owner: string, actor: string, nonce: string, store?: unknown) {
  return db.transaction(async (tx) => {
    if (!(await lockWorkspaceManager(tx, owner, actor))) return;
    await tx.execute(sql`delete from mcp_login where expires_at<=now()`);
    if (store) {
      await tx.execute(
        sql`insert into mcp_login(nonce,owner_id,actor,request,expires_at) values(${nonce},${owner},${actor},${JSON.stringify(store)}::jsonb,now()+interval '5 minutes')`,
      );
      return true;
    }
    return (
      await tx.execute<{ request: unknown }>(
        sql`delete from mcp_login where nonce=${nonce} and owner_id=${owner} and actor=${actor} and expires_at>now() returning request`,
      )
    ).rows[0]?.request;
  });
}

export async function publicClient(db:Database,resource:string,callback:string,id?:string){
  if(id)await db.execute(sql`insert into public_mcp_client(resource,callback,client_id) values(${resource},${callback},${id}) on conflict do nothing`);
  return (await db.execute<{client_id:string}>(sql`select client_id from public_mcp_client where resource=${resource} and callback=${callback}`)).rows[0]?.client_id;
}
