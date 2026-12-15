import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { createCatalog } from './catalog.mjs';
import { checkAsset, checkCatalog, isSkill, summarize } from './contract.mjs';

const [command, ...paths] = process.argv.slice(2);
function read(path) {
  return readFileSync(path, 'utf8');
}

function readAsset(path) {
  const content = read(path);
  try { return { path, asset: isSkill(path) ? content : JSON.parse(content) }; }
  catch (error) { throw Error(`${path}: ${error.message}`); }
}

// Only walk the three public catalog directories of an explicitly supplied snapshot.
function snapshot(root) {
  const entries = [];
  function scan(folder, type) {
    for (const file of readdirSync(folder,{ withFileTypes:true })) {
      const path = join(folder,file.name);
      if (file.isDirectory()) {
        if (type !== 'skills') scan(path,type);
        else {
          const child = readdirSync(path,{ withFileTypes:true }).find(f=>f.name==='SKILL.md');
          if (child?.isFile()) entries.push(readAsset(join(path,child.name)));
        }
      } else if (file.isFile() && type !== 'skills' &&
          file.name.endsWith(type === 'knowledge' ? '.knowledge.json' : '.workflow.json')) {
        entries.push(readAsset(path));
      }
    }
  }
  for (const type of ['knowledge','skills','workflows']) {
    const folder = join(root,type);
    if (lstatSync(folder,{throwIfNoEntry:false})?.isDirectory()) scan(folder,type);
  }
  return createCatalog(entries);
}

function* snapshots() {
  for (const path of paths) {
    for (const [i, line] of read(path).split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      try { yield JSON.parse(line); }
      catch (error) { throw Error(`${path}:${i + 1}: ${error.message}`); }
    }
  }
}

try {
  if (command === 'validate-file' && paths.length === 1) {
    const { path, asset } = readAsset(paths[0]);
    checkAsset(path, asset);
    console.log(`OK ${path} (format only)`);
  } else if (command === 'validate' && paths.length) {
    const entries = paths.map(readAsset);
    for (const { path, type, key, version } of checkCatalog(entries)) {
      console.log(`OK ${path} ${type}/${key}${version ? '@'+version : ''}`);
    }
  } else if (command === 'list' && paths.length >= 1 && paths.length <= 3) {
    const [root,type,query] = paths;
    console.log(JSON.stringify(snapshot(root).list(type,query),null,2));
  } else if (command === 'read' && paths.length === 3) {
    const [root,type,key] = paths;
    const {content} = snapshot(root).read(type,key);
    process.stdout.write(typeof content === 'string' ? content : JSON.stringify(content,null,2)+'\n');
  } else if (command === 'stats' && paths.length) {
    console.log(JSON.stringify(summarize(snapshots()), null, 2));
  } else {
    throw Error('Usage: node check.mjs validate-file <asset> | validate <assets...> | list <root> [type [query]] | read <root> <type> <key> | stats <run logs...>');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
