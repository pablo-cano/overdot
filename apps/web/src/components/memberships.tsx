'use client';
import { Folder, Folders } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ActionDialog } from './ui/action-dialog';

export type Membership = { id: string; name: string; agent: string };

export function Memberships({ name, projects }: { name: string; projects: Membership[] }) {
  const t = useTranslations('Focus');
  const first = projects[0];
  if (!first) return null;
  const link = ({ id, name }: Membership) => (
    <Link
      key={id}
      href={'/workspace/projects/' + id}
      title={name}
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 truncate rounded-full bg-sidebar px-2.5 py-1.5 text-xs font-medium hover:underline"
    >
      <Folder className="size-3.5 shrink-0" aria-hidden="true" />
      <span dir="auto" className="truncate">
        {name}
      </span>
    </Link>
  );
  if (projects.length === 1) return <span className="inline-flex min-w-0 max-w-[min(100%,15rem)]">{link(first)}</span>;
  return (
    <ActionDialog
      label={t('membership', { name })}
      trigger={
        <>
          <Folders />
          <span className="max-w-36 min-w-0 truncate">{first.name}</span>+{projects.length - 1}
        </>
      }
    >
      <div className="grid justify-items-start gap-2">{projects.map(link)}</div>
    </ActionDialog>
  );
}
