// district.js is a classic content script; load it into jsdom with a fake `chrome`.
// Events and counts here are invented.
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';

const load = (f) => window.eval(readFileSync(`browser_extension/${f}`, 'utf8'));
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
const $ = (s) => document.querySelector(`#vct-district ${s}`);
const $$ = (s) => [...document.querySelectorAll(`#vct-district ${s}`)];
const press = (label) => $$('button').find((b) => b.textContent === label).click();

const role = (id, name, target, assigned, tentative, unassigned, custom = '') =>
  `<tr><td><a href="/VMS/Roles/RoleScheduling.aspx?ID=1&RoleID=${id}${custom}">${name}</a></td><td></td><td>${target}</td><td>${assigned}</td><td>${tentative}</td><td>${unassigned}</td></tr>`;
const table = (n, rows) => `<div id="groupDetail${n}"><table class="EventRoleTable"><thead><tr><th>Event Role</th><th>Express Invitation</th><th>Role Target</th><th>Total Volunteer Assignments</th><th>Tentatively<br>Assigned</th><th>Unassigned Volunteer<br>Applicants</th></tr></thead><tbody>${rows}</tbody></table></div>`;
const PAGES = {
  5: table(1, role(39, 'Referee', 5, 2, 1, 6)) + table(2, role(41, 'Queuer', 4, 4, 0, 0) + role(9001, 'Snack Captain', 1, 0, 0, 0, '&Custom=1')),
  6: table(1, role(39, 'Referee', 3, 3, 0, 1)) + table(2, role(41, 'Queuer (Hidden)', 0, 0, 0, 0) + role(9002, 'Snack Captain', 2, 2, 0, 0, '&Custom=1') + role(9001, 'Photographer', 1, 1, 0, 0, '&Custom=1')),
};
const DASHBOARD = `<div id="groupHeader5"><a class="grouping">FIRST Robotics Competition</a></div>
  <table id="EventsTable5"><thead><tr><th>Event Name</th><th>Start Date</th></tr></thead><tbody>
  <tr><td><a href="/VMS/Events/EventDetails.aspx?ID=5">Pawnee Regional</a></td><td>3/15/2027</td></tr>
  <tr><td><a href="/VMS/Events/EventDetails.aspx?ID=6">Greendale Regional</a></td><td>3/8/2027</td></tr></tbody></table>`;
const pins = { 5: { name: 'Pawnee Regional', start: '3/15/2027' }, 6: { name: 'Greendale Regional', start: '3/8/2027' } };

let store;
let requests;
beforeEach(() => {
  store = {};
  requests = [];
  sessionStorage.clear();
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/VMS/Default.aspx');
  globalThis.chrome = { storage: { sync: {
    get: async () => ({ ...store }),
    set: async (v) => { Object.assign(store, v); },
    remove: async (k) => { delete store[k]; },
  } } };
  globalThis.fetch = window.fetch = async (u, init) => {
    requests.push(init?.method || 'GET');
    const id = new URL(u, location.href).searchParams.get('ID');
    const html = id ? PAGES[id] && `<div id="CurrentEvents">${PAGES[id]}</div>` : DASHBOARD;
    return { ok: true, text: async () => html || 'Oops' };
  };
  // jsdom has no modal dialogs.
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
  ['settings.js', 'vms-common.js', 'district.js'].forEach(load);
});
const open = async (saved) => { Object.assign(store, saved); window.VCT_DISTRICT.open(); await settle(); };
const names = () => $$('tbody tr:not(.vct-d-group) th > span:not(.vct-d-tag)').map((s) => s.textContent);
const rowOf = (name) => $$('tbody tr').find((r) => r.querySelector('th > span')?.textContent === name);

describe('district view', () => {
  it('lines up roles across pinned events, soonest first, with totals', async () => {
    await open({ pins });
    expect($$('thead a').map((a) => a.textContent)).toEqual(['Greendale Regional', 'Pawnee Regional']);
    expect(names()).toEqual(['Referee', 'Photographer', 'Queuer', 'Snack Captain']);
    const cells = [...rowOf('Referee').cells].slice(1);
    expect(cells.map((c) => c.querySelector('.vct-d-main').textContent)).toEqual(['5 / 8', '3 / 3', '2 / 5']);
    expect(cells[0].textContent).toContain('7 unassigned');
    expect(cells[2].className).toBe('vct-d-short');
    expect(cells[2].querySelector('a').title).toContain('1 tentative');
    expect($('tfoot').rows[0].cells[1].querySelector('.vct-d-main').textContent).toBe('12 / 16');
    expect(new Set(requests)).toEqual(new Set(['GET'])); // read-only
  });

  it('matches custom roles by name, never by ID, and links to them as custom', async () => {
    await open({ pins });
    const links = [...rowOf('Snack Captain').querySelectorAll('td a')].map((a) => a.getAttribute('href').replace(location.origin, ''));
    expect(links).toEqual(['/VMS/Roles/RoleScheduling.aspx?ID=6&RoleID=9002&Custom=1', '/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=9001&Custom=1']);
    expect(rowOf('Photographer').cells[3].textContent).toBe('–');
  });

  it('filters by need and favorites, and remembers favorites', async () => {
    await open({ pins });
    press('Needs volunteers');
    expect(names()).toEqual(['Referee', 'Snack Captain']);
    rowOf('Referee').querySelector('.vct-d-star').click();
    await settle();
    expect(store.favoriteRoles).toEqual({ 'role:39': 'Referee' });
    press('★ Favorites');
    expect(names()).toEqual(['Referee']);
    expect($('tfoot th').textContent).toBe('1 role shown');
  });

  it('says which event could not load and still shows the rest', async () => {
    await open({ pins: { ...pins, 7: { name: 'Eagleton Regional', start: '4/1/2027' } } });
    expect($('.vct-d-status').textContent).toContain('1 event couldn’t load');
    expect($$('thead th').at(-1).textContent).toContain('Couldn’t load');
    expect(names()).toContain('Referee');
  });

  it('starts with a new group when nothing is pinned, then saves, edits, and deletes it', async () => {
    await open();
    press('Save group');
    expect($('.vct-d-status').textContent).toBe('Give the group a name.');
    $('input[type=text]').value = 'Indiana';
    $('input[type=search]').value = 'pawnee';
    $('input[type=search]').dispatchEvent(new Event('input'));
    press('Select all shown');
    press('Save group');
    await settle();
    const key = Object.keys(store).find((k) => k.startsWith('group:'));
    expect(store[key]).toEqual({ name: 'Indiana', events: { 5: { name: 'Pawnee Regional', start: '3/15/2027' } } });
    expect($$('thead a')).toHaveLength(1);
    press('Edit group');
    await settle();
    press('Delete group');
    expect(store[key]).toBeDefined();
    press('Click again to delete');
    await settle();
    expect(store[key]).toBeUndefined();
  });

  it('refuses to go past the group limit instead of cutting events off', async () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [100 + i, { name: `Event ${i}`, start: '' }]));
    await open({ 'group:a': { name: 'Full', events: many }, districtSource: 'a' });
    press('Edit group');
    await settle();
    press('Select all shown');
    expect($('.vct-d-status').textContent).toContain('up to 60 events');
    expect($$('input[type=checkbox]').some((b) => b.checked)).toBe(false);
  });
});
