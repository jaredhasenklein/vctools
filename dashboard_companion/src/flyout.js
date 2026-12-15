// Flyout: a round red icon that opens on/off switches for each feature, the
// same settings as the toolbar popup. Changing one reloads the page so it
// takes effect, then reopens the page you were on.
//
// It sits at the end of the top nav, where it can't cover FIRST's buttons. With
// our nav off there is no place for it there, so it floats beside the
// accessibility button instead.
//
// Also here: the thin "Enhanced by Dashboard Companion" bar that is always
// across the bottom of the window while the extension is on. The page gets the
// same amount of room at its end, so the bar never hides anything for good.
//
// The title row's switch is the master on/off; the feature switches below it
// are greyed out while it is off. Shown even when everything is off, so the
// extension can be turned back on from the page.
DC.feature({ name: 'flyout', classes: ['dc-has-bar'], own: '.dc-flyout, .dc-bar' }, async (s) => {
  if (!DC.isTop) return;
  const el = DC.el;

  // Labels and help text come from DC.SETTINGS_INFO (shared with the popup).
  const FEATURES = DC.SETTINGS_INFO.filter((f) => f.key !== 'enabled');
  const master = DC.SETTINGS_INFO.find((f) => f.key === 'enabled');

  const save = DC.saveSettingAndReload;

  // An accessible on/off switch (button role="switch").
  const toggle = (key, labelId, disabled) => el('button', {
    type: 'button', class: 'dc-switch', role: 'switch',
    'aria-checked': String(!!s[key]), 'aria-labelledby': labelId, 'aria-describedby': labelId + '-help',
    ...(disabled ? { disabled: '' } : {}),
    on: { click: (e) => save(key, e.currentTarget.getAttribute('aria-checked') !== 'true') }
  }, [el('span', { class: 'dc-switch-knob', 'aria-hidden': 'true' })]);

  const panel = el('div', {
    class: 'dc-flyout-panel', id: 'dc-flyout-panel', role: 'dialog',
    'aria-label': 'Dashboard Companion', hidden: ''
  }, [
    el('div', { class: 'dc-flyout-warning', role: 'note', text: DC.SETTINGS_WARNING }),
    el('div', { class: 'dc-flyout-row dc-flyout-row--master' }, [
      el('span', { class: 'dc-flyout-text' }, [
        el('span', { id: 'dc-fl-enabled', class: 'dc-flyout-title', text: s.enabled ? 'Enhanced by Dashboard Companion' : 'Dashboard Companion' }),
        el('span', { id: 'dc-fl-enabled-help', class: 'dc-flyout-help', text: master.help })
      ]),
      toggle('enabled', 'dc-fl-enabled', false)
    ]),
    ...FEATURES.map(({ key, label, help }) => el('div', {
      class: 'dc-flyout-row' + (s.enabled ? '' : ' dc-flyout-row--off')
    }, [
      el('span', { class: 'dc-flyout-text' }, [
        el('span', { id: 'dc-fl-' + key, text: label }),
        el('span', { id: 'dc-fl-' + key + '-help', class: 'dc-flyout-help', text: help })
      ]),
      toggle(key, 'dc-fl-' + key, !s.enabled)
    ])),
    el('div', { class: 'dc-flyout-note' }, DC.firstText('Unofficial. Not affiliated with FIRST.'))
  ]);

  const btn = el('button', {
    type: 'button', class: 'dc-flyout-btn', 'aria-expanded': 'false',
    'aria-controls': 'dc-flyout-panel',
    title: 'Dashboard Companion settings', 'aria-label': 'Dashboard Companion settings',
    on: {
      click: (e) => {
        e.stopPropagation();
        const open = panel.hidden;
        DC.closeMenus(); // also closes this panel
        panel.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
      }
    }
  }, [
    DC.mark()
  ]);

  if (s.enabled) {
    document.documentElement.classList.add('dc-has-bar');
    document.body.append(el('div', { class: 'dc-bar' }, [DC.mark(), 'Enhanced by Dashboard Companion']));
  }

  const wrap = el('div', { class: 'dc-flyout' }, [panel, btn]);
  panel.addEventListener('click', (e) => e.stopPropagation());
  const close = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  DC.closeFlyout = close; // DC.closeMenus calls this, so opening a menu closes the panel
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  // ---- reopen the page that was open before a settings change ---------------
  // Waits until FIRST has finished loading its home page, which would otherwise
  // show on top of the reopened page.
  (() => {
    let url = null;
    try {
      url = sessionStorage.getItem(DC.RETURN_KEY);
      sessionStorage.removeItem(DC.RETURN_KEY);
    } catch {}
    if (!url || !/^\/(Profile|Teams|Volunteers)\//i.test(url)) return;
    DC.beginNavigating();
    const start = Date.now();
    const t = setInterval(() => {
      const busy = document.readyState !== 'complete' || DC.firstLoaderOn();
      if ((busy || Date.now() - start < 800) && Date.now() - start < 8000) return;
      clearInterval(t);
      let before = null;
      try { before = document.getElementById('appFrame')?.contentDocument; } catch {}
      DC.loadInDashboard(url);
      DC.endNavigatingWhenLoaded(before);
    }, 200);
  })();

  const nav = document.querySelector('.dc-nav');
  if (nav) {
    wrap.classList.add('dc-flyout--nav');
    nav.append(wrap);
    return;
  }
  document.body.append(wrap);

  // Sit just left of the accessibility button, matching its size. It loads
  // late and can move, so re-check periodically. Without it, CSS defaults apply.
  const GAP = 8;
  function place() {
    const a11y = document.getElementById('userwayAccessibilityIcon');
    const r = a11y && a11y.getBoundingClientRect();
    if (!r || !r.width) return;
    wrap.style.right = Math.round(document.documentElement.clientWidth - r.left + GAP) + 'px';
    wrap.style.bottom = Math.round(document.documentElement.clientHeight - r.bottom) + 'px';
    btn.style.setProperty('--dc-badge-h', Math.round(r.height) + 'px');
  }
  place();
  setInterval(place, 1000);
  window.addEventListener('resize', place);
});
