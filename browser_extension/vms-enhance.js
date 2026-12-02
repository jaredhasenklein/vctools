// Runs on every VMS page (document_start). Applies the features switched on in the
// toolbar menu. Each feature is a class on <html> (see vms-enhance.css), so turning a
// switch off in the menu takes effect right away without reloading.
//
// Privacy: this script never reads, stores, or sends volunteer data. On pages that list
// people it touches only structure (tabs, buttons, headers). The one page it fetches is
// the event page, to read role names and IDs for the previous/next role links.

(async function () {
  if (window.__vctEnhance) return;
  window.__vctEnhance = true;

  const S = globalThis.VCT_SETTINGS;
  const root = document.documentElement;
  const path = location.pathname.toLowerCase();
  const PAGE =
    path.includes('/events/eventdetails.aspx') ? 'event'
      : path.includes('/roles/rolescheduling.aspx') ? 'role'
        : path.includes('/volunteers/volunteerdetails.aspx') ? 'person'
          : path.includes('/reports/reportviewer.aspx') ? 'report'
            : /^\/vms\/?(default\.aspx)?$/.test(path) ? 'dash' : 'other';

  let settings = S.normalize({});
  root.classList.add(`vct-p-${PAGE}`);

  // Loading indicator first, so it covers the page while it is still arriving.
  setupLoading();

  settings = await S.load();
  applySettings();
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'sync') return;
    settings = await S.load();
    applySettings();
    renderPins();
    if (settings.features.rolePrevNext) loadRoleNav();
  });


  // ---------------------------------------------------------------- settings
  function applySettings() {
    for (const c of [...root.classList]) if (c.startsWith('vct-f-')) root.classList.remove(c);
    for (const [k, on] of Object.entries(settings.features)) if (on) root.classList.add(`vct-f-${k}`);
    const custom = settings.colorMode === 'custom';
    root.classList.toggle('vct-colors-custom', custom);
    const { met, notMet } = settings.colors;
    root.style.setProperty('--vct-met', met);
    root.style.setProperty('--vct-notmet', notMet);
    root.style.setProperty('--vct-met-text', S.textOn(met));
    root.style.setProperty('--vct-notmet-text', S.textOn(notMet));
  }

  function onReady() {
    if (PAGE === 'other' && document.querySelector('table[id^="EventsTable"]')) {
      root.classList.replace('vct-p-other', 'vct-p-dash');
    }
    const page = root.classList.contains('vct-p-dash') ? 'dash' : PAGE;
    const run = (fn) => { try { fn(); } catch (e) { console.warn('VC Tools:', fn.name, e); } };
    run(markDailyTargets);
    run(addBackToEvent);
    if (page === 'dash') { run(dashSearch); run(dashPins); }
    if (page === 'event') { run(eventBar); run(eventProgress); }
    if (page === 'role') { run(roleButtons); run(roleTabs); run(loadRoleNav); }
    if (page === 'person') run(personPage);
    if (page === 'report') run(reportTools);
  }

  // ---------------------------------------------------------------- helpers
  function el(tag, props = {}, ...kids) {
    const n = Object.assign(document.createElement(tag), props);
    for (const k of kids) n.append(k);
    return n;
  }
  /** A button that never submits VMS's form (every VMS page is one big form). */
  function button(text, props = {}) {
    return el('button', { type: 'button', textContent: text, ...props });
  }
  const norm = (s) => (s || '').replace(/\s+/g, '').toLowerCase();
  /** Column index by header text, so a reordered or renamed-elsewhere table still works. */
  function colIndex(table, name) {
    const heads = [...table.querySelectorAll('thead th')];
    return heads.findIndex((th) => norm(th.textContent) === norm(name));
  }
  const num = (td) => {
    const n = parseInt((td?.textContent || '').trim(), 10);
    return Number.isNaN(n) ? 0 : n;
  };

  // ---------------------------------------------------------------- loading
  function setupLoading() {
    const box = el('div', { id: 'vct-loading', className: 'vct-on' });
    box.setAttribute('aria-hidden', 'true');
    box.append(el('div', { className: 'vct-bar' }), el('div', { className: 'vct-card' }, el('span', { className: 'vct-spin' }), 'Loading from VMS…'));
    root.append(box);
    const hide = () => box.classList.remove('vct-on');
    let timer;
    const show = () => {
      box.classList.add('vct-on');
      clearTimeout(timer);
      timer = setTimeout(hide, 20000); // never strand it (e.g. a download that keeps the page)
    };
    document.addEventListener('DOMContentLoaded', hide);
    window.addEventListener('pageshow', hide);
    if (document.readyState !== 'loading') hide();

    // Exports and mail links fire beforeunload but keep this page open; skip those.
    let skipUntil = 0;
    const SKIP = '[id*="Export" i], [id*="Download" i], a[download], a[href^="mailto:"], a[target="_blank"]';
    document.addEventListener('click', (e) => {
      if (e.target.closest?.(SKIP)) skipUntil = Date.now() + 1500;
    }, true);
    window.addEventListener('beforeunload', () => { if (Date.now() > skipUntil) show(); });
  }

  // ---------------------------------------------------------------- daily target
  const DAY_NAMES = { M: 'Monday', T: 'Tuesday', W: 'Wednesday', TH: 'Thursday', F: 'Friday', S: 'Saturday', SU: 'Sunday' };
  function markDailyTargets() {
    for (const d of document.querySelectorAll('.dayFilled')) {
      if (d.dataset.vct) continue;
      const style = (d.getAttribute('style') || '').toLowerCase();
      const met = style.includes('a0d468') ? true : style.includes('ffce55') ? false : null;
      if (met === null) continue;
      d.dataset.vct = '1';
      const letter = d.textContent.trim().toUpperCase();
      d.classList.add(met ? 'vct-met' : 'vct-notmet');
      d.title = `${DAY_NAMES[letter] || letter}: target ${met ? 'met' : 'not met'}`;
      d.append(el('span', { className: 'vct-mark', textContent: met ? '✓' : '✗' }));
    }
  }

  // ---------------------------------------------------------------- back to event
  function eventLink() {
    return [...document.querySelectorAll('.breadcrumbs a')].find((a) => /eventdetails\.aspx/i.test(a.pathname));
  }
  function addBackToEvent() {
    if (PAGE !== 'role' && PAGE !== 'report') return;
    const link = eventLink();
    if (!link) return;
    document.body.append(el('a', { id: 'vct-back', href: link.href, textContent: '← Back to event' }));
    document.addEventListener('keydown', (e) => {
      if (!e.altKey || e.key.toLowerCase() !== 'e' || !settings.features.backToEvent) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      location.href = link.href;
    });
  }

  // ---------------------------------------------------------------- dashboard
  function dashTables() {
    return [...document.querySelectorAll('table[id^="EventsTable"]')];
  }
  function dashContainer() {
    return document.querySelector('[id^="groupHeader"]')?.parentElement;
  }

  function dashSearch() {
    const host = dashContainer();
    if (!host) return;
    const input = el('input', { type: 'search', className: 'vct-input', placeholder: 'Search your events by name' });
    input.setAttribute('aria-label', 'Search events');
    const count = el('span', { className: 'vct-count' });
    host.before(el('div', { id: 'vct-dash-search', className: 'vct-toolbar' }, input, count));
    // Enter in a VMS text box submits the page form; stop that.
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });

    const rows = dashTables().flatMap((t) => [...t.tBodies[0].rows]);
    const update = () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const r of rows) {
        const hit = !q || (r.cells[0]?.textContent || '').toLowerCase().includes(q);
        r.classList.toggle('vct-nomatch', !hit);
        if (hit) shown++;
      }
      for (const t of dashTables()) {
        const detail = t.closest('[id^="groupDetail"]');
        const header = detail && document.getElementById(detail.id.replace('groupDetail', 'groupHeader'));
        const empty = !!q && ![...t.tBodies[0].rows].some((r) => !r.classList.contains('vct-nomatch'));
        detail?.classList.toggle('vct-group-empty', empty);
        header?.classList.toggle('vct-group-empty', empty);
      }
      count.textContent = q ? `${shown} of ${rows.length} events` : `${rows.length} events`;
    };
    input.addEventListener('input', update);
    update();
  }

  function eventIdFrom(a) {
    return a ? new URL(a.href, location.href).searchParams.get('ID') : null;
  }

  function dashPins() {
    const host = dashContainer();
    if (!host) return;
    const box = el('div', { id: 'vct-pins' });
    (document.getElementById('vct-dash-search') || host).before(box);
    for (const t of dashTables()) {
      const startCol = colIndex(t, 'Start Date');
      for (const r of t.tBodies[0].rows) {
        const a = r.cells[0]?.querySelector('a');
        const id = eventIdFrom(a);
        if (!id || r.querySelector('.vct-star')) continue;
        const star = button('☆', { className: 'vct-star' });
        star.dataset.event = id;
        star.addEventListener('click', async () => {
          const pins = { ...settings.pins };
          if (pins[id]) delete pins[id];
          else pins[id] = { name: a.textContent.trim(), start: startCol >= 0 ? r.cells[startCol].textContent.trim() : '' };
          await S.save({ pins });
        });
        r.cells[0].prepend(star);
      }
    }
    renderPins();
  }

  function renderPins() {
    for (const s of document.querySelectorAll('.vct-star')) {
      const on = !!settings.pins[s.dataset.event];
      s.textContent = on ? '★' : '☆';
      s.setAttribute('aria-pressed', String(on));
      s.title = on ? 'Unpin this event' : 'Pin this event to the top';
    }
    const box = document.getElementById('vct-pins');
    if (!box) return;
    box.replaceChildren();
    const pins = Object.entries(settings.pins);
    if (!pins.length) return;
    const list = el('ul');
    for (const [id, p] of pins) {
      const url = new URL('/VMS/Events/EventDetails.aspx', location.origin);
      url.searchParams.set('ID', id);
      list.append(el('li', {}, el('a', { href: url.href, textContent: p.name }), el('span', { className: 'vct-pin-date', textContent: p.start })));
    }
    box.append(el('h3', { textContent: '★ Pinned events' }), list);
  }

  // ---------------------------------------------------------------- event page
  function eventBar() {
    const pane = document.getElementById('CurrentEvents');
    const keyHeader = document.getElementById('groupHeader1');
    if (!pane || !keyHeader) return;
    const nonKeyHeader = document.getElementById('groupHeader2');
    for (const h of [keyHeader, nonKeyHeader]) if (h) h.style.scrollMarginTop = '56px';

    const jump = (h) => () => h?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const jumpBox = el('div', { className: 'vct-jump' },
      button('Key roles', { className: 'vct-chip', onclick: jump(keyHeader) }),
      button('Non-key roles', { className: 'vct-chip', onclick: jump(nonKeyHeader) }));

    const state = { needs: false, applicants: false, keyOnly: false, hideHidden: false };
    const chip = (label, key) => {
      const b = button(label, { className: 'vct-chip' });
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        state[key] = !state[key];
        b.setAttribute('aria-pressed', String(state[key]));
        filter();
      });
      return b;
    };
    const filterBox = el('div', { className: 'vct-filters' },
      el('span', { className: 'vct-count', textContent: 'Show:' }),
      chip('Needs volunteers', 'needs'),
      chip('Has applicants', 'applicants'),
      chip('Key only', 'keyOnly'),
      chip('Hide hidden roles', 'hideHidden'));

    keyHeader.before(el('div', { id: 'vct-event-bar', className: 'vct-toolbar' }, jumpBox, el('span', { className: 'vct-sep' }), filterBox));

    const tables = [...pane.querySelectorAll('table.EventRoleTable')];
    function filter() {
      for (const t of tables) {
        const target = colIndex(t, 'Role Target');
        const assigned = colIndex(t, 'Total Volunteer Assignments');
        const waiting = colIndex(t, 'Unassigned Volunteer Applicants');
        for (const r of t.tBodies[0].rows) {
          let hide = false;
          if (state.needs && target >= 0 && assigned >= 0) hide ||= num(r.cells[assigned]) >= num(r.cells[target]);
          if (state.applicants && waiting >= 0) hide ||= num(r.cells[waiting]) === 0;
          if (state.hideHidden) hide ||= /\(hidden\)/i.test(r.cells[0]?.textContent || '');
          r.classList.toggle('vct-filtered', hide);
        }
      }
      for (const id of ['groupHeader2', 'groupDetail2']) document.getElementById(id)?.classList.toggle('vct-section-off', state.keyOnly);
    }
  }

  function eventProgress() {
    for (const h of document.querySelectorAll('#CurrentEvents [id^="groupHeader"]')) {
      const span = h.querySelector('.pull-right');
      const m = span?.textContent.match(/(\d+)\s*Target\s*\|\s*(\d+)\s*Assigned/i);
      if (!m || span.querySelector('.vct-progress')) continue;
      const target = +m[1];
      const assigned = +m[2];
      const pct = target ? Math.min(100, Math.round((assigned / target) * 100)) : 0;
      const bar = el('span', { className: 'vct-progress', title: `${pct}% of target assigned` }, el('span'));
      bar.firstChild.style.width = `${pct}%`;
      span.append(bar);
    }
  }

  // ---------------------------------------------------------------- role page
  function roleButtons() {
    const icons = { AddToScheduleButton: '＋', AssignAsNeededButton: '⇢', HideFromRoleButton: '⊘', HideFromEventButton: '⛔' };
    for (const [id, icon] of Object.entries(icons)) {
      const b = document.getElementById(id);
      if (!b || b.querySelector('.vct-icon')) continue;
      const i = el('span', { className: 'vct-icon', textContent: icon });
      i.setAttribute('aria-hidden', 'true');
      b.prepend(i);
    }
    const hideRole = document.getElementById('HideFromRoleButton');
    if (hideRole && !hideRole.previousElementSibling?.classList.contains('vct-btn-sep')) {
      hideRole.before(el('span', { className: 'vct-btn-sep' }));
    }
    for (const id of ['HideFromRoleButton', 'HideFromEventButton']) {
      document.getElementById(id)?.setAttribute('title', 'Hidden volunteers can only come back by being assigned');
    }
  }

  function roleTabs() {
    const tabs = [...document.querySelectorAll('#applicantTabs > li > a')];
    const update = () => {
      for (const a of tabs) a.classList.toggle('vct-empty', /\(\s*0\s*\)/.test(a.textContent));
    };
    update();
    // VMS updates the counts as applicants move between tabs.
    new MutationObserver(update).observe(document.getElementById('applicantTabs') || document.body, { subtree: true, characterData: true, childList: true });
  }

  let roleNavLoading = false;
  async function loadRoleNav() {
    if (PAGE !== 'role' || !settings.features.rolePrevNext || roleNavLoading) return;
    roleNavLoading = true;
    const params = new URL(location.href).searchParams;
    const eventId = params.get('ID');
    const roleId = params.get('RoleID');
    const title = document.querySelector('h1');
    if (!eventId || !roleId || !title) return;
    const nav = el('div', { id: 'vct-role-nav' });
    title.after(nav);

    const key = `vct-roles-${eventId}`;
    let roles;
    try {
      const cached = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (cached && Date.now() - cached.at < 10 * 60 * 1000) roles = cached.roles;
    } catch { /* storage unavailable */ }
    if (!roles) {
      const url = new URL('/VMS/Events/EventDetails.aspx', location.origin);
      url.searchParams.set('ID', eventId);
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) return;
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      // Role names and IDs only, in the order the event page lists them.
      // VMS sorts each table by role name in the browser, so match that order: Key roles A to Z, then Non-key.
      roles = [...doc.querySelectorAll('#CurrentEvents table.EventRoleTable')].flatMap((t) =>
        [...t.querySelectorAll('tbody tr td:first-child a')]
          .map((a) => ({ id: new URL(a.getAttribute('href'), location.href).searchParams.get('RoleID'), name: a.textContent.trim() }))
          .filter((r) => r.id)
          .sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' })));
      try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), roles })); } catch { /* ignore */ }
    }
    const i = roles.findIndex((r) => r.id === roleId);
    if (i < 0) return;
    const link = (r, label) => {
      if (!r) return el('span', { className: 'vct-disabled', textContent: label });
      const url = new URL(location.href);
      url.searchParams.set('RoleID', r.id);
      return el('a', { href: url.href, textContent: label.replace('%', r.name) });
    };
    nav.append(link(roles[i - 1], '‹ %'), el('span', { className: 'vct-count', textContent: `Role ${i + 1} of ${roles.length}` }), link(roles[i + 1], '% ›'));
  }

  // ---------------------------------------------------------------- person page
  function personPage() {
    const tabs = document.querySelector('.tabContainer');
    const info = document.getElementById('groupHeader1');
    if (tabs && info && !document.getElementById('vct-person-jump')) {
      const a = el('a', { id: 'vct-person-jump', href: '#', textContent: 'Jump to assignments, history, and comments ↓' });
      a.addEventListener('click', (e) => { e.preventDefault(); tabs.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      info.before(a);
    }
    document.getElementById('MainContent_TeamAssociationsLinkButton')
      ?.setAttribute('title', 'FIRST says this tab is not working. Use Team Affiliation under Personal Information.');
  }

  // ---------------------------------------------------------------- reports
  function reportTools() {
    const table = document.getElementById('MainContent_gv');
    if (!table) return;
    const all = [...table.rows];
    const headerRow = all.find((r) => r.cells[0]?.tagName === 'TH');
    if (!headerRow) return;
    const cols = headerRow.cells.length;
    // Data rows only: skip pager or summary rows that span the table.
    const rows = all.filter((r) => r !== headerRow && r.cells.length === cols && r.cells[0].tagName === 'TD');
    rows.forEach((r, i) => { r.dataset.vctOrder = i; });
    const body = rows[0]?.parentElement;

    const input = el('input', { type: 'search', className: 'vct-input', placeholder: 'Filter rows' });
    input.setAttribute('aria-label', 'Filter report rows');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    const count = el('span', { className: 'vct-count' });
    table.before(el('div', { id: 'vct-report-bar', className: 'vct-toolbar' }, input, count));

    const update = () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const r of rows) {
        const hit = !q || r.textContent.toLowerCase().includes(q);
        r.classList.toggle('vct-nomatch', !hit);
        if (hit) shown++;
      }
      count.textContent = q ? `${shown} of ${rows.length} rows` : `${rows.length} rows`;
    };
    input.addEventListener('input', update);
    update();

    const dateVal = (s) => {
      const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      return m ? new Date(+m[3], m[1] - 1, +m[2]).getTime() : null;
    };
    const compare = (a, b) => {
      const da = dateVal(a); const db = dateVal(b);
      if (da !== null && db !== null) return da - db;
      const na = Number(a); const nb = Number(b);
      if (a !== '' && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
    };
    [...headerRow.cells].forEach((th, col) => {
      th.addEventListener('click', (e) => {
        if (!settings.features.reportSort || !body) return;
        if (e.target.closest('a')) e.preventDefault(); // VMS headers are not sort links, but be safe
        const next = { '': 'asc', asc: 'desc', desc: '' }[th.dataset.vctSort || ''];
        for (const h of headerRow.cells) delete h.dataset.vctSort;
        if (next) th.dataset.vctSort = next;
        const sorted = [...rows].sort((ra, rb) => {
          if (!next) return ra.dataset.vctOrder - rb.dataset.vctOrder;
          const c = compare(ra.cells[col].textContent.trim(), rb.cells[col].textContent.trim());
          return next === 'asc' ? c : -c;
        });
        body.append(...sorted);
      });
    });
  }

  // Last, so every helper above is defined before a page that has already loaded runs them.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady);
  else onReady();
})();
