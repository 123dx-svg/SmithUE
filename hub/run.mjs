import { randomUUID, createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { resolve, dirname } from 'node:path';
import { discoverPort } from '../portfile.js';
import { SmithUEClient } from '../client.js';
import { checkWorkflow } from './scripts/workflows/contract.mjs';

const allowed = new Set(['get_project_info','get_protocol_info','scan_assets','bp_describe_components']);
const noResult = () => { throw Error('Missing workflow result'); };
const now = () => new Date().toISOString();
export const digest = x=>createHash('sha256').update(x).digest('hex');
export function projectRoot(value) {
  const full=resolve(value||process.cwd()).replaceAll('\\','/');
  const path=full.toLowerCase().endsWith('.uproject')?dirname(full).replaceAll('\\','/'):full;
  return process.platform==='win32'?path.toLowerCase():path;
}

export async function runWorkflow({workflow:w,inputs,options,globals,hub,revision,record}) {
  checkWorkflow(w);
  if(!globals.pid && !globals.project) throw Error('Select the editor with --pid or --project');
  if(!inputs || typeof inputs!=='object' || Array.isArray(inputs) ||
     Object.keys(inputs).some(k=>!Object.hasOwn(w.inputs,k))) throw Error('Unexpected inputs');
  for(const [k,type] of Object.entries(w.inputs)) {
    const v=inputs[k];
    if(v===null || !Object.hasOwn(inputs,k) || (Array.isArray(v)?'array':typeof v)!==type) throw Error('Invalid input '+k);
  }
  const target=await discoverPort(globals);
  if(!target.pid || !target.instance_id || !target.project) throw Error('Expected verified editor identity');
  const client=new SmithUEClient({host:'127.0.0.1',port:target.port,expectedPid:target.pid,expectedInstanceId:target.instance_id});
  const info=(await client.execute('get_project_info')).data;
  const project=projectRoot(info.project_dir);
  if (project!==projectRoot(globals.project)) throw Error('Bound project does not match the selected editor');
  const engine=info.engine_version.match(/^\d+\.\d+\.\d+/)?.[0];
  if(!engine || !w.engines.includes(engine.split('.').slice(0,2).join('.'))) throw Error('Unsupported engine');
  const tools=await client.listTools();
  for(const s of w.steps) {
    const tool=tools.find(t=>t.name===s.tool);
    if(!allowed.has(s.tool)||!tool) throw Error('Unavailable or outside read-only tool set: '+s.tool);
    const params=tool.params||[];
    if (Object.keys(s.params).some(k=>!params.some(p=>p.name===k)) ||
        params.some(p=>p.required&&!Object.hasOwn(s.params,p.name))) throw Error('Parameter mismatch: '+s.tool);
  }
  if (!options.confirm) return {dryRun:true,engine,workflow:w.name,steps:w.steps.map(s=>s.tool),revision};
  const run={kind:'WorkflowRun',schemaVersion:'1.0.0',workspaceId:hub.workspaceId,workflowId:w.id,
    workflowVersion:w.version,sourceCommit:revision,runId:randomUUID(),parentRunId:null,
    actorId:'cli',projectId:digest(project).slice(0,16),origin:'cli',engine,mode:'live',startedAt:now(),status:'running'};
  const results=new Map();
  function value(ref) {
    if(ref===null||typeof ref!=='object') return ref;
    if('$input' in ref) return inputs[ref.$input];
    let out=results.get(ref.$step);
    for(const part of ref.path.split('/').slice(1)) {
      const name=part.replaceAll('~1','/').replaceAll('~0','~');
      if(out==null||!Object.hasOwn(out,name)) noResult();
      out=out[name];
    }
    return out;
  }
  let accepted=false;
  let outputs;
  try {
    for(const step of w.steps) {
      const args=Object.fromEntries(Object.entries(step.params).map(([k,ref])=>[k,value(ref)]));
      const response=await client.execute(step.tool,args);
      if (!accepted) { accepted=true; await record(run); }
      results.set(step.id,response.data);
    }
    run.status='failed';
    for(const check of w.checks) {
      const v=value(check.result);
      const ok=check.op==='nonEmpty'?Array.isArray(v)&&v.length>0:check.op==='exists'?v!=null:isDeepStrictEqual(v,check.value);
      if(!ok) throw Error('Check failed for '+check.result.$step);
    }
    outputs=Object.fromEntries(Object.entries(w.outputs).map(([k,ref])=>[k,value(ref)]));
    run.status='succeeded';
  } catch(error) {
    const rejected = ['PIE_LOCKED','INVALID_REQUEST','PAYLOAD_TOO_LARGE','EDITOR_NOT_READY','INSTANCE_MISMATCH'];
    if(error.responseCode && !rejected.includes(error.responseCode)) {
      accepted=true;
      run.status='failed';
    }
    if (!accepted) throw error;
    if(run.status==='running'||error.message==='Missing workflow result') run.status='inconclusive';
    throw error;
  } finally {
    if(accepted) await record({...run,endedAt:now()});
  }
  return {runId:run.runId,engine,status:run.status,outputs};
}
