// Layout: compact header with a horizontal nav, no sidebar, full-width footer,
// tighter spacing, and a single accessibility widget.
//
// The new nav never re-implements FIRST's navigation. Each item clicks the
// original sidebar link (or persona tile), so FIRST's own handlers run. The
// sidebar is hidden, not removed, so those links keep working.
DC.feature({ name: 'layout', classes: ['dc-layout', 'dc-layout-frame', 'dc-booting'], own: '.dc-nav, .dc-nav-toggle' }, async (s) => {
  if (!s.enabled || !s.layout) return;

  const root = document.documentElement;

  // Child frames: hide the embed's own accessibility widget; the top page
  // already has one. Nothing else to do in frames.
  if (!DC.isTop) {
    root.classList.add('dc-layout-frame');
    // "Return to Dashboard" reloads the whole Dashboard, which takes several
    // seconds. Go home within the page instead; the home page refreshes its
    // lists when it shows (overview.js).
    if (s.overview) {
      window.addEventListener('click', (e) => {
        const a = e.target.closest?.('a[target="_top"]');
        if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
        if (a.origin !== location.origin || !/^\/Dashboard\/*$/i.test(a.pathname) || a.search) return;
        let home = null;
        try { home = window.top.document.querySelector('.dc-overview') && window.top.document.querySelector('.dc-home'); } catch {}
        if (!home) return;
        e.preventDefault();
        home.click();
      });
    }
    return;
  }

  const header = document.querySelector('.nav-bar-header');
  const sidebar = document.getElementById('sidebar');
  if (!header || !sidebar) return false; // not the Dashboard shell
  root.classList.add('dc-layout');

  // ---- helpers --------------------------------------------------------------

  const el = DC.el;

  const sidebarLink = DC.sidebarLink;

  // A nav item that clicks the original link. Skipped if FIRST removed it.
  const proxy = (label) => {
    const orig = sidebarLink(label);
    if (!orig) return null;
    return el('button', {
      type: 'button', class: 'dc-nav-item', role: 'menuitem',
      on: { click: () => { closeMenus(); if (label === 'Log Out') DC.home.clear(); orig.click(); } }
    }, [DC.icon(orig.querySelector('img')?.getAttribute('src')), ...DC.firstText(label), DC.newTabMark(orig)]);
  };

  const closeMenus = DC.closeMenus;
  const dropdown = DC.dropdown;
  const PERSONAS = DC.PERSONAS;
  const personaLabel = () => (DC.currentPersona() || { label: 'Switch Persona' }).label;

  function switchPersona(app) {
    closeMenus();
    DC.switchPersona(app);
  }

  // ---- build the nav --------------------------------------------------------

  const dashLink = sidebarLink('Dashboard');
  const home = dashLink && el('button', {
    type: 'button', class: 'dc-nav-top dc-home',
    on: { click: () => { closeMenus(); dashLink.click(); } }
  }, [DC.icon('left-navigation-icons/dashboard-home.svg'), 'My Dashboard']);

  // Persona switcher: only needed when the overview is off. With the overview
  // on, the Dashboard shows every persona and the action bar has a menu per
  // persona, so there is nothing left to switch.
  // UI text rule: only labels FIRST already uses ("Switch Persona", "Choose
  // Your Role", persona names). New wording needs the owner's approval.
  const persona = (s.overview && s.actionBar) ? null : dropdown('Persona', [
    el('div', { class: 'dc-menu-note', text: 'Choose Your Role' }),
    ...PERSONAS.map((p) =>
      el('button', {
        type: 'button', class: 'dc-nav-item dc-persona-item', role: 'menuitemradio', 'data-app': p.app,
        style: `--dc-persona-color:${p.color}`,
        on: { click: () => switchPersona(p.app) }
      }, [
        el('span', { class: 'dc-dot', 'aria-hidden': 'true' }),
        el('span', { class: 'dc-persona-name', text: p.label })
      ])
    )
  ], 'dc-persona');
  if (persona) {
    const top = persona.querySelector('.dc-nav-top');
    top.prepend(
      el('span', { class: 'dc-eyebrow', text: 'Switch Persona' }),
      el('span', { class: 'dc-dot', 'aria-hidden': 'true' })
    );
  }

  // Profile menu: one item per tab of FIRST's Profile pages, named as the
  // tabs are. Items with a sidebar link click it; the rest open the tab's page
  // through FIRST's loader. Youth Protection is its own page, so it is a
  // separate nav item. Volunteer Information and Volunteer History are left out
  // when the Event Volunteer menu is there: its "Manage Volunteer Information"
  // and "Volunteer Log Hours" open the same two pages.
  const profileItem = (label, { sidebar, url, icon }) => {
    if (sidebar) {
      const orig = sidebarLink(sidebar);
      if (orig) {
        return el('button', {
          type: 'button', class: 'dc-nav-item', role: 'menuitem',
          on: { click: () => { closeMenus(); orig.click(); } }
        }, [DC.icon(icon), ...DC.firstText(label)]);
      }
    }
    if (!url) return null;
    return el('button', {
      type: 'button', class: 'dc-nav-item', role: 'menuitem',
      on: { click: () => { closeMenus(); DC.loadInDashboard(url); } }
    }, [DC.icon(icon), ...DC.firstText(label)]);
  };
  const profile = dropdown([DC.icon('left-navigation-icons/settings.svg'), el('span', { class: 'dc-label', text: 'Profile' })], [
    profileItem('My Profile', { sidebar: 'My Account', url: '/Profile//Wizard/MyProfile/', icon: 'left-navigation-icons/settings.svg' }),
    profileItem('Demographics and Affiliations', { url: '/Profile//Wizard/MyProfile/2', icon: 'left-navigation-icons/my-roles.svg' }),
    profileItem('Acknowledgement Forms', { sidebar: 'My Policies', url: '/Profile//Wizard/MyProfile/4', icon: 'left-navigation-icons/my-policies.svg' }),
    profileItem('My Invitations/Roles', { sidebar: 'My Invitations/Roles', icon: 'left-navigation-icons/my-roles-invitations.svg' }),
    s.actionBar && s.overview ? null : profileItem('Volunteer Information', { url: '/Profile//Wizard/MyProfile/3', icon: 'buttons-icons/Manage-Volunteer-Information.svg' }),
    s.actionBar && s.overview ? null : profileItem('Volunteer History', { url: '/Profile//Wizard/MyProfile/6', icon: 'buttons-icons/Sign-Form.svg' })
  ]);
  const ypLink = sidebarLink('Youth Protection');
  const youthProtection = ypLink && el('button', {
    type: 'button', class: 'dc-nav-top',
    on: { click: () => { closeMenus(); ypLink.click(); } }
  }, [DC.icon('left-navigation-icons/youth-protection-status.svg'), 'Youth Protection']);

  // Existing quick links only; no new links are added.
  const quick = dropdown('Quick Links', [
    proxy('FIRST Storefront'), proxy('FIRST Training'),
    proxy('Give to FIRST Mission'), proxy('Help center')
  ]);

  const nameText = DC.userName();
  const user = dropdown(nameText || 'My Account', [proxy('Log Out')], 'dc-user');

  const nav = el('nav', { class: 'dc-nav', 'aria-label': 'Dashboard' },
    [persona, persona && el('span', { class: 'dc-divider', 'aria-hidden': 'true' }),
     home, profile, youthProtection, quick, el('div', { class: 'dc-spacer' }), user]);
  header.querySelector('.logo-container')?.after(nav);
  root.classList.remove('dc-booting'); // nav is in place; show the page (see early.js)

  // Narrow windows: when the nav doesn't fit, collapse it behind a menu button
  // (FIRST's own hamburger icon) that opens it as a panel under the header.
  // FIRST's hamburger is hidden (it only revealed the "My Dashboard" title,
  // which is now the name of the nav's home item).
  const navToggle = el('button', {
    type: 'button', class: 'dc-nav-toggle', 'aria-expanded': 'false',
    'aria-controls': 'dc-nav', 'aria-label': 'Menu',
    on: {
      click: (e) => {
        e.stopPropagation();
        const open = !root.classList.contains('dc-nav-open');
        root.classList.toggle('dc-nav-open', open);
        navToggle.setAttribute('aria-expanded', String(open));
      }
    }
  }, [DC.icon('left-navigation-icons/Mobile-Hamburger.svg')]);
  nav.id = 'dc-nav';
  nav.before(navToggle);
  nav.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    root.classList.remove('dc-nav-open');
    navToggle.setAttribute('aria-expanded', 'false');
  });

  // Fitting the nav to the window, in two steps:
  //   1. Items that don't fit move (from the right) into a "More" menu.
  //   2. If fewer than three items would be left beside More, the whole nav
  //      collapses behind the menu button instead.
  // The user menu (far right) always stays. Measured with everything restored
  // first, in the same frame, so nothing flickers.
  const moreList = el('div', { class: 'dc-more-list' });
  const more = dropdown('More', [moreList], 'dc-more');
  more.hidden = true;
  nav.querySelector('.dc-spacer').before(more);
  const MIN_VISIBLE = 3;
  const fixed = (n) => n === more || n === user || n.classList.contains('dc-flyout') || n.classList.contains('dc-spacer') || n.classList.contains('dc-divider');
  const overflowing = () => nav.scrollWidth > nav.clientWidth + 1;
  let navObserver;
  const fit = () => {
    const was = root.classList.contains('dc-nav-compact');
    root.classList.remove('dc-nav-compact');
    // Restore: everything back out of More, in order, just before More.
    for (const n of [...moreList.children]) more.before(n);
    more.hidden = true;
    if (overflowing()) {
      more.hidden = false;
      const movable = [...nav.children].filter((n) => !fixed(n));
      for (let i = movable.length - 1; i >= 0 && overflowing(); i--) moreList.prepend(movable[i]);
      const visible = [...nav.children].filter((n) => !fixed(n)).length;
      if (visible < MIN_VISIBLE) {
        for (const n of [...moreList.children]) more.before(n);
        more.hidden = true;
        root.classList.add('dc-nav-compact');
      }
    }
    if (was && !root.classList.contains('dc-nav-compact')) root.classList.remove('dc-nav-open');
    navObserver?.takeRecords(); // our own moves aren't "new content"
  };
  const refit = (() => { let t; return () => { clearTimeout(t); t = setTimeout(fit, 50); }; })();
  fit();
  new ResizeObserver(refit).observe(header);
  navObserver = new MutationObserver(refit);
  navObserver.observe(nav, { childList: true }); // persona menus arrive later

  function updatePersona() {
    if (!persona) return;
    const cur = DC.currentPersona();
    persona.querySelector('.dc-label').textContent = personaLabel();
    persona.style.setProperty('--dc-persona-color', cur ? cur.color : '#9a989a');
    for (const b of persona.querySelectorAll('[data-app]')) {
      b.setAttribute('aria-checked', String(!!cur && b.dataset.app === cur.app));
    }
  }
  updatePersona();
  DC.onPersonaChange(updatePersona);

  // ---- current section ------------------------------------------------------
  // Mark the nav item for the page that is open, as FIRST's sidebar does.
  // Persona menus are built by action-bar.js, so look them up each time.
  const personaMenu = (app) => nav.querySelector(`.dc-persona-menu[data-app="${app}"]`);
  const sectionFor = (path) => {
    if (/\/MyProfile\/5\b/i.test(path)) return youthProtection;
    if (/\/AddYouth\b/i.test(path)) return personaMenu('StudentsApp');
    if (/\/CreateNewAccount\b/i.test(path)) return personaMenu('ClassPackApp');
    if (/^\/Profile\b/i.test(path) || /\/RolesInvitation\b/i.test(path)) return profile;
    if (/^\/Volunteers\b/i.test(path)) return personaMenu('VolunteersApp');
    if (/^\/Teams\b/i.test(path)) {
      return personaMenu(DC.currentPersona()?.app === 'ClassPackApp' ? 'ClassPackApp' : 'TeamsApp');
    }
    return null;
  };
  const markSection = () => {
    const frame = DC.openFrame();
    let item = home;
    if (frame) {
      try { item = sectionFor(frame.contentWindow.location.pathname); } catch { item = null; }
    }
    const btn = item && (item.matches('.dc-nav-top') ? item : item.querySelector('.dc-nav-top'));
    for (const b of nav.querySelectorAll('.dc-nav-top[aria-current]')) if (b !== btn) b.removeAttribute('aria-current');
    btn?.setAttribute('aria-current', 'page');
  };
  DC.onViewChange(markSection);
  new MutationObserver(markSection).observe(nav, { childList: true }); // persona menus arrive later

  // ---- browser Back ---------------------------------------------------------
  // FIRST swaps pages inside the frame without adding browser history, so Back
  // from an event or team skipped the home page and landed on a page visited
  // long before. Give each home -> page step its own entry, and go home (with
  // FIRST's own Dashboard link) when Back reaches the home entry.
  let wasOpen = null;
  DC.onViewChange((frame) => {
    const open = !!frame;
    if (open === wasOpen) return;
    if (open && wasOpen === false) {
      history.replaceState({ dc: 'home' }, '');
      history.pushState({ dc: 'page' }, '');
    } else if (!open) history.replaceState({ dc: 'home' }, '');
    wasOpen = open;
  });
  window.addEventListener('popstate', (e) => {
    if (e.state?.dc === 'home' && DC.openFrame()) dashLink?.click();
  });

  // Keep content below the (now shorter) fixed header.
  const setHeaderHeight = () =>
    root.style.setProperty('--dc-header-h', header.getBoundingClientRect().height + 'px');
  setHeaderHeight();
  new ResizeObserver(setHeaderHeight).observe(header);
});
