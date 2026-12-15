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
  it('runs only on the FIRST site', () => {
    for (const c of m.content_scripts) expect(c.matches).toEqual(['https://my.firstinspires.org/*']);
  });
});
