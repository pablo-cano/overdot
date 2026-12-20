import { version } from './version.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = resolve(process.argv[2]);
const web = fileURLToPath(new URL('../../apps/web/src/', import.meta.url));

const github = process.argv.includes('--github');
const guides = [];
const packages = ['Setup-x64.exe', 'mac-arm64.zip', 'linux-x64.tar.gz', 'ubuntu-26.04-amd64.deb']
  .map(name => 'Overdot-' + version + '-' + name).concat(['Overdot-Docker-Desktop.zip','Overdot-Hosting.zip']);

for (const name of packages) {
  const entry = await lstat(join(target,name));
  if (!entry.isFile() || !entry.size) throw Error('Missing package ' + name);
}
await mkdir(join(target,'guides'), { recursive:true });
execFileSync(process.execPath,[join(web,'setup/build.mjs'),join(target,'START.html'),github?'--github':'--kit']);
const files = [...packages, 'START.html'];
for (const language of ['en','es','de','fr','it','ko']) {
  const {InstallationAssistant:a, SetupGuide:g, Desktop:d, Welcome:w, Portal:p, Updates:u, ProductDocs:docs} = JSON.parse(await readFile(join(web,'messages',language+'.json'),'utf8'));
  const app = docs.topic.pwa;
  const sections = [
    ['# Overdot Community · '+version, '['+a.title+'](../START.html?lang='+language+')',g.trial,g.winMac],
    ['## '+g.here,a.localIntro,'**Windows** · '+g.install,w.removalGuide,'**macOS** · '+g.installMac,'**Linux** · '+a.desktopGuide,g.launch,a.account,'### '+a.jobs,a.localTasks],
    ['## '+u.about,u.guide,u.prepare,'**Windows** · '+u.windows,'**macOS** · '+u.mac,'**Ubuntu** · '+u.ubuntu,'**Linux** · '+u.linux,u.server],
    ['## '+app.title,app.summary,app.first,app.second,app.third,app.limit],
    ['## '+g.ai,g.freeHint,'1. '+g.manualHelp+'\n2. '+g.allow+'\n3. '+g.ask+' · '+g.privacyAI,
      '['+g.prices+'](https://openrouter.ai/pricing)', '### '+g.keyInstead,g.keyGuide,'[OpenRouter · Keys](https://openrouter.ai/settings/keys)',g.rememberAI,g.browser],
    ['## '+g.invited,a.teamGuide,g.paste,a.badSite],
    ['## '+g.online,g.recipeHint,'### Render',g.github,g.renderStep,a.renderGuide,'### Railway',a.railwayGuide,g.firstLogin,a.cloudTasks],
    ['## Docker Desktop',a.dockerGuide,a.activationHelp,a.dockerTasks],
    ['## '+a.postgres,a.postgresHelp,a.supabaseHelp,a.neonHelp,'### '+g.newDb,a.createHint,'### '+g.oldDb,a.connectHint,a.owner,a.hostHelp,a.dbFiles,a.remoteTasks],
    ['## '+g.team,a.teamPlan,'### Vercel',a.vercelGuide],
    ['## '+a.guide,'### '+d.tools,a.toolGuide,'### '+d.backup,a.backupGuide,'### '+p.editor,p.editorIntro,'### '+a.infra,a.localPlan,a.schedule,a.dbPlan,a.privacy],
  ];
  const name = 'guides/'+language+'.md';
  await writeFile(join(target,name), sections.flat().join('\n\n')+'\n');
  guides.push(name);
}
if (github) {
  const name = 'Overdot-Guides.zip';
  const zip = execFileSync('zip',['-q','-','START.html',...guides],{cwd:target,maxBuffer:4*1024*1024});
  await writeFile(join(target,name),zip);
  files.push(name);
} else files.push(...guides);
const checksums = [];
for (const name of files.sort()) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(target,name))) hash.update(chunk);
  checksums.push(hash.digest('hex')+'  '+name);
}
await writeFile(join(target,'SHA256SUMS'),checksums.join('\n')+'\n');
