// Helpers shared by the VMS page scripts (vms-enhance.js and multi-event.js): small DOM
// builders, and the two VMS pages we read. Loaded before both.
//
// Privacy: reads role names, IDs, and counts from an event page, and event names, IDs,
// and dates from the user's own dashboard. Never volunteer names or details.

(function () {
  function el(tag, props = {}, ...kids) {
    const n = Object.assign(document.createElement(tag), props);
    for (const k of kids) n.append(k);
    return n;
  }
  /** A button that never submits VMS's form (every VMS page is one big form). */
  function button(text, props = {}) {
    return el('button', { type: 'button', textContent: text, ...props });
  }

  const squash = (s) => (s || '').replace(/\s+/g, '').toLowerCase();
  const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim();
  /** Column index by header text, so a reordered or renamed-elsewhere table still works. */
  function colIndex(table, name) {
    const heads = [...table.querySelectorAll('thead th')];
    return heads.findIndex((th) => squash(th.textContent) === squash(name));
  }
  const num = (td) => {
    const n = parseInt((td?.textContent || '').trim(), 10);
    return Number.isNaN(n) ? 0 : n;
  };

  function eventUrl(id) {
    const url = new URL('/VMS/Events/EventDetails.aspx', location.origin);
    url.searchParams.set('ID', id);
    return url.href;
  }
  function eventIdFrom(a) {
    return a ? new URL(a.href, location.href).searchParams.get('ID') : null;
  }
  /** VMS needs Custom=1 for custom roles; without it the ID is looked up among FIRST's own roles. */
  function roleUrl(eventId, role) {
    const url = new URL('/VMS/Roles/RoleScheduling.aspx', location.origin);
    url.searchParams.set('ID', eventId);
    url.searchParams.set('RoleID', role.id);
    if (role.custom) url.searchParams.set('Custom', '1');
    return url.href;
  }
  /** The role a VMS link or address points to: { id, custom }. */
  function roleFrom(href) {
    const params = new URL(href, location.href).searchParams;
    return { id: params.get('RoleID'), custom: params.get('Custom') === '1' };
  }
  const plainRoleName = (name) => tidy(name).replace(/\s*\(hidden\)$/i, '');
  /** Same key = same role at every event. FIRST's roles share an ID; custom roles get a new one per event, so use the name. */
  function roleKey(role) {
    return role.custom ? `custom:${plainRoleName(role.name).toLowerCase()}` : `role:${role.id}`;
  }

  /** CSV text -> rows of cells. Handles quoted commas, "" quotes, and line breaks inside quotes. */
  function parseCsv(csv) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < csv.length; i++) {
      const ch = csv[i];
      if (quoted) {
        if (ch === '"' && csv[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && csv[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  /** Rows of cells as { text, html }, to paste into a spreadsheet cell for cell. */
  function rowsToCopy(rows) {
    const table = el('table', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { textContent: c })))));
    return { text: rows.map((r) => r.map((c) => c.replace(/\s+/g, ' ')).join('\t')).join('\n'), html: table.outerHTML };
  }

  /** Copy { text, html? }. Resolves to whether it worked. */
  async function copy({ text, html }) {
    try {
      if (html && navigator.clipboard.write && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        })]);
      } else await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  /** The HTML of a VMS page the user can already open; null when offline or VMS has a hiccup. */
  async function fetchText(url) {
    try {
      const res = await fetch(url, { credentials: 'include' });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  }
  async function fetchPage(url) {
    const html = await fetchText(url);
    return html === null ? null : new DOMParser().parseFromString(html, 'text/html');
  }

  /** Run `task` on every item, a few at a time. VMS answers requests about one at a time, so more doesn't help. */
  async function inTurn(items, task, atOnce = 4) {
    const queue = [...items];
    const worker = async () => {
      while (queue.length) await task(queue.shift());
    };
    await Promise.all(Array.from({ length: atOnce }, worker));
  }

  /**
   * An event's custom roles as VMS's Manage Custom Roles page keeps them, or null:
   * [{ ID, Name, Description, TargetNumberPeople, IsHidden }].
   * Despite its name, IsHidden is true when volunteers CAN apply (that page shows it as "Allow Applications").
   */
  async function customRoles(eventId) {
    try {
      const res = await fetch(`/VMS/Services/CustomRoleService.asmx/GetCustomRoles?eventID=${encodeURIComponent(eventId)}`, { credentials: 'include', headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      const list = res.ok ? JSON.parse((await res.json()).d) : null;
      return Array.isArray(list) ? list : null;
    } catch {
      return null;
    }
  }

  /**
   * An event's roles in the order its page lists them, and when they were read, or null if they can't be read:
   * { at, title, reports: [{ id, name }], roles: [{ id, custom, name, group, target, assigned, tentative, applicants, express, open }] }.
   * `applicants` applied for the role and aren't assigned yet; `express` is whether VMS offers an express link;
   * `open` is whether volunteers can apply (null if unknown).
   * Kept in this tab for 10 minutes; `fresh` skips that copy. A count is null if VMS drops its column.
   */
  async function readEvent(eventId, { fresh = false } = {}) {
    const key = `vct-event-${eventId}`;
    if (!fresh) try {
      const cached = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached;
    } catch { /* storage unavailable */ }
    const doc = await fetchPage(eventUrl(eventId));
    const tables = [...(doc?.querySelectorAll('#CurrentEvents table.EventRoleTable') || [])];
    if (!tables.length) return null; // an error page, or signed out
    // VMS sorts each table by role name in the browser, so match that order: Key roles A to Z, then Non-key.
    const roles = tables.flatMap((t) => {
      const cols = {
        target: colIndex(t, 'Role Target'),
        assigned: colIndex(t, 'Total Volunteer Assignments'),
        tentative: colIndex(t, 'Tentatively Assigned'),
        applicants: colIndex(t, 'Unassigned Volunteer Applicants'),
      };
      const group = t.closest('[id^="groupDetail"]')?.id === 'groupDetail1' ? 'Key roles' : 'Non-key roles';
      return [...(t.tBodies[0]?.rows || [])]
        .map((row) => {
          const a = row.cells[0]?.querySelector('a');
          const counts = Object.fromEntries(Object.entries(cols).map(([k, i]) => [k, i >= 0 ? num(row.cells[i]) : null]));
          return a && { ...roleFrom(a.getAttribute('href')), name: tidy(a.textContent), group, ...counts, express: !!row.querySelector('a[href*="ExpressInvite.aspx" i]'), open: !/\(hidden\)$/i.test(tidy(a.textContent)) };
        })
        .filter((r) => r?.id)
        .sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }));
    });
    // The event page doesn't say whether volunteers can apply to a custom role; Manage Custom Roles does.
    if (roles.some((r) => r.custom)) {
      const list = await customRoles(eventId);
      for (const r of roles) if (r.custom) r.open = list?.find((c) => String(c.ID) === r.id)?.IsHidden ?? null;
    }
    const reports = [...doc.querySelectorAll('#ReportTableDiv tbody td:first-child a')]
      .map((a) => ({ id: new URL(a.getAttribute('href'), location.href).searchParams.get('ReportID'), name: tidy(a.textContent) }))
      .filter((r) => r.id);
    const read = { at: Date.now(), title: tidy(doc.querySelector('.secondarySection h2')?.textContent), reports, roles };
    try { sessionStorage.setItem(key, JSON.stringify(read)); } catch { /* ignore */ }
    return read;
  }
  const eventRoles = async (eventId, options) => (await readEvent(eventId, options))?.roles ?? null;

  const EVENTS_KEY = 'vct-events';
  /** The dashboard's events as [{ program, events: [{ id, name, start }] }]. Reads no other columns. */
  function readEvents(doc) {
    return [...doc.querySelectorAll('table[id^="EventsTable"]')].map((t) => {
      const startCol = colIndex(t, 'Start Date');
      const header = doc.getElementById(t.id.replace('EventsTable', 'groupHeader'));
      const events = [...(t.tBodies[0]?.rows || [])].map((r) => {
        const a = r.cells[0]?.querySelector('a');
        return { id: eventIdFrom(a), name: tidy(a?.textContent), start: startCol >= 0 ? r.cells[startCol]?.textContent.trim() || '' : '' };
      }).filter((ev) => ev.id);
      return { program: tidy(header?.querySelector('a.grouping')?.textContent) || 'Events', events };
    }).filter((g) => g.events.length);
  }
  function cacheEvents(groups) {
    try { sessionStorage.setItem(EVENTS_KEY, JSON.stringify({ at: Date.now(), groups })); } catch { /* ignore */ }
  }
  /** On the dashboard, keep the list so other features don't have to load that large page again. */
  function rememberEvents() {
    const groups = readEvents(document);
    if (groups.length) cacheEvents(groups);
  }
  /** Every event on the user's dashboard, or null if it can't be read. Kept in this tab for an hour. */
  async function allEvents() {
    try {
      const cached = JSON.parse(sessionStorage.getItem(EVENTS_KEY) || 'null');
      if (cached && Date.now() - cached.at < 60 * 60 * 1000) return cached.groups;
    } catch { /* storage unavailable */ }
    const doc = await fetchPage(new URL('/VMS/Default.aspx', location.origin));
    const groups = doc ? readEvents(doc) : [];
    if (!groups.length) return null;
    cacheEvents(groups);
    return groups;
  }

  globalThis.VCT_COMMON = { el, button, colIndex, num, eventUrl, eventIdFrom, roleUrl, roleFrom, roleKey, plainRoleName, fetchText, inTurn, parseCsv, rowsToCopy, copy, customRoles, readEvent, eventRoles, rememberEvents, allEvents };
})();
