import { mayManage } from '@overdot/core';
import { panelReaders, sharedPanels, projectRepository, toolView } from '@overdot/db/workspace';
import { ReaderPages } from '@/components/studio-tools';
import { getDatabase, requireWorkspace } from '@/server/context';
import { Pages } from '@/components/studio-tools';
export default async function WorkspacePages() {
  const { ownerId, scope } = await requireWorkspace();
  const db = getDatabase();
  if (!mayManage(scope)) return <ReaderPages pages={await sharedPanels(db, ownerId, scope.actorId)} />;
  const [{ pages, feeds }, { projects }] = await Promise.all([
    toolView(db, ownerId),
    projectRepository(db, ownerId).list(),
  ]);
  return (
    <Pages
      readers={await panelReaders(db, ownerId)}
      feeds={feeds}
      pages={pages}
      projects={projects.map(({ id, name }) => ({ id, name }))}
    />
  );
}
