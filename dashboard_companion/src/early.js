// Early: runs at document_start, before FIRST's page paints.
//
// All of our CSS is gated on classes on <html>. The feature scripts run later
// (document_end), so without this the original layout flashes on every page
// load. Here we add the classes right away, then drop any whose feature is
// turned off once settings arrive (a few ms later).
(async () => {
  if (!DC.inDashboard) return; // VMS and other pages are left alone
  const root = document.documentElement;
  const top = DC.isTop;

  // Feature -> classes it owns in this frame.
  const CLASSES = {
    scrollFix: top ? ['dc-top'] : ['dc-frame'],
    layout: top ? ['dc-layout'] : ['dc-layout-frame'],
    actionBar: top ? ['dc-actionbar-on'] : [],
    overview: top ? ['dc-overview-on'] : []
  };
  for (const list of Object.values(CLASSES)) root.classList.add(...list);

  // Top page: keep content hidden until the nav is built (max 1.5 s), so the
  // old sidebar/header never flashes. layout.js removes this class.
  if (top) {
    root.classList.add('dc-booting');
    setTimeout(() => root.classList.remove('dc-booting'), 1500);
  }

  const s = await DC.getSettings();
  for (const [feature, list] of Object.entries(CLASSES)) {
    const on = s.enabled && s[feature] &&
      (feature !== 'actionBar' && feature !== 'overview' ? true : s.layout);
    if (!on) root.classList.remove(...list);
  }
  // Ask FIRST for the home page lists now, ahead of the page's own requests.
  // After login the address is /Dashboard// (two slashes). overview.js starts
  // this too, in case the check here ever misses.
  if (top && /^\/Dashboard\/*$/i.test(location.pathname) &&
      s.enabled && s.layout && (s.actionBar || s.overview)) DC.home.start();
  if (!s.enabled || !s.layout) root.classList.remove('dc-booting');
})();
