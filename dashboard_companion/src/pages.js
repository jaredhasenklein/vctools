// Pages: small per-page changes that CSS alone can't make (layout for the same
// pages is in pages.css).
//
// Search for Events: hide "Set Up Date" and "Tear Down Date" on an event card
// while the value is still TBA or TBD. The dates show again once announced.
// Also adds the column names for the table list (shown on wide windows only).
// The names are the ones FIRST uses on its own event list.
//
// My Invitations/Roles: every section starts open (FIRST opens one at a time)
// and can be closed on its own. The header color and arrow follow (pages.css).
DC.feature({ name: 'pages' }, async (s) => {
  if (!s.enabled || !s.layout || DC.isTop) return;

  const UNSET = /^(TBA|TBD)?$/i;
  function hideUnsetDates() {
    for (const cell of document.querySelectorAll('.result-set .event-date-detail > div')) {
      const value = cell.querySelector('.card-text-detail');
      if (value) cell.classList.toggle('dc-tba', UNSET.test(value.textContent.trim()));
    }
  }

  // FIRST's "Assigned" label is black on dark green; pages.css makes it white.
  function markAssigned() {
    for (const label of document.querySelectorAll('.volunteer-Event-Status-Indicator')) {
      label.classList.toggle('dc-assigned', /^assigned$/i.test(label.textContent.trim()));
    }
  }

  const HEAD = ['Program', 'Event Name', 'Event Location', 'Event Dates'];
  function addColumnNames() {
    const list = document.getElementById('resultEvent');
    if (!list) return;
    const prev = list.previousElementSibling;
    const head = prev?.classList.contains('dc-result-head') ? prev : null;
    const any = !!list.querySelector('.result-set');
    if (any && !head) {
      list.before(DC.el('div', { class: 'dc-result-head', 'aria-hidden': 'true' },
        HEAD.map((text) => DC.el('span', { text }))));
    } else if (!any && head) head.remove();
  }

  const ROLES = '.ds-roles-invitation-page .panel-heading [data-toggle="collapse"]';
  const closed = (link) => {
    const panel = link.closest('.panel');
    return !panel?.querySelector(':scope > .panel-collapse') || panel.classList.contains('dc-closed');
  };
  function syncRoleSections() {
    for (const link of document.querySelectorAll(ROLES)) {
      const open = String(!closed(link));
      if (link.getAttribute('aria-expanded') !== open) link.setAttribute('aria-expanded', open);
    }
  }
  // On window, in the capture phase: before FIRST's one-at-a-time handler.
  window.addEventListener('click', (e) => {
    const link = e.target.closest?.(ROLES);
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    link.closest('.panel')?.classList.toggle('dc-closed');
    syncRoleSections();
  }, true);

  const update = () => { hideUnsetDates(); markAssigned(); addColumnNames(); syncRoleSections(); };
  const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
  update();
  new MutationObserver(debounce(update, 100)).observe(document.body, { childList: true, subtree: true });
});
