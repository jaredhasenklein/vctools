# Chrome Web Store Listing: Dashboard Companion

> Last Updated: 2026-12-15 (0.9.3, not yet submitted)
> Not packaged with the extension. Copy fields from here into the Chrome Web Store Developer Dashboard.
> Draft: Jared approves all listing text before it is submitted.

## Store Listing

**Extension Name**
Dashboard Companion

**Short Description** (132 max; matches manifest)
Layout and navigation improvements for the FIRST Dashboard. Unofficial; not affiliated with FIRST.

**Detailed Description**
Puts your FIRST Dashboard events, teams, and menus in one place, with a single scroll bar and a top menu.

Features
- Consolidated homepage: your events (with roles, set up and tear down dates) and teams in one view, without switching persona. Longer lists get search, filters, and sorting.
- Persona menus: each persona's Quick Actions, events, and teams in the top menu, on every page.
- Compact layout and top nav: a top menu in place of the sidebar, with tighter spacing.
- Single scroll bar: only the page scrolls, with no scrolling areas inside it.
- Browser Back returns from an event, team, or profile page to the homepage.

Each feature can be turned on or off from the toolbar menu or the button at the end of the top menu.

How to use
1. Install the extension and open the FIRST Dashboard (reload it if it was already open).
2. Use the menus at the top to reach your events, teams, and profile.
3. Click the extension's icon to choose your features.

Privacy
Your Dashboard information stays in your browser. The only thing saved outside it is your choice of on/off settings, which Chrome syncs to your own Google account if you use Chrome sync. There are no analytics. Privacy policy: https://volunteer.systems/privacy

Dashboard Companion is a volunteer project and is not affiliated with or endorsed by FIRST.

**Category**
Productivity

**Single Purpose**
Improves the layout and navigation of the FIRST Dashboard website.

**Primary Language**
English

## Graphics & Assets

| Asset | Dimensions | Status |
|-------|-----------|--------|
| Store icon (required) | 128×128 PNG | ⬜ Not created (branding session) |
| Manifest icons | 16, 48, 128 PNG | ⬜ Not created (branding session) |
| Screenshot (at least 1 required) | 1280×800 or 640×400 | ⬜ Not created |
| Small promo tile (optional) | 440×280 | ⬜ Not created |

### Screenshot Notes
Show the Consolidated homepage and an open persona menu. Screenshots must not show real names, event roles, or team members.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| storage | permissions | Saves which features the user turned on or off, and that they dismissed the one-time "Where things moved" note. No Dashboard information is saved with it. |
| https://my.firstinspires.org/* | content script match | The extension changes the layout of the FIRST Dashboard, which is on this site. The Dashboard shows its Teams, Profile, and Volunteers pages in frames from other folders of the same site, so the match covers the site. On any page that isn't the Dashboard or a frame inside it (such as VMS), the extension makes no changes and requests nothing. |

No `host_permissions`, `tabs`, `scripting`, or remote code.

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
| 0.9.3 | 2026-12-15 | If a feature can't start, FIRST's own page shows instead. Pages outside the Dashboard are left alone. Removed unused site access. | Not submitted |
