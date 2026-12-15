// Scroll fix: collapse nested scroll areas into a single page scroll.
//
// The Dashboard nests frames: the shell shows each sub-app in #appFrame, and
// some sub-app pages embed another app (e.g. Volunteer Registration >
// Volunteer Information loads the Profile app in #volunteerFrame). Each frame
// is sized to its parent's window and scrolls on its own, so users get 3-4
// nested scroll bars.
//
// This script runs in every frame (all_frames) and does two things, purely
// visually (no clicks, no requests, no form changes):
//   1. In a child frame: stop its html/body and tall boxes from scrolling.
//   2. In any frame: size each same-origin child iframe to its content, so
//      only the top page scrolls.
DC.feature({ name: 'scroll-fix', classes: ['dc-top', 'dc-frame'] }, async (s) => {
  if (!s.enabled || !s.scrollFix) return;

  const root = document.documentElement;
  root.classList.add(DC.isTop ? 'dc-top' : 'dc-frame');

  function debounce(fn, ms) {
    let t;
    return () => { clearTimeout(t); t = setTimeout(fn, ms); };
  }

  // ---- 1. Flatten scroll boxes inside child frames -------------------------

  // Things that must keep their own scrolling.
  const KEEP = [
    '.modal', '.modal *', 'select', 'textarea', '[role="listbox"]',
    '.dropdown-menu', '.bootstrap-datetimepicker-widget', 'iframe'
  ].join(',');
  const MIN_BOX = 120; // px; skip small widgets

  // Flatten sizable scroll boxes even when not currently overflowing: some are
  // sized to the frame (vh / 100%) and would otherwise grow with it.
  function flattenScrollers() {
    for (const el of document.querySelectorAll('body *')) {
      if (el.dataset.dcFlat || el.matches(KEEP)) continue;
      if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
      if (el.clientHeight < MIN_BOX) continue;
      el.dataset.dcFlat = '1'; // styled in companion.css
    }
  }

  if (!DC.isTop) {
    const run = debounce(flattenScrollers, 150);
    run();
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
  }

  // ---- 2. Fit child iframes to their content -------------------------------

  const MIN_FRAME = 100;    // px; ignore tiny/hidden iframes (captcha, widgets)
  const MAX_GROWS = 6;      // consecutive grows allowed per frame...
  const GROW_WINDOW = 3000; // ...within this many ms, before giving up

  function sameOriginDoc(f) {
    try { return f.contentDocument && f.contentDocument.body ? f.contentDocument : null; }
    catch { return null; }
  }

  // Bottom of the real content, not scrollHeight (which is never smaller than
  // the frame itself and so can only grow).
  function contentHeight(doc) {
    const y = doc.defaultView.scrollY || 0;
    let bottom = 0;
    for (const el of doc.body.children) {
      const cs = doc.defaultView.getComputedStyle(el);
      if (cs.position === 'fixed' || cs.display === 'none') continue;
      const top = el.getBoundingClientRect().top + y;
      bottom = Math.max(bottom, top + el.scrollHeight + (parseFloat(cs.marginBottom) || 0));
    }
    return Math.ceil(bottom);
  }

  function unfit(f) {
    f.style.removeProperty('height');
    f.style.removeProperty('min-height');
    f.removeAttribute('scrolling');
    f.classList.remove('dc-fit');
  }

  function fit(f) {
    const st = f._dc;
    if (!st || st.frozen) return;
    const doc = sameOriginDoc(f);
    if (!doc || f.clientWidth === 0) return;
    const h = contentHeight(doc);
    if (h < MIN_FRAME) return;
    const cur = parseInt(f.style.height, 10) || 0;
    if (Math.abs(h - cur) < 4) return;
    if (h > cur) {
      const now = Date.now();
      st.grows = st.grows.filter((t) => now - t < GROW_WINDOW).concat(now);
      if (st.grows.length > MAX_GROWS) {
        st.frozen = true;
        unfit(f);
        console.warn('[Dashboard Companion] frame kept growing; left it unfitted', f.id || f.src);
        return;
      }
    }
    // important: FIRST's scripts sometimes reset iframe heights on resize.
    f.style.setProperty('height', h + 'px', 'important');
    f.style.setProperty('min-height', '0', 'important');
    f.setAttribute('scrolling', 'no');
    f.classList.add('dc-fit');
  }

  function watch(f) {
    if (f._dc) return;
    const st = (f._dc = { grows: [], frozen: false, ro: null });
    const refit = debounce(() => fit(f), 100);
    const attach = () => {
      st.grows = [];
      st.frozen = false;
      if (st.ro) st.ro.disconnect();
      const doc = sameOriginDoc(f);
      if (!doc) return;
      st.ro = new ResizeObserver(refit);
      st.ro.observe(doc.documentElement);
      st.ro.observe(doc.body);
      refit();
    };
    f.addEventListener('load', attach);
    attach();
  }

  const scan = () => {
    for (const f of document.querySelectorAll('iframe')) {
      if (f.offsetWidth >= MIN_FRAME && sameOriginDoc(f)) watch(f);
    }
  };
  scan();
  new MutationObserver(debounce(scan, 200)).observe(document.body, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'src']
  });
  window.addEventListener('resize', debounce(() => {
    for (const f of document.querySelectorAll('iframe')) if (f._dc) fit(f);
  }, 150));
});
