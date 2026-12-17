// Writes the update manifest that installed copies of Dashboard Companion for
// Firefox check (browser_specific_settings.gecko.update_url in the manifest).
// Usage: node tools/firefox-updates.mjs <signed .xpi> <download URL> > updates.json
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [xpi, url] = process.argv.slice(2);
const { version, browser_specific_settings: { gecko } } =
  JSON.parse(readFileSync(new URL('../dashboard_companion/manifest.json', import.meta.url), 'utf8'));

console.log(JSON.stringify({
  addons: {
    [gecko.id]: {
      updates: [{
        version,
        update_link: url,
        update_hash: 'sha256:' + createHash('sha256').update(readFileSync(xpi)).digest('hex'),
        applications: { gecko: { strict_min_version: gecko.strict_min_version } }
      }]
    }
  }
}, null, 2));
