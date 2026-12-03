// Runs in the VMS page's own context (manifest "world": "MAIN"), not the extension's.
//
// Many VMS links are postbacks (href="javascript:__doPostBack(...)" or inline onclick).
// Chrome refuses to run those when the extension triggers them, so the top bar asks this
// script to click VMS's original element instead. It only clicks elements the extension
// marked with data-vct-proxy, and reads nothing.

document.addEventListener('vct-proxy-click', (e) => {
  if (typeof e.detail !== 'string' || !/^\d+$/.test(e.detail)) return;
  document.querySelector(`[data-vct-proxy="${e.detail}"]`)?.click();
});
