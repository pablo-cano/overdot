import type sizes from './guide-sizes.json';

export type Screenshot = keyof typeof sizes;
export const captions = {
  'agent-filter': 'agentFilter',
  'task-form': 'taskForm',
  'from-task': 'fromTask',
  'new-routine': 'newRoutine',
  'page-edit': 'pageEdit',
  'project-git': 'projectGit',
  'setup-ready': 'setupReady',
} as const;

export function captionKey<S extends Screenshot>(shot: S) {
  return shot in captions
    ? captions[shot as keyof typeof captions]
    : (shot as Exclude<Screenshot, keyof typeof captions>);
}

export const chapters = {
  start: ['simple', 'capabilities', 'atlas', 'visuals', 'reuse', 'agents', 'projects', 'map', 'tasks', 'office', 'monitor', 'plan', 'supervision', 'activity', 'replay', 'settings', 'consumption'],
  learning: ['memory', 'import', 'consolidation', 'corrections', 'skills', 'trials', 'evaluations', 'signals'],
  web: ['research', 'browser', 'vault', 'computer', 'connections', 'api', 'approvals'],
  routines: ['automations', 'events', 'pages'],
  collaboration: ['documents', 'voice', 'teams', 'store', 'factory', 'github', 'coding'],
  system: ['community', 'installation', 'pwa', 'providers', 'cloud', 'beta'],
} as const;
export type Chapter = keyof typeof chapters;
export type Topic = (typeof chapters)[Chapter][number];
export const sections = Object.keys(chapters) as Chapter[];
export const topics: Topic[] = sections.flatMap((id): readonly Topic[] => chapters[id]);

export const guides: Record<Topic, { path: string; shots: Screenshot[] }> = {
  simple: { path: '/workspace', shots: ['simple', 'goal', 'dots', 'weekly'] },
  capabilities: { path: '/workspace', shots: ['workspace', 'home', 'activity'] },
  agents: { path: '/workspace/agents', shots: ['agents', 'profile', 'chat'] },
  map: { path: '/workspace/map', shots: [] },
  projects: { path: '/workspace/projects', shots: ['projects', 'project', 'knowledge'] },
  visuals: { path: '/workspace/atlas', shots: ['visuals', 'lesson', 'depth'] },
  atlas: { path: '/workspace/atlas', shots: ['correct','atlas'] },
  reuse: { path: '/workspace/atlas', shots: ['reuse','manual'] },
  monitor: { path: '/workspace/tasks/monitor', shots: ['monitor'] },
  signals: { path: '/workspace/practice', shots: ['signals'] },
  office: { path: '/workspace/tasks', shots: ['office','order'] },
  replay: { path: '/workspace/activity', shots: ['replay'] },
  plan: { path: '/workspace/conversations', shots: ['plan'] },
  consumption: { path: '/workspace/settings/consumption', shots: ['consumption'] },
  supervision: { path: '/workspace/tasks', shots: ['supervision'] },
  evaluations: { path: '/workspace/practice', shots: ['evaluations','batch','revision'] },
  tasks: { path: '/workspace/tasks', shots: ['board', 'sequence', 'task-form', 'agent-filter', 'runs'] },
  activity: { path: '/workspace/activity', shots: ['tasks', 'search', 'notifications'] },
  settings: { path: '/workspace/settings', shots: ['settings', 'avatar'] },
  memory: { path: '/workspace/practice', shots: ['index', 'knowledge', 'skipmemory'] },
  import: { path: '/workspace/practice', shots: ['import', 'knowledge'] },
  consolidation: { path: '/workspace/practice', shots: ['consolidation'] },
  corrections: { path: '/workspace/practice', shots: ['chat', 'corrections'] },
  skills: { path: '/workspace/agents', shots: ['suggest', 'from-task', 'skills'] },
  trials: { path: '/workspace/practice', shots: ['trials', 'ratings'] },
  research: { path: '/workspace/projects', shots: ['assign', 'research', 'bulk'] },
  browser: { path: '/workspace/practice', shots: ['browser', 'operation', 'research'] },
  computer: { path: '/workspace/practice', shots: ['computer'] },
  vault: { path: '/workspace/practice', shots: ['login', 'vault'] },
  connections: { path: '/workspace/integrations', shots: ['mcp', 'connections', 'tools'] },
  api: { path: '/workspace/integrations', shots: ['api', 'connections'] },
  approvals: { path: '/workspace/approvals', shots: ['decision', 'approvals'] },
  automations: { path: '/workspace/automations', shots: ['new-routine', 'schedules', 'workflow'] },
  events: { path: '/workspace/automations', shots: ['events', 'schedules'] },
  pages: { path: '/workspace/pages', shots: ['page-edit', 'pages'] },
  documents: { path: '/workspace/projects', shots: ['invoice','files', 'composer', 'reports'] },
  voice: { path: '/workspace/conversations', shots: ['attachment', 'voice', 'chat'] },
  teams: { path: '/workspace/organizations', shots: ['teams', 'project', 'delegate'] },
  factory: { path: '/workspace/factory', shots: ['phases','factory','routes','quality'] },
  store: { path: '/workspace/store', shots: ['store', 'branch'] },
  github: { path: '/workspace/github', shots: ['github', 'project-git'] },
  coding: { path: '/workspace/coding', shots: ['coding'] },
  community: { path: '/community', shots: ['community', 'setup-ready'] },
  pwa: { path: '/workspace/settings', shots: [] },
  installation: { path: '/workspace/setup', shots: ['setup', 'setup-ready'] },
  providers: { path: '/workspace/admin', shots: ['providers', 'readiness'] },
  cloud: { path: '/workspace/settings', shots: ['platformOverview', 'plans', 'testSubscription'] },
  beta: {
    path: '/workspace/projects',
    shots: ['files', 'research', 'reports', 'schedules', 'delegate', 'coding', 'decision', 'composer', 'voice'],
  },
};

type Placement = 'intro' | number;
const illustrationSteps: Partial<Record<Topic, Placement[]>> = {
  simple: ['intro', 1, 2, 3],
  visuals: [1, 2, 2],
  atlas: [1,2],
  documents: [1,1,2,3],
  factory: [1,1,2,3],
  reuse: [2,3],
  monitor: [2],
  signals: [2],
  office: [2,3],
  replay: [2],
  plan: [2],
  consumption: [2],
  supervision: [2],
  evaluations: [2,2,3],
  tasks: ['intro', 1, 2, 3, 3],
  import: [1, 3],
  consolidation: [2],
  trials: [1, 3],
  computer: [1],
  approvals: [1, 3],
  events: [1, 3],
  installation: [2, 3],
  providers: [1, 3],
};

export function illustrations(topic: Topic, step: Placement) {
  const positions = illustrationSteps[topic];
  return guides[topic].shots.filter((_, index) => (positions?.[index] ?? index + 1) === step);
}

export const related: Partial<Record<Topic, Topic[]>> = {
  simple: ['voice', 'providers', 'automations', 'settings'],
  capabilities: ['simple', 'agents', 'projects', 'tasks'],
  map: ['projects', 'memory', 'skills', 'documents'],
  projects: ['map', 'memory', 'pages', 'teams', 'documents'],
  agents: ['plan', 'evaluations', 'skills', 'providers', 'teams'],
  visuals: ['atlas', 'monitor', 'replay', 'evaluations'],
  atlas: ['visuals', 'reuse', 'office', 'map'],
  reuse: ['atlas', 'supervision', 'replay'],
  monitor: ['office', 'replay', 'consumption'],
  signals: ['evaluations', 'agents', 'atlas'],
  office: ['monitor', 'tasks', 'supervision', 'replay'],
  replay: ['activity', 'supervision', 'consumption'],
  plan: ['agents', 'tasks', 'office'],
  consumption: ['settings', 'replay', 'plan'],
  supervision: ['tasks', 'approvals', 'evaluations', 'factory'],
  factory: ['store', 'supervision', 'evaluations', 'coding'],
  store: ['factory', 'skills', 'agents'],
  evaluations: ['agents', 'trials', 'supervision'],
  tasks: ['office', 'supervision', 'approvals', 'skills', 'automations'],
  activity: ['replay', 'tasks', 'approvals', 'events'],
  memory: ['import', 'consolidation', 'corrections'],
  import: ['consolidation', 'memory'],
  consolidation: ['import', 'corrections'],
  corrections: ['memory', 'skills'],
  skills: ['trials', 'agents'],
  trials: ['evaluations', 'skills', 'providers'],
  browser: ['vault', 'research'],
  vault: ['browser', 'settings'],
  computer: ['connections', 'agents'],
  connections: ['api', 'approvals', 'computer'],
  api: ['connections', 'agents'],
  approvals: ['supervision', 'connections', 'activity'],
  automations: ['events', 'pages'],
  events: ['automations', 'activity'],
  pages: ['projects', 'trials'],
  documents: ['research', 'voice', 'beta'],
  community: ['installation', 'pwa', 'providers'],
  installation: ['pwa', 'settings'],
  pwa: ['installation', 'settings', 'community'],
  settings: ['consumption', 'pwa', 'installation'],
  providers: ['installation', 'agents'],
};

export const examples: Partial<Record<Topic, string>> = {
  events: 'POST /api/events\nAuthorization: Bearer <KEY>\nIdempotency-Key: <UUID>\nContent-Type: application/json\n\n{"status":"paid","amount":75}',
  browser: 'https://quotes.toscrape.com/js/',
  vault: 'https://quotes.toscrape.com/login',
  installation: 'node deployment/community/install.mjs install "$HOME/.overdot-community" overdot_local 3230',
};

export const recovery = 'node deployment/community/install.mjs recover "$HOME/.overdot-community"';

export const scenarios = [
  { key: 'research', path: '/workspace/projects', input: 'company-notes.txt' },
  { key: 'invoice', path: '/workspace/projects', input: 'electricity-invoice.pdf' },
  { key: 'slides', path: '/workspace/projects', input: 'company-notes.txt' },
  { key: 'recurring', path: '/workspace/automations' },
  { key: 'collaboration', path: '/workspace/agents' },
  { key: 'pi', path: '/workspace/coding' },
  { key: 'approval', path: '/workspace/integrations' },
  { key: 'vision', path: '/workspace/projects', input: 'workshop-output.png' },
  { key: 'voice', path: '/workspace/conversations' },
] as const;
