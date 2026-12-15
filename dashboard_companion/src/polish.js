// Polish: small visual fixes inside every FIRST page (top page and frames).
//
// 1. Grey panels: embedded pages paint large blocks #F1F5F9, which makes the
//    Dashboard look like a stack of separate pages. Large blocks with that
//    color are painted white, as are table cells in those greys. Small grey
//    elements (input-like fields, badges) keep their color.
// 2. Garbled characters: some FIRST text is UTF-8 shown as Windows-1252
//    ("â€“" instead of "–"). Known sequences are repaired in text nodes.
DC.feature({ name: 'polish' }, async (s) => {
  if (!s.enabled || !s.layout) return;

  // #F1F5F9 and the near-identical #F1F4F9 some panels use.
  const GREYS = new Set(['rgb(241, 245, 249)', 'rgb(241, 244, 249)']);
  const MIN_W = 400; // px; only page-level blocks, not fields or badges
  const MIN_H = 40;

  function flattenGrey() {
    for (const e of document.querySelectorAll('body, body *')) {
      if (e.dataset.dcBg) continue;
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.tagName)) continue;
      if (!GREYS.has(getComputedStyle(e).backgroundColor)) continue;
      const cell = /^(TH|TD|TR|THEAD|TBODY)$/.test(e.tagName); // table shading: any size
      if (!cell && e !== document.body && (e.offsetWidth < MIN_W || e.offsetHeight < MIN_H)) continue;
      e.dataset.dcBg = 'flat';
      // Inline !important: FIRST sets some of these greys with !important,
      // which a stylesheet rule can't reliably beat.
      e.style.setProperty('background-color', '#fff', 'important');
    }
  }

  // Mis-decoded UTF-8 -> intended character.
  const FIXES = [
    ['â€“', '–'], ['â€”', '—'], ['â€˜', '‘'], ['â€™', '’'],
    ['â€œ', '“'], ['â€\u009d', '”'], ['â€¦', '…'], ['â€¢', '•'],
    ['Â®', '®'], ['Â©', '©'], ['Â ', ' ']
  ];
  const BAD = /â€|Â[®© ]/;
  function fixText(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!BAD.test(n.nodeValue)) continue;
      let v = n.nodeValue;
      for (const [bad, good] of FIXES) v = v.split(bad).join(good);
      if (v !== n.nodeValue) n.nodeValue = v;
    }
  }

  // 3. Pop-ups (Bootstrap modals) inside a frame: FIRST's dark backdrop only
  //    covers that frame, and since the scroll fix makes frames as tall as
  //    their content, the dialog can open off-screen. While a modal is open,
  //    dim the rest of the page from the top document (companion.css) and
  //    move the dialog into view.
  function frameTopInViewport() {
    // Top edge of this frame in the top window's viewport.
    let y = 0;
    let w = window;
    try {
      while (w !== w.top) { y += w.frameElement.getBoundingClientRect().top; w = w.parent; }
    } catch { return null; }
    return y;
  }
  function syncModal() {
    if (DC.isTop) return;
    const open = document.body.classList.contains('modal-open');
    try { window.top.document.documentElement.classList.toggle('dc-modal-open', open); } catch {}
    if (!open) return;
    const y = frameTopInViewport();
    if (y === null) return;
    let headerH = 0;
    try { headerH = window.top.document.querySelector('.nav-bar-header')?.getBoundingClientRect().height || 0; } catch {}
    const offset = Math.max(30, headerH + 20 - y); // px from frame top to place the dialog
    for (const dlg of document.querySelectorAll('.modal.in .modal-dialog, .modal[style*="block"] .modal-dialog')) {
      dlg.style.setProperty('margin-top', offset + 'px', 'important');
    }
  }
  if (!DC.isTop) {
    new MutationObserver(syncModal).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('pagehide', () => {
      try { window.top.document.documentElement.classList.remove('dc-modal-open'); } catch {}
    });
  }

  const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
  const run = debounce(() => { flattenGrey(); fixText(document.body); syncModal(); }, 150);
  run();
  new MutationObserver(run).observe(document.body, {
    childList: true, subtree: true, characterData: true
  });
});
