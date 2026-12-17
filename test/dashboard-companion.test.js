import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('dashboard companion manifest', () => {
  const m = JSON.parse(readFileSync('dashboard_companion/manifest.json', 'utf8'));
  it('is Manifest V3 with only the permissions the code uses', () => {
    expect(m.manifest_version).toBe(3);
    expect(m.permissions).toEqual(['storage']);
    expect(m.host_permissions).toBeUndefined();
    expect(m.description.length).toBeLessThanOrEqual(132);
  });
  it('has an icon at each size it names', () => {
    expect(m.action.default_icon).toEqual(m.icons);
    expect(Object.keys(m.icons)).toEqual(['16', '48', '128']);
    for (const [size, file] of Object.entries(m.icons)) {
      const png = readFileSync('dashboard_companion/' + file);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(size), Number(size)]);
    }
  });
  it('runs only on the FIRST site', () => {
    for (const c of m.content_scripts) expect(c.matches).toEqual(['https://my.firstinspires.org/*']);
  });
  // Both are built into every installed Firefox copy: changing either one cuts
  // those copies off from updates.
  it('keeps its Firefox id and update address', () => {
    const { gecko } = m.browser_specific_settings;
    expect(gecko.id).toBe('dashboard-companion@volunteer.systems');
    expect(gecko.update_url).toBe('https://github.com/jaredhasenklein/vctools/releases/download/dashboard-companion-firefox/updates.json');
    expect(gecko.data_collection_permissions).toEqual({ required: ['none'] });
  });
  it('builds a Firefox update manifest for this version', () => {
    const file = 'dashboard_companion/icons/icon16.png'; // any file: only its hash is used
    const out = JSON.parse(execFileSync(process.execPath, ['tools/firefox-updates.mjs', file, 'https://example.org/a.xpi'], { encoding: 'utf8' }));
    const [update] = out.addons[m.browser_specific_settings.gecko.id].updates;
    expect(update.version).toBe(m.version);
    expect(update.update_link).toBe('https://example.org/a.xpi');
    expect(update.update_hash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});
