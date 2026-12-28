import { deploymentPolicy } from '@overdot/core/config';
import { atlasView } from '@overdot/db/workspace';
import { notFound } from 'next/navigation';
import { getDatabase, requireWorkspace } from '@/server/context';
import { Atlas } from '@/components/atlas';

export default async function AtlasPage({searchParams}:{searchParams:Promise<{sample?:string}>}) {
  const {scope,ownerId,invalidSelection}=await requireWorkspace();
  if (scope.role!=='personal'||ownerId!==scope.actorId||invalidSelection||deploymentPolicy().commercial) notFound();
  const runs=await atlasView(getDatabase(),ownerId);
  return <Atlas guided={(await searchParams).sample==='weekly'} key={runs[0]?.id ?? 'new'} runs={runs}/>;
}
