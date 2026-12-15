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
});
