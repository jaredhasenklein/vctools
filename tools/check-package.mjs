// Checks a packaged extension folder: every file the manifest and popup name is
// there, every script parses, and nothing is included that isn't needed.
// Usage: node tools/check-package.mjs <folder>
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';

const dir = process.argv[2];
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const popup = manifest.action?.default_popup;
const icons = [manifest.icons, manifest.action?.default_icon].flatMap((i) => Object.values(i ?? {}));
const used = new Set([
  'manifest.json',
  ...(popup ? [popup] : []),
  ...icons,
  ...(manifest.content_scripts ?? []).flatMap((c) => [...(c.js ?? []), ...(c.css ?? [])])
]);
if (popup) {
  const html = readFileSync(join(dir, popup), 'utf8');
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) used.add(normalize(join(dirname(popup), ref)));
}

const problems = [];
for (const f of used) if (!existsSync(join(dir, f))) problems.push(`missing: ${f}`);
for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  const f = path.slice(normalize(dir).length + 1);
  if (!used.has(f)) problems.push(`not used by the extension: ${f}`);
  if (extname(f) === '.js') {
    try { execFileSync(process.execPath, ['--check', path], { stdio: 'pipe' }); }
    catch (err) { problems.push(`syntax error: ${f}\n${err.stderr}`); }
  }
}
if (manifest.manifest_version !== 3) problems.push('manifest_version must be 3');
if ((manifest.description ?? '').length > 132) problems.push('description is over 132 characters');

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Checked ${used.size} files`);
