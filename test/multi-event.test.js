// multi-event.js is a classic content script; load it into jsdom with a fake `chrome`.
// Events and counts here are invented.
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';

const load = (f) => window.eval(readFileSync(`browser_extension/${f}`, 'utf8'));
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
const $ = (s) => document.querySelector(`#vct-multi ${s}`);
const $$ = (s) => [...document.querySelectorAll(`#vct-multi ${s}`)];
const press = (label) => $$('button').find((b) => b.textContent === label).click();

const role = (id, name, target, assigned, tentative, unassigned, custom = '') =>
  `<tr><td><a href="/VMS/Roles/RoleScheduling.aspx?ID=1&RoleID=${id}${custom}">${name}</a></td><td>${custom || /Hidden/.test(name) ? '' : `<a href="/VMS/ExpressInvite.aspx?EventId=1&RoleId=${id}&IsCustom=False">View</a>`}</td><td>${target}</td><td>${assigned}</td><td>${tentative}</td><td>${unassigned}</td></tr>`;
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
let express;
let linkFor;
beforeEach(() => {
  store = {};
  requests = [];
  express = [];
  linkFor = (ev, ro) => `https://my.firstinspires.org/sample-app/landing-page/event-${ev}/role-${ro}`;
  sessionStorage.clear();
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/VMS/Default.aspx');
  globalThis.chrome = { storage: { sync: {
    get: async () => ({ ...store }),
    set: async (v) => { Object.assign(store, v); },
    remove: async (k) => { delete store[k]; },
  }, local: { set: async (v) => { Object.assign(store, v); } } } };
  globalThis.fetch = window.fetch = async (u, init) => {
    requests.push(init?.method || 'GET');
    const url = new URL(u, location.href);
    if (url.pathname.endsWith('ExpressInvite.aspx')) {
      express.push(url.search);
      return { ok: true, text: async () => `<script>var InviteUrl = '${linkFor(url.searchParams.get('EventId'), url.searchParams.get('RoleId'))}';</script>` };
    }
    const id = url.searchParams.get('ID');
    const html = id ? PAGES[id] && `<div id="CurrentEvents">${PAGES[id]}</div>` : DASHBOARD;
    return { ok: true, text: async () => html || 'Oops' };
  };
  // jsdom has no modal dialogs.
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
  ['settings.js', 'vms-common.js', 'express-links.js', 'multi-event.js'].forEach(load);
});
const open = async (saved) => { Object.assign(store, saved); window.VCT_MULTI_EVENT.open(); await settle(); };
const names = () => $$('tbody tr:not(.vct-m-group) .vct-m-role > span:not(.vct-m-tag)').map((s) => s.textContent);
const rowOf = (name) => $$('tbody tr').find((r) => r.querySelector('.vct-m-role > span')?.textContent === name);

describe('multi-event view', () => {
  it('lines up roles across pinned events, soonest first, with totals', async () => {
    await open({ pins });
    expect($$('thead a').map((a) => a.textContent)).toEqual(['Greendale Regional', 'Pawnee Regional']);
    expect(names()).toEqual(['Referee', 'Photographer', 'Queuer', 'Snack Captain']);
    const cells = [...rowOf('Referee').cells].slice(1);
    expect(cells.map((c) => c.textContent)).toEqual(['3 more', '3 / 3✓1 applicant', '2 / 56 applicants']);
    expect(cells.map((c) => c.className)).toEqual(['vct-m-need', 'vct-m-met', 'vct-m-short']);
    expect(cells[2].querySelector('a').title).toContain('1 tentative');
    expect([...$('tfoot').rows[0].cells].map((c) => c.textContent)).toEqual(['All roles', '4 more', '6 / 6', '6 / 10']);
    expect(new Set(requests)).toEqual(new Set(['GET'])); // read-only
  });

  it('matches custom roles by name, never by ID, and links to them as custom', async () => {
    await open({ pins });
    const links = [...rowOf('Snack Captain').querySelectorAll('td a')].map((a) => a.getAttribute('href').replace(location.origin, ''));
    expect(links).toEqual(['/VMS/Roles/RoleScheduling.aspx?ID=6&RoleID=9002&Custom=1', '/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=9001&Custom=1']);
    expect(rowOf('Photographer').cells[3].textContent).toBe('–');
  });

  it('covers the grid until every event is in, then shows them together', async () => {
    let release;
    const real = window.fetch;
    globalThis.fetch = window.fetch = async (u, i) => { if (/ID=6/.test(u)) await new Promise((r) => { release = r; }); return real(u, i); };
    await open({ pins });
    expect($('.vct-m-busy').textContent).toBe('Loading 1 of 2 events…');
    expect(names()).toEqual([]);
    release();
    await settle();
    expect($('.vct-m-busy')).toBeNull();
    expect(names()).toHaveLength(4);
  });

  it('reuses recent numbers when coming back, and reads again on Refresh', async () => {
    await open({ pins });
    const before = requests.length;
    press('Express links');
    press('Back to table');
    await settle();
    press('Close');
    await open();
    expect(names()).toHaveLength(4);
    expect(requests).toHaveLength(before);
    press('Refresh');
    await settle();
    expect(requests).toHaveLength(before + 2);
  });

  it('marks hidden roles without losing whether the target is met', async () => {
    const saved = PAGES[6];
    PAGES[6] = table(1, role(39, 'Referee (Hidden)', 1, 1, 0, 0));
    await open({ pins });
    const cell = rowOf('Referee').cells[2];
    PAGES[6] = saved;
    expect(cell.className).toBe('vct-m-met vct-m-hidden');
    expect(cell.querySelector('.vct-m-check')).not.toBeNull();
    expect(cell.querySelector('[aria-label=Hidden]')).not.toBeNull();
  });

  it('filters by need and favorites, and remembers favorites', async () => {
    await open({ pins });
    press('Needs volunteers');
    expect(names()).toEqual(['Referee', 'Snack Captain']);
    rowOf('Referee').querySelector('.vct-m-star').click();
    await settle();
    expect(store.favoriteRoles).toEqual({ 'role:39': 'Referee' });
    press('★ Favorites');
    expect(names()).toEqual(['Referee']);
    expect($('tfoot th').textContent).toBe('1 role shown');
  });

  it('says which event could not load and still shows the rest', async () => {
    await open({ pins: { ...pins, 7: { name: 'Eagleton Regional', start: '4/1/2027' } } });
    expect($('.vct-m-status').textContent).toContain('1 event couldn’t load');
    expect($$('thead th').at(-1).textContent).toContain('Couldn’t load');
    expect(names()).toContain('Referee');
  });

  it('starts with a new group when nothing is pinned, then saves, edits, and deletes it', async () => {
    await open();
    press('Save group');
    expect($('.vct-m-status').textContent).toBe('Give the group a name.');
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
    await open({ 'group:a': { name: 'Full', events: many }, multiEventSource: 'a' });
    press('Edit group');
    await settle();
    press('Select all shown');
    expect($('.vct-m-status').textContent).toContain('up to 60 events');
    expect($$('input[type=checkbox]').some((b) => b.checked)).toBe(false);
  });
});

describe('express links', () => {
  const event = (id) => ({ id: String(id), name: `Event ${id}`, start: '3/1/2027' });
  const row = (id, evs, extra = {}) => ({ key: `role:${id}`, name: `Role ${id}`, cells: Object.fromEntries(evs.map((ev) => [ev.id, { id: String(id), custom: false, express: true, ...extra }])) });

  it('works out most links, reading about one page per event and role', async () => {
    const evs = [1, 2, 3, 4, 5].map(event);
    const rows = Array.from({ length: 20 }, (_, i) => row(100 + i, evs));
    const links = await window.VCT_EXPRESS.getLinks(evs, rows);
    expect(links.size).toBe(100);
    for (const ev of evs) for (const r of rows) expect(links.get(`${ev.id}|${r.key}`)).toBe(linkFor(ev.id, r.key.slice(5)));
    expect(express.length).toBeLessThanOrEqual(5 + 20 + 5);
  });

  it('reads every page when the pattern stops holding', async () => {
    linkFor = (ev, ro) => `https://my.firstinspires.org/sample-app/landing-page/event-${ev}/role-${ro}-${ev}`;
    const evs = [1, 2, 3].map(event);
    const rows = [10, 11, 12, 13].map((id) => row(id, evs));
    const links = await window.VCT_EXPRESS.getLinks(evs, rows);
    for (const ev of evs) for (const r of rows) expect(links.get(`${ev.id}|${r.key}`)).toBe(linkFor(ev.id, r.key.slice(5)));
  });

  it('leaves out roles VMS has no link for', async () => {
    const evs = [1, 2].map(event);
    const links = await window.VCT_EXPRESS.getLinks(evs, [row(10, [evs[0]]), row(11, evs, { express: false })]);
    expect([...links.keys()]).toEqual(['1|role:10']);
  });

  it('copies the chosen links as a table or a list', async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { copied.push(s); } } });
    await open({ pins });
    press('Express links');
    // Custom and hidden roles without a link aren't offered.
    expect($$('fieldset')[1].textContent).not.toContain('Snack Captain');
    expect($('.vct-m-status').textContent).toBe('3 links');
    press('Get links');
    await settle();
    press('Copy as table');
    await settle();
    expect(copied[0].split('\n')).toEqual([
      'Role\tGreendale Regional\tPawnee Regional',
      `Referee\t${linkFor(6, 39)}\t${linkFor(5, 39)}`,
      `Queuer\t\t${linkFor(5, 41)}`,
    ]);
    const opened = [];
    window.open = (u) => opened.push(u);
    press('📊 Open in Google Sheets');
    await settle();
    expect(copied.pop()).toBe(copied[0]);
    expect(opened).toEqual(['https://docs.google.com/spreadsheets/u/0/create']);
    expect(store.showGoogleSheetsGuidance).toBe(true);
    press('Copy as list');
    await settle();
    expect(copied[1]).toBe(`Greendale Regional (3/8/2027)\nReferee: ${linkFor(6, 39)}\n\nPawnee Regional (3/15/2027)\nReferee: ${linkFor(5, 39)}\nQueuer: ${linkFor(5, 41)}`);
    expect(new Set(requests)).toEqual(new Set(['GET']));
  });
});
