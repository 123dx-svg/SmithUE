import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename, dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveHub } from './scripts/workflows/hub.mjs';
import { parseAsset, safePath } from './catalog.mjs';
import { install, skillFiles } from './install.mjs';
import { runWorkflow, digest, projectRoot } from './run.mjs';

const home=join(process.platform==='win32'?process.env.APPDATA:join(homedir(),'.config'),'SmithUE');
const file=join(home,'hubs.json');
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const config=()=>existsSync(file)?json(file):{version:1,profiles:{},bindings:{}};
const save=(path,value)=>{
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const temp=path+'.'+randomUUID();
  writeFileSync(temp,JSON.stringify(value,null,2),{mode:0o600,flag:'wx'});
  renameSync(temp,path);
};
const partition=h=>join(home,'cache',digest(h.scope));
async function http(url,method='GET',body,headers={}) {
  const response=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(18000),
    headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  if (!response.ok) throw Error('Hub HTTP '+response.status);
  return response;
}

async function connect(url,options,globals) {
  const c=config(), alias=options.name, project=projectRoot(globals.project);
  const probe={baseUrl:url,allowHttp:!!options.allowHttp,reportRuns:!!options.reportRuns,
    source:'pending',workspaceId:'pending',serverId:'pending'};
  const temp=resolveHub({version:1,profiles:{[alias]:probe}},alias);
  const info=await (await http(temp.discovery)).json();
  const profile={...probe,serverId:info.serverId,workspaceId:info.workspaceId,source:info.source};
  const hub=resolveHub({version:1,profiles:{[alias]:profile}},alias);
  const caps=hub.negotiate(info);
  if(Object.hasOwn(c.profiles,alias) && JSON.stringify(c.profiles[alias])!==JSON.stringify(profile)) {
    throw Error('This alias is already configured. Use a different --name.');
  }
  if (profile.reportRuns && (!caps.report||!options.runTokenFile)) throw Error('Reporting needs runs.ingest and --run-token-file');
  if (options.publishTokenFile&&!caps.publish) throw Error('Publishing unavailable');
  c.profiles[alias]=profile;
  (c.bindings??={})[project]=alias;
  const refs={};
  for (const [k,p] of [['run',options.runTokenFile],['publish',options.publishTokenFile]]) {
    if (!p) continue;
    if (readFileSync(p,'utf8').trim().length<32) throw Error('Expected a private token file');
    refs[k]=resolve(p);
  }
  save(join(partition(hub),'credentials.json'),refs);
  save(file,c);
  return {profile:alias,project,source:hub.source,features:caps};
}

async function context(globals) {
  const project=projectRoot(globals.project), c=config(), alias=c.bindings?.[project];
  const hub=resolveHub(c,alias);
  if(!hub) throw Error('No team binding for this project. Use hub connect.');
  const scopeDir=partition(hub);
  const capabilities=hub.negotiate(await (await http(hub.discovery)).json());
  async function request(route,method='GET',body,revision) {
    const headers={};
    if(!route.startsWith('v1/')) throw Error('Invalid Hub route');
    if(method!=='GET') {
      const kind=route==='v1/runs'?'run':'publish';
      if(!(kind==='run'?capabilities.report:capabilities.publish)) throw Error('Write capability disabled');
      const path=json(join(scopeDir,'credentials.json'))[kind];
      if(!path) throw Error('No credential for '+kind);
      headers.Authorization='Bearer '+readFileSync(path,'utf8').trim();
      if(revision) headers['If-Match']='"'+revision+'"';
    } else if(!capabilities.read) throw Error('Catalog reads disabled');
    return http(new URL(route,hub.discovery.slice(0,-'v1/capabilities'.length)),method,body,headers);
  }
  async function read(type,key,rev) {
    if(safePath(key).includes('/')) throw Error('Invalid key');
    const response=await request('v1/assets/'+type+'/'+encodeURIComponent(key)+(rev?'?revision='+encodeURIComponent(rev):''));
    const content=await response.text();
    const path=type==='skills'?key+'/SKILL.md':key+(type==='knowledge'?'.knowledge.json':'.workflow.json');
    const item=parseAsset(path,content);
    const revision=response.headers.get('x-revision');
    if(item.key!==key||item.type!==type||!revision||rev&&rev!==revision) throw Error('Unexpected asset identity');
    return {content,asset:item.asset,revision};
  }
  const queue=join(scopeDir,'queue');
  async function flush() {
    if(!capabilities.report || !existsSync(queue)) return {pending:0};
    for(const name of readdirSync(queue).filter(n=>n.endsWith('.json'))) {
      const path=join(queue,name);
      try {
        await request('v1/runs','POST',json(path));
        rmSync(path);
      } catch { break; }
    }
    return {pending:readdirSync(queue).length};
  }
  async function record(run) {
    if(!capabilities.report) return;
    save(join(queue,run.runId+'.json'),run);
    const result=await flush();
    if(result.pending) console.error('Hub receipts pending: '+result.pending);
  }
  return {alias,hub,project,scopeDir,request,read,flush,record,capabilities};
}

export function registerHub(program,{printResult,printError}) {
  const globals=()=>program.opts();
  const action=fn=>async(...args)=>{
    try {
      const result=await fn(...args);
      if(result!==undefined) printResult(result);
    } catch(error) {printError(error);}
  };
  const hub=program.command('hub').description('Self-hosted team dashboard');
  hub.command('serve').requiredOption('--root <path>','Git knowledge checkout')
    .requiredOption('--data <path>','private data directory outside Git')
    .option('--port <port>','port','19862').option('--host <host>','bind address','127.0.0.1')
    .option('--workspace <id>','workspace','team').option('--source <id>','catalog','knowledge')
    .option('--sync','refresh from origin/main once per minute')
    .action(action(async(opts,command)=>{
      const {serve}=await import('./server.mjs');
      serve({...opts,port:globals().port??opts.port});
    }));
  hub.command('connect <url>').option('--name <alias>','local profile','team')
    .option('--allow-http').option('--report-runs').option('--run-token-file <path>')
    .option('--publish-token-file <path>').action(action((url,o)=>connect(url,o,globals())));
  hub.command('disable').action(action(()=>{
    const c=config();
    if(c.bindings) delete c.bindings[projectRoot(globals().project)];
    save(file,c);
    return {enabled:false};
  }));
  hub.command('status').action(action(async()=>{
    const {alias,hub,capabilities}=await context(globals());
    return {profile:alias,serverId:hub.serverId,workspaceId:hub.workspaceId,source:hub.source,capabilities};
  }));
  hub.command('flush').action(action(async()=> (await context(globals())).flush()));
  for (const type of ['skills','knowledge','workflows']) {
    const group=program.command(type).description('Shared team '+type);
    const route='v1/assets/'+type;
    group.command('list').option('--query <query>').action(action(async o=>
      (await (await context(globals())).request(route+'?q='+encodeURIComponent(o.query||''))).json()));
    group.command('read <key>').option('--revision <rev>').option('--file <path>').action(action(async(key,o)=>{
      const ctx=await context(globals());
      const {asset,revision}=await ctx.read(type,key,o.revision);
      if(type!=='skills') return asset;
      if(!o.file) { process.stdout.write(asset); return; }
      const res=await ctx.request(route+'/'+encodeURIComponent(key)+'/files/'+safePath(o.file).split('/').map(encodeURIComponent).join('/')+'?revision='+encodeURIComponent(revision));
      process.stdout.write(Buffer.from(await res.arrayBuffer()));
    }));
    for(const verb of ['install','update','remove']) group.command(verb+' <key>').option('--global')
      .action(action(async(key,o)=>install(verb,await context(globals()),type,key,o.global)));
    group.command('publish <path>').option('--if-match <rev>').option('--confirm').action(action(async(path,o)=>{
      let body,key;
      if(type==='skills'){
        const name=basename(resolve(path)), files=skillFiles(resolve(path));
        parseAsset(name+'/SKILL.md',readFileSync(join(path,'SKILL.md'),'utf8'));
        body={name,files};key=name;
      } else {
        const entry=parseAsset(path,readFileSync(path,'utf8'));
        if(entry.type!==type) throw Error('Wrong asset type');
        body=entry.asset;key=entry.key;
      }
      if(!o.confirm) return {preview:true,type,key,files:body.files?Object.keys(body.files):[basename(path)]};
      return (await (await context(globals())).request(route+(o.ifMatch?'/'+encodeURIComponent(key):''),o.ifMatch?'PUT':'POST',body,o.ifMatch)).json();
    }));
    group.command('unpublish <key>').requiredOption('--if-match <rev>').option('--confirm')
      .action(action(async(key,o)=>{
        if(!o.confirm) return {preview:true,unpublish:key};
        return (await (await context(globals())).request(route+'/'+encodeURIComponent(safePath(key)),'DELETE',null,o.ifMatch)).json();
      }));
    if(type==='workflows') group.command('run <key>').option('--inputs <json-file>').option('--confirm')
      .option('--revision <rev>').action(action(async(key,options)=>{
        const ctx=await context(globals());
        const {asset,revision}=await ctx.read(type,key,options.revision);
        return runWorkflow({workflow:asset,inputs:options.inputs?json(options.inputs):{},globals:globals(),options,revision,...ctx});
      }));
  }
}
