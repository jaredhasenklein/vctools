// Multi-event view: one table of roles (rows) by events (columns), over any VMS page.
// Opened with VCT_MULTI_EVENT.open() from the top bar or dashboard (see vms-enhance.js).
//
// Read-only: it loads each event's page and shows its counts, and collects express links
// (see express-links.js). It changes nothing in VMS.
// Saved with the user's settings: event groups and favorite roles. Counts are not saved.

(function () {
  const S = globalThis.VCT_SETTINGS;
  const { el, button, eventUrl, roleUrl, roleKey, plainRoleName, inTurn, readEvent, allEvents } = globalThis.VCT_COMMON;
  const X = globalThis.VCT_EXPRESS;
  const PINS = 'pins';

  let settings;
  let dialog = null;
  let source = ''; // PINS or a group ID
  let events = []; // [{ id, name, start, roles }]; roles is undefined before the first load, null if it failed
  let loadedAt = null;
  let turn = 0; // ignores pages that arrive after the user moved on
  let query = '';
  const filters = { favorites: false, needs: false, applicants: false, keyOnly: false, hideHidden: false };
  const FILTER_LABELS = { favorites: '★ Favorites', needs: 'Needs volunteers', applicants: 'Has applicants', keyOnly: 'Key only', hideHidden: 'Hide hidden roles' };

  const isHidden = (role) => /\(hidden\)$/i.test(role.name);
  const isShort = (role) => role.target !== null && role.assigned !== null && role.assigned < role.target;
  const isMet = (role) => role.target !== null && role.assigned > 0 && role.assigned >= role.target;
  const sum = (roles, key) => roles.reduce((n, r) => n + (r[key] || 0), 0);
  /** Volunteers still needed. Extra people at one event don't make up for a gap at another. */
  const needed = (roles) => roles.filter(isShort).reduce((n, r) => n + r.target - r.assigned, 0);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  function dateValue(start) {
    const m = (start || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? new Date(+m[3], m[1] - 1, +m[2]).getTime() : Infinity;
  }
  const byDate = (a, b) => dateValue(a.start) - dateValue(b.start) || a.name.localeCompare(b.name);

  /** Loaded events -> [{ key, name, group, cells: { eventId: role } }], Key roles first, then A to Z. */
  function buildRows(list) {
    const rows = new Map();
    for (const ev of list) {
      for (const role of ev.roles || []) {
        const key = roleKey(role);
        if (!rows.has(key)) rows.set(key, { key, name: plainRoleName(role.name), group: role.group, custom: role.custom, cells: {} });
        rows.get(key).cells[ev.id] = role;
      }
    }
    return [...rows.values()].sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  function filterRows(rows, { active, text, favorites }) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      const cells = Object.values(row.cells);
      return words.every((w) => row.name.toLowerCase().includes(w))
        && (!active.favorites || favorites[row.key])
        && (!active.needs || cells.some(isShort))
        && (!active.applicants || cells.some((r) => r.applicants > 0))
        && (!active.keyOnly || row.group === 'Key roles')
        && (!active.hideHidden || !cells.every(isHidden));
    });
  }

  // ---------------------------------------------------------------- window
  async function open() {
    if (dialog) return;
    dialog = el('dialog', { id: 'vct-multi' });
    dialog.setAttribute('aria-label', 'Multi-event view');
    // Outside VMS's form, so nothing typed here can submit it.
    document.body.append(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); dialog = null; turn++; });
    dialog.showModal();
    settings = await S.load();
    if (!dialog) return;
    const pinned = Object.keys(settings.pins).length > 0;
    const saved = settings.multiEventSource;
    source = settings.groups[saved] || (saved === PINS && pinned) ? saved : pinned ? PINS : Object.keys(settings.groups)[0] || '';
    if (source) showTable();
    else showEditor(null);
  }

  function header(...controls) {
    return el('div', { className: 'vct-m-head' },
      el('h2', { textContent: 'Multi-event view' }), ...controls,
      button('Close', { className: 'vct-chip vct-m-close', onclick: () => dialog.close() }));
  }

  // ---------------------------------------------------------------- table
  function showTable() {
    dialog.oncancel = null;
    const pick = el('select', { className: 'vct-input' });
    pick.setAttribute('aria-label', 'Events to show');
    if (Object.keys(settings.pins).length) pick.append(el('option', { value: PINS, textContent: '★ Pinned events' }));
    const groups = Object.entries(settings.groups).sort(([, a], [, b]) => a.name.localeCompare(b.name));
    for (const [id, g] of groups) pick.append(el('option', { value: id, textContent: g.name }));
    pick.value = source;
    pick.addEventListener('change', () => { source = pick.value; showTable(); });

    const search = el('input', { type: 'search', className: 'vct-input', placeholder: 'Search roles', value: query });
    search.setAttribute('aria-label', 'Search roles');
    search.addEventListener('input', () => { query = search.value; renderTable(); });
    const chips = Object.entries(FILTER_LABELS).map(([key, label]) => {
      const b = button(label, { className: 'vct-chip' });
      b.setAttribute('aria-pressed', String(filters[key]));
      b.addEventListener('click', () => {
        filters[key] = !filters[key];
        b.setAttribute('aria-pressed', String(filters[key]));
        renderTable();
      });
      return b;
    });
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');

    dialog.replaceChildren(
      header(pick,
        source === PINS ? '' : button('Edit group', { className: 'vct-chip', onclick: () => showEditor(source) }),
        button('New group', { className: 'vct-chip', onclick: () => showEditor(null) }),
        button('Refresh', { className: 'vct-chip', onclick: () => load({ fresh: true }) }),
        button('Express links', { className: 'vct-chip vct-m-links', disabled: true, onclick: showLinks })),
      el('div', { className: 'vct-toolbar vct-m-bar' }, search, ...chips, status),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll', tabIndex: 0 })),
      legend());
    if (settings.multiEventSource !== source) {
      settings.multiEventSource = source;
      S.save({ multiEventSource: source }).catch(() => {}); // only a convenience
    }
    load();
  }

  /** Gray out the area under the toolbar behind a spinner. Returns a function that updates its message; null clears it. */
  function busy() {
    const body = dialog.querySelector('.vct-m-body');
    body.querySelector('.vct-m-busy')?.remove();
    const text = el('span');
    const box = el('div', { className: 'vct-m-busy' }, el('div', { className: 'vct-m-busy-card' }, el('span', { className: 'vct-m-spin' }), text));
    box.setAttribute('role', 'status');
    body.append(box);
    body.firstChild.inert = true;
    return (message) => {
      if (message !== null) {
        text.textContent = message;
        return;
      }
      box.remove();
      body.firstChild.inert = false;
    };
  }

  /**
   * Read every event, then show them all at once. Events read in the last 10 minutes come from this
   * tab's copy unless `fresh`. A refresh keeps the old numbers, grayed out, until the new ones are in.
   */
  async function load({ fresh = false } = {}) {
    const mine = ++turn;
    const chosen = source === PINS ? settings.pins : settings.groups[source].events;
    const next = Object.entries(chosen).map(([id, e]) => ({ id, ...e, roles: undefined })).sort(byDate);
    const same = next.length === events.length && next.every((ev, i) => ev.id === events[i].id);
    if (!same || !loadedAt) {
      events = next;
      loadedAt = null;
    }
    renderTable();
    const linksButton = dialog.querySelector('.vct-m-links');
    linksButton.disabled = true;
    const say = busy();
    let done = 0;
    const progress = () => say(`Loading ${done} of ${plural(next.length, 'event')}…`);
    progress();
    await inTurn(next, async (ev) => {
      if (mine !== turn) return;
      const read = await readEvent(ev.id, { fresh });
      ev.roles = read?.roles ?? null;
      ev.at = read?.at ?? Date.now();
      done++;
      if (mine === turn) progress();
    });
    if (mine !== turn) return;
    events = next;
    loadedAt = new Date(Math.min(Date.now(), ...next.map((ev) => ev.at)));
    say(null);
    linksButton.disabled = !events.some((ev) => ev.roles);
    renderTable();
  }

  function statusText(shown, total) {
    if (!events.length) return 'This group has no events yet.';
    if (!loadedAt) return '';
    const failed = events.filter((ev) => ev.roles === null).length;
    const time = loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `${shown === total ? total : `${shown} of ${total}`} roles, ${plural(events.length, 'event')} · Updated ${time}${failed ? ` · ${plural(failed, 'event')} couldn’t load, try Refresh` : ''}`;
  }

  /** Color says whether the target is met; the check mark and the crossed-out eye say it without color. */
  const check = () => el('span', { className: 'vct-m-check', textContent: '✓' });
  function hiddenMark() {
    const mark = el('span', { className: 'vct-m-eye', title: 'Hidden: volunteers can’t apply' });
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', 'Hidden');
    mark.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg>';
    return mark;
  }
  function legend() {
    return el('div', { className: 'vct-m-key' },
      el('span', { textContent: 'Assigned / target' }),
      el('span', {}, el('i', { className: 'vct-m-met' }), check(), ' Target met'),
      el('span', {}, el('i', { className: 'vct-m-short' }), 'Needs volunteers'),
      el('span', {}, hiddenMark(), ' Hidden from applicants'),
      el('span', { textContent: 'Click a cell to open the role in a new tab' }));
  }

  function counts(roles) {
    const known = roles.every((r) => r.target !== null && r.assigned !== null);
    return el('span', { className: 'vct-m-main', textContent: known ? `${sum(roles, 'assigned')} / ${sum(roles, 'target')}` : '?' });
  }

  function roleCell(ev, role) {
    if (!role) return el('td', { className: 'vct-m-none', textContent: '–', title: ev.roles ? 'Not a role at this event' : 'Couldn’t load this event' });
    const a = el('a', { href: roleUrl(ev.id, role), target: '_blank', rel: 'noopener' }, counts([role]));
    if (isMet(role)) a.append(check());
    if (role.applicants) a.append(el('span', { className: 'vct-m-sub', textContent: plural(role.applicants, 'applicant') }));
    if (isHidden(role)) a.append(hiddenMark());
    a.title = [`${plainRoleName(role.name)} at ${ev.name}`, `${role.assigned ?? '?'} assigned, ${role.tentative ?? '?'} tentative`, `Target ${role.target ?? '?'}`, `${role.applicants ?? '?'} applied and not assigned yet`, ...(isHidden(role) ? ['Hidden: volunteers can’t apply'] : [])].join('\n');
    const td = el('td', {}, a);
    td.className = [isMet(role) ? 'vct-m-met' : isShort(role) ? 'vct-m-short' : 'vct-m-notarget', isHidden(role) ? 'vct-m-hidden' : ''].join(' ').trim();
    return td;
  }

  /** "7 more" across the events shown, or a check when every target is met. */
  function neededCell(roles) {
    const short = roles.filter(isShort);
    const td = el('td', { className: 'vct-m-need' });
    if (short.length) {
      td.append(el('strong', { textContent: `${needed(roles)} more` }));
      td.title = `Below target at ${short.length} of ${plural(roles.length, 'event')}`;
    } else if (roles.some((r) => r.target)) td.append(check());
    else td.append(el('span', { className: 'vct-m-sub', textContent: 'No target' }));
    return td;
  }

  function favoriteStar(row) {
    const on = !!settings.favoriteRoles[row.key];
    const star = button(on ? '★' : '☆', { className: 'vct-m-star', title: on ? 'Remove from favorites' : 'Add to favorites' });
    star.setAttribute('aria-label', `Favorite: ${row.name}`);
    star.setAttribute('aria-pressed', String(on));
    star.dataset.role = row.key;
    star.addEventListener('click', async () => {
      const favorites = { ...settings.favoriteRoles };
      if (on) delete favorites[row.key];
      else favorites[row.key] = row.name;
      try {
        await S.save({ favoriteRoles: favorites });
      } catch {
        dialog.querySelector('.vct-m-status').textContent = 'Couldn’t save that favorite. Try again.';
        return;
      }
      settings.favoriteRoles = favorites;
      renderTable();
      [...dialog.querySelectorAll('.vct-m-star')].find((b) => b.dataset.role === row.key)?.focus();
    });
    return star;
  }

  function rowHead(...kids) {
    const th = el('th', {}, ...kids);
    th.scope = 'row';
    return th;
  }

  function renderTable() {
    const scroller = dialog?.querySelector('.vct-m-scroll');
    if (!scroller) return;
    const all = buildRows(events);
    const rows = filterRows(all, { active: filters, text: query, favorites: settings.favoriteRoles });
    dialog.querySelector('.vct-m-status').textContent = statusText(rows.length, all.length);

    const head = el('tr', {}, el('th', { textContent: 'Role', scope: 'col' }),
      el('th', { textContent: 'Still needed', scope: 'col', className: 'vct-m-need', title: 'Volunteers needed to reach every target, added up across these events' }));
    for (const ev of events) {
      head.append(el('th', { scope: 'col' }, el('a', { href: eventUrl(ev.id), target: '_blank', rel: 'noopener', textContent: ev.name, title: ev.name }),
        el('span', { className: 'vct-m-sub', textContent: ev.roles === null ? 'Couldn’t load' : ev.start })));
    }
    const body = el('tbody');
    let group = '';
    for (const row of rows) {
      if (row.group !== group) {
        group = row.group;
        body.append(el('tr', { className: 'vct-m-group' }, rowHead(group), el('td', { colSpan: events.length + 1 })));
      }
      body.append(el('tr', {},
        rowHead(el('div', { className: 'vct-m-role' }, favoriteStar(row), el('span', { textContent: row.name }), row.custom ? el('span', { className: 'vct-m-tag', textContent: 'Custom' }) : '')),
        neededCell(Object.values(row.cells)), ...events.map((ev) => roleCell(ev, row.cells[ev.id]))));
    }
    const shown = rows.flatMap((r) => Object.values(r.cells));
    const foot = el('tr', {}, rowHead(rows.length === all.length ? 'All roles' : `${plural(rows.length, 'role')} shown`),
      el('td', { className: 'vct-m-need', textContent: needed(shown) ? `${needed(shown)} more` : '✓' }),
      ...events.map((ev) => el('td', {}, ev.roles ? counts(rows.map((r) => r.cells[ev.id]).filter(Boolean)) : '–')));

    const { scrollTop, scrollLeft } = scroller;
    const empty = all.length && !rows.length ? el('p', { className: 'vct-m-empty', textContent: filters.favorites && !Object.keys(settings.favoriteRoles).length ? 'No favorites yet. Turn off ★ Favorites, then click ☆ beside a role.' : 'No roles match.' }) : '';
    scroller.replaceChildren(el('table', {}, el('thead', {}, head), body, rows.length ? el('tfoot', {}, foot) : ''), empty);
    scroller.scrollTop = scrollTop;
    scroller.scrollLeft = scrollLeft;
  }

  // ---------------------------------------------------------------- express links
  /** Choose events and roles. Starts with the roles the table was showing. */
  function showLinks() {
    turn++;
    dialog.oncancel = (e) => { e.preventDefault(); showTable(); };
    const rows = buildRows(events).filter((row) => Object.values(row.cells).some((r) => r.express));
    const shown = new Set(filterRows(rows, { active: filters, text: query, favorites: settings.favoriteRoles }).map((r) => r.key));
    const get = button('Get links', { className: 'vct-chip vct-m-primary' });
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');

    /** A titled list of checkboxes with All and None. */
    const picker = (title, items) => {
      const boxes = items.map((it) => ({ it, box: el('input', { type: 'checkbox', checked: it.on }) }));
      const setAll = (on) => { for (const b of boxes) b.box.checked = on; update(); };
      const node = el('fieldset', {}, el('legend', { textContent: title }),
        el('div', { className: 'vct-toolbar' }, button('All', { className: 'vct-chip', onclick: () => setAll(true) }), button('None', { className: 'vct-chip', onclick: () => setAll(false) })),
        ...boxes.map(({ it, box }) => el('label', {}, box, el('span', { textContent: it.name }), el('span', { className: 'vct-count', textContent: it.note }))));
      node.addEventListener('change', () => update());
      return { node, chosen: () => boxes.filter((b) => b.box.checked).map((b) => b.it.value) };
    };
    const pickEvents = picker('Events', events.filter((ev) => ev.roles).map((ev) => ({ value: ev, name: ev.name, note: ev.start, on: true })));
    const pickRoles = picker('Roles', rows.map((row) => ({ value: row, name: row.name, note: row.group === 'Key roles' ? 'Key' : '', on: shown.has(row.key) })));
    const update = () => {
      const evs = pickEvents.chosen();
      const count = pickRoles.chosen().reduce((n, row) => n + evs.filter((ev) => row.cells[ev.id]?.express).length, 0);
      get.disabled = !count;
      status.textContent = count ? plural(count, 'link') : 'Select at least one event and one role.';
    };

    dialog.replaceChildren(
      header(el('strong', { textContent: 'Express links' }), get, button('Back to table', { className: 'vct-chip', onclick: showTable }), status),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll vct-m-events vct-m-pick' }, pickEvents.node, pickRoles.node)));
    update();

    get.addEventListener('click', async () => {
      const mine = ++turn;
      const evs = pickEvents.chosen();
      const picked = pickRoles.chosen();
      get.disabled = true;
      const say = busy();
      say('Getting links…');
      const links = await X.getLinks(evs, picked, {
        onProgress: (done, total) => mine === turn && say(`Getting links… ${Math.round((done / total) * 100)}%`),
        stopped: () => mine !== turn,
      });
      if (mine === turn) showLinkTable(evs, picked, links);
    });
  }

  function showLinkTable(evs, rows, links) {
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');
    const offered = rows.reduce((n, row) => n + evs.filter((ev) => row.cells[ev.id]?.express).length, 0);
    const missing = offered - links.size;
    status.textContent = plural(links.size, 'link') + (missing ? ` · ${missing} couldn’t load, go back and try again` : '');
    const copy = async (content, done) => {
      status.textContent = await X.copy(content) ? done : 'Couldn’t copy. Click in this window and try again.';
    };
    /** Copy, then a new sheet. google-sheets-content.js shows where to paste, the same as for reports. */
    async function openInSheets() {
      if (!await X.copy(X.asTable(evs, rows, links))) {
        status.textContent = 'Couldn’t copy. Click in this window and try again.';
        return;
      }
      await chrome.storage.local.set({ showGoogleSheetsGuidance: true });
      window.open('https://docs.google.com/spreadsheets/u/0/create', '_blank');
      status.textContent = 'Copied. In the new sheet, click cell A1 and paste.';
    }
    const cell = (ev, row) => {
      const url = links.get(X.linkKey(ev, row));
      if (!url) return el('td', { className: 'vct-m-none', textContent: '–', title: row.cells[ev.id]?.express ? 'Couldn’t load this link' : 'VMS has no express link for this role here' });
      const b = button('Copy link', { className: 'vct-m-copy', onclick: () => copy({ text: url }, `Copied: ${row.name} at ${ev.name}`) });
      b.setAttribute('aria-label', `Copy link: ${row.name} at ${ev.name}`);
      return el('td', {}, b);
    };
    const grid = el('table', {},
      el('thead', {}, el('tr', {}, el('th', { textContent: 'Role', scope: 'col' }), ...evs.map((ev) => {
        const th = el('th', { scope: 'col', title: ev.name }, el('span', { className: 'vct-m-clamp', textContent: ev.name }), el('span', { className: 'vct-m-sub', textContent: ev.start }));
        return th;
      }))),
      el('tbody', {}, ...rows.map((row) => el('tr', {}, rowHead(row.name), ...evs.map((ev) => cell(ev, row))))));
    dialog.oncancel = (e) => { e.preventDefault(); showLinks(); };
    dialog.replaceChildren(
      header(el('strong', { textContent: 'Express links' }),
        button('Copy as table', { className: 'vct-chip vct-m-primary', title: 'Roles by events, to paste into a spreadsheet', onclick: () => copy(X.asTable(evs, rows, links), 'Copied. Paste into a spreadsheet.') }),
        button('📊 Open in Google Sheets', { className: 'vct-chip', title: 'Copies the table and opens a new sheet to paste it into', onclick: openInSheets }),
        button('Copy as list', { className: 'vct-chip vct-m-primary', title: 'Links grouped by event, to paste into an email or document', onclick: () => copy(X.asList(evs, rows, links), 'Copied. Paste into an email or document.') }),
        button('Change selection', { className: 'vct-chip', onclick: showLinks }),
        button('Back to table', { className: 'vct-chip', onclick: showTable }), status),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll', tabIndex: 0 }, grid)));
  }

  // ---------------------------------------------------------------- group editor
  async function showEditor(groupId) {
    const mine = ++turn;
    const group = settings.groups[groupId];
    const chosen = new Map(Object.entries(group?.events || {}));
    const back = () => showTable();
    // Escape goes back to the table instead of closing everything.
    dialog.oncancel = source ? (e) => { e.preventDefault(); back(); } : null;

    const name = el('input', { type: 'text', className: 'vct-input', maxLength: 60, value: group?.name || '', placeholder: 'Group name, such as SoCal FRC' });
    name.setAttribute('aria-label', 'Group name');
    const search = el('input', { type: 'search', className: 'vct-input', placeholder: 'Search your events' });
    search.setAttribute('aria-label', 'Search your events');
    const status = el('span', { className: 'vct-count vct-m-status', textContent: 'Loading your events…' });
    status.setAttribute('role', 'status');
    const list = el('div', { className: 'vct-m-scroll vct-m-events' });
    const onlyChosen = button('Selected only', { className: 'vct-chip' });
    onlyChosen.setAttribute('aria-pressed', 'false');
    const pins = Object.entries(settings.pins);
    const addPins = button('Add pinned events', { className: 'vct-chip', hidden: !pins.length });
    const addShown = button('Select all shown', { className: 'vct-chip', disabled: true });
    const save = button('Save group', { className: 'vct-chip vct-m-primary' });
    const remove = button('Delete group', { className: 'vct-chip vct-m-danger', hidden: !group });

    dialog.replaceChildren(
      header(el('strong', { textContent: group ? 'Edit group' : 'New group' }), name, save,
        source ? button('Cancel', { className: 'vct-chip', onclick: back }) : '', remove),
      el('div', { className: 'vct-toolbar vct-m-bar' }, search, onlyChosen, addShown, addPins, status), list);
    name.focus();

    let items = [];
    let message = '';
    const update = () => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const only = onlyChosen.getAttribute('aria-pressed') === 'true';
      let shown = 0;
      for (const it of items) {
        it.box.checked = chosen.has(it.ev.id);
        it.row.hidden = !words.every((w) => it.text.includes(w)) || (only && !it.box.checked);
        if (!it.row.hidden) shown++;
      }
      for (const h of list.querySelectorAll('fieldset')) h.hidden = ![...h.querySelectorAll('label')].some((l) => !l.hidden);
      addShown.disabled = !shown;
      status.textContent = message || `${chosen.size} of up to ${S.MAX_GROUP_EVENTS} selected · ${plural(shown, 'event')} shown`;
      message = '';
    };
    /** Add events, all or none, so a group is never cut off without saying so. */
    const add = (evs) => {
      const fresh = evs.filter((ev) => !chosen.has(ev.id));
      if (chosen.size + fresh.length > S.MAX_GROUP_EVENTS) message = `A group can have up to ${S.MAX_GROUP_EVENTS} events. That would make ${chosen.size + fresh.length}.`;
      else for (const ev of fresh) chosen.set(ev.id, { name: ev.name, start: ev.start });
      update();
    };
    search.addEventListener('input', update);
    onlyChosen.addEventListener('click', () => {
      onlyChosen.setAttribute('aria-pressed', String(onlyChosen.getAttribute('aria-pressed') !== 'true'));
      update();
    });
    addShown.addEventListener('click', () => add(items.filter((it) => !it.row.hidden).map((it) => it.ev)));
    addPins.addEventListener('click', () => add(pins.map(([id, p]) => ({ id, ...p }))));
    save.addEventListener('click', async () => {
      const title = name.value.trim();
      if (!title || !chosen.size) {
        message = title ? 'Select at least one event.' : 'Give the group a name.';
        update();
        if (!title) name.focus();
        return;
      }
      const id = groupId || Date.now().toString(36);
      try {
        await S.saveGroup(id, { name: title, events: Object.fromEntries(chosen) });
      } catch {
        message = 'Couldn’t save. Chrome’s sync storage may be full; try fewer events or delete a group.';
        update();
        return;
      }
      settings = await S.load();
      source = id;
      if (dialog) showTable();
    });
    remove.addEventListener('click', async () => {
      if (!remove.dataset.sure) {
        remove.dataset.sure = '1';
        remove.textContent = 'Click again to delete';
        return;
      }
      try {
        await S.deleteGroup(groupId);
      } catch {
        message = 'Couldn’t delete the group. Try again.';
        update();
        return;
      }
      settings = await S.load();
      source = Object.keys(settings.pins).length ? PINS : Object.keys(settings.groups)[0] || '';
      if (!dialog) return;
      if (source) showTable();
      else showEditor(null);
    });

    const programs = await allEvents();
    if (!dialog || mine !== turn) return;
    if (!programs) message = 'Couldn’t load your events. Close this and try again from My Dashboard.';
    list.append(...(programs || []).map((p) => {
      const set = el('fieldset', {}, el('legend', { textContent: p.program }));
      for (const ev of [...p.events].sort(byDate)) {
        const box = el('input', { type: 'checkbox' });
        const row = el('label', {}, box, el('span', { textContent: ev.name }), el('span', { className: 'vct-count', textContent: ev.start }));
        box.addEventListener('change', () => {
          if (box.checked) add([ev]);
          else { chosen.delete(ev.id); update(); }
        });
        items.push({ ev, box, row, text: ev.name.toLowerCase() });
        set.append(row);
      }
      return set;
    }));
    update();
  }

  globalThis.VCT_MULTI_EVENT = { open, buildRows, filterRows };
})();
