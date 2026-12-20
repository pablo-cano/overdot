'use client';

import { History, Palette, Settings2, Sparkles, UsersRound, Wrench } from 'lucide-react';
import { type ReactNode, useSyncExternalStore } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

const icons = { history: History, instructions: Settings2, appearance: Palette, skills: Sparkles, team: UsersRound, tools: Wrench };
type Section = { id: keyof typeof icons; label: string; content: ReactNode };
const desktopQuery = '(min-width: 1024px)';

function subscribe(notify: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

export function AgentEditorTabs({ label, sections }: { label: string; sections: Section[] }) {
  const desktop = useSyncExternalStore(subscribe, () => window.matchMedia(desktopQuery).matches, () => false);

  return (
    <Tabs defaultValue="instructions" orientation={desktop ? 'vertical' : 'horizontal'}
      className="grid min-w-0 items-start gap-4 min-[1024px]:grid-cols-[210px_minmax(0,1fr)] min-[1024px]:gap-6">
      <TabsList aria-label={label} className="grid w-full grid-cols-3 gap-1 self-start rounded-[14px] bg-sidebar p-1.5 group-data-[orientation=horizontal]/tabs:h-auto min-[1024px]:sticky min-[1024px]:top-20 min-[1024px]:grid-cols-1 min-[1024px]:p-3">
        {sections.map(({ id, label: title }) => {
          const Icon = icons[id];
          return (
            <TabsTrigger key={id} value={id} className="min-h-11 w-full min-w-0 gap-1.5 px-1.5 py-2 text-xs font-medium leading-tight whitespace-normal [overflow-wrap:anywhere] data-[state=active]:border-transparent data-[state=active]:bg-card data-[state=active]:shadow-xs min-[1024px]:justify-start min-[1024px]:gap-2.5 min-[1024px]:rounded-lg min-[1024px]:px-2.5 min-[1024px]:text-[13px] dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-card">
              <Icon aria-hidden="true" className="hidden size-4 min-[420px]:block" />
              {title}
            </TabsTrigger>
          );
        })}
      </TabsList>
      <div className="min-w-0">
        {sections.map(({ id, content }) => (
          <TabsContent key={id} value={id} forceMount className="min-w-0 data-[state=inactive]:hidden">{content}</TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
