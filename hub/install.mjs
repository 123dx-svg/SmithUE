import { existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync,rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { digest } from './run.mjs';
import { safePath } from './catalog.mjs';

function tree(dir) {
  const out={};
  function visit(path) {
    const s=lstatSync(path);
    if (s.isSymbolicLink()) throw Error('Links cannot be managed as assets');
    if (s.isDirectory()) {
      for (const name of readdirSync(path)) visit(join(path,name));
    } else if (s.isFile()) {
      const key=safePath(path.slice(dir.length+1).replaceAll('\\','/'));
      Object.defineProperty(out,key,{value:readFileSync(path).toString('base64'),enumerable:true});
    } else throw Error('Unexpected file type');
  }
  visit(dir);
  return out;
}
export const skillFiles=tree;
function contentHash(path) {
  const stat=lstatSync(path);
  if(stat.isSymbolicLink()) throw Error('Refusing link');
  return stat.isDirectory()?digest(JSON.stringify(Object.entries(tree(path)).sort())):digest(readFileSync(path));
}
export async function install(action,ctx,type,key,global) {
  const {scopeDir,project,request,read}=ctx;
  const root=global?homedir():project;
  if(safePath(key).includes('/')) throw Error('Invalid asset key');
  const folder=join(root,'.agents',type);
  const dest=join(folder,type==='skills'?key:key+(type==='knowledge'?'.knowledge.json':'.workflow.json'));
  const state=join(scopeDir,'managed',digest(dest)+'.json');
  for(const p of [join(root,'.agents'),folder,dest]) {
    if(lstatSync(p,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('Refusing linked target');
  }
  if(action==='install') {
    if(existsSync(dest)||existsSync(state)) throw Error('Already exists');
  } else {
    const old=JSON.parse(readFileSync(state,'utf8'));
    if(old.path!==dest||old.hash!==contentHash(dest)) throw Error('Local changes detected');
  }
  if (!global) {
    for(let p=root;;p=dirname(p)) {
      if(existsSync(join(p,'.git'))) {
        try {execFileSync('git',['check-ignore','-q','--',dest],{cwd:root,stdio:'ignore'});}
        catch {throw Error('Exclude the installation path from Git first');}
        break;
      }
      if(dirname(p)===p) break;
    }
  }
  if(action==='remove') {
    rmSync(dest,{recursive:true});
    rmSync(state);
    return {removed:dest};
  }
  const {content,revision}=await read(type,key);
  mkdirSync(folder,{recursive:true});
  mkdirSync(dirname(state),{recursive:true});
  const temp=join(folder,'.stage-'+randomUUID());
  const backup=temp+'-old';
  try {
    if(type==='skills') {
      mkdirSync(temp);
      const url='v1/assets/skills/'+encodeURIComponent(key)+'/files';
      const query='?revision='+encodeURIComponent(revision);
      const manifest=await (await request(url+query)).json();
      for(const file of manifest) {
        const path=safePath(file.path);
        const bytes=Buffer.from(await (await request(url+'/'+path.split('/').map(encodeURIComponent).join('/')+query)).arrayBuffer());
        if(digest(bytes)!==file.sha256||bytes.length!==file.size) throw Error('Resource changed');
        const target=join(temp,path);
        mkdirSync(dirname(target),{recursive:true});
        writeFileSync(target,bytes,{flag:'wx'});
      }
      if(readFileSync(join(temp,'SKILL.md'),'utf8')!==content) throw Error('Skill changed');
    } else writeFileSync(temp,content,{flag:'wx'});
    const hash=contentHash(temp);
    if(action==='update') renameSync(dest,backup);
    try {
      renameSync(temp,dest);
      writeFileSync(state,JSON.stringify({path:dest,revision,hash}));
    } catch(err) {
      if(existsSync(dest) && !existsSync(temp)) renameSync(dest,temp);
      if(existsSync(backup)) renameSync(backup,dest);
      throw err;
    }
    rmSync(backup,{recursive:true,force:true});
    return {path:dest,revision};
  } finally {rmSync(temp,{recursive:true,force:true});}
}
