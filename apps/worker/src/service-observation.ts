import { setTimeout as delay } from 'node:timers/promises';
import type { GenerationProvider, ReadinessObservation, ReadinessService } from '@overdot/core';
import { artifactStorageEnabled, databaseUrl, deploymentPolicy, realtimeConfig, transcriptionEnabled, webSearchEnabled } from '@overdot/core/config';
import type { Database } from '@overdot/db';
import { publishServiceObservations } from '@overdot/db/queue';
import { observeGitHubConfiguration } from './github-client';
import { configuredTranscription } from './media-worker';
import { generationCredential } from './provider-credentials';
import { braveCredential } from './web-search';

const readKey=(service:ReadinessService,enabled:boolean,present:boolean):ReadinessObservation=>({service,
  state:!enabled?'off':present?'configured':'needsConfiguration',credential:present?'present':'missing',detail:enabled&&!present?'noCredential':'none',
});
const available=(service:ReadinessService,state:ReadinessObservation['state']):ReadinessObservation=>({service,state,credential:'notRequired',detail:'none'});
const providers=['openai','anthropic','google','xai','openrouter'] as const satisfies readonly GenerationProvider[];

export async function inspectServices(db:Database){
  const {commercial,localCoding}=deploymentPolicy();
  const openAI=!!generationCredential('openai'),realtime=realtimeConfig();
  const speech=(service:'transcription'|'realtime',enabled:boolean,usable:boolean)=>{
    const observation=readKey(service,enabled,openAI);
    if(observation.state==='configured'&&!usable) return {...observation,state:'needsConfiguration',detail:'disabledHere'} as const;
    return observation;
  };
  const dbHost=new URL(databaseUrl()).hostname;
  const github=localCoding?observeGitHubConfiguration():undefined;
  const githubStatus=github ? { ...readKey('github',true,github.credential), state: github.configured?'configured':'needsConfiguration' } as const : available('github','off');
  const observations:ReadinessObservation[]=[...providers.map((provider)=>readKey(provider,true,provider==='openai'?openAI:!!generationCredential(provider))),
    readKey('brave',webSearchEnabled(),!!braveCredential()),githubStatus,available('mcp','fixture'),
    available('postgresql',dbHost.endsWith('.neon.tech')?'configured':'local'),available('stripe',commercial?'fixture':'off'),available('storage',artifactStorageEnabled()?'local':'off'),
    speech('transcription',transcriptionEnabled(),!!artifactStorageEnabled()&&!!configuredTranscription()),
    speech('realtime',!!realtime,!!(realtime?.models.length&&realtime.workspaces.length)),
    available('execution',localCoding?'local':'blocked'),available('notifications','local'),
  ];
  await publishServiceObservations(db,observations);
}

export async function runServiceObservation(db:Database,signal:AbortSignal){
  while(!signal.aborted){
    try{await inspectServices(db);}catch{console.warn(JSON.stringify({event:'service_observations_unavailable'}));}
    await delay(12000,undefined,{signal}).catch(()=>undefined);
  }
}
