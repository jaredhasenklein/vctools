// Settings shared by the toolbar menu (popup.js) and the VMS page script (vms-enhance.js).
// Stored in chrome.storage.sync, so they follow the user's Chrome profile.
// Nothing about volunteers is ever stored here: only on/off switches, two colors, the IDs,
// names, and dates of events the user pinned or grouped, and the IDs and names of favorite roles.

(function () {
  /** Every feature switch, in the order the menu shows them. All are on by default. */
  const FEATURES = [
    { key: 'improvedStyle', group: 'Look and navigation', label: 'Cleaner VMS style', hint: 'Full-width pages, compact tables, one button style' },
    { key: 'topBar', group: 'Look and navigation', label: 'Top bar', hint: 'Replaces the VMS header with a slim bar that follows the page' },
    { key: 'eventSwitcher', group: 'Look and navigation', label: 'Event switcher', hint: 'The arrow beside the event name opens a menu of your pinned events, or all events' },
    { key: 'dailyMarks', group: 'Look and navigation', label: 'Daily target ✓ / ✗ marks', hint: 'Adds a mark to each day so color is not the only signal' },
    { key: 'loading', group: 'Look and navigation', label: 'Loading screen', hint: 'Shows while VMS loads the next page' },
    { key: 'backToEvent', group: 'Look and navigation', label: 'Back to event button', hint: 'On role and report pages (shortcut: Alt+E)' },
    { key: 'badge', group: 'Look and navigation', label: 'VC Tools badge', hint: 'Small link in the lower right' },
    { key: 'resources', group: 'Look and navigation', label: 'VMS resources card', hint: 'Help links in the lower right until you choose not to show it' },

    { key: 'dashSearch', group: 'Dashboard', label: 'Event search box' },
    { key: 'dashJump', group: 'Dashboard', label: 'Jump to program links', hint: 'Only the programs you have events in' },
    { key: 'dashPins', group: 'Dashboard', label: 'Pinned events', hint: 'Star events to keep them at the top' },
    { key: 'dashNoScroll', group: 'Dashboard', label: 'Remove inner scroll boxes', hint: 'One page scroll, headers stay visible' },
    { key: 'dashOneLine', group: 'Dashboard', label: 'Event names on one line' },

    { key: 'eventNoScroll', group: 'Event page', label: 'Remove inner scroll boxes' },
    { key: 'eventJumpBar', group: 'Event page', label: 'Key / Non-key jump bar' },
    { key: 'eventProgress', group: 'Event page', label: 'Progress bars', hint: 'Assigned vs target in each section header' },
    { key: 'eventFilters', group: 'Event page', label: 'Role filters', hint: 'Needs volunteers, Has applicants, Key only, Hide hidden roles' },
    { key: 'reportCards', group: 'Event page', label: 'Reports as cards', hint: 'The All Reports tab as a grid of cards with icons' },

    { key: 'roleButtons', group: 'Role page', label: 'Clearer action buttons', hint: 'Icons, and the two Hide buttons marked as risky' },
    { key: 'roleTabs', group: 'Role page', label: 'Tidier applicant tabs', hint: 'One-line labels, empty tabs greyed' },
    { key: 'roleSwitcher', group: 'Role page', label: 'Role switcher', hint: 'The arrow beside the role name opens a menu of roles that still need volunteers, or all roles' },
    { key: 'rolePrevNext', group: 'Role page', label: 'Previous / next role links' },

    { key: 'personTabs', group: 'Person page', label: 'Sticky tabs and jump link' },
    { key: 'personLegend', group: 'Person page', label: 'Readable legend', hint: 'Also greys out the broken Team Associations tab' },

    { key: 'multiEventView', group: 'Multi-event view', label: 'Multi-event view', hint: 'Compare role targets, assignments, and applicants across several events' },
    { key: 'bulkEdit', group: 'Multi-event view', label: 'Edit several events at once', hint: 'Change targets, open or hide roles, and copy custom roles. You review every change first' },
    { key: 'combinedReports', group: 'Multi-event view', label: 'Combined reports', hint: 'One file with the same report from several events. Kept in memory only, and cleared once you export it' },

    { key: 'reportToolbar', group: 'Reports', label: 'Matching toolbar buttons' },
    { key: 'reportSort', group: 'Reports', label: 'Sort, filter, and row count', hint: 'Rearranges what is on screen; stores nothing' },
    { key: 'reportStickyHeader', group: 'Reports', label: 'Header stays visible' },
  ];

  /** Colorblind-safe defaults (Okabe-Ito blue and orange). */
  const DEFAULT_COLORS = { met: '#0072B2', notMet: '#E69F00' };

  const DEFAULTS = {
    features: Object.fromEntries(FEATURES.map((f) => [f.key, true])),
    colorMode: 'custom', // 'custom' or 'original' (VMS's own green and yellow)
    colors: { ...DEFAULT_COLORS },
    pins: {}, // { eventId: { name, start } }
    groups: {}, // event groups for the multi-event view: { groupId: { name, events: { eventId: { name, start } } } }
    favoriteRoles: {}, // { roleKey: role name }, see roleKey in vms-common.js
    multiEventSource: '', // last events shown in the multi-event view: 'pins' or a group ID
    resourcesDismissed: false,
  };

  /** Each group is its own storage key, because Chrome sync limits one key to 8 KB. */
  const GROUP_PREFIX = 'group:';
  const MAX_GROUP_EVENTS = 60;

  const HEX = /^#[0-9a-f]{6}$/i;

  /** Fill gaps and drop bad values, so old or hand-edited settings never break a page. */
  function normalize(raw) {
    const s = raw || {};
    const features = { ...DEFAULTS.features };
    for (const k of Object.keys(features)) if (typeof s.features?.[k] === 'boolean') features[k] = s.features[k];
    const colors = { ...DEFAULT_COLORS };
    for (const k of ['met', 'notMet']) if (HEX.test(s.colors?.[k] || '')) colors[k] = s.colors[k];
    const groups = {};
    for (const [key, g] of Object.entries(s)) {
      if (!key.startsWith(GROUP_PREFIX) || typeof g?.name !== 'string') continue;
      groups[key.slice(GROUP_PREFIX.length)] = { name: g.name.slice(0, 60), events: cleanEvents(g.events, 90) };
    }
    const favoriteRoles = Object.fromEntries(Object.entries(s.favoriteRoles || {}).filter(([, name]) => typeof name === 'string'));
    return {
      features,
      colorMode: s.colorMode === 'original' ? 'original' : 'custom',
      colors,
      pins: cleanEvents(s.pins, 200),
      groups,
      favoriteRoles,
      multiEventSource: typeof s.multiEventSource === 'string' ? s.multiEventSource : '',
      resourcesDismissed: s.resourcesDismissed === true,
    };
  }

  /** { eventId: { name, start } } with bad entries dropped. */
  function cleanEvents(events, maxName) {
    const out = {};
    for (const [id, e] of Object.entries(events || {})) {
      if (/^\d+$/.test(id) && typeof e?.name === 'string') out[id] = { name: e.name.slice(0, maxName), start: String(e.start || '').slice(0, 20) };
    }
    return out;
  }

  async function load() {
    try {
      return normalize(await chrome.storage.sync.get(null));
    } catch {
      return normalize({});
    }
  }

  function save(partial) {
    return chrome.storage.sync.set(partial);
  }

  function saveGroup(id, group) {
    return save({ [GROUP_PREFIX + id]: { name: group.name.slice(0, 60), events: cleanEvents(group.events, 90) } });
  }
  function deleteGroup(id) {
    return chrome.storage.sync.remove(GROUP_PREFIX + id);
  }

  /** Black or white text, whichever reads better on a background color. */
  function textOn(hex) {
    const n = parseInt(hex.slice(1), 16);
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    return L > 0.179 ? '#000000' : '#ffffff';
  }

  /** Menu categories, in order: each switches every feature in its group. */
  const GROUPS = [...new Set(FEATURES.map((f) => f.group))];

  globalThis.VCT_SETTINGS = { FEATURES, GROUPS, DEFAULTS, DEFAULT_COLORS, HEX, MAX_GROUP_EVENTS, normalize, load, save, saveGroup, deleteGroup, textOn };
})();
