import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveHub } from './hub.mjs';

const fixture = JSON.parse(readFileSync(new URL('../../examples/hub/profiles.example.json',import.meta.url),'utf8'));
const { serverId,workspaceId,source } = fixture.profiles.team;
const info = { apiVersion:1, serverId,workspaceId,source, features:['catalog.read','catalog.publish','runs.ingest'] };
const bind = changes => resolveHub({ version:1, profiles:{team:{...fixture.profiles.team,...changes}} },'team');

test('Hub is optional, never guesses a host or falls back to a public server', () => {
  assert.equal(resolveHub(null,'team'),null);
  assert.equal(resolveHub(fixture),null);
  assert.throws(()=>resolveHub(fixture,'unbound'),/Unknown/);
  assert.throws(()=>resolveHub(fixture,'constructor'),/Unknown/);
});

test('preserve custom host, port and reverse proxy prefix for API and UE jump', () => {
  const hub = bind({baseUrl:'https://custom.example.invalid:9443/ue/assets'});
  assert.equal(hub.discovery,'https://custom.example.invalid:9443/ue/assets/v1/capabilities');
  assert.equal(hub.catalog,'https://custom.example.invalid:9443/ue/assets/v1/assets/');
  assert.equal(hub.dashboard('5.8'),'https://custom.example.invalid:9443/ue/assets/?engine=5.8');
  assert.throws(()=>hub.dashboard('5.2&token=x'));
});

test('reject embedded secrets, non-web schemes and ambiguous paths', () => {
  for (const baseUrl of ['file:///cache','https://u:p@host','https://host/?key=x','https://host/#fragment',
      'https://host/a/../b','https://host/%2e%2e','https://host/a\\b','https:///bad']) {
    assert.throws(()=>bind({baseUrl}));
  }
  for (const key of ['token','database','gitlabUrl']) assert.throws(()=>bind({[key]:'private'}));
});

test('HTTP is opt-in for anonymous reads, with no publish or reporting', () => {
  const baseUrl='http://custom.example.invalid:8080/';
  assert.throws(()=>bind({baseUrl}));
  assert.throws(()=>bind({baseUrl,allowHttp:true,reportRuns:true}));
  assert.deepEqual(bind({baseUrl,allowHttp:true}).negotiate(info),{read:true,stats:false,publish:false,report:false});
});

test('unrecognized server, workspace, source or protocol stops negotiation', () => {
  const hub=bind({});
  for (const change of [{serverId:'two'},{workspaceId:'another'},{source:'other'},{apiVersion:2}]) {
    assert.throws(()=>hub.negotiate({...info,...change}),/mismatch/);
  }
  assert.deepEqual(hub.negotiate(info),{read:true,stats:false,publish:true,report:false});
  assert.equal(hub.negotiate({...info,features:['stats.read']}).stats,true);
  assert.equal(bind({reportRuns:true}).negotiate(info).report,true);
  assert.deepEqual(hub.negotiate({...info,features:[]}),{read:false,stats:false,publish:false,report:false});
});

test('rebinding the same alias partitions caches, credentials and pending reports', () => {
  const original=bind({}).scope;
  for (const change of [{baseUrl:'https://other.example.invalid/teams/art/'},
      {baseUrl:'https://hub.example.invalid/other/'},{serverId:'two'},{workspaceId:'other'},{source:'other'}]) {
    assert.notEqual(bind(change).scope,original);
  }
  assert.equal(bind({baseUrl:'https://hub.example.invalid/teams/art'}).scope,original);
});
