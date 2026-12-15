# Dashboard Companion

An unofficial Chrome extension that makes the FIRST Dashboard
(`my.firstinspires.org/Dashboard`) easier to use. Not affiliated with or
endorsed by FIRST.

## What it does
- **Single scroll bar:** removes the nested scroll areas (for example on the
  Volunteer Registration > Volunteer Information step) so only the page scrolls.
- **Compact layout and top nav:** a slimmer header with a horizontal menu
  (Dashboard, persona menus, Profile, Youth Protection, Quick Links, account) in place of
  the sidebar; full-width footer that stays at the bottom; tighter spacing;
  one accessibility button instead of two.
- **Quick Actions by persona:** one menu per persona in the top nav (for
  example Event Volunteer > Volunteer for an Event, Volunteer Log Hours),
  available on every page. No persona switching needed. The Event Volunteer
  menu also lists your events (with Edit Application and Contact Volunteer
  Coordinator), and the Team menu lists your teams (with Team Information,
  Team Finances, Team Roster, Team Events and Awards).

- **Consolidated homepage:** your events (with roles, set up and tear
  down dates) and teams in one view, no persona switching needed. Clicking a
  row opens it in FIRST's own pages.
  Lists longer than five rows get search, filters and sorting.
- **Browser Back:** returns from an event, team or profile page to the homepage.
- **Tidier pages:** table columns size to their contents, less extra spacing,
  roles on My Invitations/Roles shown as compact tiles, and no flash of the
  original layout while pages load, one text size and font, white pages
  instead of grey panels, a more compact event page, and repaired garbled
  characters (such as "â€“").
- **Settings on the page:** a button at the end of the top nav opens the
  same settings as the toolbar popup, as on/off switches.
- **Pop-ups:** FIRST's dialogs (for example Contact Volunteer Coordinator) dim
  the whole page and open where you are looking.

Each feature can be turned off from the toolbar popup.

## Privacy
Your Dashboard information never leaves your browser. The one thing saved
outside it is your on/off settings: they use Chrome sync storage, so if you have
Chrome sync turned on, Google stores them with your account and they follow you
to your other computers. They contain no Dashboard information.

The extension only changes how pages look. So the homepage can show
right away, your event and team lists are also kept in the browser tab's own
storage, which is cleared when you close the tab or use Log Out in the top menu.

Full policy: https://volunteer.systems/privacy

## Install locally
1. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (`dashboard_companion`).
3. Open the Dashboard (reload it if it was already open).

## Package for the Chrome Web Store
Every CI run builds the upload zip. On GitHub, open **Actions > CI**, pick
the run for the merge to `main`, and download `dashboard-companion-v<version>` under
**Artifacts** (kept 90 days). Upload that file as is. To build it yourself, run
`bash tools/package-dashboard-companion.sh` from the repo root. Listing text and permission and privacy answers
are in `CHROMEWEBSTORE.md`.
