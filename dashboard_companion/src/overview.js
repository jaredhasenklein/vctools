// Overview: one Dashboard home for every persona.
//
// Reads FIRST's own dashboard data feeds (the same requests the page already
// makes; read-only POSTs that return JSON) and shows events and teams
// together, so you don't have to switch personas to see them. FIRST's
// per-persona list is hidden while this is on.
//
// Each list shows as soon as it arrives. On a reload the last known lists show
// right away and are replaced when the fresh ones come in (DC.home).
//
// Opening a row loads FIRST's own page for it (DC.openEvent, DC.openTeam).
//
// UI text rule: only labels FIRST already uses (see CLAUDE.md).
DC.feature({ name: 'overview', classes: ['dc-overview-on'], own: '.dc-overview' }, async (s, fail) => {
  if (!s.enabled || !s.layout || !s.overview || !DC.isTop) return;
  const main = document.querySelector('.body-main-content');
  if (!main || !document.getElementById('sidebar')) return false;
  // FIRST's Quick Actions are inside the lists this hides, and our nav is what
  // replaces them. Without it (layout.js couldn't start), leave both showing.
  if (!document.querySelector('.dc-nav')) return false;

  const el = DC.el;
  const persona = (app) => DC.PERSONAS.find((p) => p.app === app);

  // ---- render -----------------------------------------------------------------

  const fmtDates = (a, b) => (a && b && a !== b ? `${a} – ${b}` : a || b || '');
  const STATUS = { ASSIGNED: 'Role Assigned', PENDING: 'Pending' }; // FIRST's row labels

  function section(app, title, body, action = null) {
    const p = persona(app);
    return el('section', { class: 'dc-ov-section', style: `--dc-persona-color:${p.color}` }, [
      el('div', { class: 'dc-ov-head' }, [
        el('h2', { class: 'dc-ov-title' }, [el('span', { class: 'dc-dot', 'aria-hidden': 'true' }), title]),
        action
      ]),
      ...[].concat(body)
    ]);
  }

  // A row opens on click anywhere; its name is a real button, so it looks
  // clickable and works from the keyboard and with screen readers.
  const row = (open, cells) => el('tr', { class: 'dc-ov-row', on: { click: open } }, cells);
  const nameButton = (open, name) => el('button', {
    type: 'button', class: 'dc-ov-name',
    on: { click: (e) => { e.stopPropagation(); open(); } }
  }, DC.firstText(name));
  // If FIRST's row never appears (DC.openRow), show FIRST's own list instead.
  const orShowFirst = async (app, opened) => {
    if (await opened) return;
    document.documentElement.classList.remove('dc-overview-on');
    document.getElementById(app)?.scrollIntoView();
  };

  const byText = (f) => (a, b) => String(f(a)).localeCompare(String(f(b)), undefined, { numeric: true });

  // A table with FIRST's own search, filter and sort controls above it. They
  // work on the rows already loaded, right away (no Apply button). Short lists
  // don't need them, so they show only past FILTER_MIN rows.
  //   headers: column names
  //   rowOf(item): the <tr>
  //   search: { label, text(item) } or null
  //   filters: [{ label, value(item) }]
  //   sorts: [{ label, compare }], the first is the default
  const FILTER_MIN = 5;
  function list(items, { headers, rowOf, empty, search, filters, sorts }) {
    const tbody = el('tbody');
    const tableEl = el('table', { class: 'dc-ov-table' }, [
      el('thead', {}, [el('tr', {}, headers.map((h) => el('th', { scope: 'col', text: h })))]),
      tbody
    ]);
    const query = search && el('input', {
      type: 'search', class: 'dc-ov-input dc-ov-search', placeholder: search.label, 'aria-label': search.label
    });
    const selects = filters.map((f) => {
      const values = [...new Set(items.map(f.value).filter(Boolean))].sort();
      return el('select', { class: 'dc-ov-input', 'aria-label': f.label }, [
        el('option', { value: '', text: f.label }),
        ...values.map((v) => el('option', { value: v, text: v }))
      ]);
    });
    const sort = el('select', { class: 'dc-ov-input' },
      sorts.map((o, i) => el('option', { value: String(i), text: o.label })));
    const draw = () => {
      const q = query ? query.value.trim().toLowerCase() : '';
      const shown = items
        .filter((x) => (!q || search.text(x).toLowerCase().includes(q)) &&
          filters.every((f, i) => !selects[i].value || f.value(x) === selects[i].value))
        .sort(sorts[Number(sort.value) || 0].compare);
      tbody.replaceChildren(...(shown.length ? shown.map(rowOf)
        : [el('tr', {}, [el('td', { class: 'dc-ov-empty', colspan: String(headers.length), text: empty })])]));
    };
    draw();
    if (items.length <= FILTER_MIN) return [tableEl];
    for (const c of [query, ...selects, sort]) c?.addEventListener('input', draw);
    return [el('div', { class: 'dc-ov-filters' }, [
      query, ...selects,
      el('label', { class: 'dc-ov-sort' }, ['Sort by: ', sort])
    ]), tableEl];
  }

  const flag = (text) => [el('span', { class: 'dc-dot', 'aria-hidden': 'true' }), text];

  // Opens FIRST Training with FIRST's own sidebar link.
  function missingTraining() {
    const link = DC.sidebarLink('FIRST Training');
    if (!link) return el('div', { class: 'dc-ov-missing' }, flag('Missing Training'));
    return el('button', {
      type: 'button', class: 'dc-ov-missing dc-ov-missing--link', title: 'FIRST Training',
      on: { click: (e) => { e.stopPropagation(); link.click(); } }
    }, [...flag('Missing Training'), DC.newTabMark(link)]);
  }

  // FIRST's own Quick Action, as a button beside the list it belongs to.
  function volunteerButton() {
    const LABEL = 'Volunteer for an Event';
    return el('button', {
      type: 'button', class: 'dc-action',
      on: {
        click: () => {
          const a = [...document.querySelectorAll('#VolunteersApp a.ds-btn')]
            .find((x) => x.textContent.replace(/\s+/g, ' ').trim() === LABEL);
          if (a) a.click(); else DC.loadInDashboard('/Volunteers//Wizard/Search');
        }
      }
    }, [LABEL]);
  }

  function eventsSection(events) {
    if (!events.length) return null;
    const statusOf = (e) => STATUS[e.Status] || e.Status || '';
    const programOf = (e) => e.ProgramName || e.ProgramCode || '';
    const rolesOf = (e) => {
      const roles = (e.RolesInformation || []).map((r) => r.Role).filter(Boolean);
      return roles.length ? roles : [e.Role].filter(Boolean);
    };
    const open = (e) => () => orShowFirst('VolunteersApp', DC.openEvent(e));
    const rowOf = (e) => row(open(e), [
      el('td', {}, [
        el('span', { class: 'dc-ov-status dc-ov-status--' + String(e.Status).toLowerCase(), text: statusOf(e) }),
        ...rolesOf(e).map((r) => el('div', { class: 'dc-ov-sub', text: r })),
        // Same flag and wording as the badge in FIRST's own volunteer list.
        e.NeedsCertification === true ? missingTraining() : null
      ]),
      el('td', {}, [nameButton(open(e), e.EventName)]),
      el('td', {}, DC.firstText(programOf(e))),
      el('td', { class: 'dc-nowrap', text: fmtDates(e.EventStart, e.EventEnd) }),
      el('td', {}, [
        el('div', { text: e.Venue || '' }),
        el('div', { class: 'dc-ov-sub', text: [e.City, e.StateProv].filter(Boolean).join(', ') })
      ]),
      el('td', { class: 'dc-nowrap', text: e.SetupDate || '' }),
      el('td', { class: 'dc-nowrap', text: e.TearDownDate || '' })
    ]);
    return section('VolunteersApp', 'Event Volunteer List', list(events, {
      headers: ['Volunteer Role List', 'Event Name', 'Program', 'Event Dates', 'Event Location', 'Set Up Date', 'Tear Down Date'],
      rowOf,
      empty: 'No events found',
      search: {
        label: 'Search all volunteer events...',
        text: (e) => [e.EventName, e.Venue, e.City, e.StateProv, programOf(e), ...rolesOf(e)].join(' ')
      },
      filters: [
        { label: 'Program', value: programOf },
        { label: 'Event Type', value: (e) => e.EventSubtypeMoniker },
        { label: 'Assignment Status', value: statusOf }
      ],
      sorts: [
        { label: 'Event Start Date', compare: (a, b) => new Date(a.EventStart) - new Date(b.EventStart) },
        { label: 'Event Name', compare: byText((e) => e.EventName) },
        { label: 'Program', compare: byText(programOf) }
      ]
    }), volunteerButton());
  }

  // Same rules and wording as the statuses in FIRST's own team list
  // (#list-team-dashboard-template).
  function teamStatuses(t) {
    const out = [];
    const task = (text) => out.push(el('div', { class: 'dc-ov-missing' }, flag(text)));
    if (t.FlagHasTask) task('Outstanding Task(s)');
    if (t.FlagRosterTask) task('Pending Roster Task');
    if (t.IsFRC && t.FlagKickoffEventsTask) task('Kickoff Selection Missing');
    else if (!t.FlagEventsTask) out.push(el('div', { class: 'dc-ov-ready', text: '✓ Event Ready' }));
    return out;
  }

  function teamsSection(teams) {
    if (!teams.length) return null;
    const open = (x) => () => orShowFirst('TeamsApp', DC.openTeam(x));
    const rowOf = (x) => row(open(x), [
      el('td', {}, teamStatuses(x)),
      el('td', {}, [nameButton(open(x), x.TeamName)]),
      el('td', { class: 'dc-nowrap', text: x.TeamCode ? '#' + x.TeamCode : '' }),
      el('td', {}, DC.firstText(x.ProgramName || '')),
      el('td', { class: 'dc-nowrap', text: x.TeamCategory || '' }),
      el('td', { text: x.FlagReturningTeam ? 'Yes' : 'No' })
    ]);
    return section('TeamsApp', 'Team List', list(teams, {
      headers: ['Status', 'Team Name', 'Team Number', 'Program', 'Team Type', 'Participating Team'],
      rowOf,
      empty: 'No teams found',
      search: null,
      filters: [
        { label: 'Program', value: (x) => x.ProgramName },
        { label: 'Participating', value: (x) => (x.FlagReturningTeam ? 'Yes' : 'No') }
      ],
      sorts: [
        { label: 'Team Number', compare: byText((x) => x.TeamCode || '') },
        { label: 'Program', compare: byText((x) => x.ProgramName || '') },
        { label: 'Team Name', compare: byText((x) => x.TeamName || '') }
      ]
    }));
  }

  // "Where things moved": shown once, until dismissed, to people coming from
  // FIRST's sidebar. Only when every part it describes is on.
  function movedTip() {
    if (s.movedNoteSeen || !s.actionBar) return null;
    const tip = el('div', { class: 'dc-tip', role: 'note', 'aria-labelledby': 'dc-tip-title' }, [
      el('div', {}, [
        el('div', { class: 'dc-tip-title', id: 'dc-tip-title', text: 'Where things moved' }),
        el('ul', {}, [
          ['Switch Persona', 'every persona now has its own menu at the top'],
          ['My Account', 'Profile > My Profile'],
          ['My Policies', 'Profile > Acknowledgement Forms'],
          ['Log Out', 'the menu under your name']
        ].map(([was, now]) => el('li', {}, [el('strong', { text: was }), ': ' + now]))),
        el('div', { class: 'dc-tip-by' }, [
          DC.mark(),
          el('span', { text: 'Powered by Dashboard Companion. This icon in the top menu opens its settings.' })
        ])
      ]),
      el('button', {
        type: 'button', class: 'dc-action', text: 'Got it',
        on: { click: () => { chrome.storage.sync.set({ movedNoteSeen: true }); tip.remove(); } }
      })
    ]);
    return tip;
  }

  // Personas we can't render row-by-row: show FIRST's heading as a link that
  // switches to that persona's own dashboard. Only when they have entries.
  function linkSection(app, title, count) {
    if (!count) return null;
    return section(app, '', el('button', {
      type: 'button', class: 'dc-ov-link',
      on: { click: () => { document.documentElement.classList.remove('dc-overview-on'); DC.switchPersona(app); } }
    }, [title]));
  }

  // One place per section, filled when its data arrives. The spinner stays
  // below them until both lists are known.
  const SECTIONS = {
    events: eventsSection,
    teams: teamsSection,
    students: (n) => linkSection('StudentsApp', 'My Youth Dashboard', n),
    accounts: (n) => linkSection('ClassPackApp', 'My Class Packs', n)
  };
  const data = DC.home.data;
  const slots = Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, el('div')]));
  const spinner = el('div', { class: 'dc-ov-loading', role: 'status', 'aria-label': 'Loading' }, [
    el('div', { class: 'dc-spinner', 'aria-hidden': 'true' })
  ]);
  const tipSlot = el('div');
  const box = el('div', { class: 'dc-overview', 'aria-live': 'polite', 'aria-busy': 'true' },
    [tipSlot, ...Object.values(slots), spinner]);
  main.prepend(box);

  let tipShown = false;
  const draw = (key) => {
    if (!(key in data) || !box.isConnected) return; // not connected: turned off by fail()
    slots[key].replaceChildren(...[SECTIONS[key](data[key])].filter(Boolean));
    const any = Object.values(slots).some((x) => x.firstChild);
    if (any && !tipShown) { tipShown = true; tipSlot.append(movedTip() || ''); }
    if ('events' in data && 'teams' in data && (any || ('students' in data && 'accounts' in data))) {
      if (spinner.isConnected) { DC.holdFirstLoader(); spinner.remove(); box.removeAttribute('aria-busy'); }
    }
    // Nothing to show: fall back to FIRST's own dashboard (with its own
    // welcome / empty-state text).
    // Same when a list couldn't be loaded, so nothing goes missing silently.
    const known = Object.keys(SECTIONS).every((k) => k in data);
    const failed = DC.home.failed.has('events') || DC.home.failed.has('teams');
    const show = !failed && (any || !known);
    document.documentElement.classList.toggle('dc-overview-on', show);
    box.classList.toggle('dc-ov-none', !show);
  };
  DC.home.on((key) => { try { draw(key); } catch (err) { fail(err); } });
  DC.home.start(); // normally already running (early.js)
  DC.home.restore();
  for (const key of Object.keys(SECTIONS)) draw(key);

  // Show the overview only on the Dashboard home: hide it whenever a sub-app
  // (appFrame) or FIRST's "Choose Your Role" screen is showing.
  const update = () => {
    const frame = document.getElementById('appFrame');
    const roles = document.getElementById('RoleSelection');
    const inApp = (frame && frame.offsetParent) || (roles && roles.offsetParent);
    box.hidden = !!inApp;
  };
  update();
  new MutationObserver(update).observe(main, {
    subtree: true, attributes: true, attributeFilter: ['style', 'class']
  });

  // Back on the home page after visiting another page: something may have
  // changed there, so get the lists again. What is showing stays until then.
  let wasOpen = false;
  DC.onViewChange((frame) => {
    if (!frame && wasOpen) DC.home.refresh();
    wasOpen = !!frame;
  });
});
