'use client';
import dynamic from 'next/dynamic';
import type { taskRepository } from '@overdot/db/workspace';
import type { AgentLink } from '../workspace-nav';

export type OfficeData = Awaited<ReturnType<ReturnType<typeof taskRepository>['office']>>;
export type OfficeProps = {
  data: OfficeData;
  agents: (Pick<AgentLink, 'id' | 'name' | 'appearance'> & {description?:string})[];
  projects: { id: string; name: string }[];
  scope: string;
  manage: boolean;
  filters: Record<string,string>;
};

export const OfficeView = dynamic<OfficeProps>(()=>import('./office'), {
  ssr:false, loading:()=> <div aria-busy="true" className="h-72 rounded-2xl bg-sidebar" />,
});
