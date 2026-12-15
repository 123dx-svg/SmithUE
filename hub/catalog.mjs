// Read immutable blobs instead of importing executable modules from the team repository.
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { rmSync } from 'node:fs';
import { checkAsset, checkCatalog } from './scripts/workflows/contract.mjs';

export function fail(status,message) { throw Object.assign(Error(message),{status}); }
export function safePath(path) {
  if (!path || path.length > 512 || /[\\:*?"<>|\x00-\x1f]/.test(path) ||
    path.split('/').some(p=>!p || p.startsWith('.') || /[. ]$/.test(p) ||
      /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))) fail(422,'Invalid relative path');
  return path;
}
export function parseAsset(path,content) {
  try {
    const asset=path.endsWith('/SKILL.md') ? content : JSON.parse(content);
    return {path,asset,...checkAsset(path,asset)};
  } catch {fail(422,'Invalid asset: '+path);}
}

export function repository(root,data) {
  const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'};
  delete env.SMITHUE_PUBLISH_TOKEN;
  delete env.SMITHUE_RUN_TOKEN;
  const opts={cwd:root,env,encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:8388608};
  const git=(...args)=>execFileSync('git',args,opts).trimEnd();
  const blob=oid=>execFileSync('git',['cat-file','blob',oid],{...opts,encoding:'buffer'});
  function load(ref='HEAD') {
    const commit=git('rev-parse','--verify',ref+'^{commit}');
    const files=new Map();
    for (const row of git('ls-tree','-rz',commit,'--','skills','knowledge','workflows').split('\0')) {
      if (!row) continue;
      const [meta,path]=row.split('\t');
      const [mode,type,oid]=meta.split(' ');
      if (!['100644','100755'].includes(mode) || type!=='blob') continue;
      if (!/^skills\/[^/]+\//.test(path) && !/^knowledge\/.+\.knowledge\.json$/.test(path)
          && !/^workflows\/.+\.workflow\.json$/.test(path)) continue;
      files.set(safePath(path),oid);
    }
    const entries=[];
    for (const [path,oid] of files) {
      if (path.startsWith('skills/') && !/^skills\/[^/]+\/SKILL\.md$/.test(path)) continue;
      const content=blob(oid).toString('utf8');
      const item=parseAsset(path,content);
      entries.push({...item,content,revision:commit});
    }
    checkCatalog(entries);
    return {commit,entries,files};
  }
  let busy=false;
  async function refresh() {
    if (busy) return;
    busy=true;
    try {
      await promisify(execFile)('git',['fetch','--no-tags','origin','main'],opts);
      return load('FETCH_HEAD');
    } finally {busy=false;}
  }

  // Submit to a new review branch. Never write to the checkout or merge into main.
  async function propose(snapshot,type,key,method,body,expected) {
    if (busy) fail(409,'Repository busy');
    const current=snapshot.entries.find(i=>i.type===type && i.key===key);
    if (method!=='POST') {
      if (!current) fail(404,'Asset not found');
      if (!expected) fail(428,'If-Match required');
      if (expected!=='"'+snapshot.commit+'"') fail(412,'Refresh before editing');
    }
    const changes=new Map();
    if (current) {
      for (const path of snapshot.files.keys()) {
        if (path===current.path || (type==='skills' && path.startsWith('skills/'+key+'/'))) changes.set(path,null);
      }
    }
    if (method!=='DELETE') {
      let item;
      if (type==='skills') {
        if (!body.files || typeof body.name!=='string' || !Object.hasOwn(body.files,'SKILL.md')) fail(422,'Skill files required');
        if (safePath(body.name).includes('/')) fail(422,'Invalid skill name');
        const prefix='skills/'+body.name+'/';
        for (const [file,base64] of Object.entries(body.files)) {
          const bytes=Buffer.from(base64,'base64');
          if (bytes.toString('base64')!==base64) fail(422,'Invalid base64');
          changes.set(prefix+safePath(file),bytes);
        }
        const path=prefix+'SKILL.md';
        item=parseAsset(path,changes.get(path).toString('utf8'));
      } else {
        const path=current?.path ?? type+'/'+body.id+(type==='knowledge'?'.knowledge.json':'.workflow.json');
        safePath(path);
        const content=JSON.stringify(body,null,2)+'\n';
        item=parseAsset(path,content);
        if (body.kind!==(type==='knowledge'?'Knowledge':'Workflow')) fail(422,'Use current kind');
        if (current && body.version.localeCompare(current.version,'en',{numeric:true})<=0) fail(409,'Increase version');
        changes.set(path,content);
      }
      if (item.type!==type || (key && item.key!==key)) fail(409,'Identity mismatch');
      if (!current && (snapshot.entries.some(i=>i.key===item.key) ||
          [...changes.keys()].some(path=>snapshot.files.has(path)))) fail(409,'Asset exists');
    }
    busy=true;
    const id=randomUUID(), branch='hub/'+id;
    const index=join(data,id+'.index');
    const local=(args,input)=>execFileSync('git',args,{...opts,input,env:{...env,GIT_INDEX_FILE:index}}).trim();
    try {
      local(['read-tree',snapshot.commit]);
      for (const [path,content] of changes) {
        if (content===null) local(['update-index','--force-remove','--',path]);
        else {
          const oid=local(['hash-object','-w','--stdin'],content);
          local(['update-index','--add','--cacheinfo','100644',oid,path]);
        }
      }
      const commit=local(['commit-tree',local(['write-tree']),'-p',snapshot.commit,'-m','Review '+type+' '+method]);
      load(commit);
      await promisify(execFile)('git',['push','-o','merge_request.create','-o','merge_request.target=main','origin',commit+':refs/heads/'+branch],opts);
      return {id,branch,commit,status:'submitted'};
    } finally {busy=false;rmSync(index,{force:true});}
  }
  return {load,refresh,propose,blob};
}
