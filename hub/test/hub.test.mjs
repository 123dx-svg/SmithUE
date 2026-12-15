import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { randomBytes,randomUUID } from 'node:crypto';
import { cpSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../../cli/dist/hub/server.mjs';
import { install } from '../../cli/dist/hub/install.mjs';

test('isolated Git review, shared catalog, install, write controls and SQLite replay',async t=>{
  const base=mkdtempSync(join(tmpdir(),'smithue-integration-'));
  const root=join(base,'fixtures'), data=join(base,'private'), remote=join(base,'remote.git');
  const secret=randomBytes(32).toString('hex');
  process.env.SMITHUE_RUN_TOKEN=secret;
  process.env.SMITHUE_PUBLISH_TOKEN=randomBytes(32).toString('hex');
  const git=(...args)=>execFileSync('git',args,{cwd:base,encoding:'utf8',windowsHide:true}).trim();
  let server;
  t.after(async()=>{
    if(server?.listening) {server.close();await once(server,'close');}
    rmSync(base,{recursive:true,force:true,maxRetries:3});
  });
  git('init','-q','--bare',remote);
  git('-C',remote,'config','receive.advertisePushOptions','true');
  git('init','-q','-b','main',root);
  git('-C',root,'config','user.name','Test');
  git('-C',root,'config','user.email','test@example.invalid');
  git('-C',root,'config','core.autocrlf','false');
  git('-C',root,'config','commit.gpgsign','false');
  git('-C',root,'remote','add','origin',remote);
  for(const dir of ['knowledge','workflows','skills']) cpSync(new URL('../../examples/'+dir,import.meta.url),join(root,dir),{recursive:true});
  git('-C',root,'add','.');
  git('-C',root,'commit','-qm','fixtures');
  const options={host:'127.0.0.1',port:0,root,data,workspace:'test',source:'fixture'};
  assert.throws(()=>serve({...options,host:'0.0.0.0'}),/reverse proxy/);
  assert.throws(()=>serve({...options,data:join(root,'db')}),/outside/);
  const start=async()=>{server=serve(options);await once(server,'listening');};
  await start();
  const request=(path,opts={})=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,opts);
  const write=(url,method,body,token,rev)=>request(url,{method,headers:{
    'content-type':'application/json',authorization:'Bearer '+token,...(rev?{'if-match':'"'+rev+'"'}:{})
  },body:JSON.stringify(body)});
  const stats=async()=> (await request('v1/stats')).json();
  assert.equal((await request('')).status,200);
  assert.equal((await request('.git/config')).status,404);
  const list=await (await request('v1/assets/workflows')).json();
  assert.equal(list.items.length,2);
  const key=list.items[0].key;
  const route='v1/assets/workflows/'+key;
  const asset=await (await request(route)).json();
  const run={kind:'WorkflowRun',schemaVersion:'1.0.0',workspaceId:'test',workflowId:key,workflowVersion:asset.version,
    runId:randomUUID(),parentRunId:null,actorId:'demo',projectId:'demo',origin:'cli',engine:'5.8.0',
    mode:'live',startedAt:new Date().toISOString(),status:'running'};
  const submit=body=>write('v1/runs','POST',body,secret);
  assert.equal((await write('v1/runs','POST',run,'bad')).status,403);
  assert.equal((await submit({...run,workspaceId:'other'})).status,403);
  assert.equal((await submit({...run,params:{}})).status,422);
  assert.equal((await submit(run)).status,200);
  const done={...run,status:'succeeded',endedAt:new Date().toISOString()};
  assert.equal((await submit(done)).status,200);
  assert.equal((await submit({...done,status:'failed'})).status,409);
  server.close(); await once(server,'close');
  await start();
  assert.equal((await (await submit(run)).json()).duplicate,true);
  const result=(await stats()).workflows.find(w=>w.key===key)['5.8'];
  assert.equal(result.days.at(-1).total,1);
  assert.equal(result.status,'已验证');

  const ctx={project:join(base,'project'),scopeDir:data,request,
    read:async(type,k)=>({content:await (await request('v1/assets/'+type+'/'+k)).text(),revision:list.revision})};
  const manage=verb=>install(verb,ctx,'skills','prop-review',false);
  const entry=join((await manage('install')).path,'SKILL.md');
  const original=readFileSync(entry);
  await manage('update');
  writeFileSync(entry,'local change');
  await assert.rejects(manage('remove'),/Local changes/);
  writeFileSync(entry,original);
  await manage('remove');
  assert.equal((await request('v1/assets/skills/prop-review')).status,200);
  const pub=process.env.SMITHUE_PUBLISH_TOKEN;
  assert.equal((await write(route,'DELETE',undefined,secret,list.revision)).status,403);
  assert.equal((await write(route,'DELETE',undefined,pub,'stale')).status,412);
  const proposal=async(url,method,body)=>{
    const r=await write(url,method,body,pub,list.revision);
    const obj=await r.json();
    assert.equal(r.status,202,JSON.stringify(obj));
    return git('-C',remote,'ls-tree','--name-only','-r',obj.commit);
  };
  const added={...asset,id:randomUUID()};
  assert.match(await proposal('v1/assets/workflows','POST',added),new RegExp(added.id));
  await proposal(route,'PUT',{...asset,version:'2.0.0'});
  assert.ok(!(await proposal(route,'DELETE')).includes('editor-check.workflow.json'));
  assert.equal((await request(route)).status,200);
  assert.equal(git('-C',root,'status','--porcelain'),'');
});
