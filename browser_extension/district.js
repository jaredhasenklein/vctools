// District view: one table of roles (rows) by events (columns), over any VMS page.
// Opened with VCT_DISTRICT.open() from the top bar or dashboard (see vms-enhance.js).
//
// Read-only: it loads each event's page and shows its counts. It changes nothing in VMS.
// Saved with the user's settings: event groups and favorite roles. Counts are not saved.

(function () {
  const S = globalThis.VCT_SETTINGS;
  const { el, button, eventUrl, roleUrl, roleKey, plainRoleName, eventRoles, allEvents } = globalThis.VCT_COMMON;
  const PINS = 'pins';
  const AT_ONCE = 4; // event pages requested together; VMS answers them about one at a time

  let settings;
  let dialog = null;
  let source = ''; // PINS or a group ID
  let events = []; // [{ id, name, start, roles }]; roles is undefined while loading, null if it failed
  let loadedAt = null;
  let turn = 0; // ignores pages that arrive after the user moved on
  let query = '';
  const filters = { favorites: false, needs: false, applicants: false, keyOnly: false, hideHidden: false };
  const FILTER_LABELS = { favorites: '★ Favorites', needs: 'Needs volunteers', applicants: 'Has applicants', keyOnly: 'Key only', hideHidden: 'Hide hidden roles' };

  const isHidden = (role) => /\(hidden\)$/i.test(role.name);
  const isShort = (role) => role.target !== null && role.assigned !== null && role.assigned < role.target;
  const sum = (roles, key) => roles.reduce((n, r) => n + (r[key] || 0), 0);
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
        && (!active.applicants || cells.some((r) => r.unassigned > 0))
        && (!active.keyOnly || row.group === 'Key roles')
        && (!active.hideHidden || !cells.every(isHidden));
    });
  }

  // ---------------------------------------------------------------- window
  async function open() {
    if (dialog) return;
    dialog = el('dialog', { id: 'vct-district' });
    dialog.setAttribute('aria-label', 'District view');
    // Outside VMS's form, so nothing typed here can submit it.
    document.body.append(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); dialog = null; turn++; });
    dialog.showModal();
    settings = await S.load();
    if (!dialog) return;
    const pinned = Object.keys(settings.pins).length > 0;
    const saved = settings.districtSource;
    source = settings.groups[saved] || (saved === PINS && pinned) ? saved : pinned ? PINS : Object.keys(settings.groups)[0] || '';
    if (source) showTable();
    else showEditor(null);
  }

  function header(...controls) {
    return el('div', { className: 'vct-d-head' },
      el('h2', { textContent: 'District view' }), ...controls,
      button('Close', { className: 'vct-chip vct-d-close', onclick: () => dialog.close() }));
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
    const status = el('span', { className: 'vct-count vct-d-status' });
    status.setAttribute('role', 'status');

    dialog.replaceChildren(
      header(pick,
        source === PINS ? '' : button('Edit group', { className: 'vct-chip', onclick: () => showEditor(source) }),
        button('New group', { className: 'vct-chip', onclick: () => showEditor(null) }),
        button('Refresh', { className: 'vct-chip', onclick: load })),
      el('div', { className: 'vct-toolbar vct-d-bar' }, search, ...chips, status),
      el('div', { className: 'vct-d-scroll', tabIndex: 0 }));
    if (settings.districtSource !== source) {
      settings.districtSource = source;
      S.save({ districtSource: source }).catch(() => {}); // only a convenience
    }
    load();
  }

  /** Read every event's page, a few at a time, filling in the table as they arrive. */
  async function load() {
    const mine = ++turn;
    const chosen = source === PINS ? settings.pins : settings.groups[source].events;
    events = Object.entries(chosen).map(([id, e]) => ({ id, ...e, roles: undefined })).sort(byDate);
    loadedAt = null;
    renderTable();
    const queue = [...events];
    const worker = async () => {
      for (let ev = queue.shift(); ev && mine === turn; ev = queue.shift()) {
        const roles = await eventRoles(ev.id, { fresh: true });
        if (mine !== turn) return;
        ev.roles = roles;
        renderTable();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    if (mine !== turn) return;
    loadedAt = new Date();
    renderTable();
  }

  function statusText(shown, total) {
    const done = events.filter((ev) => ev.roles !== undefined).length;
    if (!events.length) return 'This group has no events yet.';
    if (done < events.length) return `Loading… ${done} of ${plural(events.length, 'event')}`;
    const failed = events.filter((ev) => ev.roles === null).length;
    const time = loadedAt ? ` · Updated ${loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
    return `${shown === total ? total : `${shown} of ${total}`} roles, ${plural(events.length, 'event')}${time}${failed ? ` · ${plural(failed, 'event')} couldn’t load, try Refresh` : ''}`;
  }

  /** "2 / 5" (assigned / target), with waiting applicants under it. */
  function counts(roles) {
    const known = roles.every((r) => r.target !== null && r.assigned !== null);
    const waiting = sum(roles, 'unassigned');
    const main = el('span', { className: 'vct-d-main', textContent: known ? `${sum(roles, 'assigned')} / ${sum(roles, 'target')}` : '?' });
    return waiting ? [main, el('span', { className: 'vct-d-sub', textContent: `${waiting} unassigned` })] : [main];
  }

  function roleCell(ev, role) {
    if (ev.roles === undefined) return el('td', { className: 'vct-d-none', textContent: '…' });
    if (!role) return el('td', { className: 'vct-d-none', textContent: '–', title: ev.roles ? 'Not a role at this event' : 'Couldn’t load this event' });
    const a = el('a', { href: roleUrl(ev.id, role), target: '_blank', rel: 'noopener' }, ...counts([role]));
    if (isHidden(role)) a.append(el('span', { className: 'vct-d-sub', textContent: 'Hidden' }));
    a.title = [`${plainRoleName(role.name)} at ${ev.name}`, `${role.assigned ?? '?'} assigned`, `${role.tentative ?? '?'} tentative`, `${role.unassigned ?? '?'} unassigned applicants`, `Target ${role.target ?? '?'}`].join('\n');
    const td = el('td', {}, a);
    if (isShort(role)) td.className = 'vct-d-short';
    else if (!role.target) td.className = 'vct-d-notarget';
    return td;
  }

  function favoriteStar(row) {
    const on = !!settings.favoriteRoles[row.key];
    const star = button(on ? '★' : '☆', { className: 'vct-d-star', title: on ? 'Remove from favorites' : 'Add to favorites' });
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
        dialog.querySelector('.vct-d-status').textContent = 'Couldn’t save that favorite. Try again.';
        return;
      }
      settings.favoriteRoles = favorites;
      renderTable();
      [...dialog.querySelectorAll('.vct-d-star')].find((b) => b.dataset.role === row.key)?.focus();
    });
    return star;
  }

  function rowHead(...kids) {
    const th = el('th', {}, ...kids);
    th.scope = 'row';
    return th;
  }

  function renderTable() {
    const scroller = dialog?.querySelector('.vct-d-scroll');
    if (!scroller) return;
    const all = buildRows(events);
    const rows = filterRows(all, { active: filters, text: query, favorites: settings.favoriteRoles });
    dialog.querySelector('.vct-d-status').textContent = statusText(rows.length, all.length);

    const head = el('tr', {}, el('th', { textContent: 'Role', scope: 'col' }), el('th', { textContent: 'All events', scope: 'col', className: 'vct-d-total' }));
    for (const ev of events) {
      head.append(el('th', { scope: 'col' }, el('a', { href: eventUrl(ev.id), target: '_blank', rel: 'noopener', textContent: ev.name, title: ev.name }),
        el('span', { className: 'vct-d-sub', textContent: ev.roles === null ? 'Couldn’t load' : ev.start })));
    }
    const body = el('tbody');
    let group = '';
    for (const row of rows) {
      if (row.group !== group) {
        group = row.group;
        body.append(el('tr', { className: 'vct-d-group' }, rowHead(group), el('td', { colSpan: events.length + 1 })));
      }
      const cells = Object.values(row.cells);
      const total = el('td', { className: 'vct-d-total' }, ...counts(cells));
      if (cells.some(isShort)) total.append(el('span', { className: 'vct-d-sub', textContent: `short at ${plural(cells.filter(isShort).length, 'event')}` }));
      body.append(el('tr', {},
        rowHead(favoriteStar(row), el('span', { textContent: row.name }), row.custom ? el('span', { className: 'vct-d-tag', textContent: 'Custom' }) : ''),
        total, ...events.map((ev) => roleCell(ev, row.cells[ev.id]))));
    }
    const foot = el('tr', {}, rowHead(rows.length === all.length ? 'All roles' : `${plural(rows.length, 'role')} shown`),
      el('td', { className: 'vct-d-total' }, ...counts(rows.flatMap((r) => Object.values(r.cells)))),
      ...events.map((ev) => (ev.roles ? el('td', {}, ...counts(rows.map((r) => r.cells[ev.id]).filter(Boolean))) : el('td', { className: 'vct-d-none', textContent: ev.roles === null ? '–' : '…' }))));

    const { scrollTop, scrollLeft } = scroller;
    const empty = all.length && !rows.length ? el('p', { className: 'vct-d-empty', textContent: filters.favorites && !Object.keys(settings.favoriteRoles).length ? 'No favorites yet. Turn off ★ Favorites, then click ☆ beside a role.' : 'No roles match.' }) : '';
    scroller.replaceChildren(el('table', {}, el('thead', {}, head), body, rows.length ? el('tfoot', {}, foot) : ''), empty,
      el('p', { className: 'vct-d-key', textContent: 'Each cell is assigned / target, with unassigned applicants below. Marked cells are below target. Click a cell to open that role in a new tab. In totals, a volunteer who applied to several roles or events can be counted more than once.' }));
    scroller.scrollTop = scrollTop;
    scroller.scrollLeft = scrollLeft;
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
    const status = el('span', { className: 'vct-count vct-d-status', textContent: 'Loading your events…' });
    status.setAttribute('role', 'status');
    const list = el('div', { className: 'vct-d-scroll vct-d-events' });
    const onlyChosen = button('Selected only', { className: 'vct-chip' });
    onlyChosen.setAttribute('aria-pressed', 'false');
    const pins = Object.entries(settings.pins);
    const addPins = button('Add pinned events', { className: 'vct-chip', hidden: !pins.length });
    const addShown = button('Select all shown', { className: 'vct-chip', disabled: true });
    const save = button('Save group', { className: 'vct-chip vct-d-primary' });
    const remove = button('Delete group', { className: 'vct-chip vct-d-danger', hidden: !group });

    dialog.replaceChildren(
      header(el('strong', { textContent: group ? 'Edit group' : 'New group' }), name, save,
        source ? button('Cancel', { className: 'vct-chip', onclick: back }) : '', remove),
      el('div', { className: 'vct-toolbar vct-d-bar' }, search, onlyChosen, addShown, addPins, status), list);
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

  globalThis.VCT_DISTRICT = { open, buildRows, filterRows };
})();
