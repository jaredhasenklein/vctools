# Dashboard Companion: notes for Claude

Unofficial MV3 extension for Chrome and Firefox improving the FIRST Dashboard UI
(https://my.firstinspires.org/Dashboard/). Published on the Chrome Web Store, and
for Firefox as a signed, self-hosted add-on (see Firefox below).

These notes apply only to this folder. The repo's root `CLAUDE.md` and
`docs/CONVENTIONS.md` (delivery, privacy) also apply. The site facts below are
about the Dashboard, not VMS.

## Hard rules
- Read-only. Never submit, save, withdraw, delete, resend, or agree to anything.
  Features change layout and navigation only; actions stay FIRST's own buttons.
  Clicking through steps (e.g. Continue in a registration wizard) to inspect a
  page is OK when Jared asks; never the final Submit. Opening a dialog to
  inspect it is fine; close it with Cancel.
- Dashboard data never leaves the browser. The one exception to "nothing leaves"
  is our own on/off settings, which use chrome.storage.sync (disclosed in the
  README and privacy policy); never put Dashboard data there. No analytics, no
  remote code, no new hosts.
- Request only permissions the code uses. No host_permissions: the content
  script matches already cover the site.
- Keep existing links (Storefront, Training, Give, Help center); add no new
  outbound links.
- UI text uses only FIRST's existing wording (tab names, button labels,
  headings). Any new label, help text, or popup text needs Jared's approval.
- Write FIRST in italics in our UI (DC.firstText).
- If the extension fails, the stock page must still work. Every feature has an
  off switch, and turning it off must restore FIRST's version. Run every
  feature through DC.feature, which undoes one that throws or returns false.
- Neutral tone toward FIRST's design in names, copy, and the store listing.
- Shortcuts that open FIRST's flows leave out Withdraw Application on purpose.

## Site facts (Dec 2026)
- Shell: /Dashboard/ (jQuery 1.9 + Bootstrap + Handlebars). Sub-apps load in
  same-origin iframe#appFrame (/Teams/..., /Profile/..., /Volunteers/...); some
  pages nest another frame (e.g. #volunteerFrame on Volunteer Information).
- After login the shell's address is /Dashboard// (two slashes); match
  /^\/Dashboard\/*$/, never a single slash only.
- At 768px and narrower FIRST moves .user (name and picture) from #sidebar to
  .nav-bar-header and clips the header; use DC.userName for the name.
- Persona: localStorage.SelectedApp = VolunteersApp | TeamsApp | StudentsApp |
  ClassPackApp. Switch by clicking #role-select, then
  .choose-your-role[data-application=...]. Colors come from those tiles.
  FIRST only renders a persona's event/team rows while that persona is active.
- FIRST's Quick Actions call LoadUrl(href), which loads into #appFrame whatever
  persona is selected, so actions need no persona switch.
- Data feeds (POST, JSON): /Dashboard/Dashboard/getVolunteer, GetMoreTeams,
  getStudents, getAccounts, GetProgramList.
- GetMoreTeams is paged ({ pageNumber } from 1; TotalRecord = full count) and
  includes non-participating teams unless isReturningTeam is sent. Team status
  rules (Event Ready, tasks) are in FIRST's #list-team-dashboard-template.
- Direct addresses (what FIRST's rows load): events
  /Volunteers/VolunteerEventApplication/RoleInformation?EventId=<EventId>, teams
  /Teams//Wizard/EditTeam?TeamProfileID=<fk_team_profiles>.
- FIRST loads frame pages with location.replace and adds only one history entry
  ever, with no popstate handler; layout.js adds home/page entries so Back works.
- Speed (measured Dec 15 2026): the server handles one request at a time per
  person within each app (Dashboard, Teams, Profile, Volunteers), so requests in
  one app queue; different apps don't block each other. Dashboard page 3-4 s,
  each data feed about 1 s, most Profile and Volunteers pages about 1 s, My
  Invitations/Roles 11 s, Team Roster 6-7 s plus FIRST's own GetData (up to 8 s)
  ahead of it. Don't preload Team Roster: it would hold up the other tabs and
  Save for that long.
- Profile tabs: /Profile//Wizard/MyProfile/ (My Profile), /2 (Demographics and
  Affiliations), /4 (Acknowledgement Forms), /3 (Volunteer Information),
  /6 (Volunteer History); My Invitations/Roles is /Teams/Wizard/RolesInvitation.
  Youth Protection (/MyProfile/5) is its own page, not a tab.
- Team page tabs: #tab-btn-info, -finances, -roster, -events-awards (in-page
  JS, no URL). Event page buttons: Edit Application,
  #vol-role-info-contact-coordinator-open, #vol-role-info-withdraw-open.
- Icons: /Dashboard/Content/Design-System-Icons/left-navigation-icons/ (dark)
  and /buttons-icons/ (white; darken for white menus).
- FIRST pages set overflow-x: hidden on body; use overflow-x: clip in our CSS
  or overflow-y: visible turns back into auto.
- Some greys (#F1F5F9) are set with !important; override with an inline
  !important style, not a stylesheet rule.
- Some headings are labels with inline font-size (large / x-large / xx-large);
  the 14px text rule must skip [style*="large"].
- Bootstrap modals inside frames: their backdrop covers only the frame; we dim
  the rest from the top page (html.dc-modal-open).

## Structure
- manifest.json: two content-script groups. document_start: settings.js,
  early.js, companion.css. document_end: the feature scripts.
- src/settings.js: shared DC namespace, loaded first in every frame.
  - Settings: DC.DEFAULTS, DC.SETTINGS_INFO (labels and help text for popup and
    flyout), DC.getSettings (reads all stored keys; one-time migration via
    settingsVersion), DC.saveSettingAndReload.
  - Running: DC.feature (runs a feature script, undoes it on failure),
    DC.inDashboard (the top page is the Dashboard; true in its frames at any
    depth, false in VMS and pages opened on their own).
  - DOM and UI: DC.el, DC.dropdown / DC.closeMenus / DC.keepOnScreen,
    DC.icon, DC.firstText, DC.showLoading.
  - FIRST: DC.PERSONAS, DC.switchPersona, DC.onPersonaChange, DC.feed (one data
    feed request), DC.home (events, teams and counts for the home page and
    persona menus; last known lists in sessionStorage), DC.openEvent /
    DC.openTeam (open by direct address, optionally then click a tab or button
    via DC.clickInFrame; DC.openRow through FIRST's list is the fallback), DC.loadInDashboard (LoadUrl from the page),
    DC.beginNavigating / endNavigating (hide the home flash during opens),
    DC.openFrame / DC.onViewChange (is a page open in the frame, and when that
    changes), DC.sidebarLink, DC.newTabMark (the new-tab arrow).
- src/early.js: adds feature classes to <html> before paint; hides the
  Dashboard until the nav is built (dc-booting); starts DC.home.
- Feature scripts (one per feature, each gated on its setting):
  - scroll-fix.js: single scroll bar (fits nested iframes to content).
  - layout.js: top nav (Dashboard, persona menus, Profile, Youth Protection,
    Quick Links, user), current-section highlight, browser Back, in-page
    "Return to Dashboard", More overflow, compact menu button.
  - action-bar.js: persona menus (Quick Actions, then events/teams with side
    flyouts); single-persona bar when Consolidated homepage is off.
  - overview.js: Consolidated homepage (from DC.home; search, filter and
    sort past 5 rows) and the one-time "Where things moved" note (stored as
    movedNoteSeen).
  - tables.js: column sizing in FIRST's tables.
  - polish.js: white instead of grey panels, garbled-character repair
    (e.g. "â€“"), full-page dimming for dialogs in frames.
  - pages.js: per-page changes CSS can't make (event search, role sections);
    its styles are in src/pages.css.
  - flyout.js: settings button (end of the nav; floating when the nav is off),
    the "Enhanced by Dashboard Companion" bar across the bottom, and reopening
    the current page after a settings change.
- src/companion.css: every rule scoped to dc- classes / data-dc- attributes.
- popup/: settings checkboxes, built from DC.SETTINGS_INFO.
- Setting keys: enabled, scrollFix, layout, actionBar ("Persona menus"),
  overview ("Consolidated homepage"). Keep keys stable; rename labels only.

- icons/: toolbar and store icons (PNG). Sources are store/icon.svg (128 and 48)
  and store/icon16.svg (simplified for 16px); store/ is not packaged. Keep
  FIRST's logo out of icons and store images.
- CHROMEWEBSTORE.md: store listing, permission reasons, privacy answers, version
  history. Update it when the manifest, features, or data handling change, along
  with section 4 of privacy.html at the repo root.
- ../tools/package-dashboard-companion.sh: builds the store zip from an allow
  list (SHIP); check-package.mjs fails if a file the manifest names is missing.
  CI runs it on every PR and merge and saves the zip.

## Firefox
- One codebase and one manifest for both browsers. Chrome ignores
  browser_specific_settings. Firefox supports the `chrome` namespace, promises
  included, so keep using `chrome.*`.
- Merging a new manifest version to main signs and publishes it to Firefox users
  (.github/workflows/companion-firefox.yml, tools/release-companion-firefox.sh).
  Chrome still needs a manual upload.
- Never change gecko.id or gecko.update_url, or rename or delete the
  `dashboard-companion-firefox` release: installed copies would stop updating.
- strict_min_version is the oldest ESR Mozilla supports (153 in Dec 2026).
- Content scripts see the page through Firefox's Xray wrappers: page variables
  and functions (LoadUrl, jQuery) aren't reachable, as in Chrome. Use
  DC.loadInDashboard or click FIRST's own elements.
- data_collection_permissions is "none" because nothing leaves the browser except
  our on/off settings through the browser's own sync. Revisit it if that changes.

## Delivery
Each change is a branch + PR off main; never push to main. Bump the manifest
version with each change. Each PR lists what to check after reloading the
unpacked extension. Test changes on the live Dashboard (view only) before
opening the PR when possible, and say in the PR what wasn't tested live.
