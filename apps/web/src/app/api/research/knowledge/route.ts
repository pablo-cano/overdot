import { researchReviewRequest } from '@overdot/core';
import { previewResearchKnowledge,saveResearchKnowledge } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError,json,withMutation } from '@/server/http';

export function POST(request:Request){
  return withMutation(request,researchReviewRequest,async(_,ownerId,action,scope)=>{
    if(action.action==='preview'){
      const draft=await previewResearchKnowledge(getDatabase(),ownerId,action.lane,action.id,scope.actorId);
      return draft?json(draft):apiError('notFound');
    }
    const result=await saveResearchKnowledge(getDatabase(),ownerId,action.lane,action.id,action.digest,scope.actorId);
    return result?json({state:'saved',...result}):apiError('notFound');
  });
}
