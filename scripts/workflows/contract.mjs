import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

// The conditional required clauses refer to properties on the enclosing object.
const ajv = addFormats(new Ajv({ strict: true, strictRequired: false, allowUnionTypes: true }));
export function validator(name) {
  const file = new URL(`../../schemas/${name}.schema.json`, import.meta.url);
  const validate = ajv.compile(JSON.parse(readFileSync(file, 'utf8')));
  return value => {
    if (!validate(value)) throw Error(ajv.errorsText(validate.errors));
  };
}
const validateWorkflow = validator('workflow');
const validateRun = validator('workflow-run');

function normalizeLegacy(asset) {
  if (asset?.schemaVersion === '1.0.0' &&
      ['SmithUE.Knowledge','SmithUE.Workflow','SmithUE.WorkflowRun'].includes(asset.kind)) {
    return { ...asset, kind: asset.kind.slice('SmithUE.'.length) };
  }
  return asset;
}

export function checkWorkflow(asset) {
  asset = normalizeLegacy(asset);
  validateWorkflow(asset);
  const steps = new Set();
  const checkResult = ref => {
    if (!steps.has(ref.$step)) throw Error(`Unknown or forward step: ${ref.$step}`);
  };
  for (const step of asset.steps) {
    if (steps.has(step.id)) throw Error(`Duplicate step: ${step.id}`);
    for (const param of Object.values(step.params)) {
      if (typeof param !== 'object') continue;
      if ('$input' in param && !Object.hasOwn(asset.inputs, param.$input)) {
        throw Error(`Unknown input: ${param.$input}`);
      }
      if ('$step' in param) checkResult(param);
    }
    steps.add(step.id);
  }
  for (const check of asset.checks) checkResult(check.result);
  for (const output of Object.values(asset.outputs)) checkResult(output);
}

const validateKnowledge = validator('knowledge');
export const isSkill = path => /(^|[\\/])SKILL\.md$/.test(path);

function checkSkill(path, content) {
  const header = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!header) throw Error('Expected YAML frontmatter');
  const doc = parse(header[1], { uniqueKeys: true, maxAliasCount: 0 });
  const { name, description, compatibility, metadata } = doc ?? {};
  const validText = (s, max) => typeof s === 'string' && s.trim() && [...s].length <= max;
  if (!validText(name,64) || !/^[\p{Ll}\p{Lo}\p{Nd}]+(?:-[\p{Ll}\p{Lo}\p{Nd}]+)*$/u.test(name)) {
    throw Error('Invalid skill name');
  }
  const folder = path.replaceAll('\\','/').split('/').at(-2);
  if (folder !== name) throw Error('Skill name must match its directory');
  if (!validText(description,1024)) throw Error('Invalid description');
  if (compatibility !== undefined && !validText(compatibility,500)) throw Error('Invalid compatibility');
  for (const key of ['license','allowed-tools']) {
    if (doc[key] !== undefined && typeof doc[key] !== 'string') throw Error('Invalid '+key);
  }
  if (metadata !== undefined && (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) ||
      Object.values(metadata).some(v => typeof v !== 'string'))) throw Error('Invalid metadata');
  return { type:'skills', key:name, name, description };
}

// Return index data only. Do not inject an ID or publisher fields into SKILL.md.
export function checkAsset(path, asset) {
  try {
    if (isSkill(path)) return checkSkill(path, asset);
    const data = normalizeLegacy(asset);
    if (/\.(?:smithue-)?knowledge\.json$/.test(path)) validateKnowledge(data);
    else if (/\.(?:smithue-)?workflow\.json$/.test(path)) checkWorkflow(data);
    else throw Error('Unexpected file type');
    return { type:data.kind === 'Knowledge' ? 'knowledge' : 'workflows',
      key:data.id, name:data.name, version:data.version, description:data.description };
  } catch (error) {
    throw Error(`${path}: ${error.message}`, { cause:error });
  }
}

export function checkCatalog(entries) {
  const index = new Map();
  for (const { path, asset } of entries) {
    const item = checkAsset(path,asset);
    const key = item.type === 'skills' ? 'skills/'+item.key : item.key;
    if (index.has(key)) throw Error(`Duplicate asset key ${key}: ${index.get(key).path} and ${path}`);
    index.set(key,{ path, ...item });
  }
  return [...index.values()];
}

// One snapshot per transition. A terminal snapshot is self-contained so that
// offline delivery can be duplicated, out of order, or missing its opening row.
export function collectRuns(records) {
  const runs = new Map();
  for (const raw of records) {
    const record = normalizeLegacy(raw);
    validateRun(record);
    const { status, endedAt, ...identity } = record;
    if (identity.runId === identity.parentRunId) throw Error('Self-parented run');
    if (endedAt && endedAt < identity.startedAt) throw Error('Run ended before it started');
    const key = `${identity.workspaceId}:${identity.runId}`;
    const previous = runs.get(key);
    if (previous) {
      if (!isDeepStrictEqual(previous.identity, identity)) throw Error(`Run identity conflict: ${key}`);
      if (status === 'running') continue;
      if (previous.status !== 'running' &&
          (status !== previous.status || endedAt !== previous.endedAt)) {
        throw Error(`Conflicting terminal snapshots: ${key}`);
      }
    }
    runs.set(key, { identity, status, endedAt });
  }
  return runs;
}

function counts() {
  return { calls: 0, direct: 0, nested: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0, inconclusive: 0 };
}

export function summarize(records) {
  const groups = new Map();
  for (const { identity, status } of collectRuns(records).values()) {
    const { workspaceId, workflowId, workflowVersion, parentRunId, mode } = identity;
    if (mode !== 'live') continue;
    const key = `${workspaceId}:${workflowId}`;
    if (!groups.has(key)) groups.set(key, { workspaceId, workflowId, total: counts(), versions: {} });
    const group = groups.get(key);
    const version = group.versions[workflowVersion] ??= counts();
    for (const bucket of [group.total, version]) {
      bucket.calls++;
      bucket[parentRunId === null ? 'direct' : 'nested']++;
      bucket[status]++;
    }
  }
  return [...groups.values()];
}
