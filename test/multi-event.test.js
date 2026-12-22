// multi-event.js is a classic content script; load it into jsdom with a fake `chrome`.
// Events and counts here are invented.
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import { readReport } from '../lib/vms/parse.js';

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
  ['settings.js', 'vms-common.js', 'express-links.js', 'bulk-edit.js', 'combined-report.js', 'multi-event.js'].forEach(load);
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
    globalThis.fetch = window.fetch = async (u, i) => { if (/\?ID=6/.test(u)) await new Promise((r) => { release = r; }); return real(u, i); };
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
    expect(requests.length).toBeGreaterThanOrEqual(before + 2);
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

describe('editing several events', () => {
  // A small stand-in for VMS that keeps what is saved, so changes can be read back.
  let vms;
  let calls;
  let respond;
  let lastEvent;
  beforeEach(() => {
    vms = {
      5: [{ id: 39, name: 'Referee', target: 5 }, { id: 41, name: 'Queuer', target: 4 }, { id: 9001, name: 'Snack Captain', target: 1, custom: true }],
      6: [{ id: 39, name: 'Referee', target: 3 }, { id: 41, name: 'Queuer', target: 0, hidden: true }],
    };
    calls = [];
    respond = () => null;
    const find = (ev, id) => vms[ev].find((r) => r.id === Number(id));
    globalThis.fetch = window.fetch = async (u, init) => {
      const url = new URL(u, location.href);
      const call = url.pathname.split('/').pop();
      if (call === 'GetCustomRoles') {
        const list = vms[url.searchParams.get('eventID')].filter((r) => r.custom).map((r) => ({ ID: r.id, Name: r.name, Description: r.about || '', TargetNumberPeople: r.target, IsHidden: !r.hidden }));
        return { ok: true, json: async () => ({ d: JSON.stringify(list) }) };
      }
      // VMS clones from the last event page opened, and never offers that event as a place to clone to.
      if (url.searchParams.get('ID')) lastEvent = url.searchParams.get('ID');
      if (call === 'ManageCustomRoles.aspx') return { ok: true, text: async () => 'data: JSON.stringify({ ProgramCode: "FRC" })' };
      if (call === 'GetEvents') return { ok: true, json: async () => ({ d: Object.keys(vms).filter((id) => id !== lastEvent).map((id) => ({ ID: Number(id), Name: '' })) }) };
      if (init?.method !== 'POST') {
        const roles = vms[url.searchParams.get('ID')];
        return { ok: true, text: async () => (roles ? `<div id="CurrentEvents">${table(1, roles.map((r) => role(r.id, r.name + (r.hidden && !r.custom ? ' (Hidden)' : ''), r.target, 0, 0, 0, r.custom ? '&Custom=1' : '')).join(''))}</div>` : 'Oops') };
      }
      const body = JSON.parse(init.body);
      calls.push([call, body]);
      const other = respond(call, body);
      if (other) return { ok: true, json: async () => ({ d: other }) };
      if (call === 'UpdateTarget') find(body.eventID, body.roleID).target = Number(body.target);
      if (call === 'SetVIMSVisibility') find(body.EventID, body.RoleID).hidden = !body.Value;
      if (call === 'UpdateCustomRole') Object.assign(find(body.eventID, body.ID), { hidden: !body.IsHidden, name: body.Name, about: body.Description, target: body.TargetNumberPeople });
      if (call === 'CloneRoles') {
        const from = vms[lastEvent].filter((r) => body.Roles.includes(String(r.id)));
        const to = body.Events.filter((id) => id !== lastEvent);
        if (!from.length || !to.length) return { ok: true, json: async () => ({ d: { Success: false, Message: 'Nothing to clone' } }) };
        for (const ev of to) vms[ev].push(...from.map((r) => ({ ...r, id: 9500 })));
      }
      return { ok: true, json: async () => ({ d: call === 'UpdateTarget' ? { Status: 0 } : call === 'CloneRoles' ? { Success: true, Message: '' } : true }) };
    };
  });
  const type = (label, value) => {
    const box = $(`input[aria-label="Target: ${label}"]`);
    box.value = value;
    box.dispatchEvent(new Event('input'));
  };
  const reviewButton = () => $('.vct-m-review');
  const outcome = () => $$('.vct-m-changes tr').map((r) => [...r.cells].map((c) => c.textContent).join(' | '));
  const saveNow = async () => { $('.vct-m-save').click(); await settle(); };

  it('saves nothing until the review is confirmed, then reads each change back', async () => {
    await open({ pins });
    press('Edit');
    expect($('.vct-m-banner').textContent).toContain('Editing 2 events');
    expect($('.vct-m-banner').classList.contains('vct-m-several')).toBe(true);
    type('Referee at 2 events', '6');
    $('button[aria-label="Volunteers can apply: Queuer at Pawnee Regional"]').click();
    expect(reviewButton().textContent).toBe('Review 3 changes at 2 events');
    reviewButton().click();
    expect($$('h3').map((h) => h.firstChild.textContent)).toEqual(['Greendale Regional', 'Pawnee Regional']);
    expect(outcome()).toEqual(['Referee | Target 3 → 6', 'Referee | Target 5 → 6', 'Queuer | Volunteers can apply → Hidden']);
    expect(calls).toEqual([]);
    expect($('.vct-m-save').textContent).toBe('Save 3 changes at 2 events');
    await saveNow();
    expect(calls).toEqual(expect.arrayContaining([
      ['UpdateTarget', { eventID: 6, roleID: 39, isCustom: false, target: '6' }],
      ['SetVIMSVisibility', { Value: false, EventID: 5, RoleID: 41 }],
    ]));
    expect($('.vct-m-banner').textContent).toContain('3 saved');

    // Undo goes through the same review.
    press('Undo 3 changes…');
    await saveNow();
    expect(vms[5][0].target).toBe(5);
    expect(vms[6][0].target).toBe(3);
    expect(vms[5][1].hidden).toBe(false);
  });

  it('drops a change that goes back to the current value, and keeps edits while filtering', async () => {
    await open({ pins });
    press('Edit');
    type('Referee at Pawnee Regional', '9');
    press('Hide hidden roles');
    expect($('input[aria-label="Target: Referee at Pawnee Regional"]').value).toBe('9');
    type('Referee at Pawnee Regional', '5');
    expect(reviewButton().disabled).toBe(true);
    type('Referee at Pawnee Regional', 'x');
    expect(reviewButton().disabled).toBe(true);
  });

  it('asks before discarding changes', async () => {
    await open({ pins });
    press('Edit');
    type('Referee at Pawnee Regional', '9');
    press('Close');
    expect($('.vct-m-close').textContent).toBe('Discard 1 change and close?');
    press('Cancel');
    press('Discard 1 change?');
    await settle();
    expect($('.vct-m-banner')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('leaves alone anything changed in VMS since it was loaded', async () => {
    await open({ pins });
    press('Edit');
    type('Referee at 2 events', '7');
    vms[6][0].target = 10;
    reviewButton().click();
    await saveNow();
    expect(vms[6][0].target).toBe(10);
    expect(vms[5][0].target).toBe(7);
    expect($('.vct-m-banner').textContent).toContain('1 saved, 1 skipped');
    expect(outcome()[0]).toContain('Skipped: Changed in VMS since you loaded it');
  });

  it('does not believe a success answer when nothing changed, and stops there', async () => {
    respond = (call) => (call === 'UpdateTarget' ? { Status: 0 } : null);
    await open({ pins });
    press('Edit');
    type('Referee at 2 events', '7');
    reviewButton().click();
    await saveNow();
    expect(outcome()).toEqual([
      'Referee | Target 3 → 7 | ✗ Not saved: VMS didn’t save it',
      'Referee | Target 5 → 7 | ✗ Not saved: Not tried, because an earlier change failed',
    ]);
    expect(calls).toHaveLength(1);
  });

  it('opens and hides custom roles without changing anything else about them', async () => {
    Object.assign(vms[5][2], { hidden: true, about: 'Brings snacks' });
    await open({ pins });
    // The event page doesn't tag custom roles as hidden, so this comes from Manage Custom Roles.
    expect(rowOf('Snack Captain').cells[3].className).toContain('vct-m-hidden');
    press('Edit');
    type('Snack Captain at Pawnee Regional', '2');
    $('button[aria-label="Volunteers can apply: Snack Captain at Pawnee Regional"]').click();
    reviewButton().click();
    await saveNow();
    expect(calls).toEqual([
      ['UpdateTarget', { eventID: 5, roleID: 9001, isCustom: true, target: '2' }],
      // IsHidden: true is how VMS says volunteers can apply.
      ['UpdateCustomRole', { ID: 9001, Name: 'Snack Captain', Description: 'Brings snacks', TargetNumberPeople: 2, eventID: 5, IsHidden: true }],
    ]);
    expect($('.vct-m-banner').textContent).toContain('2 saved');
  });

  it('fills other events in from one event, unsaved edits included', async () => {
    await open({ pins });
    press('Edit');
    type('Referee at Pawnee Regional', '8');
    $('button[title^="Give other events the same targets and hidden roles as Pawnee"]').click();
    press('All');
    // Referee 3 -> 8, Queuer 0 -> 4, Queuer hidden -> open. Snack Captain isn't at Greendale.
    expect($('.vct-m-status').textContent).toBe('Fills in 3 changes at 1 event. 1 role not at every selected event will be left out there.');
    press('Fill in the table');
    expect(calls).toEqual([]);
    expect(reviewButton().textContent).toBe('Review 4 changes at 2 events');
    reviewButton().click();
    await saveNow();
    expect(vms[6]).toEqual([{ id: 39, name: 'Referee', target: 8 }, { id: 41, name: 'Queuer', target: 4, hidden: false }]);
  });

  it('copies setup for only the roles showing, and only what was chosen', async () => {
    await open({ pins });
    press('Edit');
    $('input[type=search]').value = 'queuer';
    $('input[type=search]').dispatchEvent(new Event('input'));
    press('Copy one event’s setup to others');
    const pick = $('select');
    pick.value = '5';
    pick.dispatchEvent(new Event('change'));
    press('All');
    const box = $$('label').find((l) => l.textContent === 'Which roles are hidden').querySelector('input');
    box.click();
    expect($('.vct-m-status').textContent).toBe('Fills in 1 change at 1 event.');
  });

  it('copies custom roles only to events without them', async () => {
    await open({ pins: { ...pins, 8: { name: 'Eagleton Regional', start: '4/1/2027' } }, ...{} });
    vms[8] = [{ id: 39, name: 'Referee', target: 1 }, { id: 9003, name: 'Snack Captain', target: 1, custom: true }];
    press('Refresh');
    await settle();
    press('Copy custom roles');
    $$('fieldset').forEach((f) => [...f.querySelectorAll('button')].find((b) => b.textContent === 'All').click());
    expect($('.vct-m-status').textContent).toBe('1 role to add');
    press('Review copies');
    await saveNow();
    expect(calls).toEqual([['CloneRoles', { Events: ['6'], Roles: ['9001'] }]]);
    expect($('.vct-m-banner').textContent).toContain('1 saved');
    expect($$('button').some((b) => /^Undo/.test(b.textContent))).toBe(false);
  });

  it('shows VMS’s own reason when a copy fails', async () => {
    respond = (call) => (call === 'CloneRoles' ? { Success: false, Message: 'Role limit reached' } : null);
    await open({ pins });
    press('Copy custom roles');
    $$('fieldset').forEach((f) => [...f.querySelectorAll('button')].find((b) => b.textContent === 'All').click());
    press('Review copies');
    await saveNow();
    expect(outcome()).toEqual(['Snack Captain | Add this custom role | ✗ Not saved: VMS said: Role limit reached']);
  });

  it('can be switched off in the toolbar menu', async () => {
    await open({ pins, features: { bulkEdit: false } });
    expect($$('button').map((b) => b.textContent)).not.toContain('Edit');
  });
});

describe('combined reports', () => {
  const report = (event, header, ...rows) => ['Report: Shirt Size', 'Date: 12/22/2026', '', `Event: ${event}`, 'Location: Pawnee, IN, USA', 'Season: 2027', '', 'Volunteer Coordinator(s)', 'Pat Example', '', 'WARNING: This file contains personal data (L1 - PII).', '"1.) Restrict access, please"', '"4.) Report a breach, and tell someone"', '', header, ...rows].join('\r\n');
  let files;
  let asked;
  let running;
  let overlapped;
  beforeEach(() => {
    files = {
      5: report('Pawnee Regional - FRC', 'Role,Shirt Size,Last Name', 'Referee,M,"Tester, Jr"'),
      6: report('Greendale Regional - FRC', 'Role,Last Name,Shirt Size,New Column', 'Emcee,Zoë,L,x', 'Queuer,Sample,S,y'),
    };
    asked = [];
    running = 0;
    overlapped = false;
    globalThis.fetch = window.fetch = async (u, init) => {
      const url = new URL(u, location.href);
      const id = url.searchParams.get('EventID') || url.searchParams.get('ID');
      if (!url.pathname.includes('ReportViewer')) {
        return { ok: true, text: async () => `<div class="secondarySection"><h2>${pins[id]?.name} - FRC</h2></div><div id="ReportTableDiv"><table><tbody><tr><td><a href="/VMS/Reports/ReportViewer.aspx?EventID=${id}&ReportID=7&Auto=1">Shirt Sizes</a></td><td></td></tr></tbody></table></div><div id="CurrentEvents">${PAGES[5]}</div>`, json: async () => ({ d: '[]' }) };
      }
      overlapped ||= running++ > 0;
      await new Promise((r) => setTimeout(r, 0));
      running--;
      if (init?.method !== 'POST') return { ok: true, text: async () => '<form id="Form1"><input name="__VIEWSTATE" value="v"></form>' };
      asked.push([id, init.body.get('__VIEWSTATE'), init.body.get('ctl00$MainContent$btnExport')]);
      return { ok: true, headers: { get: () => (files[id] ? 'text/csv' : 'text/html') }, arrayBuffer: async () => new TextEncoder().encode(files[id] || '<html>') };
    };
  });
  const getReport = async () => {
    await open({ pins });
    press('Combined reports');
    const pick = $('select');
    pick.value = '7';
    pick.dispatchEvent(new Event('change'));
    press('Get report');
    await settle(); await settle();
  };

  it('puts every event in one file, matching columns by name', async () => {
    const events = [{ id: '6', title: 'Greendale Regional - FRC' }, { id: '5', title: 'Pawnee Regional - FRC' }];
    const { rows, count } = await window.VCT_REPORTS.getCombined(events, '7');
    expect(count).toBe(3);
    expect(rows.slice(-4)).toEqual([
      ['Event', 'Role', 'Last Name', 'Shirt Size', 'New Column'],
      ['Greendale Regional - FRC', 'Emcee', 'Zoë', 'L', 'x'],
      ['Greendale Regional - FRC', 'Queuer', 'Sample', 'S', 'y'],
      ['Pawnee Regional - FRC', 'Referee', 'Tester, Jr', 'M', ''],
    ]);
    expect(asked).toEqual([['6', 'v', 'Export'], ['5', 'v', 'Export']]);
    expect(overlapped).toBe(false); // one report at a time

    // The file keeps VMS's warning, drops one event's coordinators, and opens in the VC Tools Report Viewer.
    const csv = window.VCT_REPORTS.toCsv(rows);
    expect(csv).toContain('WARNING');
    expect(csv).not.toContain('Pat Example');
    const parsed = readReport(window.VCT_COMMON.parseCsv(csv.slice(1)));
    expect(parsed.meta.event).toBe('2 events combined - FRC');
    expect(parsed.headers).toEqual(['Event', 'Role', 'Last Name', 'Shirt Size', 'New Column']);
  });

  it('leaves out an event when VMS sends the wrong report or none', async () => {
    files[5] = files[6];
    await getReport();
    expect($('.vct-m-banner').textContent).toContain('2 rows from 1 event, 1 missing');
    expect($$('.vct-m-changes tr').map((r) => r.textContent)).toContain('Pawnee RegionalLeft out: VMS sent a different event’s report');
  });

  it('stores nothing, shows no one’s details, and clears the rows after one export', async () => {
    const saved = [];
    URL.createObjectURL = (b) => { saved.push(b); return 'blob:x'; };
    URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = () => {};
    await getReport();
    expect(document.body.textContent).not.toMatch(/Tester|Sample|Zoë/);
    press('Download CSV');
    expect(saved).toHaveLength(1);
    expect($$('button').filter((b) => /Download|Sheets/.test(b.textContent)).every((b) => b.disabled)).toBe(true);
    const kept = JSON.stringify(store) + JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage });
    expect(kept).not.toMatch(/Tester|Sample|Zoë/);
  });
});
