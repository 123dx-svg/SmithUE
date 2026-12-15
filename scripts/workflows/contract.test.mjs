import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkAsset, checkCatalog, checkWorkflow, summarize } from './contract.mjs';

import { createCatalog, localPaths } from './catalog.mjs';

const example = file => readFileSync(new URL('../../examples/workflows/' + file, import.meta.url), 'utf8');
const asset = JSON.parse(example('prop-inventory.workflow.json'));
const demo = example('demo-runs.jsonl').trim().split('\n').map(JSON.parse);
const [start, success, , nested, dryRun] = demo;

function catalog() {
  return [
    'skills/prop-review/SKILL.md',
    'knowledge/prop-coverage.knowledge.json',
    'workflows/prop-inventory.workflow.json'
  ].map(path => {
    const content = readFileSync(new URL('../../examples/' + path, import.meta.url), 'utf8');
    return { path, asset:path.endsWith('.md') ? content : JSON.parse(content) };
  });
}

test('public Agent Skills need no custom fields or external dependencies', () => {
  const [skill] = catalog();
  const [summary] = checkCatalog([skill]);
  assert.equal(summary.key,'prop-review');
  assert.equal(summary.type,'skills');
  const content = '---\r\nname: standard\r\ndescription: >\r\n  Check assets\r\n  on request.\r\n---\r\n# Instructions';
  assert.equal(checkAsset('skills\\standard\\SKILL.md',content).description,'Check assets on request.\n');
  assert.throws(()=>checkAsset('prop-review.smithue-skill.json',{}),/file type/);
});

test('invalid names, duplicate keys, wrong folder and malformed frontmatter fail', () => {
  const [skill] = catalog();
  for (const bad of ['no header','---\nname: prop-review\n---','---\nname: prop-review\ndescription: 1\n---',
      skill.asset.replace('prop-review','a--b'),skill.asset.replace('prop-review','other'),
      skill.asset.replace('name:', 'name: test\nname:'),skill.asset.replace('description:', 'metadata: [test]\ndescription:')]) {
    assert.throws(()=>checkAsset(skill.path,bad));
  }
  assert.throws(()=>checkCatalog([skill,skill]),/Duplicate/);
});

test('knowledge and workflow respect kind, suffix, required fields and ID uniqueness', () => {
  const [,knowledge,workflow] = catalog();
  assert.throws(()=>checkAsset(knowledge.path,workflow.asset));
  assert.throws(()=>checkAsset(workflow.path,knowledge.asset));
  for (const patch of [{when:[]},{guidance:[' ']},{verification:[]},{rationale:''},{calls:1},{steps:asset.steps}]) {
    assert.throws(()=>checkAsset(knowledge.path,{...knowledge.asset,...patch}));
  }
  workflow.asset.id=knowledge.asset.id;
  assert.throws(()=>checkCatalog([knowledge,workflow]),/Duplicate/);
});

test('read earlier v1 files without changing their ID, or double-counting historical logs', () => {
  const [,knowledge,workflow] = catalog();
  for (const entry of [knowledge,workflow]) {
    const suffix=entry.asset.kind.toLowerCase();
    const path='old.smithue-'+suffix+'.json';
    const old={...entry.asset,kind:'SmithUE.'+entry.asset.kind};
    assert.equal(checkAsset(path,old).key,entry.asset.id);
    assert.throws(()=>checkCatalog([entry,{path,asset:old}]),/Duplicate/);
  }
  assert.equal(summarize([success,{...success,kind:'SmithUE.WorkflowRun'}])[0].total.calls,1);
});

test('project lookup precedes user lookup across all three types', () => {
  for (const type of ['skills','knowledge','workflows']) {
    assert.deepEqual(localPaths(type,'project/','home'),['project/.agents/'+type,'home/.agents/'+type]);
  }
  assert.throws(()=>localPaths('../other','project','home'));
});

test('team list and read expose stable keys and return independent content', () => {
  const entries=catalog(), service=createCatalog(entries);
  assert.equal(service.list().length,3);
  assert.equal(service.list('skills','蓝图')[0].key,'prop-review');
  assert.equal(service.read('skills','prop-review').content,entries[0].asset);
  const row=service.read('workflows',asset.id);
  row.content.name='locally edited';
  assert.equal(service.read('workflows',asset.id).content.name,asset.name);
  assert.throws(()=>service.read('knowledge',asset.id),{status:404});
});

test('update requires matching revision, stable identity and newer JSON version', () => {
  const [,knowledge,workflow]=catalog(), service=createCatalog();
  const rev=service.publish(workflow);
  assert.throws(()=>service.publish(workflow),{status:409});
  assert.throws(()=>service.update('workflows',asset.id,rev,workflow),{status:409});
  assert.throws(()=>service.update('workflows',asset.id,rev,knowledge),{status:409});
  workflow.asset.version='1.0.1';
  const next=service.update('workflows',asset.id,rev,workflow);
  assert.notEqual(next,rev);
  assert.throws(()=>service.update('workflows',asset.id,rev,workflow),{status:412});
  assert.throws(()=>service.remove('workflows',asset.id,rev),{status:412});
  service.remove('workflows',asset.id,next);
  assert.throws(()=>service.read('workflows',asset.id),{status:404});
  assert.throws(()=>service.publish(workflow),{status:409});
});

test('invalid skill replacement leaves published data intact, removal only affects current snapshot', () => {
  const [skill]=catalog(), service=createCatalog([skill]);
  const saved=service.read('skills','prop-review');
  assert.throws(()=>service.update('skills','prop-review',saved.revision,{path:skill.path,asset:'bad'}));
  assert.deepEqual(saved,service.read('skills','prop-review'));
  const next=service.update('skills','prop-review',saved.revision,{path:skill.path,asset:skill.asset+'\nNew example'});
  service.remove('skills','prop-review',next);
  assert.equal(service.list().length,0);
  assert.equal(saved.content,skill.asset);
});

test('catalog identity survives rename and is shared with the run log', () => {
  checkWorkflow(asset);
  checkWorkflow({ ...asset, name: 'Renamed inventory' });
  assert.equal(start.workflowId, asset.id);
  assert.equal(start.workflowVersion, asset.version);
});

test('reject embedded counters, unknown versions and empty checks', () => {
  for (const extra of [{ calls: 99 }, { schemaVersion: '2.0.0' }, { checks: [] }, { version: 'latest' }]) {
    assert.throws(() => checkWorkflow({ ...asset, ...extra }));
  }
});

test('reject missing inputs, duplicate steps and output typos', () => {
  assert.throws(() => checkWorkflow({ ...asset, inputs: {} }), /Unknown input/);
  assert.throws(() => checkWorkflow({ ...asset, steps: [...asset.steps, asset.steps[0]] }), /Duplicate/);
  assert.throws(() => checkWorkflow({ ...asset, outputs: { bad: { $step: 'typo', path: '' } } }), /Unknown/);
});

test('step parameters only reference earlier results', () => {
  const linked = structuredClone(asset);
  linked.steps[1].params = { bp_path: { $step: 'scan', path: '/assets/0/path' } };
  checkWorkflow(linked);
  linked.steps.reverse();
  assert.throws(() => checkWorkflow(linked), /forward/);
});

test('equals needs a literal, including false or zero', () => {
  const check = { result: asset.outputs.assets, op: 'equals' };
  assert.throws(() => checkWorkflow({ ...asset, checks: [check] }));
  checkWorkflow({ ...asset, checks: [{ ...check, value: false }] });
  assert.throws(() => checkWorkflow({ ...asset, checks: [{ ...check, op: 'exists', value: 0 }] }));
});

test('offline replay, out-of-order delivery and duplicate files do not inflate counts', () => {
  const [group] = summarize([...demo, ...demo].reverse());
  assert.deepEqual(group.total, {
    calls: 2, direct: 1, nested: 1, running: 0, succeeded: 1, failed: 1, cancelled: 0, inconclusive: 0
  });
  assert.deepEqual(group.versions[asset.version], group.total);
});

test('test and preview runs never enter the production summary', () => {
  assert.deepEqual(summarize([dryRun, { ...success, mode: 'test' }]), []);
});

test('an interrupted live call counts once but never becomes a success by timeout', () => {
  const [{ total }] = summarize([start, start]);
  assert.equal(total.calls, 1);
  assert.equal(total.running, 1);
  assert.equal(total.succeeded, 0);
});

test('separate workspaces and preserve version breakdown', () => {
  const [one, two] = summarize([success, { ...nested, workflowVersion: '1.1.0' },
    { ...success, workspaceId: 'other' }]);
  assert.equal(one.total.calls, 2);
  assert.equal(one.versions['1.1.0'].failed, 1);
  assert.equal(two.total.calls, 1);
});

test('conflicting identities and contradictory terminal states fail closed', () => {
  assert.throws(() => summarize([start, { ...success, actorId: 'different' }]), /identity/);
  assert.throws(() => summarize([success, { ...success, status: 'failed' }]), /terminal/);
});

test('reject malformed timestamps, missing final times, self-parenting and raw payloads', () => {
  for (const patch of [{ startedAt: 'yesterday' }, { endedAt: '2026-12-14T01:00:00.000Z' },
    { parentRunId: success.runId }, { params: { folder: '/Game' } }]) {
    assert.throws(() => summarize([{ ...success, ...patch }]));
  }
  assert.throws(() => summarize([{ ...start, status: 'succeeded' }]));
});
