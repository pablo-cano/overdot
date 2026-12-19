const { createServer } = require('node:http');
const { randomBytes, createHash } = require('node:crypto');

const languages={ en:'English', es:'Spanish', de:'German', fr:'French', it:'Italian', ko:'Korean' };
const topics={
  home:'Choose between working offline on this computer, personal hosting, and an existing team website.',
  device:'Choose the installer matching your computer. An unsigned preview should only be used with test data.',
  online:'Choose between one personal account on several devices and separate accounts on a team website.',
  team:'Use an invitation and the trusted HTTPS address supplied by your administrator.',
  hosting:'A hosting provider runs your private website. Check charges, sleep and data retention before you start.',
  docker:'Docker Desktop runs the packaged app and its database locally. Keep the installation folder and its data volume.',
  create:'An administrator can initialize an empty dedicated PostgreSQL database. The default local option does this for you.',
  connect:'Only a trusted administrator should connect directly to an existing personal database. Employees should use the team website.',
  site:'Sign in with the HTTPS website address your team gave you. Check the address with your administrator.',
};
const valid = key => typeof key === 'string' && /^sk-or-v1-[a-f0-9]{64}$/u.test(key);

async function call(path, options, transport) {
  const response=await transport('https://openrouter.ai/api/v1/'+path,{...options,signal:AbortSignal.timeout(20000),redirect:'error'});
  if(!response.ok) throw Error('Unavailable');
  const chunks=[];
  let size=0;
  for await (const part of response.body) {
    if((size+=part.length)>65536) throw Error('Response too large');
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function authorize(locale, open, transport) {
  const verifier=randomBytes(48).toString('base64url');
  const challenge=createHash('sha256').update(verifier).digest('base64url');
  const path='/callback/'+randomBytes(24).toString('hex');
  const server=createServer();
  let timer;
  try {
    const code=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('Expired')),150000);
      server.on('error',reject);
      server.listen(0,'127.0.0.1',()=>{
        const host='localhost:'+server.address().port;
        const redirect='http://'+host+path;
        server.on('request',(req,res)=>{
          if (!req.url.startsWith(path+'?')) { res.writeHead(404).end(); return; }
          const url=new URL('http://'+host+req.url);
          const value=url.searchParams.get('code');
          if(req.method!=='GET'||req.headers.host!==host||url.pathname!==path||!value||value.length>2048){
            res.writeHead(404).end();
            return;
          }
          res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Connection':'close'});
          res.end('Overdot Community · '+locale);
          resolve(value);
        });
        const params=new URLSearchParams({callback_url:redirect,code_challenge:challenge,code_challenge_method:'S256',key_label:'Overdot Community'});
        open('https://openrouter.ai/auth?'+params);
      });
    });
    const data=await call('auth/keys',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code,code_verifier:verifier,code_challenge_method:'S256'})},transport);
    if(!valid(data.key))throw Error('Missing credential');
    return {key:data.key};
  }finally{clearTimeout(timer);server.close();server.closeAllConnections();}
}

async function handle({action,locale,key,topic,back},open,transport=fetch) {
  if(!Object.hasOwn(languages,locale))throw Error('Unsupported language');
  if(action==='authorize') return authorize(back,open,transport);
  if(!valid(key))throw Error('Missing credential');
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
  if(action==='key') {
    const result=await call('key',{headers},transport);
    if(!result.data||typeof result.data!=='object')throw Error('Invalid credential');
    return {key};
  }
  if(action!=='explain'||!Object.hasOwn(topics,topic))throw Error('Invalid request');
  const prompt='Explain this Overdot setup step to a beginner in '+languages[locale]+'. Use at most 60 words. Only explain the facts given. Do not include links, commands, prices or requests for secrets. '+topics[topic];
  const result=await call('chat/completions',{method:'POST',headers,body:JSON.stringify({
    model:'openrouter/free',messages:[{role:'user',content:prompt}],max_tokens:300,
  })},transport);
  const reply=result.choices?.[0]?.message?.content;
  if(typeof reply!=='string'||!reply.trim())throw Error('Missing reply');
  return {reply:reply.trim().slice(0,1000)};
}
module.exports={handle};
if(require.main===module){
  process.once('disconnect',()=>process.exit());
  process.once('message',async data=>{
    try{process.send(await handle(data,href=>process.send({href})));}
    catch{if(process.connected)process.send({failed:true});}
  });
}
