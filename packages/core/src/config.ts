import { isAbsolute, parse, resolve } from 'node:path';
export {oauthClient,validToken} from './mcp-oauth';
export {sealMcp,openMcp} from './mcp-keys';
import { z } from 'zod';
import { defaultTaskCapacity, executionLimits, type TaskCapacity } from './collaboration';
import { supportedOpenAIModels } from './models';
import { realtimeModelSchema, realtimeModels } from './realtime';

const databaseUrlSchema = z.url({ protocol: /^postgres(ql)?$/ });
const originSchema = z.url({ protocol: /^https?$/ }).transform((value) => new URL(value)).refine((value) =>
  value.href === `${value.origin}/` && (value.protocol === 'https:' || ['127.0.0.1', 'localhost', '[::1]'].includes(value.hostname)),
);

function configured<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(`Invalid or missing environment variable: ${name}`);
  return result.data;
}

export function databaseUrl(): string {
  return configured(databaseUrlSchema, process.env.OVERDOT_DATABASE_URL, 'OVERDOT_DATABASE_URL');
}

export function transactionPooling(env:NodeJS.ProcessEnv=process.env){
  return configured(z.enum(['direct','transaction']),env.OVERDOT_DATABASE_POOL_MODE??'direct','OVERDOT_DATABASE_POOL_MODE')==='transaction';
}

export function migrationDatabaseUrl():string {
  const value=process.env.OVERDOT_MIGRATION_DATABASE_URL;
  if(!value) {
    if(deploymentPolicy().commercial) throw new Error('Cloud migrations require a direct PostgreSQL connection.');
    return databaseUrl();
  }
  const url=configured(databaseUrlSchema,value,'OVERDOT_MIGRATION_DATABASE_URL');
  if(new URL(url).hostname.includes('-pooler.')) throw new Error('Do not migrate through a transaction pooler.');
  return url;
}

export function personalCommunity(env: NodeJS.ProcessEnv = process.env) {
  if (env.OVERDOT_RUNTIME !== 'personal') return false;
  if (deploymentPolicy(env).mode !== 'community' || env.OVERDOT_STORAGE !== 'postgres' || env.OVERDOT_ARTIFACT_DIR ||
      env.OVERDOT_MANAGED_COMMUNITY === '1' || env.OVERDOT_SHARED_WORKSPACES === '1' || env.OVERDOT_MIGRATION_DATABASE_URL)
    throw new Error('Review the personal Community profile.');
  return true;
}

export const singleOwner = () => desktopCommunity() || personalCommunity();

export function desktopCommunity() {
  if (process.env.OVERDOT_RUNTIME !== 'desktop' && !(personalCommunity() && process.env.OVERDOT_PERSONAL_LOOPBACK === '1' && process.env.OVERDOT_DESKTOP_KEY)) return false;
  if (deploymentPolicy().commercial || managedCommunity() || !/^[a-f0-9]{64}$/u.test(process.env.OVERDOT_DESKTOP_KEY ?? ''))
    throw new Error('Invalid desktop runtime.');
  return true;
}

export function managedCommunity() {
  const hosted = process.env.OVERDOT_MANAGED_COMMUNITY === '1';
  if(hosted && deploymentPolicy().commercial) throw new Error('Review the deployment edition.');
  return hosted;
}

export function webConfig() {
  const managed = managedCommunity();
  const origin = configured(originSchema, process.env.OVERDOT_APP_URL || (managed ? process.env.RENDER_EXTERNAL_URL : undefined), 'OVERDOT_APP_URL').origin;
  if (personalCommunity()) {
    const code = process.env.OVERDOT_OWNER_CODE;
    if (!/^[!-~]{32,128}$/u.test(code ?? '') || code === process.env.OVERDOT_AUTH_SECRET ||
        (!origin.startsWith('https://') && (process.env.OVERDOT_PERSONAL_LOOPBACK !== '1' || new URL(origin).hostname !== '127.0.0.1')))
      throw new Error('Review the personal origin and independent secrets.');
  }
  if (managed && (!origin.startsWith('https://') || !remoteStorage() || !/^[a-f0-9]{64}$/u.test(process.env.OVERDOT_INVITE_CODE ?? '') || (process.env.OVERDOT_SETUP_TOKEN && (!/^[a-f0-9]{64}$/u.test(process.env.OVERDOT_SETUP_TOKEN) || process.env.OVERDOT_SETUP_TOKEN===process.env.OVERDOT_INVITE_CODE || process.env.OVERDOT_SETUP_TOKEN===process.env.OVERDOT_AUTH_SECRET)) || process.env.OVERDOT_AUTH_SECRET===process.env.OVERDOT_INVITE_CODE)) throw new Error('Review the managed Community origin, storage and independent secrets.');
  return {
    origin,
    secret: configured(z.string().min(32), process.env.OVERDOT_AUTH_SECRET, 'OVERDOT_AUTH_SECRET'),
  };
}

export const deploymentModeSchema = z.enum(['community','cloud-development','cloud-production']);
export const transcriptionEnabled=()=>process.env.OVERDOT_ENABLE_TRANSCRIPTION==='1';

export function realtimeConfig(env:NodeJS.ProcessEnv=process.env){
  if(env.OVERDOT_ENABLE_REALTIME!=='1') return undefined;
  const directory=configured(z.string().max(86).regex(/^\/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*$/u),env.OVERDOT_REALTIME_SOCKET_DIR,'OVERDOT_REALTIME_SOCKET_DIR');
  const raw=(env.OVERDOT_REALTIME_MODELS??'').split(',').map((value)=>value.trim()).filter(Boolean);
  if(raw.some((id)=>!realtimeModelSchema.safeParse(id).success)) throw new Error('Review the Realtime model allowlist.');
  const workspaces=(env.OVERDOT_REALTIME_WORKSPACES??'').split(',').map((value)=>value.trim()).filter(Boolean);
  if(workspaces.length>64||workspaces.some((id)=>!/^[-_a-zA-Z0-9]{1,128}$/u.test(id))) throw new Error('Review the Realtime workspace allowlist.');
  return {directory,models:realtimeModels.filter((model)=>raw.includes(model)),workspaces} as const;
}

export function deploymentPolicy(env:NodeJS.ProcessEnv=process.env) {
  const mode=configured(deploymentModeSchema,env.OVERDOT_DEPLOYMENT ?? 'community','OVERDOT_DEPLOYMENT');
  if(mode==='cloud-production') throw new Error('Cloud production is not activated.');
  return {mode, organizations:mode==='cloud-development' || env.OVERDOT_SHARED_WORKSPACES==='1', commercial:mode==='cloud-development', localCoding:mode==='community'} as const;
}

export function deploymentFence(env:NodeJS.ProcessEnv=process.env) {
  const {mode}=deploymentPolicy(env);
  const installation=env.OVERDOT_DEPLOYMENT_ID;
  const fixture=env.OVERDOT_FIXTURE_DATABASE_ID;
  if ((installation && (mode!=='cloud-development' || !/^[a-f0-9]{64}$/u.test(installation))) || (fixture && (!/^[a-f0-9]{32}$/u.test(fixture) || installation))) throw new Error('Review the database deployment identity.');
  if (mode==='cloud-development' && !installation && !fixture) throw new Error('A Cloud deployment requires an installation identity.');
  return {mode,installation,fixture};
}

export const webResearchEnabled = () => process.env.OVERDOT_ENABLE_WEB_RESEARCH === '1';
export function navigationAllowed(input?:string){
 if(!webResearchEnabled()||process.env.OVERDOT_NAVIGATION_ENABLED!=='1')return false;
 const origins=process.env.OVERDOT_NAVIGATION_ORIGINS?.split(',').map(s=>s.trim()).filter(Boolean)??[];
 if(!input)return origins.length>0;
 return origins.includes(new URL(input).origin);
}
export const webSearchEnabled = () => webResearchEnabled() && process.env.OVERDOT_SEARCH_PROVIDER === 'brave';

export function artifactDirectory(): string | undefined {
  const path = process.env.OVERDOT_ARTIFACT_DIR;
  if (!path || !isAbsolute(path)) return undefined;
  const absolute = resolve(path);
  const volume = parse(absolute).root;
  if (absolute === volume) return undefined;
  if (volume === '/') return path;
  return /^[A-Za-z]:[\\/][^\\/]/u.test(path) ? path : undefined;
}

export function remoteStorage(env: NodeJS.ProcessEnv = process.env) {
  const managed = env.OVERDOT_MANAGED_COMMUNITY === '1';
  if (personalCommunity(env)) return false;
  const s3 = env.OVERDOT_STORAGE === 's3';
  if ((env.OVERDOT_STORAGE && !s3 && env.OVERDOT_STORAGE !== 'local') || (managed && !s3) ||
    (s3 && (env.OVERDOT_ARTIFACT_DIR || deploymentPolicy(env).commercial))) {
    throw new Error('Review the Community storage configuration.');
  }
  return s3;
}

export function artifactStorageEnabled() {
  return personalCommunity() || remoteStorage() || !!artifactDirectory();
}

export function artifactRetentionDays(): number {
  return configured(z.coerce.number().int().min(0).max(3650), process.env.OVERDOT_ARTIFACT_RETENTION_DAYS ?? 0, 'OVERDOT_ARTIFACT_RETENTION_DAYS');
}

export function taskCapacity(): TaskCapacity {
  const read = (scope: keyof TaskCapacity, max: number) => {
    const name = `OVERDOT_TASK_${scope.toUpperCase()}_LIMIT`;
    return configured(z.coerce.number().int().min(1).max(max), process.env[name] ?? defaultTaskCapacity[scope], name);
  };
  return { global: read('global', 32), local: read('local', 8), account: read('account', 32), agent: read('agent', 16), parent: read('parent', executionLimits.children), openai: read('openai', 16) };
}

export function allowedOpenAIModels(userId: string) {
  const allowed = process.env.OVERDOT_OPENAI_ALLOWED_USER_IDS?.split(',').map((entry) => entry.trim());
  if (!allowed?.includes(userId)) return [];
  const ids = (process.env.OVERDOT_OPENAI_MODELS ?? process.env.OVERDOT_OPENAI_MODEL ?? '').split(',').map((entry) => entry.trim());
  return supportedOpenAIModels.filter(({ id }) => ids.includes(id));
}
const mcpProfile=z.strictObject({
  owner:z.string().min(1).max(128),id:z.string().regex(/^[a-z0-9-]{1,48}$/u),
  url:z.url({protocol:/^https$/u}).refine(value=>{
    const url=new URL(value);
    return !url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&/^[a-z][a-z0-9.-]+\.[a-z]{2,}$/iu.test(url.hostname);
  }),
  transport:z.enum(['http','sse']),auth:z.enum(['none','bearer','header']),tool:z.string().regex(/^[a-zA-Z0-9_-]{1,72}$/u),
});
export function connectorProfiles(ownerId:string,env:NodeJS.ProcessEnv=process.env):import('./studio').ConnectorProfile[]{
  const profiles=z.array(mcpProfile).max(64).parse(JSON.parse(env.OVERDOT_MCP_PROFILES||'[]'));
  const scoped=profiles.filter(x=>x.owner===ownerId);
  if(new Set([...scoped.map(x=>x.id),'open-meteo']).size!==scoped.length+1)throw new Error('Duplicate MCP profile.');
  return [{id:'open-meteo',url:'https://weather.chukai.io/mcp',transport:'http',auth:'none',tool:'get_weather_forecast'},
    ...scoped.map(({id,url,transport,auth,tool})=>({id,url,transport,auth,tool}))];
}
