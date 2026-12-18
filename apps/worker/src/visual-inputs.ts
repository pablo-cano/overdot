import { type ArtifactContext,type ArtifactStore,type VisualInput } from '@overdot/core';
import type { Database } from '@overdot/db';
import { artifactRepository } from '@overdot/db/queue';
import { normalizeImage } from '@overdot/documents';
import { ExecutionFailure } from './runtime';

export type VisualForRun=(ownerId:string,files:readonly ArtifactContext[],signal:AbortSignal)=>Promise<VisualInput[]>;

export function visualInputs(db:Database,store:ArtifactStore):VisualForRun {
  return async(ownerId,files,signal)=>{
    const visuals:VisualInput[]=[];
    for(const file of files){
      if(!file.image) continue;
      signal.throwIfAborted();
      const original=await artifactRepository(db,ownerId,store).read(file.id);
      if(original?.metadata.format!==file.image || original.metadata.sha256!==file.sha256) throw new ExecutionFailure('tool_unavailable');
      const jpeg=await normalizeImage(file.image,original.bytes);
      if(!jpeg) throw new ExecutionFailure('tool_unavailable');
      visuals.push({filename:file.filename,sha256:original.metadata.sha256,dataUrl:`data:image/jpeg;base64,${jpeg.toString('base64')}`});
    }
    return visuals;
  };
}
