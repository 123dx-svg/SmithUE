import { mkdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = fileURLToPath(new URL('../',import.meta.url));
function bundle(source, target=source) {
  const dest = resolve(base,'dist/hub',target);
  mkdirSync(dirname(dest), {recursive:true});
  copyFileSync(resolve(base,'..',source),dest);
}
// Keep runtime files explicit. Never pack databases, private catalogs or local config.
for (const name of ['workflow','workflow-run','knowledge','hub-profiles']) bundle('schemas/'+name+'.schema.json');
for (const name of ['contract','hub']) bundle('scripts/workflows/'+name+'.mjs');
for (const name of ['index.html','hub.js','hub.css']) bundle('prototypes/smithue-hub/'+name,'web/'+name);
for (const name of ['cli','server','catalog','run','install']) bundle('hub/'+name+'.mjs',name+'.mjs');
