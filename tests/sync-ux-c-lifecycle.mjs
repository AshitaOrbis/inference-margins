// Generate one lifecycle boundary into the standalone launchers. Existing
// site synchronizers can keep their closed dependency lists and transformations.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const index = process.argv.indexOf('--source');
const root = index < 0 ? fileURLToPath(new URL('../../../', import.meta.url)) : resolve(process.argv[index + 1]);
const implementation = readFileSync(join(root, 'research/inference-margins/tests/ux-c-lifecycle.mjs'), 'utf8');
const body = implementation.slice(implementation.indexOf('export async function startBrowser(')).replace(/^export /, '');
const begin = '// BEGIN generated UX-C lifecycle\n';
const end = '// END generated UX-C lifecycle\n';
let checked = 0;
for (const project of ['inference-margins']) {
  const primary = join(root, `research/${project}/tests/ux-c-cdp.test.mjs`);
  const current = readFileSync(primary, 'utf8');
  const from = current.indexOf(begin);
  const clean = from < 0 ? current : current.slice(0, from) + current.slice(current.indexOf(end, from) + end.length);
  const offset = clean.indexOf('async function withPage(');
  assert.ok(offset >= 0, 'withPage boundary exists');
  const generated = clean.slice(0, offset) + begin + body + end + clean.slice(offset);
  for (const [file, expected] of [[primary, generated], [join(root, `research/${project}/site/tests/ux-c-cdp.test.mjs`), generated.replaceAll('Run: node tests/', 'Run: node site/tests/')]]) {
    if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), expected, `generated launcher differs: ${file}`);
    else writeFileSync(file, expected);
    checked++;
  }
}
console.log(`${checked} launchers: byte-identical generated lifecycle boundary; served copies generated from primary`);
