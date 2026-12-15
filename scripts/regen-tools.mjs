#!/usr/bin/env node
/**
 * scripts/regen-tools.mjs
 * Regenerates TOOLS.md from the live /api/v1/tools endpoint.
 *
 * Usage:  node scripts/regen-tools.mjs
 * Requires: UE Editor running with SmithUE plugin loaded (any host project).
 *           Select UE5.8 via SMITHUE_PROJECT=<name> or SMITHUE_PORT=<port>.
 *           Set SMITHUE_PORT_52 too to refresh both README compatibility tables.
 */

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { get } from 'node:http';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// 1. Port discovery
// ---------------------------------------------------------------------------

/**
 * Scans %LOCALAPPDATA%\.smithue\*.port and returns the port of the most recently
 * started instance. Host-project-agnostic: the plugin can be embedded in any host
 * project (see AGENTS.md — do not hardcode the host project name). Optionally
 * filter by env SMITHUE_PROJECT (matches project_name) when multiple editors run.
 */
function discoverPort() {
  const overridePort = Number(process.env.SMITHUE_PORT);
  if (Number.isInteger(overridePort) && overridePort > 0) {
    return overridePort;
  }

  const wantProject = process.env.SMITHUE_PROJECT; // optional filter
  const smithueDir = join(process.env.LOCALAPPDATA, '.smithue');
  let best = null;
  for (const f of readdirSync(smithueDir).filter(x => x.endsWith('.port'))) {
    try {
      const data = JSON.parse(readFileSync(join(smithueDir, f), 'utf8'));
      if (wantProject && data.project_name !== wantProject) continue;
      if (!best || data.started_at > best.started_at) best = data;
    } catch { /* skip malformed */ }
  }
  if (!best) {
    throw new Error(
      wantProject
        ? `No port file for project '${wantProject}' — is that UE editor running with SmithUE loaded?`
        : 'No SmithUE port file found — is a UE editor running with SmithUE loaded? (set SMITHUE_PORT or SMITHUE_PROJECT to disambiguate)'
    );
  }
  return best.port;
}

// ---------------------------------------------------------------------------
// 2. HTTP helper
// ---------------------------------------------------------------------------

/** Minimal HTTP GET returning parsed JSON. */
function httpGet(url) {
  return new Promise((res, rej) => {
    const req = get(url, (response) => {
      let raw = '';
      response.on('data', c => (raw += c));
      response.on('end', () => {
        if (response.statusCode !== 200) {
          rej(new Error(`HTTP ${response.statusCode} from ${url}: ${raw.slice(0, 200)}`));
          return;
        }
        try { res(JSON.parse(raw)); }
        catch (e) {
          rej(new Error(`JSON parse error: ${e.message}\n${raw.slice(0, 300)}`));
        }
      });
    });
    req.on('error', rej);
    req.setTimeout(30_000, () => req.destroy(new Error(`Request to ${url} timed out`)));
  });
}

// ---------------------------------------------------------------------------
// 3. Formatting
// ---------------------------------------------------------------------------

/**
 * Format a single tool block.
 *
 * Format (LF throughout):
 *   ### `<name>`\n
 *   \n
 *   <description>\n
 *   \n                          <- only when params exist
 *   **Parameters:**\n
 *   \n                          <- only when params exist
 *   - `<p>` (<type>[, required]): <description>\n
 *   ...
 *   \n                          <- separator appended for every tool except the last
 */
function formatTool(tool, isLast) {
  const params = tool.parameters ?? tool.params ?? [];
  let out = `### \`${tool.name}\`\n\n${tool.description}\n`;
  if (params.length > 0) {
    out += '\n**Parameters:**\n\n';
    for (const p of params) {
      const req = p.required ? ', required' : '';
      out += `- \`${p.name}\` (${p.type}${req}): ${p.description}\n`;
    }
  }
  if (!isLast) out += '\n'; // blank-line separator before next tool / section
  return out;
}

// ---------------------------------------------------------------------------
// 4. Main
// ---------------------------------------------------------------------------

async function readTools(port, expected) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid editor port');
  const base = `http://127.0.0.1:${port}/api/v1`;
  const response = await fetch(base + '/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command: 'get_protocol_info', params: {} }),
    signal: AbortSignal.timeout(10000),
  });
  const version = (await response.json()).data?.ue_version;
  if (!response.ok || version !== expected) {
    throw Error(`Expected UE ${expected} on port ${port}, got ${version ?? 'no ready editor'}`);
  }
  const tools = (await httpGet(base + '/tools')).data.tools;
  if (!tools.length || new Set(tools.map(t => t.name)).size !== tools.length) {
    throw Error(`Empty or duplicate tools on UE ${version}`);
  }
  return tools;
}

function updateReadmes(tools, legacy) {
  const names = new Set(tools.map(t => t.name));
  const missing = legacy.filter(t => !names.has(t.name));
  if (missing.length) throw Error('Missing in 5.8: ' + missing.map(t => t.name).join(', '));
  const count = (list, cat) => list.filter(t => t.category === cat).length;
  const categories = [...new Set(tools.map(t => t.category))].sort();
  const rows = categories.map(cat => `| ${cat} | ${count(tools, cat)} | ${count(legacy, cat)} |`);
  for (const [file, domain, total] of [['README.md', '功能域', '合计'], ['README.en.md', 'Domain', 'Total']]) {
    const path = join(REPO_ROOT, file);
    const text = readFileSync(path, 'utf8');
    const marker = /<!-- tools:start -->[\s\S]*?<!-- tools:end -->/;
    if (!marker.test(text)) throw Error(`Missing tools table in ${file}`);
    const table = [
      '<!-- tools:start -->', `| ${domain} | UE 5.8 | UE 5.2 |`, '|---|---:|---:|',
      ...rows, `| **${total}** | **${tools.length}** | **${legacy.length}** |`, '<!-- tools:end -->',
    ].join('\n');
    writeFileSync(path, text.replace(marker, table), 'utf8');
  }
}

async function main() {
  const tools = await readTools(discoverPort(), '5.8');
  if (process.env.SMITHUE_PORT_52) {
    updateReadmes(tools, await readTools(Number(process.env.SMITHUE_PORT_52), '5.2'));
  }
  process.stderr.write(`Fetched ${tools.length} tools\n`);

  // Group tools by category, preserving the API's within-category order.
  const catMap = new Map();
  for (const t of tools) {
    if (!catMap.has(t.category)) catMap.set(t.category, []);
    catMap.get(t.category).push(t);
  }

  // Sort categories alphabetically (matches existing TOOLS.md).
  const cats = [...catMap.keys()].sort();

  // Build file header.
  const header =
    `# SmithUE Tools Reference\n\n` +
    `> Generated from \`/api/v1/tools\`. Total: **${tools.length} tools** across **${cats.length} domains**.\n\n` +
    `---\n\n`;

  // Build section + tool content.
  let content = header;
  for (let si = 0; si < cats.length; si++) {
    const cat = cats[si];
    const catTools = catMap.get(cat);
    content += `## ${cat}\n\n`;
    for (let ti = 0; ti < catTools.length; ti++) {
      const isLast = si === cats.length - 1 && ti === catTools.length - 1;
      content += formatTool(catTools[ti], isLast);
    }
  }

  // Write TOOLS.md (LF line endings — file is stored as LF in the repo).
  const toolsPath = join(REPO_ROOT, 'TOOLS.md');
  writeFileSync(toolsPath, content, 'utf8');
  process.stderr.write(
    `TOOLS.md written: ${content.length} chars, ${tools.length} tools, ${cats.length} domains\n`
  );
}

main().catch(err => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
});
