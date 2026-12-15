import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { collectRuns } from './scripts/workflows/contract.mjs';
import { repository, fail } from './catalog.mjs';

const day = 86400000;
const hash = value => createHash('sha256').update(value).digest('hex');
const types = ['skills','knowledge','workflows'];
const web = new Map([['/',['index.html','text/html']],['/hub.js',['hub.js','text/javascript']],['/hub.css',['hub.css','text/css']]]);
async function payload(req) {
  if (req.headers['content-type']?.split(';')[0]!=='application/json') fail(415,'JSON required');
  const chunks=[];
  let n=0;
  for await(const c of req) {
    if ((n+=c.length)>4194304) fail(413,'Request too large');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {fail(400,'Invalid JSON');}
}
function stats(snapshot,records) {
  const today=Math.floor(Date.now()/day);
  const dates=Array.from({length:30},(_,i)=>new Date((today-29+i)*day).toISOString().slice(5,10).replace('-','/'));
  const workflows=snapshot.entries.filter(e=>e.type==='workflows').map(({asset:w,path})=>{
    const info={name:w.name,version:w.version,desc:w.description,file:path.slice(10),key:w.id};
    for(const engine of ['5.2','5.8']) {
      const days=dates.map(()=>({total:0,failed:0,pending:0}));
      const runs=records.filter(r=>r.workflowId===w.id && r.workflowVersion===w.version &&
        r.engine.startsWith(engine+'.') && r.mode==='live').sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
      for (const run of runs) {
        const bucket=days[29+Math.floor(Date.parse(run.startedAt)/day)-today];
        if (!bucket) continue;
        bucket.total++;
        if(run.status==='failed') bucket.failed++;
        else if(run.status!=='succeeded') bucket.pending++;
      }
      const last=runs.find(r=>['succeeded','failed'].includes(r.status));
      const [status,reason]=!w.engines.includes(engine) ? ['不兼容','未声明支持此引擎。'] :
        !last ? ['未验证','暂无可判定的正式运行结果。'] :
        last.status==='succeeded' ? ['已验证','最近一次可判定的正式运行已通过验收。'] :
        ['待复验','最近一次可判定的正式运行未通过。'];
      info[engine]={days,status,reason,last:runs[0]?.startedAt.slice(5,10).replace('-','/') ?? '—'};
    }
    return info;
  });
  return {dates,workflows,revision:snapshot.commit,generatedAt:new Date().toISOString()};
}
export function serve(options) {
  const {host,workspace,source}=options;
  const runToken=process.env.SMITHUE_RUN_TOKEN;
  const publishToken=process.env.SMITHUE_PUBLISH_TOKEN;
  if ((runToken || publishToken) && host!=='127.0.0.1' && host!=='::1') {
    throw Error('Use a loopback address and an HTTPS reverse proxy for writes');
  }
  if (runToken && runToken===publishToken) throw Error('Use separate run and publish tokens');
  const root=resolve(options.root), data=resolve(options.data);
  const delta=relative(root,data);
  if (!isAbsolute(delta) && !/^\.\.([/\\]|$)/.test(delta)) throw Error('Keep database outside the catalog');
  for (const id of [workspace,source]) if(!/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(id)) throw Error('Invalid workspace or source');
  mkdirSync(data,{recursive:true,mode:0o700});
  const repo=repository(root,data);
  let snapshot=repo.load(), stale=false;
  const db=new DatabaseSync(join(data,hash(JSON.stringify([workspace,source,root]))+'.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS meta(id TEXT PRIMARY KEY); CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, body TEXT NOT NULL)');
  if(!db.prepare('SELECT id FROM meta').get()) db.prepare('INSERT INTO meta VALUES (?)').run(randomUUID());
  const serverId=db.prepare('SELECT id FROM meta').get().id;
  const features=['catalog.read','stats.read'];
  if(runToken?.length>=32) features.push('runs.ingest');
  if(publishToken?.length>=32) features.push('catalog.publish');
  const capabilities={apiVersion:1,serverId,workspaceId:workspace,source,features};
  const readRun=db.prepare('SELECT body FROM runs WHERE id=?');
  const save=db.prepare('INSERT INTO runs VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body');
  const server=createServer(async(req,res)=>{
    const send=(status,body,mime='application/json')=>{
      res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'"});
      res.end(mime==='application/json'?JSON.stringify(body):body);
    };
    try {
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname;
      const method=req.method;
      const get=method==='GET';
      if (get && web.has(path)) {
        const [file,mime]=web.get(path);
        return send(200,readFileSync(new URL('web/'+file,import.meta.url)),mime+'; charset=utf-8');
      }
      if (get && path==='/v1/capabilities') return send(200,capabilities);
      if (get && path==='/v1/stats') {
        const runs=db.prepare('SELECT body FROM runs').all().map(r=>JSON.parse(r.body));
        return send(200,{...stats(snapshot,runs),stale,source,workspace});
      }
      if (!get) {
        const token=path==='/v1/runs'?runToken:publishToken;
        if (!token || token.length<32 || req.headers.authorization!=='Bearer '+token || req.headers.origin) fail(403,'CLI authorization required');
      }
      if (path==='/v1/runs' && method==='POST') {
        const record=await payload(req);
        if (record?.workspaceId!==workspace) fail(403,'Wrong workspace');
        try {collectRuns([record]);} catch {fail(422,'Invalid run');}
        const existing=readRun.get(record.runId);
        if (existing) {
          const old=JSON.parse(existing.body);
          try {collectRuns([old,record]);} catch {fail(409,'Run conflict');}
          if(old.status!=='running') return send(200,{accepted:true,duplicate:true});
        }
        save.run(record.runId,JSON.stringify(record));
        return send(200,{accepted:true});
      }
      const [,api,domain,type,key,...parts]=path.split('/').map(decodeURIComponent);
      if(api!=='v1' || domain!=='assets' || !types.includes(type)) fail(404,'Not found');
      if(!get) {
        if(parts.length || !(method==='POST'?!key:['PUT','DELETE'].includes(method)&&key)) fail(405,'Unsupported operation');
        const result=await repo.propose(snapshot,type,key,method,method==='DELETE'?null:await payload(req),req.headers['if-match']);
        return send(202,result);
      }
      const rev=url.searchParams.get('revision');
      if (rev && rev!==snapshot.commit) fail(409,'Snapshot changed; refresh the catalog');
      res.setHeader('ETag','"'+snapshot.commit+'"');
      res.setHeader('X-Revision',snapshot.commit);
      if(!key) {
        const q=(url.searchParams.get('q')??'').toLowerCase();
        const items=snapshot.entries.filter(i=>i.type===type && [i.name,i.key,i.description].some(s=>s.toLowerCase().includes(q)))
          .map(({key,name,description,version})=>({key,name,description,version}));
        return send(200,{source,revision:snapshot.commit,stale,items});
      }
      const item=snapshot.entries.find(i=>i.type===type&&i.key===key);
      if(!item) fail(404,'Unknown asset');
      if (req.headers['if-none-match']==='"'+snapshot.commit+'"') return send(304,null);
      if(parts.length) {
        if(type!=='skills'||parts.shift()!=='files') fail(404,'Unknown resource');
        const prefix='skills/'+key+'/';
        if(!parts.length) return send(200,[...snapshot.files].filter(([name])=>name.startsWith(prefix)).map(([name,oid])=>{
          const bytes=repo.blob(oid);
          return {path:name.slice(prefix.length),size:bytes.length,sha256:hash(bytes)};
        }));
        const oid=snapshot.files.get(prefix+parts.join('/'));
        if(!oid) fail(404,'Unknown resource');
        return send(200,repo.blob(oid),'application/octet-stream');
      }
      return send(200,item.content,type==='skills'?'text/markdown; charset=utf-8':'application/json; charset=utf-8');
    } catch (err) {
      send(err.status??500,{error:err.status?err.message:'Hub request failed'});
    }
  });
  let timer;
  if(options.sync) {
    const sync=async()=>{try { const next=await repo.refresh(); if(next){snapshot=next;stale=false;} }
      catch {stale=true;console.error('Git sync failed; keeping last valid snapshot');}};
    timer=setInterval(sync,60000);
    void sync();
  }
  server.once('close',()=>{clearInterval(timer); db.close();});
  server.listen(Number(options.port),host,()=>console.log(JSON.stringify({host,port:server.address().port,...capabilities})));
  return server;
}
