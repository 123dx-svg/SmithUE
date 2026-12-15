// In-memory contract example for ONE published source. No HTTP listener, credentials
// or Git writes. Only the primary SKILL.md is modeled here, not its resource tree.
import { checkAsset } from './contract.mjs';

export function localPaths(type, project, home) {
  if (!['knowledge','skills','workflows'].includes(type)) throw Error('Unknown asset type');
  return [project,home].map(root => root.replace(/[\\/]+$/, '')+'/.agents/'+type);
}

function fail(status, message) {
  throw Object.assign(Error(message), { status });
}

function isNewer(next, old) {
  const before = old.split('.');
  for (const [i,part] of next.split('.').entries()) {
    if (part !== before[i]) return BigInt(part) > BigInt(before[i]);
  }
  return false;
}

export function createCatalog(entries = []) {
  const current = new Map();
  const history = new Map();
  let revision = 0;
  const storageKey = (type,key) => type === 'skills' ? 'skills/'+key : key;
  const lookup = (type,key) => {
    const found = current.get(storageKey(type,key));
    if (!found || found.type !== type) fail(404,'Asset not found');
    return found;
  };
  function publish(entry, previous) {
    const item = checkAsset(entry.path,entry.asset);
    const key = storageKey(item.type,item.key);
    if (previous && (item.type !== previous.type || item.key !== previous.key)) {
      fail(409,'Cannot change asset identity');
    }
    if (!previous && current.has(key)) fail(409,'Asset already exists');
    const old = history.get(key);
    if (old && (old.type !== item.type || (item.version && !isNewer(item.version,old.version)))) {
      fail(409,'Expected the same type and a higher version');
    }
    const snapshot = { ...item, revision:String(++revision), content:structuredClone(entry.asset) };
    current.set(key,snapshot);
    history.set(key,item);
    return snapshot.revision;
  }
  function match(type,key,expected) {
    const old = lookup(type,key);
    if (old.revision !== expected) fail(412,'Stale revision');
    return old;
  }
  for (const entry of entries) publish(entry);
  return {
    list(type, query = '') {
      const needle = query.trim().toLowerCase();
      return [...current.values()].filter(item => (!type || item.type === type) &&
        [item.key,item.name,item.description].some(s=>s.toLowerCase().includes(needle)))
        .map(({content,...summary})=>summary);
    },
    read(type,key) {
      return structuredClone(lookup(type,key));
    },
    publish(entry) { return publish(entry); },
    update(type,key,expected,entry) {
      return publish(entry,match(type,key,expected));
    },
    remove(type,key,expected) {
      match(type,key,expected);
      current.delete(storageKey(type,key));
    }
  };
}
