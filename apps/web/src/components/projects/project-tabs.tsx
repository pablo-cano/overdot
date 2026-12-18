'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';

export function ProjectTabs({
  name,
  documents,
  github,
  initial,
  children,
}: {
  name: string;
  documents: boolean;
  github: boolean;
  initial: string;
  children: ReactNode;
}) {
  const t = useTranslations('Hub');
  const access = useTranslations('GitAccess');
  const panels = (['team', 'chat', 'projectTasks', 'files', 'knowledge', 'github'] as const).filter(
    (key) => (key !== 'files' || documents) && (key !== 'github' || github),
  );
  const [active, select] = useState(initial);
  useEffect(() => {
    function restore() {
      const hash = window.location.hash.slice(1);
      select(
        [
          'team',
          'chat',
          'projectTasks',
          'knowledge',
          ...(documents ? ['files'] : []),
          ...(github ? ['github'] : []),
        ].includes(hash)
          ? hash
          : initial,
      );
    }
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [initial, documents, github]);
  return (
    <Tabs
      value={active}
      onValueChange={(key) => {
        select(key);
        window.history.pushState(null, '', '#' + key);
      }}
      className="min-w-0 gap-5"
    >
      <TabsList
        aria-label={name}
        variant="line"
        className="h-auto! w-full flex-wrap justify-start gap-x-1 rounded-none border-b p-0"
      >
        {panels.map((key) => (
          <TabsTrigger key={key} value={key} className="h-auto min-h-11 flex-none px-3">
            {key === 'github' ? access('heading') : t(key)}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  );
}
