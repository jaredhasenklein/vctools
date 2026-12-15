# Chrome Web Store Listing: Dashboard Companion

> Last Updated: 2026-12-15 (1.0.0, ready to submit)
> Not packaged with the extension. Copy fields from here into the Chrome Web Store Developer Dashboard.
> Draft: Jared approves all listing text before it is submitted.

## Store Listing

**Extension Name**
Dashboard Companion

**Short Description** (132 max; matches manifest)
Layout and navigation improvements for the FIRST Dashboard. Unofficial; not affiliated with FIRST.

**Detailed Description**
Puts your FIRST Dashboard events, teams, and menus in one place, with a top menu and a single scroll bar.

Features
- Consolidated homepage: your events (with roles, set up and tear down dates) and teams in one view, without switching persona. Longer lists get search, filters, and sorting.
- Persona menus: each persona's Quick Actions, events, and teams in the top menu, on every page.
- Compact layout and top nav: a top menu in place of the sidebar, with tighter spacing.
- Event search: events in a compact list with the name, place, and dates in one row (cards on narrow windows).
- Single scroll bar: only the page scrolls, with no scrolling areas inside it.
- Browser Back returns from an event, team, or profile page to the homepage.

Each feature can be turned on or off from the toolbar menu or the button at the end of the top menu.

You need your own FIRST account. The extension changes how the Dashboard looks and how you get around it. It never submits, saves, or changes anything for you.

How to use
1. Install the extension and open the FIRST Dashboard (reload it if it was already open).
2. Use the menus at the top to reach your events, teams, and profile.
3. Click the extension's icon to choose your features.

Privacy
Your Dashboard information stays in your browser. The only thing saved outside it is your choice of on/off settings, which Chrome syncs to your own Google account if you use Chrome sync. There are no analytics, and nothing is sent to the developer. Privacy policy: https://volunteer.systems/privacy

Dashboard Companion is a volunteer project and is not affiliated with or endorsed by FIRST. Questions or ideas: https://github.com/jaredhasenklein/vctools/issues

**Category**
Productivity

**Single Purpose**
Changes the layout and navigation of the FIRST Dashboard website so a user's events, teams, and menus are easier to reach.

**Primary Language**
English

## Graphics & Assets

| Asset | Dimensions | Status | File |
|-------|-----------|--------|------|
| Store icon (required) | 128×128 PNG | ✅ Ready | `icons/icon128.png` |
| Manifest icons | 16, 48, 128 PNG | ✅ Ready | `icons/` (sources in `store/`) |
| Screenshot 1 | 1280×800 | ✅ Ready | 1-homepage.png |
| Screenshot 2 | 1280×800 | ✅ Ready | 2-persona-menus.png |
| Screenshot 3 | 1280×800 | ✅ Ready | 3-event-search.png |
| Small promo tile (optional) | 440×280 | ✅ Ready | promo-tile-440x280.png |
| Marquee (optional) | 1400×560 | ✅ Ready | marquee-1400x560.png |

Screenshots and promo images are kept outside the repo.

### Screenshot Notes
Each image shows the page before and after. Use invented people, teams, events, places, and dates (TV towns). Leave out the "Where things moved" note, FIRST's logo, and FIRST's banner photo.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| storage | permissions | Saves which features the user turned on or off, and that they dismissed the one-time "Where things moved" note. No Dashboard information is saved with it. |
| https://my.firstinspires.org/* | content script match | The extension changes the layout of the FIRST Dashboard, which is on this site. The Dashboard shows its Teams, Profile, and Volunteers pages in frames from other folders of the same site, so the match covers the site. On any page that isn't the Dashboard or a frame inside it (such as VMS), the extension makes no changes and requests nothing. |

No `host_permissions`, `tabs`, or `scripting`.

**Are you using remote code?** No, I am not using remote code. All scripts and styles are in the package.

## Privacy & Data Use

### Data Collection
Check **Personally identifiable information** and **Website content**.

The store requires disclosing data the extension handles even when it stays on the device ([User Data FAQ](https://developer.chrome.com/docs/webstore/user_data/)).

| Data Type | Check it? | Transmitted Off-Device? | Why |
|-----------|-----------|------------------------|-----|
| Personally identifiable information | ✅ Yes | No | The signed-in user's name, shown in the top menu and kept with the lists below so one person's lists are never shown to another |
| Website content | ✅ Yes | No | The user's own event and team lists, read from FIRST's Dashboard to show on the homepage and in the menus, and kept in the tab's storage until it closes or the user logs out from the top menu |
| Health, financial, authentication, personal communications, location, web history, user activity | No | | Not handled |

Settings use `chrome.storage.sync`, so the on/off choices (no Dashboard information) go to Google when the user has Chrome sync on. The privacy policy says so.

The extension requests the lists from FIRST's own site, the same requests the Dashboard makes. It sends nothing to any other server.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy
**Privacy Policy URL**: https://volunteer.systems/privacy (shared with VC Tools; source is `privacy.html`, section 4, in this repo)

## Test Instructions (for the reviewer)
Reviewers can't see the features without signing in to FIRST. Paste this in the Test instructions tab. A test login is optional; enter it only in the store's own fields, never here.

> The extension works on the FIRST Dashboard, which needs a free FIRST account (create one at https://my.firstinspires.org).
> 1. Sign in and open https://my.firstinspires.org/Dashboard/.
> 2. The left sidebar is replaced by a top menu with one menu per persona (Event Volunteer, Team, Parent/Guardian, Class Pack).
> 3. Open Event Volunteer > Volunteer for an Event. Events show as a list, and the page has one scroll bar.
> 4. Click the round red button at the right end of the top menu and turn a feature off. The page reloads with FIRST's version of it.
> A new account has no events or teams, so its home page shows FIRST's own welcome text. Accounts with events or teams see them together there.

## Distribution
**Visibility**: Public
**Regions**: All regions

## Developer Info
**Publisher Name**: Jared Hasen-Klein
**Contact Email**: tools@jaredhk.com
**Support URL**: https://github.com/jaredhasenklein/vctools/issues
**Homepage URL**: https://volunteer.systems

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.0 | 2026-12-15 | First store version. Icons. Program badges in the event search grow to fit their text. | Ready to submit |
| 0.9.3 | 2026-12-15 | If a feature can't start, FIRST's own page shows instead. Pages outside the Dashboard are left alone. Removed unused site access. | Not submitted |
