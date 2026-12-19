import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, CircleHelp, Cloud, Database, Download, FilePlus2, Globe, Laptop, LoaderCircle, Monitor, Settings2, Sparkles, Users, type LucideIcon } from 'lucide-react';
import { type Locale, locales } from '@overdot/core/locales';
import { BrandMark } from '../components/brand-mark';
import { AgentAvatar } from '../components/agent-avatar';
import { PreferenceMenu } from '../components/preference-menu';
import { Button } from '../components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { cast } from '../lib/public-avatars';

type Copy = Record<string,string>;
type Result = { ok:boolean; reason?:string; kind?:string; reply?:string };
type Bridge = {
  check:(config:Record<string,unknown>)=>Promise<Result>;
  start:(config:Record<string,unknown>)=>Promise<Result>;
  open:(origin:string)=>Promise<boolean>;
  assistant:(options:Record<string,unknown>)=>Promise<Result>;
};
declare const resources: Record<Locale, Copy>;
declare const __KIT__: boolean;
declare const __GITHUB__: boolean;
declare const __TARGET__: string;
const bridge = (window as Window & { overdotSetup?:Bridge }).overdotSetup;
const kit = __KIT__ && !bridge && location.protocol === 'file:';
const query = new URLSearchParams(location.search);
const requested = query.get('lang') as Locale;
const platform = /Windows/.test(navigator.userAgent) ? 'win' : /Macintosh/.test(navigator.userAgent) ? 'mac' : 'linux';
const systems:Copy = { win:'Windows 10 / 11 · x64', mac:'macOS · Apple Silicon', linux:'Ubuntu 26.04 · x64' };
const files:Copy = {win:'Overdot-0.4.0-Setup-x64.exe',mac:'Overdot-0.4.0-mac-arm64.zip',linux:'Overdot-0.4.0-ubuntu-26.04-amd64.deb', tar:'Overdot-0.4.0-linux-x64.tar.gz', docker:'Overdot-Docker-Desktop.zip', render:'Overdot-Hosting.zip',railway:'Overdot-Hosting.zip'};
const downloadRoot = __GITHUB__ ? 'https://github.com/pablo-cano/overdot/releases/download/v0.4.0/' : './';
const providers:Copy = {postgres:'PostgreSQL',supabase:'Supabase',neon:'Neon'};
const hosting:Copy = {render:'Render',railway:'Railway'};
const links:Copy = {prices:'https://openrouter.ai/pricing',keys:'https://openrouter.ai/settings/keys',render:'https://dashboard.render.com/blueprints',railway:'https://railway.com/dashboard',github:'https://github.com/new',docker:'https://www.docker.com/products/docker-desktop/',vercel:'https://vercel.com/new'};
const initial = bridge ? query.get('previous') === '1' ? 'connect' : 'home' : __TARGET__;

function Dots() {
  const [still,setStill] = useState(matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>setStill(motion.matches);
    motion.addEventListener('change',update);
    return ()=>motion.removeEventListener('change',update);
  },[]);
  return <div aria-hidden className="scene">
    <svg viewBox="0 0 274 120" fill="none">
      <ellipse cx="137" cy="68" rx="125" ry="33" stroke="currentColor" opacity=".14" strokeDasharray="3 5" transform="rotate(-8 137 68)"/>
      <path d="M66 2Q66 13 77 13Q66 13 66 24Q66 13 55 13Q66 13 66 2" fill="#ffb132"/>
      <path d="M250 74Q250 83 259 83Q250 83 250 92Q250 83 241 83Q250 83 250 74" fill="#8d75ef"/>
      <circle cx="199" cy="19" r="4" fill="#3ec3a0"/><circle cx="15" cy="53" r="3" fill="#648ef9"/><circle cx="86" cy="111" r="3" fill="#ff8b67"/>
    </svg>
    {[cast.documents,cast.research,cast.automations].map((cycle,i)=><span key={i} className={'friend'+(i+1)}>
      <AgentAvatar className="size-full" agentId={'setup-'+i} cycle={cycle} animated paused={still}/>
    </span>)}
  </div>;
}

function Choice({ icon:Icon, title, hint, tone, picked, id, action }: { icon:LucideIcon; title:string; hint:string; tone:string; picked?:string; id?:string; action:()=>void }) {
  return <button id={id} type="button" className="option" onClick={action} style={{'--tone':tone} as CSSProperties}>
    <span className="tile"><Icon aria-hidden/></span>
    <span><strong>{title}{picked && <em>{picked}</em>}</strong><span className="hint">{hint}</span></span>
    <ChevronRight className="arrow" aria-hidden/>
  </button>;
}

function Pick({name,options,value,change}:{name:string;options:Copy;value:string;change:(v:string)=>void}) {
  return <Select value={value} onValueChange={change}><SelectTrigger aria-label={name} className="w-full rounded-xl data-[size=default]:h-12"><SelectValue/></SelectTrigger>
    <SelectContent position="popper" className="rounded-2xl p-1">{Object.entries(options).map(([v,label])=><SelectItem key={v} value={v} className="rounded-xl py-3">{label}</SelectItem>)}</SelectContent>
  </Select>;
}

function Steps({items}:{items:string[]}) {
  return <ol className="steps">{items.map((s,i)=><li key={i}><span>{s}</span></li>)}</ol>;
}

function LinkOut({name,children}:{name:string;children:ReactNode}) {
  const href=links[name]!;
  return bridge ? <button className="inline-link" onClick={()=>bridge.open(href)}>{children} ↗</button> :
    <a target="_blank" rel="noopener noreferrer" href={href}>{children} ↗</a>;
}

function Wizard() {
  const [locale,language]=useState<Locale>(locales.includes(requested)?requested:'en');
  const [dark,theme]=useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const [path,setPath]=useState<string[]>(initial==='home'?['home']:['home',initial]);
  const [device,selectDevice]=useState(platform);
  const [provider,selectProvider]=useState('postgres');
  const [hostingType,selectHosting]=useState('render');
  const [busy,working]=useState(false);
  const [message,notify]=useState('');
  const [verified,verify]=useState(false);
  const [connected,connect]=useState(false);
  const [saveKey,setSaveKey]=useState(false);
  const [answer,reply]=useState('');
  const [manual,setManual]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const request = useRef(0);
  const input=useRef<HTMLInputElement>(null);
  const ca=useRef<HTMLTextAreaElement>(null);
  const tasks=useRef<HTMLInputElement>(null);
  const t = resources[locale] as { [key:string]:string } & typeof import('../messages/en.json')['SetupGuide'] & typeof import('../messages/en.json')['InstallationAssistant'] & {useLight:string;useDark:string;noVault:string;tools:string;backup:string};
  const page=path.at(-1)!;
  const home=page==='home';
  const secure=query.get('secure')==='1';
  const canSave=query.get('saveAI')==='1';
  const reset=()=>{verify(false);notify('');};
  function move(next:string[]) {
    if(busy)return;
    reset(); reply('');setManual(false);setPath(next);
  }
  const go=(next:string)=>move([...path,next]);
  const back=()=>move(path.slice(0,-1));
  useEffect(()=>{document.documentElement.lang=locale;document.title=t.title+' · Overdot Community';},[locale,t.title]);
  useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';},[dark]);
  useEffect(()=>{window.scrollTo(0,0);heading.current?.focus({preventScroll:true});},[page]);
  async function run(action:()=>Promise<Result>, done?:(result:Result)=>void) {
    if(busy)return;
    const token=++request.current;
    working(true);notify('waiting');
    try{
      const data=await action();
      if(token!==request.current)return;
      if (data.ok){notify('');done?.(data);}
      else{verify(false);notify(data.reason||'failed');}
    }catch{if(token===request.current)notify(page==='ai'?'aiFailed':'failed');}
    finally{if(token===request.current)working(false);}
  }
  const start=(mode:string)=>run(()=>bridge!.start({mode,lang:locale,dark,saveKey:mode==='local'&&saveKey}));
  const aiTopic=path.slice(0,-1).reverse().find(p=>['device','online','team','hosting','docker','create','connect','site','home'].includes(p))||'home';
  const ask=(action:string)=>run(()=>bridge!.assistant({action,locale,topic:aiTopic,key:action==='key'?input.current?.value:undefined}),data=>{
    if(input.current)input.current.value='';
    connect(true);reply(data.reply??'');setManual(false);
  });
  const button=(text:string,action:()=>void,id?:string)=><Button id={id} disabled={busy} className="mt-4 w-full rounded-full whitespace-normal" size="lg" onClick={action}>{busy?<LoaderCircle className="animate-spin motion-reduce:animate-none"/>:null}{text}<ArrowRight/></Button>;
  function download(name:string,label:string) {
    return kit?<Button asChild size="lg" className="w-full rounded-full whitespace-normal"><a download={files[name]} href={downloadRoot+files[name]} rel="noreferrer"><Download/>{label}</a></Button> :
      __TARGET__==='home'&&!bridge?<p>{t.fromKit}</p>:null;
  }
  function visit(){
    try{
      const site=new URL(input.current?.value.trim()||'');
      if(site.protocol!=='https:'||site.username||site.password||site.pathname!=='/'||site.search||site.hash)throw Error();
      if(bridge)void run(async()=>({ok:await bridge.open(site.origin),reason:'badSite'}));
      else location.assign(site.origin+'/sign-in');
    }catch{notify('badSite');}
  }
  function database(){
    if(verified)return start(page);
    return run(()=>bridge!.check({mode:page,url:input.current!.value.trim(),ca:ca.current!.value.trim(),tasks:tasks.current?.checked||false}),
      data=>{verify(true);notify(data.kind==='empty'?'readyCreate':'readyConnect');});
  }
  const intro=(title:string,hint?:string)=><><h1 ref={heading} tabIndex={-1}>{title}</h1>{hint&&<p className="intro">{hint}</p>}</>;
  const nav=(name:string,icon:LucideIcon,title:string,hint:string,tone:string)=><Choice action={()=>go(name)} icon={icon} title={title} hint={hint} tone={tone}/>;
  function content(){
    switch(page){
      case 'home': return <>
        <Dots/>{intro(t.where,t.welcome)}
        <div className="stack">
          <Choice id="proceed" icon={Laptop} title={t.here} hint={t.hereHint} picked={t.recommended} tone="light-dark(#3569de,#83a6ff)" action={()=>bridge?start('local'):go('device')}/>
          {nav('online',Cloud,t.online,t.onlineHint,'light-dark(#8050d5,#c4a0ff)')}
          {nav('site',Users,t.invited,t.invitedHint,'light-dark(#138266,#6fdfbd)')}
        </div>
        <div className="menu">
          <Button variant="ghost" size="sm" onClick={()=>go('help')}><CircleHelp/>{t.help}</Button>
          <Button variant="ghost" size="sm" onClick={()=>go('ai')}><Sparkles/>{t.ai}</Button>
          <Button variant="ghost" size="sm" onClick={()=>go('advanced')}><Settings2/>{t.more}</Button>
        </div>
      </>;
      case 'device': return <>
        {intro(t.device,t.deviceHint)}
        <section className="box">
          <Pick name={t.device} options={systems} value={device} change={selectDevice}/>
          <Steps items={[device==='mac'?t.installMac:t.install,t.launch,t.localAccount]}/>
          {download(device,t.download+' '+systems[device]!.split(' · ')[0])}
          {kit&&device==='linux'&&<div className="menu"><a className="muted" href={downloadRoot+files.tar} rel="noreferrer" download>{t.portable} · .tar.gz</a></div>}
          <p className="mt-4 text-xs">{t.trial} {device!=='linux'&&t.winMac}</p>
        </section>
      </>;
      case 'online': return <>
        {intro(t.ownSite,t.recipeHint)}
        <div className="stack">{nav('hosting',Globe,t.onlyMe,t.oneAccount,'#8162df')}{nav('team',Users,t.team,t.separate,'#239f83')}</div>
      </>;
      case 'team': return <>
        {intro(t.team,t.teamHint)}<section className="box"><p>{t.teamPlan}</p>
          <h3>Vercel</h3><p>{t.vercelGuide}</p>
          <p className="my-3"><LinkOut name="vercel">Vercel</LinkOut></p>
          {button(t.invited,()=>go('site'))}</section>
      </>;
      case 'site': return <>
        {intro(t.yourSite,t.paste)}
        <section className="box"><label>{t.address}<input ref={input} type="url" autoComplete="off" placeholder="https://overdot.example.org" onInput={reset} onKeyDown={e=>{if(e.key==='Enter')visit();}}/></label>
          {button(t.signIn,visit)}</section>
      </>;
      case 'hosting': case 'render': return <>
        {intro(t.siteRecipe,t.recipeHint)}
        <section className="box">
          <Pick name={t.providerChoice} options={hosting} value={hostingType} change={selectHosting}/>
          <Steps items={[t.github,hostingType==='render'?t.renderStep:t.railwayGuide,t.firstLogin]}/>
          <p className="mb-4 flex flex-wrap gap-5"><LinkOut name="github">GitHub</LinkOut><LinkOut name={hostingType}>{hosting[hostingType]}</LinkOut></p>
          {download(hostingType,t.hostingKit)}
          {hostingType==='render'&&<p className="mt-4 text-xs">{t.renderGuide}</p>}
        </section>
      </>;
      case 'advanced':return <>
        {intro(t.more,t.admin)}
        <div className="stack">
          {nav('create',FilePlus2,t.newDb,t.createDb,'#7c63db')}
          {nav('connect',Database,t.oldDb,t.connectDb,'#3988df')}
          {nav('docker',Monitor,'Docker Desktop',t.dockerTasks,'#299b87')}
          {nav('guide',BookOpen,t.guide,t.infra,'#9b7955')}
        </div>
      </>;
      case 'docker':return <>
        {intro('Docker Desktop',t.dockerTasks)}
        <section className="box"><p><LinkOut name="docker">Docker Desktop</LinkOut></p><Steps items={[t.dockerGuide,t.activationHelp,t.localAccount]}/>{download('docker',t.download+' Docker Desktop')}</section>
      </>;
      case 'create': case 'connect': return <>
        {intro(page==='create'?t.createDb:t.connectDb,page==='create'?t.createHint:t.connectHint)}
        <section className="box">
          <Pick name={t.provider} options={providers} value={provider} change={v=>{selectProvider(v);reset();}}/>
          <p className="mt-4">{t.postgresHelp} {provider!=='postgres'&&t[provider+'Help']}</p>
          {bridge?<><label>{t.dsn}<input id="dsn" type="password" autoComplete="off" spellCheck="false" disabled={busy} ref={input} maxLength={8192} onInput={reset} placeholder="postgresql://…"/></label>
            <label>{t.ca}<textarea id="ca" autoComplete="off" spellCheck="false" ref={ca} rows={2} maxLength={32000} disabled={busy} onInput={reset}/></label>
            {page==='connect'&&<label className="check"><input id="tasks" type="checkbox" ref={tasks} disabled={busy} onChange={reset}/>{t.runWorker}</label>}
            {!secure&&<p>{t.noKey}</p>}<p>{t.dbFiles}</p>
            {button(verified?(page==='create'?t.create:t.connect):t.test,database,'confirm')}
          </>:<><p className="mt-2">{t.browser}</p><p className="mt-3">{t.hostHelp}</p><code>{'OVERDOT_DATABASE_MODE='+page+'\nOVERDOT_DATABASE_URL\nOVERDOT_DATABASE_CA\nOVERDOT_AUTH_SECRET\nOVERDOT_OWNER_CODE'+(page==='connect'?'\nOVERDOT_RUN_WORKER=0':'')}</code>
            {kit&&button(t.device,()=>go('device'))}</>}
        </section>
      </>;
      case 'ai': return <>
        {intro(t.free,t.freeHint)}
        <section className="box">
          <p className="mb-4"><LinkOut name="prices">{t.prices}</LinkOut></p>
          {!bridge?<><Steps items={[t.manualHelp,t.allow]}/><h3>{t.keyInstead}</h3><p>{t.keyGuide}</p><p className="my-3"><LinkOut name="keys">OpenRouter · Keys</LinkOut></p><p>{t.browser}</p>
            {kit&&button(t.device,()=>go('device'))}</>:
          <>{!connected?<><p>{t.allow}</p>{!manual&&button(t.connectAI,()=>ask('authorize'))}
            {!busy&&<div className="menu"><button onClick={()=>setManual(!manual)}>{manual?t.connectAI:t.keyInstead}</button></div>}
            {manual&&<><p>{t.keyGuide}</p><p><LinkOut name="keys">OpenRouter · Keys</LinkOut></p><label>{t.key}<input type="password" autoComplete="off" spellCheck={false} ref={input} maxLength={256}/></label>{button(t.next,()=>ask('key'))}</>}
          </>:<><h2 className="flex items-center gap-2"><Check className="size-5"/>{t.readyAI}</h2>
            <p>{t.privacyAI}</p>
            {canSave?<label className="check"><input type="checkbox" checked={saveKey} onChange={e=>setSaveKey(e.target.checked)}/>{t.rememberAI}</label>:<p>{secure?t.toolGuide:t.noVault}</p>}
            {answer?<p className="mt-3 rounded-xl bg-muted p-4 text-foreground" aria-live="polite">{answer}</p>:button(t.ask,()=>ask('explain'))}
            {button(t.next,back)}
          </>}
          {busy&&<button className="mt-3 inline-link" onClick={()=>{request.current++;void bridge.assistant({action:'cancel'});working(false);notify('');}}>{t.cancel}</button>}</>}
        </section>
      </>;
      case 'help':return <>
        {intro(t.help,t.why)}
        <section className="box"><h2>{t.here}</h2><p>{t.localIntro} {t.localTasks}</p>
          <h3>{t.online}</h3><p>{t.onlineHint} {t.recipeHint}</p>
          <h3>{t.invited}</h3><p>{t.teamGuide}</p>
          {button(t.here,()=>bridge?start('local'):go('device'))}</section>
      </>;
      default:return <>
        {intro(t.guide,t.notice)}
        <section className="box">{[[t.local,t.localPlan],[t.jobs,t.schedule],[t.access,t.account],[t.tools,t.toolGuide],[t.backup,t.backupGuide],[t.postgres,t.dbPlan],[t.full,t.teamPlan],[t.infra,t.privacy],[t.ai,t.manualHelp]].map(([key,text])=><div key={key}><h3>{key}</h3><p>{text}</p></div>)}</section>
      </>;
    }
  }
  return <>
    <header>
      <button className="wordmark" onClick={()=>move(['home'])} aria-label="Overdot Community"><BrandMark className="size-10"/><span>overdot</span><small>Community</small></button>
      <PreferenceMenu locale={locale} language={t.language} themeLabel={dark?t.useLight:t.useDark} dark={dark} pending={busy} onLanguage={value=>{language(value);reply('');}} onTheme={()=>theme(!dark)}/>
    </header>
    <main>
      {!home&&<div className="subnav"><Button variant="ghost" size="sm" disabled={busy} className="rounded-full" onClick={back}><ArrowLeft/>{t.back}</Button>
        {page!=='ai'&&<Button variant="ghost" size="sm" className="rounded-full" disabled={busy} onClick={()=>go('ai')}><Sparkles/>{t.ai}</Button>}</div>}
      <div key={page} className="page">{content()}</div>
      {message&&<p className={'mt-4 text-center font-medium '+(message==='waiting'||verified?'':'text-destructive')} role="status">{t[message]||t.failed}</p>}
    </main>
    <footer><button onClick={()=>page==='guide'?move(['home']):go('guide')}>{page==='guide'?t.startHere:t.guide}</button></footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<Wizard/>);
