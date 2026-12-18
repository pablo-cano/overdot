import { artifactDirectory, deploymentFence, webConfig } from '@overdot/core/config';
import { assertArtifactTarget, assertDatabaseReady, configuredStore } from '@overdot/db';
import { getDatabase } from '@/server/context';
import { json } from '@/server/http';

export async function GET() {
  try {
    webConfig();
    configuredStore();
    if(deploymentFence().installation){
      const directory=artifactDirectory();
      if(!directory) throw new Error('Artifact storage is required.');
      await assertArtifactTarget(directory);
    }
    await assertDatabaseReady(getDatabase());
    return json({ status: 'ready' });
  } catch {
    return json({ status: 'unavailable' }, 503);
  }
}
