import { requestBudget } from '@overdot/core';
import { deploymentPolicy } from '@overdot/core/config';
import { budgets } from '@overdot/db/workspace';
import { getDatabase } from '@/server/context';
import { apiError, json, withMutation } from '@/server/http';

export function POST(request:Request){
  return withMutation(request,requestBudget,async(_,owner,form,scope)=>{
    const row=deploymentPolicy().commercial?undefined:(await budgets(getDatabase(),owner,scope.actorId,form))?.[0];
    return row?json(row):apiError('revisionConflict');
  });
}
