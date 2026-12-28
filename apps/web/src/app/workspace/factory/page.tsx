import {getTranslations} from 'next-intl/server';
import {notFound} from 'next/navigation';
import {mayManage} from '@overdot/core';
import {blueprintView,skillRepository} from '@overdot/db/workspace';
import {Blueprints} from '@/components/blueprints';
import {getDatabase,requireWorkspace} from '@/server/context';

export default async function FactoryPage({searchParams}:{searchParams:Promise<{template?:string}>}){
  const {ownerId,repository,scope,invalidSelection}=await requireWorkspace();
  if(invalidSelection||!mayManage(scope))notFound();
  const db=getDatabase();
  const [data,agents,skills,t,params]=await Promise.all([
    blueprintView(db,ownerId),repository.listAgents(),skillRepository(db,ownerId).list(),getTranslations(),searchParams
  ]);
  return <main className="mx-auto w-full min-w-0 max-w-260 p-3 sm:p-6">
    <h1 className="text-2xl font-semibold">{t('Workspace.factory')}</h1>
    <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t('Factory.intro')}</p>
    <Blueprints standalone team={!!scope.organizationId} initial={params.template} data={data}
      agents={agents.map(a=>({id:a.id,name:a.name??t('Agents.defaultName')}))}
      skills={skills.map(s=>({id:s.skillId,name:s.name,version:s.revision}))}/>
  </main>;
}
