// Multi-event view: one table of roles (rows) by events (columns), over any VMS page.
// Opened with VCT_MULTI_EVENT.open() from the top bar or dashboard (see vms-enhance.js).
//
// Loads each event's page and shows its counts, and collects express links (express-links.js).
// It changes VMS only from the review screen, after the user confirms (bulk-edit.js).
// Saved with the user's settings: event groups and favorite roles. Counts are not saved.

(function () {
  const S = globalThis.VCT_SETTINGS;
  const { el, button, eventUrl, roleUrl, roleKey, plainRoleName, inTurn, copy: copyOut, readEvent, allEvents } = globalThis.VCT_COMMON;
  const X = globalThis.VCT_EXPRESS;
  const B = globalThis.VCT_BULK;
  const R = globalThis.VCT_REPORTS;
  const PINS = 'pins';

  let settings;
  let dialog = null;
  let source = ''; // PINS or a group ID
  let events = []; // [{ id, name, start, roles }]; roles is undefined before the first load, null if it failed
  let loadedAt = null;
  let turn = 0; // ignores pages that arrive after the user moved on
  let editing = false;
  const staged = new Map(); // changes not saved yet, by event, role, and field: see stage()
  let query = '';
  const filters = { favorites: false, needs: false, applicants: false, keyOnly: false, hideHidden: false };
  const FILTER_LABELS = { favorites: '★ Favorites', needs: 'Needs volunteers', applicants: 'Has applicants', keyOnly: 'Key only', hideHidden: 'Hide hidden roles' };

  const isHidden = (role) => role.open === false;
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
    dialog.addEventListener('close', () => { dialog.remove(); dialog = null; turn++; editing = false; staged.clear(); });
    dialog.showModal();
    settings = await S.load();
    if (!dialog) return;
    const pinned = Object.keys(settings.pins).length > 0;
    const saved = settings.multiEventSource;
    source = settings.groups[saved] || (saved === PINS && pinned) ? saved : pinned ? PINS : Object.keys(settings.groups)[0] || '';
    if (source) showTable();
    else showEditor(null);
  }

  /** Close, asking first if there are edits that haven't been saved. */
  function closeButton() {
    const b = button('Close', { className: 'vct-chip vct-m-close' });
    b.addEventListener('click', () => {
      if (!staged.size || b.dataset.sure) dialog.close();
      else {
        b.dataset.sure = '1';
        b.textContent = `Discard ${plural(staged.size, 'change')} and close?`;
      }
    });
    return b;
  }

  function header(...controls) {
    return el('div', { className: 'vct-m-head' },
      el('h2', { textContent: 'Multi-event view' }), ...controls,
      closeButton());
  }

  // ---------------------------------------------------------------- table
  /** The grid screen, without loading anything. */
  function showGrid() {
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
        button('Express links', { className: 'vct-chip vct-m-links', disabled: true, onclick: showLinks }),
        settings.features.bulkEdit ? button('Edit', { className: 'vct-chip vct-m-links', disabled: true, title: 'Change targets, and open or hide roles, across these events', onclick: startEditing }) : '',
        settings.features.bulkEdit ? button('Copy custom roles', { className: 'vct-chip vct-m-links', disabled: true, title: 'Copy custom roles from one event to others', onclick: () => showCopy() }) : '',
        settings.features.combinedReports ? button('Combined reports', { className: 'vct-chip vct-m-links', disabled: true, title: 'The same report from several events, in one file', onclick: () => showReports() }) : ''),
      el('div', { className: 'vct-toolbar vct-m-bar' }, search, ...chips, status),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll', tabIndex: 0 })),
      legend());
  }

  function showTable() {
    editing = false;
    staged.clear();
    showGrid();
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
    const needData = dialog.querySelectorAll('.vct-m-links'); // buttons that work on loaded events
    for (const b of needData) b.disabled = true;
    const say = busy();
    let done = 0;
    const progress = () => say(`Loading ${done} of ${plural(next.length, 'event')}…`);
    progress();
    await inTurn(next, async (ev) => {
      if (mine !== turn) return;
      const read = await readEvent(ev.id, { fresh });
      ev.roles = read?.roles ?? null;
      ev.title = read?.title || ev.name;
      ev.reports = read?.reports ?? [];
      ev.at = read?.at ?? Date.now();
      done++;
      if (mine === turn) progress();
    });
    if (mine !== turn) return;
    events = next;
    loadedAt = new Date(Math.min(Date.now(), ...next.map((ev) => ev.at)));
    say(null);
    for (const b of needData) b.disabled = !events.some((ev) => ev.roles);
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
    if (editing) return editCell(ev, role);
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
  function neededCell(row) {
    const roles = Object.values(row.cells);
    if (editing) return editRowCell(row);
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
    cellEditors.clear();
    const all = buildRows(events);
    const rows = filterRows(all, { active: filters, text: query, favorites: settings.favoriteRoles });
    dialog.querySelector('.vct-m-status').textContent = statusText(rows.length, all.length);

    const head = el('tr', {}, el('th', { textContent: 'Role', scope: 'col' }),
      editing
        ? el('th', { textContent: events.length > 1 ? `Set at all ${events.length} events` : 'Set', scope: 'col', className: 'vct-m-need' })
        : el('th', { textContent: 'Still needed', scope: 'col', className: 'vct-m-need', title: 'Volunteers needed to reach every target, added up across these events' }));
    for (const ev of events) {
      head.append(el('th', { scope: 'col' }, el('a', { href: eventUrl(ev.id), target: '_blank', rel: 'noopener', textContent: ev.name, title: ev.name }),
        el('span', { className: 'vct-m-sub', textContent: ev.roles === null ? 'Couldn’t load' : ev.start }),
        editing && ev.roles && events.length > 1 ? button('Copy to others…', { className: 'vct-m-copy', title: `Give other events the same targets and hidden roles as ${ev.name}`, onclick: () => showCopySetup(ev.id) }) : ''));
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
        neededCell(row), ...events.map((ev) => roleCell(ev, row.cells[ev.id]))));
    }
    const shown = rows.flatMap((r) => Object.values(r.cells));
    const foot = el('tr', {}, rowHead(rows.length === all.length ? 'All roles' : `${plural(rows.length, 'role')} shown`),
      el('td', { className: 'vct-m-need', textContent: editing ? '' : needed(shown) ? `${needed(shown)} more` : '✓' }),
      ...events.map((ev) => el('td', {}, ev.roles ? counts(rows.map((r) => r.cells[ev.id]).filter(Boolean)) : '–')));

    const { scrollTop, scrollLeft } = scroller;
    const empty = all.length && !rows.length ? el('p', { className: 'vct-m-empty', textContent: filters.favorites && !Object.keys(settings.favoriteRoles).length ? 'No favorites yet. Turn off ★ Favorites, then click ☆ beside a role.' : 'No roles match.' }) : '';
    scroller.replaceChildren(el('table', {}, el('thead', {}, head), body, rows.length ? el('tfoot', {}, foot) : ''), empty);
    scroller.scrollTop = scrollTop;
    scroller.scrollLeft = scrollLeft;
  }

  // ---------------------------------------------------------------- editing
  const cellEditors = new Map(); // event and role -> function that redraws that cell's controls
  const cellKey = (ev, key) => `${ev.id}|${key}`;
  const stagedValue = (ev, key, field, now) => staged.get(`${cellKey(ev, key)}|${field}`)?.to ?? now;

  /** Note a change to make later. Going back to the current value drops it. */
  function stage(ev, role, field, to) {
    const key = roleKey(role);
    const from = field === 'target' ? role.target : role.open;
    const id = `${cellKey(ev, key)}|${field}`;
    if (to === from) staged.delete(id);
    else staged.set(id, { ev, key, name: plainRoleName(role.name), field, from, to });
    cellEditors.get(cellKey(ev, key))?.();
    showStaged();
  }
  /** "24 changes at 8 events" */
  const scope = (changes) => `${plural(changes.length, 'change')} at ${plural(new Set(changes.map((c) => c.ev.id)).size, 'event')}`;

  function showStaged() {
    const review = dialog.querySelector('.vct-m-review');
    if (!review) return;
    review.disabled = !staged.size;
    review.textContent = staged.size ? `Review ${scope([...staged.values()])}` : 'Review changes';
    const stop = dialog.querySelector('.vct-m-stop');
    delete stop.dataset.sure;
    stop.textContent = 'Cancel';
  }

  function startEditing() {
    editing = true;
    const status = dialog.querySelector('.vct-m-status');
    const several = events.length > 1;
    const stop = button('Cancel', { className: 'vct-chip vct-m-stop' });
    const leave = () => {
      if (staged.size && !stop.dataset.sure) {
        stop.dataset.sure = '1';
        stop.textContent = `Discard ${plural(staged.size, 'change')}?`;
        stop.focus();
      } else showTable();
    };
    stop.addEventListener('click', leave);
    dialog.oncancel = (e) => { e.preventDefault(); leave(); };
    const banner = el('div', { className: `vct-m-banner${several ? ' vct-m-several' : ''}` },
      el('strong', { textContent: several ? `Editing ${events.length} events` : `Editing ${events[0].name}` }),
      el('span', { textContent: 'Nothing changes in VMS until you review and confirm.' }),
      button('Review changes', { className: 'vct-chip vct-m-primary vct-m-review', disabled: true, onclick: () => showReview([...staged.values()]) }),
      several ? button('Copy one event’s setup to others', { className: 'vct-chip', onclick: () => showCopySetup() }) : '', stop);
    dialog.querySelector('.vct-m-head').replaceWith(header());
    dialog.querySelector('.vct-m-head').after(banner);
    dialog.querySelector('.vct-m-key').replaceWith(el('div', { className: 'vct-m-key' },
      el('span', { textContent: 'Assigned / target' }),
      el('span', {}, eye(true), ' Volunteers can apply'),
      el('span', {}, eye(false), ' Hidden from applicants'),
      el('span', { textContent: 'Click an eye to switch it' })));
    status.textContent = '';
    renderTable();
    showStaged();
  }

  function eye(open) {
    if (!open) return hiddenMark();
    const mark = hiddenMark();
    mark.querySelector('path:last-child').remove();
    mark.setAttribute('aria-label', 'Open');
    mark.title = 'Volunteers can apply';
    return mark;
  }

  const asTarget = (text) => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : null);
  function targetBox(label, value) {
    const box = el('input', { type: 'text', inputMode: 'numeric', maxLength: 3, value, className: 'vct-m-target' });
    box.setAttribute('aria-label', label);
    return box;
  }

  function editCell(ev, role) {
    const key = roleKey(role);
    const name = `${plainRoleName(role.name)} at ${ev.name}`;
    const td = el('td', { className: 'vct-m-edit', title: name });
    const box = targetBox(`Target: ${name}`, '');
    box.disabled = role.target === null;
    const was = el('span', { className: 'vct-m-sub' });
    const toggle = button('', { className: 'vct-m-toggle' });
    const wrap = el('div', {}, el('span', { textContent: `${role.assigned ?? '?'} /` }), box, role.open === null ? '' : toggle, was);
    td.append(wrap);
    box.addEventListener('input', () => {
      const n = asTarget(box.value);
      box.classList.toggle('vct-m-bad', n === null);
      stage(ev, role, 'target', n ?? role.target);
    });
    // An empty or invalid box isn't a change, so show the real target again when leaving it.
    box.addEventListener('blur', () => { if (asTarget(box.value) === null) draw(); });
    toggle.addEventListener('click', () => stage(ev, role, 'open', !stagedValue(ev, key, 'open', role.open)));
    const draw = () => {
      const target = stagedValue(ev, key, 'target', role.target);
      const open = stagedValue(ev, key, 'open', role.open);
      if (document.activeElement !== box || asTarget(box.value) !== null) {
        if (asTarget(box.value) !== target) box.value = target ?? '';
        box.classList.remove('vct-m-bad');
      }
      toggle.replaceChildren(eye(open));
      toggle.setAttribute('aria-label', `Volunteers can apply: ${name}`);
      toggle.setAttribute('aria-pressed', String(open));
      toggle.title = open ? 'Volunteers can apply. Click to hide this role' : 'Hidden. Click to let volunteers apply';
      const notes = [];
      if (target !== role.target) notes.push(`was ${role.target}`);
      if (open !== role.open) notes.push(open ? 'was hidden' : 'was open');
      was.textContent = notes.join(', ');
      td.classList.toggle('vct-m-staged', notes.length > 0);
    };
    cellEditors.set(cellKey(ev, key), draw);
    draw();
    return td;
  }

  /** One role at every event it's in: type a target, or open or hide it everywhere. */
  function editRowCell(row) {
    const td = el('td', { className: 'vct-m-need vct-m-edit' });
    const at = events.filter((ev) => row.cells[ev.id]);
    const everywhere = `${row.name} at ${plural(at.length, 'event')}`;
    const setOpen = (open) => { for (const ev of at) if (row.cells[ev.id].open !== null) stage(ev, row.cells[ev.id], 'open', open); };
    const box = targetBox(`Target: ${everywhere}`, '');
    box.placeholder = 'All';
    box.title = `Set the target for ${everywhere}`;
    box.addEventListener('input', () => {
      const n = asTarget(box.value);
      box.classList.toggle('vct-m-bad', n === null && box.value !== '');
      if (n !== null) for (const ev of at) if (row.cells[ev.id].target !== null) stage(ev, row.cells[ev.id], 'target', n);
    });
    const wrap = el('div', {}, box);
    for (const open of [true, false]) {
      const b = button('', { className: 'vct-m-toggle', title: `${open ? 'Let volunteers apply to' : 'Hide'} ${everywhere}`, onclick: () => setOpen(open) });
      b.setAttribute('aria-label', b.title);
      b.append(eye(open));
      b.firstChild.removeAttribute('title');
      wrap.append(b);
    }
    td.append(wrap);
    return td;
  }

  // ---------------------------------------------------------------- copy one event's setup
  /**
   * Give other events the same targets and open or hidden roles as one event. Uses that event's
   * edits, saved or not, and only fills in the table: the review and save steps are the usual ones.
   */
  function showCopySetup(fromId = '') {
    const back = () => { showGrid(); startEditing(); };
    dialog.oncancel = (e) => { e.preventDefault(); back(); };
    const loaded = events.filter((ev) => ev.roles);
    const from = loaded.find((ev) => ev.id === fromId) || loaded[0];
    const rows = buildRows(events).filter((row) => row.cells[from.id]);
    const showing = filterRows(rows, { active: filters, text: query, favorites: settings.favoriteRoles });

    const pick = el('select', { className: 'vct-input' }, ...loaded.map((ev) => el('option', { value: ev.id, textContent: `From ${ev.name}` })));
    pick.value = from.id;
    pick.setAttribute('aria-label', 'Copy from');
    pick.addEventListener('change', () => showCopySetup(pick.value));
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');
    const fill = button('Fill in the table', { className: 'vct-chip vct-m-primary' });
    const option = (text, checked) => {
      const box = el('input', { type: 'checkbox', checked });
      box.addEventListener('change', () => update());
      return { box, node: el('label', {}, box, el('span', { textContent: text })) };
    };
    const targets = option('Targets', true);
    const open = option('Which roles are hidden', true);
    const onlyShowing = option(`Only the ${plural(showing.length, 'role')} the table is showing now`, showing.length < rows.length);
    const pickEvents = picker('Copy to', loaded.filter((ev) => ev !== from).map((ev) => ({ value: ev, name: ev.name, note: ev.start, on: false })), () => update());

    /** What filling in would change: [{ ev, role, field, to }]. */
    const plan = () => pickEvents.chosen().flatMap((ev) => (onlyShowing.box.checked ? showing : rows).flatMap((row) => {
      const role = row.cells[ev.id];
      const model = row.cells[from.id];
      if (!role) return [];
      return [targets.box.checked && 'target', open.box.checked && 'open'].filter(Boolean)
        .map((field) => ({ ev, role, field, to: stagedValue(from, row.key, field, model[field]) }))
        .filter((c) => c.to !== null && role[c.field] !== null && stagedValue(ev, row.key, c.field, role[c.field]) !== c.to);
    }));
    const update = () => {
      const changes = plan();
      const absent = new Set((onlyShowing.box.checked ? showing : rows).filter((row) => pickEvents.chosen().some((ev) => !row.cells[ev.id])).map((r) => r.key)).size;
      fill.disabled = !changes.length;
      status.textContent = (!pickEvents.chosen().length ? 'Select the events to change.' : changes.length ? `Fills in ${scope(changes)}.` : 'Those events already match.')
        + (absent ? ` ${plural(absent, 'role')} not at every selected event will be left out there.` : '');
    };
    fill.addEventListener('click', () => {
      for (const c of plan()) stage(c.ev, c.role, c.field, c.to);
      back();
    });
    dialog.replaceChildren(header(el('strong', { textContent: 'Copy one event’s setup' }), pick, fill, button('Back to editing', { className: 'vct-chip', onclick: back })),
      el('div', { className: 'vct-m-banner vct-m-several' }, status, el('span', { textContent: 'Nothing is saved yet: you can adjust the table, then review.' })),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll vct-m-events vct-m-pick' },
        pickEvents.node,
        el('fieldset', {}, el('legend', { textContent: 'What to copy' }), targets.node, open.node, showing.length < rows.length ? onlyShowing.node : ''))));
    update();
  }

  // ---------------------------------------------------------------- review and save
  function describe(c) {
    if (c.field === 'copy') return 'Add this custom role';
    if (c.field === 'target') return `Target ${c.from} → ${c.to}`;
    return c.to ? 'Hidden → Volunteers can apply' : 'Volunteers can apply → Hidden';
  }
  /** Every change listed under its event. `extra` adds a last cell to each row. */
  function changeList(changes, extra = () => []) {
    const list = el('div', { className: 'vct-m-scroll vct-m-events' });
    for (const ev of [...new Map(changes.map((c) => [c.ev.id, c.ev])).values()].sort(byDate)) {
      const mine = changes.filter((c) => c.ev.id === ev.id);
      list.append(el('h3', {}, ev.name, el('span', { className: 'vct-count', textContent: ` ${ev.start} · ${plural(mine.length, 'change')}` })),
        el('table', { className: 'vct-m-changes' }, el('tbody', {}, ...mine.map((c) => el('tr', {}, el('td', { textContent: c.name }), el('td', { textContent: describe(c) }), ...extra(c))))));
    }
    return list;
  }

  /** The last stop before VMS changes. `back` returns to where the changes came from, keeping them. */
  function showReview(changes, back = () => { showGrid(); startEditing(); }) {
    turn++;
    editing = false;
    dialog.oncancel = (e) => { e.preventDefault(); back(); };
    const count = new Set(changes.map((c) => c.ev.id)).size;
    const save = button(`Save ${scope(changes)}`, { className: 'vct-chip vct-m-save', onclick: () => run(changes) });
    dialog.replaceChildren(header(el('strong', { textContent: 'Review changes' })),
      el('div', { className: `vct-m-banner${count > 1 ? ' vct-m-several' : ''}` },
        el('strong', { textContent: count > 1 ? `This changes ${count} events in VMS` : 'This changes 1 event in VMS' }),
        el('span', { textContent: changes[0].field === 'copy' ? 'To undo a copy, delete the role in VMS under Manage Custom Roles.' : 'You can undo it from the next screen.' }),
        save, button('Back', { className: 'vct-chip', onclick: back })),
      el('div', { className: 'vct-m-body' }, changeList(changes)));
  }

  const warnLeaving = (e) => { e.preventDefault(); e.returnValue = ''; };
  async function run(changes) {
    const mine = ++turn;
    for (const b of dialog.querySelectorAll('button')) b.disabled = true;
    dialog.oncancel = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warnLeaving);
    const say = busy();
    const progress = (done, total) => mine === turn && say(`Saving ${done} of ${total}. Keep this page open…`);
    progress(0, changes.length);
    const save = changes[0].field === 'copy' ? B.copyRoles : B.saveChanges;
    const results = await save(changes, progress);
    window.removeEventListener('beforeunload', warnLeaving);
    staged.clear();
    if (mine === turn && dialog) showResults(results);
  }

  function showResults(results) {
    dialog.oncancel = (e) => { e.preventDefault(); showTable(); };
    const count = (state) => results.filter((r) => r.state === state).length;
    const saved = results.filter((r) => r.state === 'saved');
    const failed = count('failed');
    const summary = [`${count('saved')} saved`, count('skipped') && `${count('skipped')} skipped`, failed && `${failed} not saved`].filter(Boolean).join(', ');
    const status = el('strong', { textContent: summary });
    status.setAttribute('role', 'status');
    const undo = saved.length && saved[0].field !== 'copy'
      ? button(`Undo ${plural(saved.length, 'change')}…`, { className: 'vct-chip', onclick: () => showReview(saved.map(({ state, note, ...c }) => ({ ...c, from: c.to, to: c.from })), () => showResults(results)) }) : '';
    const LABELS = { saved: '✓ Saved', skipped: 'Skipped', failed: '✗ Not saved' };
    // Problems first, so they aren't lost in a long list.
    const order = { failed: 0, skipped: 1, saved: 2 };
    dialog.replaceChildren(header(),
      el('div', { className: `vct-m-banner${failed ? ' vct-m-several' : ''}` }, status,
        el('span', { textContent: 'Each saved change was read back from VMS.' }),
        button('Back to table', { className: 'vct-chip vct-m-primary', onclick: showTable }), undo),
      el('div', { className: 'vct-m-body' }, changeList([...results].sort((a, b) => order[a.state] - order[b.state]),
        (r) => [el('td', { className: `vct-m-${r.state}`, textContent: r.note ? `${LABELS[r.state]}: ${r.note}` : LABELS[r.state] })])));
  }

  // ---------------------------------------------------------------- copy custom roles
  /** Pick an event, its custom roles, and the events to copy them to. VMS's own Clone does the copying. */
  function showCopy(fromId = '') {
    turn++;
    dialog.oncancel = (e) => { e.preventDefault(); showTable(); };
    const custom = (ev) => (ev.roles || []).filter((r) => r.custom);
    const sources = events.filter((ev) => custom(ev).length);
    const from = sources.find((ev) => ev.id === fromId) || sources[0];
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');
    const backButton = button('Back to table', { className: 'vct-chip', onclick: showTable });
    if (!from) {
      dialog.replaceChildren(header(el('strong', { textContent: 'Copy custom roles' }), backButton),
        el('p', { className: 'vct-m-empty', textContent: 'None of these events have custom roles. Create one in VMS under Manage Custom Roles, then Refresh.' }));
      return;
    }
    const pick = el('select', { className: 'vct-input' }, ...sources.map((ev) => el('option', { value: ev.id, textContent: `From ${ev.name} (${plural(custom(ev).length, 'custom role')})` })));
    pick.value = from.id;
    pick.setAttribute('aria-label', 'Copy from');
    pick.addEventListener('change', () => showCopy(pick.value));
    const review = button('Review copies', { className: 'vct-chip vct-m-primary' });
    const update = () => {
      const n = copies().length;
      review.disabled = !n;
      status.textContent = n ? plural(n, 'role') + ' to add' : 'Nothing to add. Select roles, and events that don’t have them yet.';
    };
    const unique = custom(from).filter((r, i, all) => all.findIndex((x) => roleKey(x) === roleKey(r)) === i);
    const pickRoles = picker('Custom roles to copy', unique.map((r) => ({ value: r, name: plainRoleName(r.name), note: `Target ${r.target ?? '?'}`, on: false })), () => update());
    const pickEvents = picker('Copy to', events.filter((ev) => ev.roles && ev !== from).map((ev) => ({ value: ev, name: ev.name, note: ev.start, on: false })), () => update());
    const copies = () => pickEvents.chosen().flatMap((ev) => pickRoles.chosen()
      .filter((r) => !ev.roles.some((x) => roleKey(x) === roleKey(r)))
      .map((r) => ({ ev, key: roleKey(r), name: plainRoleName(r.name), field: 'copy', sourceId: r.id, sourceEventId: from.id })));
    review.addEventListener('click', () => {
      const screen = [...dialog.childNodes];
      const cancel = dialog.oncancel;
      showReview(copies(), () => { dialog.replaceChildren(...screen); dialog.oncancel = cancel; });
    });
    dialog.replaceChildren(header(el('strong', { textContent: 'Copy custom roles' }), pick, review, backButton, status),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll vct-m-events vct-m-pick' }, pickRoles.node, pickEvents.node)));
    update();
  }

  // ---------------------------------------------------------------- combined reports
  /**
   * One report from several events in one file. The rows hold volunteers' personal data, so they stay in this
   * function's memory: never stored, never shown, and dropped on export or on leaving the screen.
   */
  function showReports() {
    turn++;
    dialog.oncancel = (e) => { e.preventDefault(); showTable(); };
    const reports = [...new Map(events.flatMap((ev) => ev.reports || []).map((r) => [r.id, r])).values()].sort((a, b) => a.name.localeCompare(b.name));
    const pick = el('select', { className: 'vct-input' }, el('option', { value: '', textContent: 'Choose a report' }), ...reports.map((r) => el('option', { value: r.id, textContent: r.name })));
    pick.setAttribute('aria-label', 'Report');
    const get = button('Get report', { className: 'vct-chip vct-m-primary' });
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');
    const update = () => {
      const n = pickEvents.chosen().length;
      get.disabled = !n || !pick.value;
      status.textContent = plural(n, 'event');
    };
    const pickEvents = picker('Events', events.filter((ev) => ev.roles).map((ev) => ({ value: ev, name: ev.name, note: ev.start, on: true })), () => update());
    pick.addEventListener('change', update);
    get.addEventListener('click', async () => {
      const mine = ++turn;
      const evs = pickEvents.chosen();
      const report = reports.find((r) => r.id === pick.value);
      get.disabled = true;
      const say = busy();
      say(`Getting 0 of ${plural(evs.length, 'event')}…`);
      const result = await R.getCombined(evs, report.id, {
        onProgress: (done) => mine === turn && say(`Getting ${done} of ${plural(evs.length, 'event')}…`),
        stopped: () => mine !== turn,
      });
      if (mine === turn) showReportReady(report, result);
    });
    dialog.replaceChildren(header(el('strong', { textContent: 'Combined reports' }), pick, get, button('Back to table', { className: 'vct-chip', onclick: showTable }), status),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll vct-m-events' }, pickEvents.node)));
    update();
  }

  function showReportReady(report, result) {
    let { rows } = result;
    const status = el('strong');
    status.setAttribute('role', 'status');
    const note = el('span', { textContent: 'Contains personal data. It’s only in this window’s memory, and is cleared once you export it or leave this screen.' });
    const failed = result.events.filter((r) => r.error).length;
    status.textContent = `${report.name}: ${plural(result.count, 'row')} from ${plural(result.events.length - failed, 'event')}${failed ? `, ${failed} missing` : ''}`;
    const leave = (next) => { rows = null; next(); };
    dialog.oncancel = (e) => { e.preventDefault(); leave(showReports); };
    const exported = (message) => {
      rows = null;
      for (const b of [download, sheets]) b.disabled = true;
      note.textContent = message;
    };
    const download = button('Download CSV', { className: 'vct-chip vct-m-primary', disabled: !result.count, onclick: () => {
      const url = URL.createObjectURL(new Blob([R.toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
      const a = el('a', { href: url, download: `${report.name.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_${plural(result.events.length - failed, 'event').replace(' ', '_')}.csv` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      exported('Downloaded, and cleared from this window. Delete the file when you’re done with it.');
    } });
    const sheets = button('📊 Open in Google Sheets', { className: 'vct-chip', disabled: !result.count, onclick: async () => {
      if (await openInSheets(R.toCopy(rows))) exported('Copied, and cleared from this window. In the new sheet, click cell A1 and paste.');
      else note.textContent = 'Couldn’t copy. Click in this window and try again.';
    } });
    dialog.replaceChildren(header(el('strong', { textContent: 'Combined reports' }), button('Choose another', { className: 'vct-chip', onclick: () => leave(showReports) }), button('Back to table', { className: 'vct-chip', onclick: () => leave(showTable) })),
      el('div', { className: `vct-m-banner${failed ? ' vct-m-several' : ''}` }, status, download, sheets, note),
      el('div', { className: 'vct-m-body' }, el('div', { className: 'vct-m-scroll vct-m-events' }, el('table', { className: 'vct-m-changes' }, el('tbody', {},
        ...result.events.map((r) => el('tr', {}, el('td', { textContent: r.ev.name }), el('td', { className: r.error ? 'vct-m-failed' : '', textContent: r.error || plural(r.count, 'row') }))))))));
  }

  /** Copy, then a new sheet. google-sheets-content.js shows where to paste, the same as for VMS's own reports. */
  async function openInSheets(content) {
    if (!await copyOut(content)) return false;
    await chrome.storage.local.set({ showGoogleSheetsGuidance: true });
    window.open('https://docs.google.com/spreadsheets/u/0/create', '_blank');
    return true;
  }

  // ---------------------------------------------------------------- express links
  /** A titled list of checkboxes with All and None: items are { value, name, note, on }. */
  function picker(title, items, onChange) {
    const boxes = items.map((it) => ({ it, box: el('input', { type: 'checkbox', checked: it.on }) }));
    const setAll = (on) => { for (const b of boxes) b.box.checked = on; onChange(); };
    const node = el('fieldset', {}, el('legend', { textContent: title }),
      el('div', { className: 'vct-toolbar' }, button('All', { className: 'vct-chip', onclick: () => setAll(true) }), button('None', { className: 'vct-chip', onclick: () => setAll(false) })),
      ...boxes.map(({ it, box }) => el('label', {}, box, el('span', { textContent: it.name }), el('span', { className: 'vct-count', textContent: it.note }))));
    node.addEventListener('change', onChange);
    return { node, chosen: () => boxes.filter((b) => b.box.checked).map((b) => b.it.value) };
  }

  /** Choose events and roles. Starts with the roles the table was showing. */
  function showLinks() {
    turn++;
    dialog.oncancel = (e) => { e.preventDefault(); showTable(); };
    const rows = buildRows(events).filter((row) => Object.values(row.cells).some((r) => r.express));
    const shown = new Set(filterRows(rows, { active: filters, text: query, favorites: settings.favoriteRoles }).map((r) => r.key));
    const get = button('Get links', { className: 'vct-chip vct-m-primary' });
    const status = el('span', { className: 'vct-count vct-m-status' });
    status.setAttribute('role', 'status');

    const pickEvents = picker('Events', events.filter((ev) => ev.roles).map((ev) => ({ value: ev, name: ev.name, note: ev.start, on: true })), () => update());
    const pickRoles = picker('Roles', rows.map((row) => ({ value: row, name: row.name, note: row.group === 'Key roles' ? 'Key' : '', on: shown.has(row.key) })), () => update());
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
      status.textContent = await copyOut(content) ? done : 'Couldn’t copy. Click in this window and try again.';
    };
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
        button('📊 Open in Google Sheets', { className: 'vct-chip', title: 'Copies the table and opens a new sheet to paste it into', onclick: async () => {
          status.textContent = await openInSheets(X.asTable(evs, rows, links)) ? 'Copied. In the new sheet, click cell A1 and paste.' : 'Couldn’t copy. Click in this window and try again.';
        } }),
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
