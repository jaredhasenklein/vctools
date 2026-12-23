// vms-enhance.js and settings.js are classic content scripts; load them into jsdom with a fake `chrome`.
// Pages here are synthetic and contain no volunteer data.
import { readFileSync, existsSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';

const SETTINGS = readFileSync('browser_extension/settings.js', 'utf8');
const COMMON = readFileSync('browser_extension/vms-common.js', 'utf8');
const ENHANCE = readFileSync('browser_extension/vms-enhance.js', 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 0));

let store;
let listeners;
beforeEach(() => {
  store = {};
  listeners = [];
  delete window.__vctEnhance;
  document.documentElement.className = '';
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => ({ ...store }),
        set: async (v) => { Object.assign(store, v); listeners.forEach((l) => l(v, 'sync')); },
      },
      onChanged: { addListener: (l) => listeners.push(l) },
    },
  };
  window.eval(SETTINGS);
  window.eval(COMMON);
});

async function loadPage(path, html, saved = {}) {
  Object.assign(store, saved);
  window.history.replaceState({}, '', path);
  document.body.innerHTML = html;
  window.eval(ENHANCE);
  await settle(); await settle();
}

describe('settings', () => {
  it('turns every feature on by default with colorblind-safe colors', () => {
    const s = window.VCT_SETTINGS.normalize({});
    expect(Object.values(s.features).every(Boolean)).toBe(true);
    expect(s.colorMode).toBe('custom');
    expect(s.colors).toEqual({ met: '#0072B2', notMet: '#E69F00' });
  });
  it('drops bad colors and pins', () => {
    const s = window.VCT_SETTINGS.normalize({ colors: { met: 'red' }, pins: { abc: { name: 'x' }, 12: { name: 'Regional' } } });
    expect(s.colors.met).toBe('#0072B2');
    expect(Object.keys(s.pins)).toEqual(['12']);
  });
  it('picks readable text on a background', () => {
    expect(window.VCT_SETTINGS.textOn('#ffffff')).toBe('#000000');
    expect(window.VCT_SETTINGS.textOn('#0072b2')).toBe('#ffffff');
  });
});

describe('vms-enhance', () => {
  it('puts each switch on <html> and follows changes from the menu', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=1', '');
    const html = document.documentElement;
    expect(html.classList.contains('vct-p-event')).toBe(true);
    expect(html.classList.contains('vct-f-improvedStyle')).toBe(true);
    await chrome.storage.sync.set({ features: { improvedStyle: false } });
    await settle();
    expect(html.classList.contains('vct-f-improvedStyle')).toBe(false);
    expect(html.classList.contains('vct-f-dashSearch')).toBe(true);
  });

  it('marks daily targets met and not met, with a day name', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=1',
      '<div class="dayFilled" style="background: #a0d468;">TH</div><div class="dayFilled" style="background: #ffce55;">SU</div>');
    const [met, notMet] = document.querySelectorAll('.dayFilled');
    expect(met.classList.contains('vct-met')).toBe(true);
    expect(met.title).toBe('Thursday: target met');
    expect(notMet.title).toBe('Sunday: target not met');
    expect(notMet.querySelector('.vct-mark').textContent).toBe('✗');
  });

  const eventPage = `
    <div id="CurrentEvents">
      <div id="groupHeader1" class="groupingOpen"><a class="grouping">Key Roles</a><span class="pull-right">4 Target | 1 Assigned</span></div>
      <div id="groupDetail1"><table class="EventRoleTable"><thead><tr><th>Event Role</th><th>Role Target</th><th>Total Volunteer Assignments</th><th>Unassigned Volunteer<br>Applicants</th></tr></thead>
        <tbody>
          <tr><td>Emcee</td><td>1</td><td>1</td><td>0</td></tr>
          <tr><td>Field Supervisor</td><td>2</td><td>0</td><td>3</td></tr>
          <tr><td>Queuer (Hidden)</td><td>1</td><td>0</td><td>0</td></tr>
        </tbody></table></div>
      <div id="groupHeader2" class="groupingOpen"><span class="pull-right">0 Target | 0 Assigned</span></div>
      <div id="groupDetail2"></div>
    </div>`;

  it('filters event roles and draws progress', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=1', eventPage);
    const chip = (t) => [...document.querySelectorAll('.vct-chip')].find((b) => b.textContent === t);
    const hidden = () => [...document.querySelectorAll('tbody tr')].filter((r) => r.classList.contains('vct-filtered')).map((r) => r.cells[0].textContent);

    chip('Needs volunteers').click();
    expect(hidden()).toEqual(['Emcee']);
    chip('Has applicants').click();
    expect(hidden()).toEqual(['Emcee', 'Queuer (Hidden)']);
    chip('Needs volunteers').click(); chip('Has applicants').click();
    chip('Hide hidden roles').click();
    expect(hidden()).toEqual(['Queuer (Hidden)']);
    chip('Key only').click();
    expect(document.getElementById('groupDetail2').classList.contains('vct-section-off')).toBe(true);

    expect(document.querySelector('#groupHeader1 .vct-progress > span').style.width).toBe('25%');
    expect(document.querySelectorAll('button:not([type="button"])')).toHaveLength(0);
  });

  it('searches and pins dashboard events', async () => {
    await loadPage('/VMS/', `
      <div><div id="groupHeader20" class="groupingOpen"></div>
      <div id="groupDetail20"><table id="EventsTable20"><thead><tr><th>Event Name</th><th>Start Date</th></tr></thead><tbody>
        <tr><td><a href="/VMS/Events/EventDetails.aspx?ID=11">Orange County Regional</a></td><td>3/1/2027</td></tr>
        <tr><td><a href="/VMS/Events/EventDetails.aspx?ID=22">Ventura Regional</a></td><td>3/8/2027</td></tr>
      </tbody></table></div></div>`);
    const input = document.querySelector('#vct-dash-search input');
    input.value = 'ventura';
    input.dispatchEvent(new Event('input'));
    expect([...document.querySelectorAll('tr.vct-nomatch')]).toHaveLength(1);
    expect(document.querySelector('#vct-dash-search .vct-count').textContent).toBe('1 of 2 events');

    document.querySelector('.vct-star[data-event="22"]').click();
    await settle(); await settle();
    expect(store.pins).toEqual({ 22: { name: 'Ventura Regional', start: '3/8/2027' } });
    expect(document.querySelector('#vct-pins a').textContent).toBe('Ventura Regional');
  });

  it('sorts and filters a report on screen', async () => {
    await loadPage('/VMS/Reports/ReportViewer.aspx?ReportID=7', `
      <table id="MainContent_gv"><tbody>
        <tr><th>Role</th><th>Date</th></tr>
        <tr><td>Referee</td><td>4/16/2027</td></tr>
        <tr><td>Emcee</td><td>4/15/2027</td></tr>
        <tr><td>Judge</td><td>4/17/2027</td></tr>
      </tbody></table>`);
    const order = () => [...document.querySelectorAll('#MainContent_gv td:first-child')].map((c) => c.textContent);
    const [roleTh, dateTh] = document.querySelectorAll('th');
    dateTh.click();
    expect(order()).toEqual(['Emcee', 'Referee', 'Judge']);
    roleTh.click(); roleTh.click();
    expect(order()).toEqual(['Referee', 'Judge', 'Emcee']);
    roleTh.click();
    expect(order()).toEqual(['Referee', 'Emcee', 'Judge']);
    expect(document.querySelector('#vct-report-bar .vct-count').textContent).toBe('3 rows');
    expect(document.querySelector('.vct-report-scroll > #MainContent_gv')).not.toBeNull();
  });
});

describe('top bar and resources', () => {
  const shell = (body) => `
    <form id="Form1">
      <header><a href="/VMS/Default.aspx">My Dashboard</a><a href="/VMS/VolunteerFinder.aspx">Volunteer Finder</a>
        <a>Help</a><ul><li><a href="https://www.youtube.com/playlist">VMS Tutorials</a></li><li><a href="https://www.firstinspires.org/guide.pdf">User Guide</a></li></ul>
        <div class="pull-right"><a>Hello, Tester</a></div><div id="UserNameET"><div><a href="mailto:volunteer@example.org">Feedback</a></div><div><a id="out" href="javascript:void(0)">Log Out</a></div></div>
      </header>
      <div class="pageTitle"><div class="breadcrumbs pull-left"><a href="/VMS/Default.aspx">My Dashboard</a><a href="/VMS/Events/EventDetails.aspx?ID=5">Ventura Regional</a></div>
        <div class="col-xs-4 pull-right"><div><input id="SearchTextBox"><a class="searchButton"></a></div></div><h1>Referee</h1></div>
      ${body}
    </form>`;

  it('builds a page-aware bar, moves the search into it, and offers Log Out', async () => {
    await loadPage('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=9', shell('<div id="groupHeader1"></div><div id="groupHeader2"></div>'));
    const bar = document.getElementById('vct-topbar');
    expect(bar.querySelector('.vct-crumbs').textContent).toContain('Ventura Regional');
    expect(bar.querySelector('.vct-crumb-here').textContent).toBe('Referee');
    expect(bar.querySelector('#SearchTextBox')).not.toBeNull();
    expect([...bar.querySelectorAll('#vct-context .vct-chip')].map((b) => b.textContent)).toEqual(['Applicants', 'Schedule']);
    // Log Out is a postback: the bar asks vms-page-bridge.js (page context) to click VMS's own link.
    window.eval(readFileSync('browser_extension/vms-page-bridge.js', 'utf8'));
    let loggedOut = false;
    document.getElementById('out').addEventListener('click', (e) => { e.preventDefault(); loggedOut = true; });
    const account = [...bar.querySelectorAll('.vct-menu')].find((m) => m.textContent.includes('Account'));
    [...account.querySelectorAll('button')].find((b) => b.textContent === 'Log Out').click();
    expect(loggedOut).toBe(true);
    // Feedback is an ordinary link and stays one.
    expect([...account.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Feedback']);
    // Turning the bar off puts the search back where VMS had it.
    await chrome.storage.sync.set({ features: { topBar: false } });
    await settle(); await settle();
    expect(document.querySelector('.pageTitle #SearchTextBox')).not.toBeNull();
  });

  it('shows the resources card with the Help links until it is dismissed', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=5', shell(''));
    const card = document.getElementById('vct-resources');
    expect([...card.querySelectorAll('li a')].map((a) => a.textContent)).toEqual(['VMS Tutorials', 'User Guide']);
    const never = card.querySelector('input[type="checkbox"]');
    never.checked = true;
    never.dispatchEvent(new Event('change'));
    await settle(); await settle();
    expect(store.resourcesDismissed).toBe(true);
    expect(document.documentElement.classList.contains('vct-resources-dismissed')).toBe(true);
  });

  it('lists only the programs this user has on the dashboard', async () => {
    await loadPage('/VMS/', shell(`<div><div id="groupHeader20" class="groupingOpen"><a class="grouping">FIRST LEGO League</a><span class="pull-right">11 events</span></div>
      <div id="groupDetail20"><table id="EventsTable20"><thead><tr><th>Event Name</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table></div></div>`));
    expect([...document.querySelectorAll('#vct-context .vct-chip')].map((b) => b.textContent)).toEqual(['FIRST LEGO League11']);
  });
});

describe('event page header and report cards', () => {
  const page = `
    <form id="Form1">
      <header></header>
      <div class="pageTitle"><h1>Event Details</h1></div>
      <section>
        <div class="secondarySection"><div class="container"><div class="row"><h2>Ventura Regional - FRC</h2><div><span>Ventura, CA</span></div><div><span>March 8 - 10, 2027</span></div></div></div></div>
        <ul id="EventDetailTabs"><li class="active"><a id="CurrentEventsTab">Assignments</a></li><li><a id="ReportsTab">All Reports</a></li></ul>
        <div id="Reports"><div id="ReportTableDiv"><table><thead><tr><th>Reports</th><th>Report Description</th></tr></thead><tbody>
          <tr><td><a href="/VMS/Reports/ReportViewer.aspx?ReportID=23">Name Badges<span class="vc-tools-star"> ✨</span></a></td><td>First name and role for badges.</td></tr>
          <tr><td><a href="/VMS/Reports/ReportViewer.aspx?ReportID=7">Shirt Sizes</a></td><td>Shirt size for each volunteer.</td></tr>
        </tbody></table></div></div>
      </section>
    </form>`;

  it('puts the event name and details in the bar, with the tabs as a sub-header', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=5', page);
    expect(document.querySelector('.vct-event-name').textContent).toBe('Ventura Regional - FRC');
    expect(document.querySelector('.vct-event-meta').textContent).toBe('Ventura, CA  ·  March 8 - 10, 2027');
    const subtabs = [...document.querySelectorAll('.vct-subtab')];
    expect(subtabs.map((b) => b.textContent)).toEqual(['Assignments', 'All Reports']);
    let clicked = false;
    document.getElementById('ReportsTab').addEventListener('click', () => { clicked = true; });
    window.scrollTo = () => {};
    subtabs[1].click();
    expect(clicked).toBe(true);
  });

  it('turns the report list into cards with icons, names, descriptions, and ✨', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=5', page);
    const cards = [...document.querySelectorAll('#vct-report-cards .vct-card')];
    expect(cards.map((c) => c.querySelector('.vct-card-name').textContent)).toEqual(['Name Badges ✨', 'Shirt Sizes']);
    expect(cards[1].querySelector('.vct-card-desc').textContent).toBe('Shirt size for each volunteer.');
    expect(cards[0].getAttribute('href')).toContain('ReportID=23');
  });
});

describe('role flyouts and volunteer tabs', () => {
  it('moves the role target and applications toggle into flyouts on the role row', async () => {
    await loadPage('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=9', `
      <form id="Form1"><header></header>
        <div class="pageTitle"><div class="breadcrumbs"><a href="/VMS/Events/EventDetails.aspx?ID=5">Ventura Regional</a></div><h1>Referee</h1></div>
        <div class="secondarySection"><div class="container"><div class="row">
          <div class="col-xs-8"><h2>Ventura Regional - FRC</h2><p><span>Ventura, CA</span></p></div>
          <div class="col-xs-8"><div class="pull-right">
            <div class="col-xs-16 pull-right"><div><div class="col-xs-3"></div><div class="col-xs-3"><label id="TargetAssignmentsLabel">2</label><input id="TargetAssignmentTextBox"></div><div class="col-xs-10"><span>Role Target <a id="EditTargetLink">edit</a></span></div></div></div>
            <label>Allow volunteers to apply for this role</label>
            <div id="HideInVIMSButton" class="btn-group"><input id="HideInVIMSButton_CheckBox" type="checkbox" checked></div>
          </div></div>
        </div></div></div>
      </form>`);
    const [target, apply] = document.querySelectorAll('#vct-topbar .vct-flyout');
    expect(target.querySelector('summary').textContent).toBe('Target2▾');
    expect(target.querySelector('#TargetAssignmentsLabel')).not.toBeNull();
    expect(apply.querySelector('summary').textContent).toBe('ApplicationsOpen▾');
    expect(apply.querySelector('#HideInVIMSButton_CheckBox')).not.toBeNull();
    // Switching the bar off puts VMS's controls back on the page.
    await chrome.storage.sync.set({ features: { topBar: false } });
    await settle(); await settle();
    expect(document.querySelector('.secondarySection #TargetAssignmentsLabel')).not.toBeNull();
  });

  it('remembers a volunteer tab click so the reloaded page scrolls to the tabs', async () => {
    await loadPage('/VMS/Volunteers/VolunteerDetails.aspx?PeopleID=1', `
      <form id="Form1"><header></header><div class="pageTitle"><h1>Volunteer Details</h1></div>
        <div class="secondarySection"><div class="container"><div class="row"><h2>Sample Person</h2></div></div></div>
        <div class="tabContainer"><ul class="nav nav-tabs"><li class="active"><a id="MainContent_CurrentAssignmentLinkButton">Current Assignments</a></li></ul></div>
      </form>`);
    window.eval(readFileSync('browser_extension/vms-page-bridge.js', 'utf8'));
    let clicked = false;
    document.getElementById('MainContent_CurrentAssignmentLinkButton').addEventListener('click', () => { clicked = true; });
    document.querySelector('#vct-topbar .vct-subtab').click();
    expect(clicked).toBe(true);
    expect(sessionStorage.getItem('vct-scroll-tabs')).toBe('1');
  });
});

describe('event switcher', () => {
  const page = (h1 = 'Referee', crumb = '<a href="/VMS/Events/EventDetails.aspx?ID=5">Ventura Regional</a>') => `
    <form id="Form1"><header></header>
      <div class="pageTitle"><div class="breadcrumbs"><a href="/VMS/Default.aspx">My Dashboard</a>${crumb}</div><h1>${h1}</h1></div>
      <div class="secondarySection"><div class="container"><div class="row"><div class="col-xs-8"><h2>Heading</h2></div></div></div></div>
    </form>`;
  const dashboard = `
    <div id="groupHeader9"><a class="grouping">FIRST Tech Challenge</a></div>
    <table id="EventsTable9"><thead><tr><th>Event Name</th><th>Start Date</th></tr></thead><tbody><tr><td><a href="/VMS/Events/EventDetails.aspx?ID=7">Agrestic Qualifier</a></td><td>1/9/2027</td></tr></tbody></table>
    <div id="groupHeader5"><a class="grouping">FIRST Robotics Competition</a></div>
    <table id="EventsTable5"><thead><tr><th>Event Name</th><th>Start Date</th></tr></thead><tbody>
      <tr><td><a href="/VMS/Events/EventDetails.aspx?ID=5">Ventura Regional</a></td><td>3/8/2027</td></tr>
      <tr><td><a href="/VMS/Events/EventDetails.aspx?ID=6">Orange County Regional</a></td><td>3/1/2027</td></tr></tbody></table>`;
  const pins = { 5: { name: 'Ventura Regional', start: '3/8/2027' }, 6: { name: 'Orange County Regional', start: '3/1/2027' } };
  let fetched;
  beforeEach(() => {
    sessionStorage.clear();
    fetched = [];
    globalThis.fetch = window.fetch = async (u) => {
      fetched.push(new URL(u).pathname);
      return { ok: true, text: async () => (/Default/.test(u) ? dashboard : '') };
    };
  });
  const open = async () => {
    const d = document.querySelector('.vct-switch');
    d.open = true;
    d.dispatchEvent(new Event('toggle'));
    await settle(); await settle(); await settle();
    return d;
  };
  const links = (d) => [...d.querySelectorAll('.vct-switch-list a')].filter((a) => !a.hidden);
  const at = (a) => a.getAttribute('href').replace(location.origin, '');

  it('lists pinned events on a role page and changes only the event ID', async () => {
    await loadPage('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39', page(), { pins });
    fetched = [];
    const d = await open();
    expect(links(d).map(at)).toEqual(['/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39', '/VMS/Roles/RoleScheduling.aspx?ID=6&RoleID=39']);
    expect(links(d)[0].getAttribute('aria-current')).toBe('true');
    expect(fetched).toEqual([]); // pins never load the dashboard
    d.querySelector('.vct-switch-toggle').click();
    await settle(); await settle(); await settle();
    // This event's program comes first.
    expect(links(d).map((a) => a.title)).toEqual(['Ventura Regional', 'Orange County Regional', 'Agrestic Qualifier']);
    const search = d.querySelector('input');
    search.value = 'agrestic';
    search.dispatchEvent(new Event('input'));
    expect(links(d).map((a) => a.title)).toEqual(['Agrestic Qualifier']);
    d.querySelector('.vct-switch-toggle').click();
    await settle();
    expect(links(d)).toHaveLength(2);
  });

  it('links the event name back to the event, with the menu on the arrow only', async () => {
    await loadPage('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39', page(), { pins });
    const wrap = document.querySelector('.vct-switch-event');
    const name = wrap.querySelector('a.vct-switch-name-here');
    expect(at(name)).toBe('/VMS/Events/EventDetails.aspx?ID=5');
    expect(name.closest('summary')).toBeNull();
    expect(wrap.querySelector('summary').textContent).toBe('');
    expect(wrap.querySelector('summary').getAttribute('aria-label')).toContain('Switch event');
  });

  it('links the event name on the event page too', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=5', page('Event Details', ''), { pins });
    expect(at(document.querySelector('.vct-switch-event a.vct-switch-name-here'))).toBe('/VMS/Events/EventDetails.aspx?ID=5');
  });

  it('lists all events when none are pinned, and loads the dashboard once', async () => {
    await loadPage('/VMS/Events/EventDetails.aspx?ID=5', page('Event Details', ''));
    const d = await open();
    expect(links(d)).toHaveLength(3);
    expect(d.querySelector('.vct-switch-toggle').hidden).toBe(true);
    await open();
    expect(fetched.filter((p) => /Default/.test(p))).toHaveLength(1);
  });

  it('keeps the report, and sends volunteer pages to the event itself', async () => {
    await loadPage('/VMS/Reports/ReportViewer.aspx?EventID=5&ReportID=7&Auto=1', page('Shirt Sizes'), { pins });
    expect(at(links(await open())[1])).toBe('/VMS/Reports/ReportViewer.aspx?EventID=6&ReportID=7&Auto=1');
    delete window.__vctEnhance;
    document.documentElement.className = '';
    await loadPage('/VMS/Volunteers/VolunteerDetails.aspx?ID=5&RoleID=39&PeopleID=1', page('Volunteer Details'), { pins });
    expect(at(links(await open())[1])).toBe('/VMS/Events/EventDetails.aspx?ID=6');
  });

  it('lists roles still below target, then all roles, changing only the role', async () => {
    const row = (id, name, target, assigned) => `<tr><td><a href="/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=${id}">${name}</a></td><td>${target}</td><td>${assigned}</td></tr>`;
    const table = (n, rows) => `<div id="groupDetail${n}"><table class="EventRoleTable"><thead><tr><th>Event Role</th><th>Role Target</th><th>Total Volunteer<br>Assignments</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    let assigned = 0;
    globalThis.fetch = window.fetch = async () => ({ ok: true, text: async () => `<div id="CurrentEvents">${table(1, row(39, 'Referee', 1, 1) + row(40, 'Emcee', 2, assigned))}${table(2, row(41, 'Queuer', 4, 3))}</div>` });
    await loadPage('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39', page());
    const d = document.querySelector('.vct-switch-role .vct-switch');
    const reopen = async () => { d.open = true; d.dispatchEvent(new Event('toggle')); await settle(); await settle(); await settle(); };
    await reopen();
    expect(links(d).map((a) => a.textContent)).toEqual(['Emcee0 of 2 assigned', 'Queuer3 of 4 assigned']);
    expect(at(links(d)[0])).toBe('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=40');
    d.querySelector('.vct-switch-toggle').click();
    await settle(); await settle(); await settle();
    expect(links(d).map((a) => a.title)).toEqual(['Emcee', 'Referee', 'Queuer']);
    expect(links(d)[1].getAttribute('aria-current')).toBe('true');
    // Counts are read again each time, so a role filled since then drops off the short list.
    assigned = 2;
    await reopen();
    expect(links(d).map((a) => a.title)).toEqual(['Queuer']);
  });

  it('keeps Custom=1 on links to custom roles, and drops it for the rest', async () => {
    const row = (q, name) => `<tr><td><a href="/VMS/Roles/RoleScheduling.aspx?ID=5&${q}">${name}</a></td><td>2</td><td>0</td></tr>`;
    globalThis.fetch = window.fetch = async () => ({ ok: true, text: async () => `<div id="CurrentEvents"><table class="EventRoleTable"><thead><tr><th>Event Role</th><th>Role Target</th><th>Total Volunteer Assignments</th></tr></thead><tbody>${row('RoleID=39', 'Referee')}${row('RoleID=39&Custom=1', 'Snack Captain')}</tbody></table></div>` });
    await loadPage('/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39&Custom=1', page('Snack Captain'));
    await settle(); await settle();
    expect([...document.querySelectorAll('#vct-role-nav a')].map(at)).toEqual(['/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39']);
    const d = document.querySelector('.vct-switch-role .vct-switch');
    d.open = true; d.dispatchEvent(new Event('toggle')); await settle(); await settle(); await settle();
    expect(links(d).map(at)).toEqual(['/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39', '/VMS/Roles/RoleScheduling.aspx?ID=5&RoleID=39&Custom=1']);
    expect(links(d).map((a) => a.getAttribute('aria-current'))).toEqual([null, 'true']);
  });

  it('explains on the event page when the role was missing there', async () => {
    sessionStorage.setItem('vct-role-missing', JSON.stringify({ eventId: '6', roleName: 'Referee' }));
    await loadPage('/VMS/Events/EventDetails.aspx?ID=6', page('Event Details', ''));
    expect(document.getElementById('vct-note').textContent).toContain('Referee');
    expect(sessionStorage.getItem('vct-role-missing')).toBeNull();
  });
});

describe('popup', () => {
  it('is wired in the manifest and its files exist', () => {
    const m = JSON.parse(readFileSync('browser_extension/manifest.json', 'utf8'));
    expect(m.action.default_popup).toBe('popup.html');
    for (const f of ['popup.html', 'popup.js', 'popup.css']) expect(existsSync(`browser_extension/${f}`), f).toBe(true);
  });
});
