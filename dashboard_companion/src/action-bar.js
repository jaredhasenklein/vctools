// Action bar: Quick Actions for every persona, pinned under the header so
// they are reachable from every page (including inside sub-apps).
//
// With the overview on, there is one menu per persona, holding that
// persona's Quick Actions, placed in the top nav (one bar, no second row).
// FIRST's actions load their page whatever persona is selected
// (LoadUrl -> LoadApplicationInIframe), so no switch is needed.
// With the overview off, a second row shows the current persona's actions as
// buttons, as before.
//
// Actions are read from FIRST's own Quick Actions sections and click the
// original links, so FIRST's handlers run. Those sections are hidden.
DC.feature({ name: 'action-bar', classes: ['dc-actionbar-on'], own: '.dc-actionbar, .dc-persona-menu' }, async (s) => {
  if (!s.enabled || !s.layout || !s.actionBar || !DC.isTop) return;

  const header = document.querySelector('.nav-bar-header');
  if (!header || !document.getElementById('sidebar')) return false;
  // The persona menus live in our nav. Without it (layout.js couldn't start),
  // leave FIRST's own Quick Actions showing.
  if (s.overview && !document.querySelector('.dc-nav')) return false;
  document.documentElement.classList.add('dc-actionbar-on');

  const el = DC.el;

  // FIRST's Quick Actions links for one persona.
  function quickActions(app) {
    const root = document.getElementById(app);
    const section = root && root.querySelector('.quick-action-header')?.closest('.space-row');
    return section ? [...section.querySelectorAll('a.ds-btn')] : [];
  }
  const labelOf = (a) => a.textContent.replace(/\s+/g, ' ').trim();

  const bar = el('div', { class: 'dc-actionbar', role: 'toolbar', 'aria-label': 'Quick Actions' });
  if (!s.overview) header.append(bar);

  // One menu per persona, in the top nav after "Dashboard" (overview on).
  // Each holds the persona's Quick Actions, then (for Event Volunteer and Team)
  // one section per event or team with the pages and actions FIRST otherwise
  // only reaches from the Dashboard row.
  const item = (nodes, onClick, cls = '') => el('button', {
    type: 'button', class: 'dc-nav-item ' + cls, role: 'menuitem',
    on: { click: () => { DC.closeMenus(); onClick(); } }
  }, nodes);
  const actionItem = (a) => item([
    DC.icon(a.querySelector('img')?.getAttribute('src')),
    ...DC.firstText(labelOf(a)),
    DC.newTabMark(a)
  ], () => a.click());
  // One row per event or team, with a side flyout (› arrow) holding its
  // pages and actions, so long lists stay short. Each flyout item opens the
  // row through FIRST, then clicks a tab or button there (labels are FIRST's
  // own tab and button names). Opens on hover, focus, or click.
  const submenu = (openItem, title, subs, meta) => {
    const list = el('div', { class: 'dc-submenu-list', role: 'menu' },
      subs.map(([label, target]) => item([label], () => openItem(target))));
    const trigger = el('button', {
      type: 'button', class: 'dc-nav-item dc-submenu-trigger', role: 'menuitem',
      'aria-haspopup': 'true', 'aria-expanded': 'false'
    }, [
      el('span', { class: 'dc-row-main' }, [
        ...DC.firstText(title),
        meta ? el('span', { class: 'dc-row-meta ' + (meta.cls || '') }, DC.firstText(meta.text)) : null
      ]),
      el('span', { class: 'dc-chevron-right', 'aria-hidden': 'true' })
    ]);
    const wrap = el('div', { class: 'dc-submenu' }, [trigger, list]);
    const open = (on) => {
      for (const other of wrap.parentElement?.querySelectorAll('.dc-submenu.dc-sub-open') || []) {
        if (other !== wrap) { other.classList.remove('dc-sub-open'); other.firstChild.setAttribute('aria-expanded', 'false'); }
      }
      wrap.classList.toggle('dc-sub-open', on);
      trigger.setAttribute('aria-expanded', String(on));
      if (on) {
        list.classList.remove('dc-submenu-list--flip');
        if (list.getBoundingClientRect().right > document.documentElement.clientWidth - 4) {
          list.classList.add('dc-submenu-list--flip');
        }
      }
    };
    // With a mouse, hovering opens the flyout, so a click must keep it open
    // rather than toggle it shut. Where flyouts open inline (More menu, narrow
    // windows), and for touch and keyboard, hovering does nothing and a click
    // toggles.
    const hovers = () => matchMedia('(hover: hover)').matches &&
      !wrap.closest('.dc-more-list') && !document.documentElement.classList.contains('dc-nav-compact');
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const byMouse = e.detail > 0 && hovers();
      open(byMouse || !wrap.classList.contains('dc-sub-open'));
    });
    wrap.addEventListener('mouseenter', () => { if (hovers()) open(true); });
    wrap.addEventListener('mouseleave', () => { if (hovers()) open(false); });
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { open(true); list.querySelector('button')?.focus(); }
    });
    list.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { open(false); trigger.focus(); }
    });
    return wrap;
  };
  const group = (rows) => (rows.length ? [el('div', { class: 'dc-menu-sep', role: 'separator' }), ...rows] : []);

  const TEAM_TABS = [
    ['Team Information', '#tab-btn-info'],
    ['Team Finances', '#tab-btn-finances'],
    ['Team Roster', '#tab-btn-roster'],
    ['Team Events and Awards', '#tab-btn-events-awards']
  ];
  // FIRST's event page has no Edit Application button once a role is assigned.
  const eventActions = (e) => [
    ['Role Information', null], // the event page itself (FIRST's tab name)
    e.Status === 'ASSIGNED' ? null : ['Edit Application', /^Edit Application$/],
    ['Contact Volunteer Coordinator', /^Contact Volunteer Coordinator$/]
  ].filter(Boolean);

  // "Role Assigned · Volunteer Coordinator": FIRST's status label, plus the
  // assigned role name(s) once a role is assigned.
  function eventMeta(e, STATUS) {
    const status = STATUS[e.Status] || e.Status;
    if (e.Status !== 'ASSIGNED') return status;
    const roles = (e.RolesInformation || []).map((r) => r.Role).filter(Boolean);
    return roles.length ? `${status} · ${roles.join(', ')}` : status;
  }

  // A persona's events or teams, from the lists the home page uses.
  const LIST = { VolunteersApp: 'events', TeamsApp: 'teams' };
  const loading = () => el('div', { class: 'dc-menu-loading', role: 'status', 'aria-label': 'Loading' }, [
    el('div', { class: 'dc-spinner', 'aria-hidden': 'true' })
  ]);
  function extraItems(app) {
    const items = LIST[app] ? DC.home.data[LIST[app]] : [];
    if (!items) return group([loading()]);
    if (app === 'TeamsApp') {
      return group(items.map((t) => submenu((then) => DC.openTeam(t, then),
        t.TeamName + (t.TeamCode ? ' #' + t.TeamCode : ''), TEAM_TABS,
        t.ProgramName ? { text: t.ProgramName } : null)));
    }
    // Status in FIRST's own row labels ("Role Assigned", "Pending").
    const STATUS = { ASSIGNED: 'Role Assigned', PENDING: 'Pending' };
    return group(items.slice()
      .sort((a, b) => new Date(a.EventStart) - new Date(b.EventStart))
      .map((e) => submenu((then) => DC.openEvent(e, then), e.EventName, eventActions(e),
        e.Status ? {
          text: eventMeta(e, STATUS),
          cls: e.Status === 'ASSIGNED' ? 'dc-row-meta--assigned' : ''
        } : null)));
  }

  // Menus go into the nav right away, so it doesn't shift when the data
  // arrives; each shows a spinner until its items are ready. A persona with
  // nothing to offer loses its menu at the end.
  const personaMenus = new Map(); // app -> dropdown
  function placeMenus() {
    const nav = document.querySelector('.dc-nav');
    if (!nav || personaMenus.size) return;
    let after = nav.querySelector('.dc-home');
    for (const p of DC.PERSONAS) {
      const menu = DC.dropdown([
        el('span', { class: 'dc-dot', 'aria-hidden': 'true' }),
        el('span', { class: 'dc-label', text: p.label })
      ], [loading()], 'dc-persona-menu');
      menu.dataset.app = p.app;
      menu.style.setProperty('--dc-persona-color', p.color);
      if (after) after.after(menu); else nav.prepend(menu);
      after = menu;
      personaMenus.set(p.app, menu);
    }
  }
  function fillMenu(app, last = false) {
    const menu = personaMenus.get(app);
    if (!menu) return;
    const items = [...quickActions(app).map(actionItem), ...extraItems(app)];
    if (items.length) menu.querySelector('.dc-menu').replaceChildren(...items);
    else if (last) menu.remove();
  }
  function renderMenus(last = false) {
    placeMenus();
    for (const p of DC.PERSONAS) fillMenu(p.app, last);
  }
  if (s.overview) {
    DC.home.on((key) => {
      for (const [app, list] of Object.entries(LIST)) if (list === key) fillMenu(app);
    });
  }

  // Current persona's actions as buttons (overview off).
  function renderCurrent() {
    const p = DC.currentPersona();
    bar.replaceChildren();
    if (!p) { bar.hidden = true; return; }
    const actions = quickActions(p.app);
    bar.hidden = actions.length === 0;
    bar.style.setProperty('--dc-persona-color', p.color);
    bar.append(el('span', { class: 'dc-actionbar-label' }, [
      el('span', { class: 'dc-dot', 'aria-hidden': 'true' }), 'Quick Actions'
    ]));
    for (const a of actions) {
      bar.append(el('button', {
        type: 'button', class: 'dc-action', on: { click: () => a.click() }
      }, [DC.icon(a.querySelector('img')?.getAttribute('src')), ...DC.firstText(labelOf(a)), DC.newTabMark(a)]));
    }
  }

  const render = s.overview ? renderMenus : renderCurrent;
  const ready = () => (!s.overview || document.querySelector('.dc-nav')) &&
    DC.PERSONAS.some((p) => quickActions(p.app).length);

  // FIRST fills its Quick Actions sections after load; re-render once they exist.
  render();
  if (!s.overview) DC.onPersonaChange(() => render());
  let tries = 0;
  const wait = setInterval(() => {
    tries++;
    if (ready() || tries > 20) { clearInterval(wait); render(true); }
  }, 500);
});
