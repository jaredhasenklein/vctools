// Runs on every VMS page (document_start). Applies the features switched on in the
// toolbar menu. Each feature is a class on <html> (see vms-enhance.css), so turning a
// switch off in the menu takes effect right away without reloading.
//
// Privacy: this script never reads, stores, or sends volunteer data. On pages that list
// people it touches only structure (tabs, buttons, headers). It fetches two pages: an event
// page, for role names, IDs, and counts (the role menu, previous/next links, and checking a role exists before
// switching events), and the user's own dashboard, for event names, IDs, and dates.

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
  const moved = []; // VMS elements shown in the top bar (see moveIntoBar)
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
    root.classList.toggle('vct-resources-dismissed', settings.resourcesDismissed);
    placeMoved();
  }

  function onReady() {
    if (PAGE === 'other' && document.querySelector('table[id^="EventsTable"]')) {
      root.classList.replace('vct-p-other', 'vct-p-dash');
    }
    const page = root.classList.contains('vct-p-dash') ? 'dash' : PAGE;
    const run = (fn) => { try { fn(); } catch (e) { console.warn('VC Tools:', fn.name, e); } };
    run(topBar);
    run(roleMissingNote);
    run(markDailyTargets);
    run(addBackToEvent);
    run(resourcesCard);
    run(vctBadge);
    if (page === 'dash') { run(rememberEvents); run(dashSearch); run(dashPins); run(dashJump); }
    if (page === 'event') { run(eventBar); run(eventProgress); run(reportCards); }
    if (page === 'role') { run(roleButtons); run(roleTabs); run(loadRoleNav); }
    if (page === 'person') { run(personPage); run(scrollToPersonTabs); }
    run(() => pageContext(page));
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
    box.append(el('div', { className: 'vct-bar' }), el('div', { className: 'vct-card' }, el('span', { className: 'vct-spin' }), 'Loading VMS…'));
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

  // ---------------------------------------------------------------- top bar
  const ICONS = {
    dash: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    event: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    role: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
    report: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11"/>',
    other: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
    finder: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .7 3.5 2.8 3.5 6"/>',
    check: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 12l3 3 5-6"/>',
    food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 2-2 6 0 8v10"/>',
    gavel: '<path d="M14 4l6 6M11 7l6 6M13 5l-6 6 4 4 6-6M9 13l-6 6 2 2 6-6M4 21h9"/>',
    badge: '<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="9" cy="12" r="2.5"/><path d="M14 11h4M14 14h3M10 6V4h4v2"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4M12 8v4l3 2"/>',
    send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
    shirt: '<path d="M8 3l-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3c0 2-2 3-4 3s-4-1-4-3z"/>',
    pending: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M12 7v5l3 2"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v6"/>',
    userplus: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7M19 8v6M16 11h6"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    award: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>',
    doc: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
    account: '<circle cx="12" cy="9" r="3.5"/><circle cx="12" cy="12" r="9"/><path d="M6.5 18.5c1.3-2 3.3-3 5.5-3s4.2 1 5.5 3"/>',
  };
  function icon(name, cls = 'vct-ico') {
    const span = el('span', { className: cls });
    span.setAttribute('aria-hidden', 'true');
    // Static markup from ICONS above, never page content.
    span.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.other}</svg>`;
    return span;
  }
  /** The bar's arrows, all one weight: 'right' between breadcrumbs, 'down' on the switcher buttons. */
  function chevron(dir, cls) {
    const span = el('span', { className: cls });
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="${dir === 'down' ? 'M3.5 6l4.5 4.5L12.5 6' : 'M6 3.5l4.5 4.5L6 12.5'}"/></svg>`;
    return span;
  }
  const sep = () => chevron('right', 'vct-crumb-sep');
  const currentPage = () => (root.classList.contains('vct-p-dash') ? 'dash' : PAGE);

  /** Header menus as { label, items: [anchor] }: every header link followed by a list. */
  function headerMenus() {
    const header = document.querySelector('#Form1 > header, header');
    if (!header) return [];
    return [...header.querySelectorAll('a')]
      // Each menu is a link followed by a block (a <div> in VMS today, a <ul> in older pages) holding its items.
      .filter((a) => { const n = a.nextElementSibling; return n && n.tagName !== 'A' && n.querySelector('a'); })
      .map((a) => ({ label: a.textContent.replace(/\s+/g, ' ').trim(), items: [...a.nextElementSibling.querySelectorAll('a')] }));
  }

  /** Click a VMS element from the page's own context (vms-page-bridge.js), so postbacks run. */
  let proxyCount = 0;
  function proxyClick(orig) {
    if (!orig.dataset.vctProxy) orig.dataset.vctProxy = String(++proxyCount);
    document.dispatchEvent(new CustomEvent('vct-proxy-click', { detail: orig.dataset.vctProxy }));
  }

  /** A menu item for a VMS header link: a plain link when it goes somewhere, otherwise a button that clicks VMS's own. */
  function proxyItem(orig) {
    const text = orig.textContent.replace(/\s+/g, ' ').trim();
    const href = orig.getAttribute('href') || '';
    if (/^(https?:|mailto:|\/)/i.test(href) && !orig.getAttribute('onclick')) {
      const a = el('a', { href: orig.href, textContent: text });
      if (/^https?:/i.test(href) && new URL(orig.href).host !== location.host) { a.target = '_blank'; a.rel = 'noopener'; }
      return a;
    }
    return button(text, { onclick: () => proxyClick(orig) });
  }

  function menu(label, iconName, items) {
    const d = el('details', { className: 'vct-menu' });
    const sum = el('summary', {}, icon(iconName), el('span', { className: 'vct-menu-label', textContent: label }));
    const list = el('div', { className: 'vct-menu-list' }, ...items);
    d.append(sum, list);
    document.addEventListener('click', (e) => { if (!d.contains(e.target)) d.open = false; });
    return d;
  }

  /**
   * VMS elements shown in the top bar are moved there, not copied, so they keep working
   * exactly as VMS built them (search, role target, volunteer tabs). Each remembers where
   * it came from and goes back when the top bar is switched off.
   */
  function moveIntoBar(nodes, slot) {
    for (const node of nodes.filter(Boolean)) {
      const home = document.createComment('vct-home');
      node.before(home);
      moved.push({ node, slot, home });
    }
    placeMoved();
  }
  function placeMoved() {
    for (const { node, slot, home } of moved) {
      if (settings.features.topBar) slot.append(node);
      else home.after(node);
    }
  }

  function topBar() {
    const form = document.getElementById('Form1');
    if (!form || document.getElementById('vct-topbar')) return;
    const page = currentPage();
    const bar = el('div', { id: 'vct-topbar' });
    bar.setAttribute('role', 'navigation');
    bar.setAttribute('aria-label', 'VMS');

    const home = el('a', { className: 'vct-home', href: '/VMS/Default.aspx', title: 'My Dashboard' }, icon('dash'), el('span', { textContent: 'VMS' }));
    const crumbs = el('div', { className: 'vct-crumbs' });
    const trail = [...document.querySelectorAll('.breadcrumbs a')].filter((a) => !/default\.aspx$|\/vms\/?$/i.test(a.pathname));
    for (const a of trail) {
      const link = el('a', { href: a.href, textContent: a.textContent.trim(), title: a.textContent.trim() });
      crumbs.append(sep(), a === eventLink() ? withSwitcher(link, a.textContent.trim()) : link);
    }
    const title = document.querySelector('.pageTitle h1, h1');
    if (page !== 'dash' && title) {
      crumbs.append(sep(), el('span', { className: 'vct-crumb-here' }, icon(page), title.textContent.trim()));
    }
    // Page title icon in the page itself too.
    if (title && !title.querySelector('.vct-title-ico')) title.prepend(icon(page, 'vct-title-ico'));

    const context = el('div', { id: 'vct-context' });
    const search = el('div', { id: 'vct-search-slot' });

    const right = el('div', { className: 'vct-right' }, search);
    const finder = [...document.querySelectorAll('header a')].find((a) => /volunteerfinder/i.test(a.pathname));
    if (finder) right.append(el('a', { className: 'vct-iconlink', href: finder.href, title: 'Volunteer Finder' }, icon('finder'), el('span', { className: 'vct-menu-label', textContent: 'Finder' })));
    const menus = headerMenus();
    const help = menus.find((m) => /help/i.test(m.label));
    const helpItems = help ? help.items.map(proxyItem) : [];
    helpItems.push(button('Show the resources card', { onclick: showResources }));
    right.append(menu('Help', 'help', helpItems));
    const logout = [...document.querySelectorAll('header a')].find((a) => /log\s*out/i.test(a.textContent));
    const accountBlock = logout?.closest('[id$="ET"]') || logout?.parentElement?.parentElement;
    if (accountBlock) right.append(menu('Account', 'account', [...accountBlock.querySelectorAll('a')].map(proxyItem)));

    const main = el('div', { className: 'vct-bar-main' }, home, crumbs, context, right);
    bar.append(main);

    // Event, role, and person pages: what the page is about leads the bar, with a sub-header row under it.
    const info = document.querySelector('.secondarySection h2');
    const eventHead = (href) => {
      const meta = [...info.parentElement.querySelectorAll('span')].map((x) => x.textContent.trim()).filter(Boolean);
      const name = info.textContent.trim();
      const plain = href ? el('a', { className: 'vct-event-name', href, textContent: name, title: `Back to ${name}` }) : el('span', { className: 'vct-event-name', textContent: name, title: name });
      return el('span', { className: 'vct-event-head' },
        withSwitcher(plain, name),
        el('span', { className: 'vct-event-meta', textContent: meta.join('  ·  ') }));
    };

    if (page === 'role' && info) {
      root.classList.add('vct-has-head');
      // Hide only VMS's event column; the role target and "Allow volunteers to apply" controls stay on the page.
      info.closest('[class*="col-"]')?.classList.add('vct-event-col');
      crumbs.replaceChildren(sep(), eventHead(eventLink()?.href));
      const roleName = title?.textContent.trim() || 'Role';
      const sub = el('div', { className: 'vct-bar-sub' },
        el('span', { className: 'vct-sub-title' }, icon('role'),
          el('span', { className: 'vct-switch-wrap vct-switch-role' }, el('span', { className: 'vct-switch-name-here', textContent: roleName, title: roleName }), roleSwitcher(roleName))),
        el('span', { id: 'vct-role-nav-slot' }),
        el('span', { className: 'vct-role-flyouts' }),
        el('span', { className: 'vct-sub-context' }));
      bar.append(sub);
      roleFlyouts(sub.querySelector('.vct-role-flyouts'));
    }

    if (page === 'person' && info) {
      root.classList.add('vct-has-head');
      // The volunteer's name is copied as a node, never read as text.
      const nameNode = info.cloneNode(true);
      nameNode.className = 'vct-event-name';
      // VMS shows no event link when the page was opened outside an event; the menu still offers events to go to.
      const from = eventLink();
      const fromName = from?.textContent.trim();
      const plain = from ? el('a', { href: from.href, textContent: fromName, title: `Back to ${fromName}` }) : el('span', { className: 'vct-switch-only', textContent: 'Go to event' });
      crumbs.replaceChildren(sep(), withSwitcher(plain, fromName || 'Go to event'), sep(), el('span', { className: 'vct-event-head' }, nameNode, el('span', { className: 'vct-event-meta' }, 'Volunteer Details')));
      const sub = el('div', { className: 'vct-bar-sub' });
      for (const t of document.querySelectorAll('.tabContainer > .nav-tabs > li > a')) {
        const b = button(t.textContent.trim(), { className: 'vct-subtab' });
        b.addEventListener('click', () => {
          // VMS reloads the page for each tab; land on the tab's section when it comes back.
          try { sessionStorage.setItem('vct-scroll-tabs', '1'); } catch { /* ignore */ }
          proxyClick(t);
        });
        b.setAttribute('aria-current', t.parentElement.classList.contains('active') ? 'page' : 'false');
        if (t.id === 'MainContent_TeamAssociationsLinkButton') {
          b.classList.add('vct-subtab-off');
          b.title = 'FIRST says this tab is not working. Use Team Affiliation under Personal Information.';
        }
        sub.append(b);
      }
      sub.append(el('span', { className: 'vct-sub-context' }));
      bar.append(sub);
    }

    if (page === 'event' && info) {
      root.classList.add('vct-has-head', 'vct-has-eventhead');
      const id = eventIdFrom(location);
      crumbs.replaceChildren(sep(), eventHead(id && eventUrl(id)));
      const tabs = [...document.querySelectorAll('#EventDetailTabs > li > a')];
      if (tabs.length) {
        const sub = el('div', { className: 'vct-bar-sub' });
        const mirror = tabs.map((t) => {
          const b = button(t.textContent.trim(), { className: 'vct-subtab' });
          b.addEventListener('click', () => { t.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
          return b;
        });
        const sync = () => tabs.forEach((t, i) => {
          const on = t.parentElement.classList.contains('active');
          mirror[i].setAttribute('aria-current', on ? 'page' : 'false');
          if (i === 0) context.classList.toggle('vct-context-hidden', !on); // Key/Non-key only on Assignments
        });
        new MutationObserver(sync).observe(document.getElementById('EventDetailTabs'), { subtree: true, attributes: true, attributeFilter: ['class'] });
        sub.append(...mirror);
        bar.append(sub);
        setTimeout(sync, 0);
      }
    }

    form.prepend(bar);
    const vmsSearch = document.querySelector('a.searchButton');
    const input = document.getElementById('SearchTextBox');
    if (input && vmsSearch) {
      const go = button('', { className: 'vct-search-go', title: 'Search volunteers' });
      go.append(icon('finder'));
      go.addEventListener('click', () => proxyClick(vmsSearch));
      // Enter runs VMS's search the same way (VMS's own Enter handler can't run once the box moves).
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !settings.features.topBar) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        proxyClick(vmsSearch);
      }, true);
      search.append(go);
      moveIntoBar([input], search);
    }
    // Sticky things below the bar line up with its real height (one or two rows).
    const setHeight = () => root.style.setProperty('--vct-bar-h', `${bar.offsetHeight}px`);
    if (window.ResizeObserver) new ResizeObserver(setHeight).observe(bar);
    setHeight();
  }

  // ---------------------------------------------------------------- event switcher
  /** Name of this page's event ID parameter: reports use EventID, other pages ID. VMS ignores case. */
  function eventParam(url) {
    const want = PAGE === 'report' ? 'eventid' : 'id';
    return [...url.searchParams.keys()].find((k) => k.toLowerCase() === want);
  }

  /** This page for another event: same role or report. A volunteer page goes to the event itself. */
  function switchUrl(id) {
    const url = new URL(location.href);
    const param = eventParam(url);
    if (PAGE === 'person' || !param) return eventUrl(id);
    url.searchParams.set(param, id);
    url.hash = '';
    return url.href;
  }

  /** The event name (a link to the event's main page), then an arrow button that opens the menu. */
  function withSwitcher(nameNode, name) {
    nameNode.classList.add('vct-switch-name-here');
    return el('span', { className: 'vct-switch-wrap vct-switch-event' }, nameNode, eventSwitcher(name));
  }

  /**
   * An arrow button that opens a searchable list of links (events or roles).
   * `load(showAll)` returns { groups: [{ title, items }], toggle, search, summary }, or { error }.
   *   items: [{ href, name, note, current, onPick }]; toggle: label of the short/full list button, '' for none.
   *   summary(shown, total) is the line above the list.
   */
  function switcher({ title, searchLabel, loading, load }) {
    const d = el('details', { className: 'vct-menu vct-switch' });
    const sum = el('summary', { title }, chevron('down', 'vct-switch-arrow'));
    sum.setAttribute('aria-label', title);
    const panel = el('div', { className: 'vct-menu-list vct-switch-panel' });
    d.append(sum, panel);

    const status = el('div', { className: 'vct-count vct-switch-status' });
    status.setAttribute('role', 'status');
    const search = el('input', { type: 'search', className: 'vct-input', placeholder: searchLabel });
    search.setAttribute('aria-label', searchLabel);
    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }); // would submit VMS's form
    const list = el('div', { className: 'vct-switch-list' });
    const toggle = button('', { className: 'vct-switch-toggle' });
    let showAll = false;
    let opened = 0; // ignores a slow list that arrives after the menu changed

    const link = (it) => {
      const a = el('a', { href: it.href, title: it.name }, el('span', { className: 'vct-switch-name', textContent: it.name }), el('span', { className: 'vct-pin-date', textContent: it.note }));
      if (it.current) a.setAttribute('aria-current', 'true');
      a.addEventListener('click', (e) => {
        if (!it.onPick || it.current || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        status.textContent = 'Opening…';
        it.onPick();
      });
      return a;
    };

    async function render() {
      const turn = ++opened;
      list.replaceChildren();
      search.value = '';
      search.hidden = true;
      toggle.hidden = true;
      status.textContent = loading;
      const res = await load(showAll);
      if (turn !== opened) return;
      if (res.error) {
        status.textContent = res.error;
        return;
      }
      toggle.hidden = !res.toggle;
      toggle.textContent = res.toggle;
      const rows = res.groups.map((g) => {
        const head = el('div', { className: 'vct-switch-group', textContent: g.title });
        const links = g.items.map((it) => ({ a: link(it), text: it.name.toLowerCase() }));
        list.append(head, ...links.map((l) => l.a));
        return { head, links };
      });
      const total = rows.reduce((n, g) => n + g.links.length, 0);
      const update = () => {
        const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        let shown = 0;
        for (const { head, links } of rows) {
          let inGroup = 0;
          for (const { a, text } of links) {
            a.hidden = !words.every((w) => text.includes(w));
            if (!a.hidden) inGroup++;
          }
          head.hidden = !inGroup;
          shown += inGroup;
        }
        status.textContent = res.summary(shown, total);
      };
      search.oninput = update;
      update();
      search.hidden = !res.search;
      if (res.search) search.focus();
    }

    toggle.addEventListener('click', () => { showAll = !showAll; render(); });
    d.addEventListener('toggle', () => {
      if (d.open) { showAll = false; render(); } else opened++;
    });
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && d.open) { d.open = false; sum.focus(); } });
    document.addEventListener('click', (e) => { if (!d.contains(e.target)) d.open = false; });

    panel.append(search, status, list, toggle);
    return d;
  }

  function eventSwitcher(name) {
    const here = new URL(location.href);
    const currentId = here.searchParams.get(eventParam(here));
    const item = (ev) => {
      const href = switchUrl(ev.id);
      return { href, name: ev.name, note: ev.start, current: ev.id === currentId, onPick: PAGE === 'role' ? () => openRoleAt(ev.id, href) : null };
    };
    return switcher({
      title: `Switch event (now ${name})`,
      searchLabel: 'Search all events',
      loading: 'Loading your events…',
      async load(showAll) {
        const pins = Object.entries(settings.pins).map(([id, p]) => ({ id, ...p }));
        if (pins.length && !showAll) {
          return { groups: [{ title: '★ Pinned events', items: pins.map(item) }], toggle: 'Show all events', search: false, summary: () => '' };
        }
        const groups = await allEvents();
        if (!groups) return { error: 'Couldn’t load your events. Open My Dashboard to choose one.' };
        // The program of the event on screen first; other programs keep the dashboard's order.
        const isHere = (g) => g.events.some((ev) => ev.id === currentId);
        return {
          groups: [...groups].sort((a, b) => isHere(b) - isHere(a)).map((g) => ({ title: g.program, items: g.events.map(item) })),
          toggle: pins.length ? '★ Show pinned events' : '',
          search: true,
          summary: (shown, total) => (shown === total ? `${total} events` : `${shown} of ${total} events`),
        };
      },
    });
  }

  /** Role page: this event's roles that still need volunteers, or all of them. */
  function roleSwitcher(name) {
    const params = new URL(location.href).searchParams;
    const eventId = params.get('ID');
    const roleId = params.get('RoleID');
    return switcher({
      title: `Switch role (now ${name})`,
      searchLabel: 'Search roles',
      loading: 'Loading roles…',
      async load(showAll) {
        // Always fresh: the counts change as volunteers are assigned.
        const roles = await eventRoles(eventId, { fresh: true });
        if (!roles?.length) return { error: 'Couldn’t load this event’s roles. Use Back to event to choose one.' };
        const counted = roles.every((r) => r.target !== null && r.assigned !== null);
        const all = showAll || !counted;
        const shownRoles = all ? roles : roles.filter((r) => r.assigned < r.target);
        const groups = [];
        for (const r of shownRoles) {
          if (groups.at(-1)?.title !== r.group) groups.push({ title: r.group, items: [] });
          const url = new URL(location.href);
          url.searchParams.set('RoleID', r.id);
          url.hash = '';
          groups.at(-1).items.push({ href: url.href, name: r.name, note: counted ? `${r.assigned} of ${r.target} assigned` : '', current: r.id === roleId });
        }
        return {
          groups,
          toggle: !counted ? '' : all ? 'Show only roles that need volunteers' : 'Show all roles',
          search: shownRoles.length > 0,
          summary: (shown, total) => {
            if (!total) return 'Every role has met its target.';
            const n = shown === total ? `${total}` : `${shown} of ${total}`;
            return all ? `${n} roles` : `${n} ${total === 1 ? 'role needs' : 'roles need'} volunteers`;
          },
        };
      },
    });
  }

  /** VMS shows an error page for a role the event doesn't have, so go to the event's main page instead. */
  async function openRoleAt(eventId, roleUrl) {
    const roleId = new URL(roleUrl).searchParams.get('RoleID');
    const roles = await eventRoles(eventId);
    if (roles?.length && !roles.some((r) => r.id === roleId)) {
      const roleName = document.querySelector('.pageTitle h1, h1')?.textContent.trim() || 'That role';
      try { sessionStorage.setItem('vct-role-missing', JSON.stringify({ eventId, roleName })); } catch { /* ignore */ }
      location.assign(eventUrl(eventId));
    } else {
      location.assign(roleUrl);
    }
  }
  function roleMissingNote() {
    if (PAGE !== 'event') return;
    let note = null;
    try { note = JSON.parse(sessionStorage.getItem('vct-role-missing') || 'null'); sessionStorage.removeItem('vct-role-missing'); } catch { /* ignore */ }
    if (!note || note.eventId !== new URL(location.href).searchParams.get('ID')) return;
    const box = el('div', { id: 'vct-note', textContent: `This event doesn’t have the role “${note.roleName}”, so here is its main page. ` });
    box.setAttribute('role', 'status');
    box.append(button('×', { className: 'vct-close', title: 'Close', onclick: () => box.remove() }));
    const bar = document.getElementById('vct-topbar');
    if (bar) bar.after(box);
    else document.body.prepend(box);
  }

  const EVENTS_KEY = 'vct-events';
  /** The dashboard's events as [{ program, events: [{ id, name, start }] }]. Reads no other columns. */
  function readEvents(doc) {
    return [...doc.querySelectorAll('table[id^="EventsTable"]')].map((t) => {
      const startCol = colIndex(t, 'Start Date');
      const header = doc.getElementById(t.id.replace('EventsTable', 'groupHeader'));
      const events = [...(t.tBodies[0]?.rows || [])].map((r) => {
        const a = r.cells[0]?.querySelector('a');
        return { id: eventIdFrom(a), name: (a?.textContent || '').replace(/\s+/g, ' ').trim(), start: startCol >= 0 ? r.cells[startCol]?.textContent.trim() || '' : '' };
      }).filter((ev) => ev.id);
      return { program: header?.querySelector('a.grouping')?.textContent.replace(/\s+/g, ' ').trim() || 'Events', events };
    }).filter((g) => g.events.length);
  }
  function cacheEvents(groups) {
    try { sessionStorage.setItem(EVENTS_KEY, JSON.stringify({ at: Date.now(), groups })); } catch { /* ignore */ }
  }
  /** On the dashboard, keep the list so the switcher doesn't have to load that large page again. */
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

  /**
   * Role page: VMS's role target and "Allow volunteers to apply" controls, moved (not copied)
   * into two flyouts on the role row, so editing and the checkbox work exactly as VMS built them.
   */
  function roleFlyouts(slot) {
    const label = document.getElementById('TargetAssignmentsLabel');
    const targetBlock = label?.closest('.col-xs-16');
    const toggle = document.getElementById('HideInVIMSButton');
    const toggleLabel = toggle?.previousElementSibling?.tagName === 'LABEL' ? toggle.previousElementSibling : null;
    const checkbox = document.getElementById('HideInVIMSButton_CheckBox');

    const flyout = (cls) => {
      const d = el('details', { className: `vct-menu vct-flyout ${cls}` });
      const sum = el('summary');
      const panel = el('div', { className: 'vct-menu-list vct-flyout-panel' });
      d.append(sum, panel);
      document.addEventListener('click', (e) => { if (!d.contains(e.target)) d.open = false; });
      slot.append(d);
      return { d, sum, panel };
    };

    if (targetBlock) {
      const f = flyout('vct-fly-target');
      const paint = () => f.sum.replaceChildren(el('span', { className: 'vct-fly-k', textContent: 'Target' }), el('strong', { textContent: label.textContent.trim() || '–' }), el('span', { className: 'vct-caret', textContent: '▾' }));
      paint();
      new MutationObserver(paint).observe(label, { childList: true, characterData: true, subtree: true });
      moveIntoBar([targetBlock], f.panel);
    }
    if (toggle) {
      const f = flyout('vct-fly-apply');
      const paint = () => f.sum.replaceChildren(el('span', { className: 'vct-fly-k', textContent: 'Applications' }), el('strong', { textContent: checkbox ? (checkbox.checked ? 'Open' : 'Closed') : '' }), el('span', { className: 'vct-caret', textContent: '▾' }));
      paint();
      checkbox?.addEventListener('change', paint);
      new MutationObserver(paint).observe(toggle, { attributes: true, subtree: true });
      moveIntoBar([toggleLabel, toggle], f.panel);
    }
  }

  /** Volunteer page: after a tab reloads the page, scroll to its section. */
  function scrollToPersonTabs() {
    let flag = null;
    try { flag = sessionStorage.getItem('vct-scroll-tabs'); sessionStorage.removeItem('vct-scroll-tabs'); } catch { /* ignore */ }
    const target = document.querySelector('.tabContainer');
    if (!flag || !target) return;
    const bar = document.getElementById('vct-topbar');
    target.style.scrollMarginTop = `${(settings.features.topBar && bar ? bar.offsetHeight : 0) + 12}px`;
    // VMS restores its old scroll position when the page finishes loading, which undid an early
    // scroll. Wait for that, then scroll; if VMS jumps back once more, scroll again.
    const go = () => target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const start = () => setTimeout(() => {
      go();
      let fixes = 0;
      const until = Date.now() + 2000;
      const watch = () => {
        if (Date.now() > until || fixes > 1) return window.removeEventListener('scroll', watch);
        if (target.getBoundingClientRect().top > window.innerHeight * 0.6) { fixes++; setTimeout(go, 50); }
      };
      setTimeout(() => window.addEventListener('scroll', watch, { passive: true }), 700);
    }, 300);
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
  }

  function jumpChip(label, target) {
    if (!target) return null;
    target.style.scrollMarginTop = '120px';
    return button(label, { className: 'vct-chip', onclick: () => target.scrollIntoView({ behavior: 'smooth', block: 'start' }) });
  }

  /** Jump links in the top bar for whatever this page has. */
  function pageContext(page) {
    const slot = document.querySelector('#vct-topbar .vct-sub-context') || document.getElementById('vct-context');
    if (!slot) return;
    const chips = [];
    if (page === 'event') {
      chips.push(jumpChip('Key roles', document.getElementById('groupHeader1')), jumpChip('Non-key roles', document.getElementById('groupHeader2')));
    } else if (page === 'role') {
      chips.push(jumpChip('Applicants', document.getElementById('groupHeader1')), jumpChip('Schedule', document.getElementById('groupHeader2')));
    } else if (page === 'person') {
      chips.push(jumpChip('Personal info', document.getElementById('groupHeader1')));
      if (!document.querySelector('#vct-topbar .vct-subtab')) chips.push(jumpChip('Assignments and history', document.querySelector('.tabContainer')));
    } else if (page === 'dash') {
      slot.classList.add('vct-context-programs');
      chips.push(...programChips());
    }
    slot.append(...chips.filter(Boolean));
  }

  // ---------------------------------------------------------------- dashboard program links
  function programChips() {
    return [...document.querySelectorAll('[id^="groupHeader"]')].map((h) => {
      const name = h.querySelector('a.grouping')?.textContent.replace(/\s+/g, ' ').trim();
      if (!name) return null;
      const count = (h.querySelector('.pull-right')?.textContent.match(/\d[\d,]*/) || [''])[0];
      const b = jumpChip(name, h);
      if (count) b.append(el('span', { className: 'vct-chip-count', textContent: count }));
      return b;
    }).filter(Boolean);
  }
  function dashJump() {
    // Shown under the search box when the top bar is off (the top bar has its own copy).
    const bar = document.getElementById('vct-dash-search') || dashContainer();
    if (!bar) return;
    const box = el('div', { id: 'vct-dash-jump', className: 'vct-toolbar' }, el('span', { className: 'vct-count', textContent: 'Jump to:' }), ...programChips());
    bar.after(box);
  }

  // ---------------------------------------------------------------- resources card
  function showResources() {
    root.classList.remove('vct-resources-dismissed');
    const card = document.getElementById('vct-resources');
    card?.classList.remove('vct-closed');
    card?.classList.add('vct-forced');
    for (const d of document.querySelectorAll('.vct-menu[open]')) d.open = false;
  }
  function resourcesCard() {
    if (document.getElementById('vct-resources')) return;
    const help = headerMenus().find((m) => /help/i.test(m.label));
    const links = (help?.items || []).map(proxyItem);
    if (!links.length) return;
    const close = button('×', { className: 'vct-close', title: 'Close' });
    const never = el('input', { type: 'checkbox' });
    const card = el('aside', { id: 'vct-resources' },
      el('div', { className: 'vct-res-head' }, icon('help'), el('strong', { textContent: 'VMS resources' }), close),
      el('ul', {}, ...links.map((a) => el('li', {}, a))),
      el('label', { className: 'vct-res-never' }, never, ' Don’t show again'));
    card.setAttribute('aria-label', 'VMS resources');
    close.addEventListener('click', () => { card.classList.add('vct-closed'); card.classList.remove('vct-forced'); });
    never.addEventListener('change', async () => {
      await S.save({ resourcesDismissed: never.checked });
      if (never.checked) card.classList.add('vct-closed');
    });
    document.body.append(card);
  }

  // ---------------------------------------------------------------- VC Tools badge
  function vctBadge() {
    if (document.getElementById('vct-badge')) return;
    const a = el('a', { id: 'vct-badge', href: 'https://volunteer.systems', target: '_blank', rel: 'noopener', title: 'VC Tools: volunteer.systems' });
    try {
      a.append(el('img', { src: chrome.runtime.getURL('icon48.png'), alt: '', width: 18, height: 18 }));
    } catch { /* no extension runtime (tests) */ }
    a.append(el('span', { textContent: 'Enhanced by VC Tools' }));
    document.body.append(a);
  }

  // ---------------------------------------------------------------- event page report cards
  const REPORT_ICONS = [
    [/contact/i, 'mail'], [/assigned volunteers/i, 'users'], [/attendance/i, 'check'], [/consent/i, 'doc'],
    [/dietary|allerg/i, 'food'], [/judge/i, 'gavel'], [/badge/i, 'badge'], [/previous/i, 'history'],
    [/invitation/i, 'send'], [/shirt/i, 'shirt'], [/tentative/i, 'pending'], [/training|certif/i, 'cap'],
    [/unassigned/i, 'userplus'], [/application/i, 'list'], [/years|alumni/i, 'award'],
  ];
  function reportCards() {
    const table = document.querySelector('#ReportTableDiv table');
    if (!table || document.getElementById('vct-report-cards')) return;
    const grid = el('div', { id: 'vct-report-cards' });
    const rows = [...table.querySelectorAll('tbody tr')].filter((r) => r.querySelector('td a'));
    const cards = rows.map((r) => {
      const link = r.querySelector('td a');
      const name = [...link.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
      const desc = r.cells[1]?.textContent.trim() || '';
      const iconName = (REPORT_ICONS.find(([re]) => re.test(name)) || [null, 'doc'])[1];
      const a = el('a', { className: 'vct-card', href: link.href }, icon(iconName, 'vct-card-ico'),
        el('span', { className: 'vct-card-name', textContent: name }),
        el('span', { className: 'vct-card-desc', textContent: desc }));
      return { a, link };
    });
    // reports-content.js marks reports that have a VC Tools tool; mirror its ✨ onto the cards.
    const markTools = () => {
      for (const { a, link } of cards) {
        if (link.querySelector('.vc-tools-star') && !a.querySelector('.vct-card-tool')) {
          a.querySelector('.vct-card-name').append(el('span', { className: 'vct-card-tool', textContent: ' ✨', title: 'Has VC Tools support' }));
        }
      }
    };
    grid.append(...cards.map((c) => c.a));
    document.getElementById('ReportTableDiv').before(grid);
    markTools();
    new MutationObserver(markTools).observe(table, { subtree: true, childList: true });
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
    const wrap = el('div', { id: 'vct-back-wrap' }, el('a', { id: 'vct-back', href: link.href, textContent: `← Back to ${link.textContent.trim() || 'event'}` }));
    const footer = document.getElementById('footer');
    if (footer) footer.before(wrap);
    else document.body.append(wrap);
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
    // Mark columns by header so CSS can size them (and hide Program when grouped by program).
    const marks = { Program: 'vct-col-program', 'Start Date': 'vct-col-date', Days: 'vct-col-days' };
    for (const t of dashTables()) {
      for (const [name, cls] of Object.entries(marks)) {
        const col = colIndex(t, name);
        if (col >= 0) for (const row of t.rows) row.cells[col]?.classList.add(cls);
      }
      for (const r of t.tBodies[0].rows) {
        const a = r.cells[0]?.querySelector('a');
        if (a && !a.title) a.title = a.textContent.trim(); // full event name on hover when cut off
      }
    }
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

  function eventUrl(id) {
    const url = new URL('/VMS/Events/EventDetails.aspx', location.origin);
    url.searchParams.set('ID', id);
    return url.href;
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
      list.append(el('li', {}, el('a', { href: eventUrl(id), textContent: p.name }), el('span', { className: 'vct-pin-date', textContent: p.start })));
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
    // VMS splits labels with <br> ("Applied but Assigned<br>Another Role"); keep a space when they go on one line.
    for (const br of document.querySelectorAll('#applicantTabs br')) br.before(el('span', { className: 'vct-br', textContent: ' ' }));
    const update = () => {
      for (const a of tabs) a.classList.toggle('vct-empty', /\(\s*0\s*\)/.test(a.textContent));
    };
    update();
    // VMS updates the counts as applicants move between tabs.
    new MutationObserver(update).observe(document.getElementById('applicantTabs') || document.body, { subtree: true, characterData: true, childList: true });
  }

  /** A VMS page the user can already open, parsed; null when offline or VMS has a hiccup. */
  async function fetchPage(url) {
    try {
      const res = await fetch(url, { credentials: 'include' });
      return res.ok ? new DOMParser().parseFromString(await res.text(), 'text/html') : null;
    } catch {
      return null;
    }
  }

  /**
   * An event's roles as [{ id, name, group, target, assigned }] in the order its page lists them, or null.
   * Kept in this tab for 10 minutes; `fresh` skips that copy. Counts are null if VMS drops their columns.
   */
  async function eventRoles(eventId, { fresh = false } = {}) {
    const key = `vct-roles-${eventId}`;
    if (!fresh) try {
      const cached = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.roles;
    } catch { /* storage unavailable */ }
    const doc = await fetchPage(eventUrl(eventId));
    if (!doc) return null;
    // Role names, IDs, and counts only.
    // VMS sorts each table by role name in the browser, so match that order: Key roles A to Z, then Non-key.
    const roles = [...doc.querySelectorAll('#CurrentEvents table.EventRoleTable')].flatMap((t) => {
      const targetCol = colIndex(t, 'Role Target');
      const assignedCol = colIndex(t, 'Total Volunteer Assignments');
      const group = t.closest('[id^="groupDetail"]')?.id === 'groupDetail1' ? 'Key roles' : 'Non-key roles';
      return [...(t.tBodies[0]?.rows || [])]
        .map((row) => {
          const a = row.cells[0]?.querySelector('a');
          return {
            id: a && new URL(a.getAttribute('href'), location.href).searchParams.get('RoleID'),
            name: a?.textContent.trim(),
            group,
            target: targetCol >= 0 ? num(row.cells[targetCol]) : null,
            assigned: assignedCol >= 0 ? num(row.cells[assignedCol]) : null,
          };
        })
        .filter((r) => r.id)
        .sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }));
    });
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), roles })); } catch { /* ignore */ }
    return roles;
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
    const slot = document.getElementById('vct-role-nav-slot');
    if (slot) slot.append(nav);
    else title.after(nav);

    const roles = await eventRoles(eventId);
    if (!roles) return;
    const i = roles.findIndex((r) => r.id === roleId);
    if (i < 0) return;
    const link = (r, label) => {
      if (!r) return '';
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
    // A scroll box of its own: the header row sticks to its top, and wide reports scroll sideways inside it.
    const scroller = el('div', { className: 'vct-report-scroll' });
    table.before(scroller);
    scroller.append(table);

    const input = el('input', { type: 'search', className: 'vct-input', placeholder: 'Filter rows' });
    input.setAttribute('aria-label', 'Filter report rows');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    const count = el('span', { className: 'vct-count' });
    scroller.before(el('div', { id: 'vct-report-bar', className: 'vct-toolbar' }, input, count));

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
