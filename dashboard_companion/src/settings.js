// Shared helpers for every content script. One global namespace: DC.
// Loaded first in every frame.
window.DC = window.DC || {};

// ---- settings ---------------------------------------------------------------
// Defaults keep every feature on; the popup toggles them.
DC.DEFAULTS = { enabled: true, scrollFix: true, layout: true, actionBar: true, overview: true };
// Read everything stored and fill gaps from DEFAULTS, so a setting is never
// dropped just because a file's DEFAULTS list doesn't name it.
//
// Migration: earlier builds could leave actionBar/overview stored as off
// without the user choosing that. Settings version 2 turns them on once;
// after that, the user's choice sticks.
DC.SETTINGS_VERSION = 2;
// Settings as shown in the popup and the on-page flyout: label and help text.
// One list, so the two stay in sync.
DC.SETTINGS_INFO = [
  { key: 'enabled', label: 'Enabled',
    help: 'Turns all Dashboard Companion changes on or off.' },
  { key: 'scrollFix', label: 'Single scroll bar',
    help: 'Removes nested scroll bars so only the page scrolls.' },
  { key: 'layout', label: 'Compact layout and top nav',
    help: 'Replaces the sidebar with a top menu, tightens spacing, and tidies pages.' },
  // Stored key is still 'actionBar' (its original name) so saved choices carry over.
  { key: 'actionBar', label: 'Persona menus',
    help: "Adds each persona's Quick Actions, events, and teams to the top menu." },
  { key: 'overview', label: 'Consolidated homepage',
    help: 'Shows your events and teams together on the Dashboard, without switching persona.' }
];

// Shown above the switches in both places.
DC.SETTINGS_WARNING = 'Dashboard Companion works best with all settings on. If you turn some off, parts of the Dashboard may not work as expected.';

//
// Read once per frame and shared by every script in it. If storage can't be
// read, the defaults apply.
const readSettings = async () => {
  let stored = {};
  try {
    stored = await chrome.storage.sync.get(null);
    if ((stored.settingsVersion || 1) < DC.SETTINGS_VERSION) {
      const fix = { actionBar: true, overview: true, settingsVersion: DC.SETTINGS_VERSION };
      Object.assign(stored, fix);
      if (DC.isTop) await chrome.storage.sync.set(fix); // once, not from every frame
    }
  } catch (err) { console.warn('[Dashboard Companion] could not read settings', err); }
  return { ...DC.DEFAULTS, ...stored };
};
let settings;
DC.getSettings = () => (settings ??= readSettings());

// ---- where and how features run ---------------------------------------------
DC.isTop = window.top === window;

// Is this the Dashboard, or a frame (at any depth) inside it? The same site
// also hosts VMS and pages opened on their own, which we leave alone. Frames
// ask the top page, because their own address (/Teams/..., /Profile/...) is the
// same whether or not they are in the Dashboard.
DC.inDashboard = (() => {
  try { return /^\/Dashboard(\/|$)/i.test(window.top.location.pathname); }
  catch { return false; } // the top page is another site
})();

// Every feature script runs through this, so a failure leaves FIRST's page
// working. early.js hides FIRST's version before the features run; if run()
// throws, or returns false because FIRST's page isn't as expected, remove that
// feature's classes from <html> and anything it added.
//   classes: classes on <html> this feature owns
//   own: selector for the elements it adds
// run(settings, fail): call fail(error) for errors in later callbacks.
// Features run one at a time in manifest order, so a later one can tell whether
// an earlier one (the nav) is there.
let lastFeature = Promise.resolve();
DC.feature = ({ name, classes = [], own }, run) => {
  if (!DC.inDashboard) return;
  const fail = (why) => {
    console.warn('[Dashboard Companion] ' + name + ' is off on this page:', why);
    document.documentElement.classList.remove(...classes);
    if (own) for (const e of document.querySelectorAll(own)) e.remove();
  };
  lastFeature = lastFeature.then(async () => {
    try {
      if (await run(await DC.getSettings(), fail) === false) fail('page not as expected');
    } catch (err) { fail(err); }
  });
};

// Save one setting and reload the page so it takes effect. Shows a centered
// loading spinner right away, since the reload takes a moment.
// The page open in the Dashboard frame is remembered for this tab, so the
// reload comes back to it instead of the home page (flyout.js reopens it).
DC.RETURN_KEY = 'dcReturnTo';
DC.saveSettingAndReload = async (key, value) => {
  DC.showLoading();
  try {
    const loc = DC.openFrame()?.contentWindow.location;
    if (loc && loc.origin === location.origin) sessionStorage.setItem(DC.RETURN_KEY, loc.pathname + loc.search);
  } catch {}
  try { await chrome.storage.sync.set({ [key]: value }); } finally { location.reload(); }
};
DC.showLoading = () => {
  if (document.querySelector('.dc-loading')) return;
  document.body.append(DC.el('div', { class: 'dc-loading', role: 'status', 'aria-label': 'Loading' }, [
    DC.el('div', { class: 'dc-spinner', 'aria-hidden': 'true' })
  ]));
};

// FIRST's own loader: one blue wheel in the top page (.loader-wrapper), which
// its pages and frames show and hide. While our red wheel is up, CSS keeps the
// blue one invisible (companion.css), so only one shows. CSS uses visibility,
// not display, so this can still tell whether FIRST is loading.
DC.firstLoaderOn = () => {
  const l = document.querySelector('.loader-wrapper');
  return !!l && getComputedStyle(l).display !== 'none';
};
// Our content is ready but FIRST's loader may run a moment longer: keep it
// invisible until it finishes, so a blue wheel doesn't follow the red one.
DC.holdFirstLoader = () => {
  if (!DC.firstLoaderOn()) return;
  const root = document.documentElement;
  root.classList.add('dc-hold-loader');
  const start = Date.now();
  const t = setInterval(() => {
    if (DC.firstLoaderOn() && Date.now() - start < 5000) return;
    clearInterval(t);
    root.classList.remove('dc-hold-loader');
  }, 100);
};

// Open a FIRST page inside the Dashboard the way FIRST's own buttons do
// (LoadUrl, which lives in the page). The inline onclick runs in the page's
// context, which the extension's scripts can't call directly.
DC.loadInDashboard = (url) => {
  const a = DC.el('a', { href: url, hidden: '', onclick: 'event.preventDefault(); LoadUrl(this.href);' });
  document.body.append(a);
  a.click();
  a.remove();
};

// ---- FIRST data and navigation ------------------------------------------------

// The Dashboard frame, if a FIRST page is showing in it; null on the home page.
DC.openFrame = () => {
  const f = document.getElementById('appFrame');
  return f && f.offsetParent ? f : null;
};

// Call fn(frame or null) now, whenever the Dashboard moves between its home
// page and a page in the frame, and whenever the frame loads another page.
DC.onViewChange = (fn) => {
  const main = document.querySelector('.body-main-content');
  const frame = document.getElementById('appFrame');
  if (!main || !frame) return;
  let shown;
  const check = () => {
    const now = !!DC.openFrame();
    if (now !== shown) { shown = now; fn(now ? frame : null); }
  };
  check();
  new MutationObserver(check).observe(main, {
    subtree: true, attributes: true, attributeFilter: ['style', 'class']
  });
  frame.addEventListener('load', () => { if (DC.openFrame()) fn(frame); });
};

// FIRST's own sidebar link with this exact text (hidden by our layout, but it
// still works when clicked), or undefined if FIRST removed it.
DC.sidebarLink = (label) =>
  [...document.querySelectorAll('#sidebar a')].find(
    (a) => a.textContent.replace(/\s+/g, ' ').trim() === label
  );

// The signed-in name. FIRST keeps it in the sidebar, and moves it to the header
// in windows 768px or narrower.
DC.userName = () => (document.querySelector('#sidebar .user, .nav-bar-header .user')?.textContent || '')
  .replace(/\s+/g, ' ').trim();

// The arrow after a link that opens a new tab.
DC.newTabMark = (a) => (a && (a.target === '_blank' || (a.host && a.host !== location.host))
  ? DC.el('span', { class: 'dc-ext', 'aria-hidden': 'true', text: ' ↗' }) : null);

// FIRST's dashboard data feeds: read-only POSTs returning JSON.
DC.feed = async (name, params) => {
  try {
    const r = await fetch('/Dashboard/Dashboard/' + name, {
      method: 'POST', credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(params ? { 'Content-Type': 'application/json' } : {})
      },
      ...(params ? { body: JSON.stringify(params) } : {})
    });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};

// The lists on the home page and in the persona menus: events, teams, and how
// many youth and class pack entries there are.
//   DC.home.data      { events, teams, students, accounts }; a key is missing
//                     until it is known
//   DC.home.on(fn)    fn(key) when one of them arrives or changes
//   DC.home.start()   fetch everything (early.js, as soon as the page starts)
//   DC.home.refresh() fetch events and teams again (back on the home page)
//   DC.home.failed    keys whose request failed with nothing to show instead
//   DC.home.restore() show the last known lists until the fresh ones arrive
//
// FIRST's server handles one Dashboard request at a time per person (about a
// second each), so the order matters: the two lists first, then the counts.
// The last known lists are kept in sessionStorage: this tab only, gone when it
// closes or on Log Out. Only the fields we show are kept.
DC.home = (() => {
  const KEY = 'dcHome';
  const EVENT = ['EventId', 'EventName', 'EventStart', 'EventEnd', 'SetupDate', 'TearDownDate',
    'EventSubtypeMoniker', 'ProgramName', 'ProgramCode', 'Status', 'Role', 'Venue', 'City',
    'StateProv', 'NeedsCertification'];
  const TEAM = ['fk_team_profiles', 'TeamName', 'TeamCode', 'ProgramName', 'TeamCategory',
    'FlagReturningTeam', 'FlagHasTask', 'FlagRosterTask', 'FlagKickoffEventsTask', 'FlagEventsTask', 'IsFRC'];
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
  const data = {};
  const fresh = new Set(); // keys that came from FIRST in this page load
  const failed = new Set();
  const fns = [];
  const user = () => DC.userName();

  const set = (key, value) => {
    if (JSON.stringify(data[key]) === JSON.stringify(value)) return false;
    data[key] = value;
    for (const fn of fns) fn(key);
    return true;
  };
  const save = () => {
    if (!user()) return;
    try { sessionStorage.setItem(KEY, JSON.stringify({ user: user(), data })); } catch {}
  };

  // Each returns undefined if the request failed.
  const load = {
    async events() {
      const v = await DC.feed('getVolunteer');
      return v ? (v.Volunteer?.EventDetails || []).map((e) => ({
        ...pick(e, EVENT), RolesInformation: (e.RolesInformation || []).map((r) => ({ Role: r.Role }))
      })) : undefined;
    },
    // Teams come a page at a time (TotalRecord is the full count); with no
    // filter they include teams that aren't participating.
    async teams() {
      const first = await DC.feed('GetMoreTeams');
      if (!first) return undefined;
      const teams = (first.Teams || []).map((t) => pick(t, TEAM));
      const seen = new Set(teams.map((t) => JSON.stringify(t)));
      for (let page = 2; teams.length && teams.length < (first.TotalRecord || 0) && page <= 20; page++) {
        const more = ((await DC.feed('GetMoreTeams', { pageNumber: page }))?.Teams || [])
          .map((t) => pick(t, TEAM)).filter((t) => !seen.has(JSON.stringify(t)));
        if (!more.length) break;
        for (const t of more) { seen.add(JSON.stringify(t)); teams.push(t); }
      }
      return teams;
    },
    async students() { const d = await DC.feed('getStudents'); return d ? (d.Students || []).length : undefined; },
    async accounts() { const d = await DC.feed('getAccounts'); return d ? (d.Teams || []).length : undefined; }
  };
  const EMPTY = { events: [], teams: [], students: 0, accounts: 0 };
  const get = async (key) => {
    let value;
    try { value = await load[key](); } catch {} // FIRST changed what it sends
    if (value !== undefined) { fresh.add(key); failed.delete(key); set(key, value); }
    else if (!(key in data)) { failed.add(key); set(key, EMPTY[key]); } // nothing known
    save();
  };

  let running = null;
  let started = false;
  const run = (keys) => (running = running || (async () => {
    await Promise.all(keys.slice(0, 2).map(get));
    await Promise.all(keys.slice(2).map(get));
    running = null;
  })());
  return {
    data,
    failed,
    on: (fn) => fns.push(fn),
    start() { // safe to call more than once
      if (started) return;
      started = true;
      run(['events', 'teams', 'students', 'accounts']);
    },
    refresh: () => run(['events', 'teams']),
    restore() {
      let kept = null;
      try { kept = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
      if (!kept || !user() || kept.user !== user()) { this.clear(); save(); return; }
      for (const [k, v] of Object.entries(kept.data || {})) if (k in EMPTY && !fresh.has(k)) set(k, v);
    },
    clear() { try { sessionStorage.removeItem(KEY); } catch {} }
  };
})();

// Open an event or team page. FIRST's own address for it is quickest; without
// an id, go through FIRST's list (DC.openRow). `then`: see DC.openRow.
DC.openEvent = (e, then) => (e.EventId
  ? DC.openPage('/Volunteers/VolunteerEventApplication/RoleInformation?EventId=' + encodeURIComponent(e.EventId), then)
  : DC.openRow('VolunteersApp', e.EventName, then));
DC.openTeam = (t, then) => (t.fk_team_profiles
  ? DC.openPage('/Teams//Wizard/EditTeam?TeamProfileID=' + encodeURIComponent(t.fk_team_profiles), then)
  : DC.openRow('TeamsApp', t.TeamName, then));
DC.openPage = (url, then) => {
  DC.beginNavigating();
  let before = null;
  try { before = document.getElementById('appFrame')?.contentDocument; } catch {}
  DC.loadInDashboard(url);
  if (then) DC.clickInFrame(then, before);
  DC.endNavigatingWhenLoaded(before);
  return Promise.resolve(true);
};

// Open one of FIRST's dashboard rows (an event or a team) the way a user
// would: switch to its persona if needed, wait for FIRST to render the list,
// then click the row. Optionally, once the page opens in the Dashboard frame,
// click an element on it (selector) or one whose text matches (RegExp), e.g.
// a team page tab or an event page button. Returns false if the row never
// appeared.
DC.openRow = (app, text, then) => new Promise((resolve) => {
  DC.beginNavigating();
  DC.switchPersona(app);
  let tries = 0;
  const t = setInterval(() => {
    tries++;
    const root = document.getElementById(app);
    const cell = root && [...root.querySelectorAll('*')].find((n) =>
      n.children.length === 0 && n.textContent.trim() === text &&
      n.closest('[id$="list-dashboard"], [id$="list-rows"]'));
    if (cell) {
      clearInterval(t);
      let before = null;
      try { before = document.getElementById('appFrame')?.contentDocument; } catch {}
      cell.click();
      if (then) DC.clickInFrame(then, before);
      DC.endNavigatingWhenLoaded(before);
      resolve(true);
    } else if (tries > 30) {
      clearInterval(t);
      DC.endNavigating();
      resolve(false);
    }
  }, 300);
});

// While a row opens, FIRST briefly shows the Dashboard home (and switches
// persona behind it). Hide that and show a spinner until the new page loads
// (companion.css: html.dc-navigating).
DC.beginNavigating = () => {
  document.documentElement.classList.add('dc-navigating');
  DC.showLoading();
  clearTimeout(DC._navTimer);
  DC._navTimer = setTimeout(DC.endNavigating, 10000); // never leave it hidden
};
DC.endNavigating = () => {
  clearTimeout(DC._navTimer);
  document.documentElement.classList.remove('dc-navigating');
  document.querySelector('.dc-loading')?.remove();
};
DC.endNavigatingWhenLoaded = (before) => {
  const t = setInterval(() => {
    let doc;
    try { doc = document.getElementById('appFrame')?.contentDocument; } catch {}
    if (doc && doc !== before && doc.readyState === 'complete' && doc.body?.children.length &&
        !DC.firstLoaderOn()) {
      clearInterval(t);
      setTimeout(DC.endNavigating, 200);
    }
  }, 150);
  setTimeout(() => clearInterval(t), 10000);
};

// Wait for the Dashboard frame to show a target, then click it.
// target: CSS selector, or RegExp matched against button/link text.
// notIn: a document to ignore (the page that was showing before), so we
// don't click something on the old page while the new one loads.
DC.clickInFrame = (target, notIn = null, timeoutMs = 10000) => {
  const start = Date.now();
  const t = setInterval(() => {
    let doc;
    try { doc = document.getElementById('appFrame')?.contentDocument; } catch {}
    if (doc && doc === notIn) doc = null;
    const found = doc && doc.readyState !== 'loading' && (typeof target === 'string'
      ? doc.querySelector(target)
      : [...doc.querySelectorAll('a, button, .tab-btn')].find((e) =>
          e.offsetParent && target.test(e.textContent.replace(/\s+/g, ' ').trim())));
    if (found) { clearInterval(t); found.click(); }
    else if (Date.now() - start > timeoutMs) clearInterval(t);
  }, 300);
};

// Our own mark: a white star on a red circle (settings button, "moved" note).
DC.mark = () => DC.el('span', { class: 'dc-flyout-icon', 'aria-hidden': 'true' }, [
  DC.el('span', { class: 'dc-flyout-mark', text: '✦' })
]);

// ---- icons ----------------------------------------------------------------------
// FIRST's own icons, from the Dashboard's sidebar and Quick Actions buttons.
// "button" icons are drawn white (for blue buttons) and are darkened in CSS.
DC.ICON_BASE = '/Dashboard/Content/Design-System-Icons/';
DC.icon = (path) => {
  if (!path) return null;
  const src = /^(\/|https?:)/.test(path) ? path : DC.ICON_BASE + path;
  return DC.el('img', {
    class: 'dc-icon' + (/buttons-icons/.test(src) ? ' dc-icon--dark' : ''),
    src, alt: '', 'aria-hidden': 'true'
  });
};

// Text with every "FIRST" in italics, as FIRST styles its name. Returned as
// one inline span (in an array, for spreading into DC.el children), so flex
// containers treat the label as a single item and keep its spaces.
DC.firstText = (text) => {
  const span = DC.el('span', { class: 'dc-text' });
  String(text).split(/\b(FIRST)\b/).forEach((part, i) => {
    if (!part) return;
    span.append(i % 2 ? DC.el('em', { class: 'dc-first', text: part }) : part);
  });
  return [span];
};

// ---- DOM --------------------------------------------------------------------
// el('button', { class: 'x', text: 'Hi', on: { click: fn } }, [children])
DC.el = (tag, attrs = {}, kids = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
    else n.setAttribute(k, v);
  }
  for (const kid of [].concat(kids)) if (kid) n.append(kid);
  return n;
};

// ---- dropdown menus (shared by the nav and the action bar) ------------------
DC._menus = [];
DC.closeMenus = (except) => {
  DC.closeFlyout?.(); // the settings panel (flyout.js) closes like any other menu
  for (const m of DC._menus) {
    if (m === except || (except && m.contains(except))) continue; // keep parents (e.g. More) open
    m.classList.remove('dc-open');
    m.querySelector('.dc-nav-top')?.setAttribute('aria-expanded', 'false');
    for (const s of m.querySelectorAll('.dc-sub-open')) s.classList.remove('dc-sub-open');
  }
};
// DC.dropdown(labelNodes, items, extraClass) -> wrapper element, or null if
// there are no items. labelNodes: string or nodes shown on the button.
DC.dropdown = (label, items, extraClass = '') => {
  items = items.filter(Boolean);
  if (!items.length) return null;
  const btn = DC.el('button', {
    type: 'button', class: 'dc-nav-top', 'aria-haspopup': 'true', 'aria-expanded': 'false'
  }, [
    ...(typeof label === 'string' ? [DC.el('span', { class: 'dc-label', text: label })] : [].concat(label)),
    DC.el('span', { class: 'dc-caret', 'aria-hidden': 'true' })
  ]);
  const wrap = DC.el('div', { class: 'dc-dropdown ' + extraClass }, [
    btn, DC.el('div', { class: 'dc-menu', role: 'menu' }, items)
  ]);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !wrap.classList.contains('dc-open');
    DC.closeMenus(wrap);
    wrap.classList.toggle('dc-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (open) DC.keepOnScreen(wrap.querySelector('.dc-menu'));
  });
  if (!DC._menus.length) {
    document.addEventListener('click', () => DC.closeMenus());
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') DC.closeMenus(); });
  }
  DC._menus.push(wrap);
  return wrap;
};

// Keep a just-opened menu inside the window: open it leftward if it would run
// off the right edge.
DC.keepOnScreen = (menu) => {
  if (!menu) return;
  menu.classList.remove('dc-menu--flip');
  if (menu.getBoundingClientRect().right > document.documentElement.clientWidth - 4) {
    menu.classList.add('dc-menu--flip');
  }
};

// ---- personas ---------------------------------------------------------------
// FIRST stores the current persona in localStorage.SelectedApp; the app id is
// also the id of that persona's dashboard container. Labels and colors come
// from FIRST's "Choose Your Role" tiles (data-color).
DC.PERSONAS = [
  { app: 'VolunteersApp', label: 'Event Volunteer', color: '#ED1C24' },
  { app: 'TeamsApp', label: 'Team', color: '#0066B3' },
  { app: 'StudentsApp', label: 'Parent/Guardian', color: '#231F20' },
  { app: 'ClassPackApp', label: 'Class Pack', color: '#9A989A' }
];
DC.currentPersona = () =>
  DC.PERSONAS.find((p) => p.app === localStorage.getItem('SelectedApp')) || null;

// Persona change notifications (top frame). FIRST changes SelectedApp from its
// own scripts in this same tab, which fires no 'storage' event, so poll.
DC.onPersonaChange = (fn) => {
  DC._personaFns = DC._personaFns || [];
  DC._personaFns.push(fn);
  if (DC._personaPoll) return;
  let last = localStorage.getItem('SelectedApp');
  DC._personaPoll = setInterval(() => {
    const now = localStorage.getItem('SelectedApp');
    if (now !== last) { last = now; DC.emitPersonaChange(); }
  }, 500);
};
// Switch persona the way a user would: open FIRST's "Choose Your Role"
// screen and click the persona's tile, so FIRST's own handlers run.
DC.switchPersona = (app) => {
  if (DC.currentPersona()?.app === app) return;
  // Hide the chooser while we drive it, so it doesn't flash (companion.css).
  const root = document.documentElement;
  root.classList.add('dc-switching');
  document.getElementById('role-select')?.click();
  setTimeout(() => {
    const tile = document.querySelector(`.choose-your-role[data-application="${app}"]`);
    if (tile) (tile.querySelector('a, img, svg, div') || tile).click();
    setTimeout(() => {
      root.classList.remove('dc-switching');
      DC.emitPersonaChange();
    }, 300);
  }, 150);
};
DC.emitPersonaChange = () => { for (const fn of DC._personaFns || []) fn(DC.currentPersona()); };
