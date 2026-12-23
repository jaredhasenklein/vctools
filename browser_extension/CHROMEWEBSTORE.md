# Chrome Web Store Listing — VC Tools Integration

> Last Updated: 2026-12-22 (1.5 prepared)
> Not packaged with the extension. Copy fields from here into the Chrome Web Store Developer Dashboard.

## Store Listing

**Extension Name**
VC Tools Integration

**Short Description** (132 max; matches manifest)
Opens VMS reports in VC Tools or Google Sheets, and makes VMS easier to use: search, pins, filters, and clearer pages

**Detailed Description**
Open FIRST VMS reports in VC Tools or Google Sheets with one click, and make VMS faster and easier to use.

VC Tools (volunteer.systems) is a free set of tools for FIRST Volunteer Coordinators: name badges, volunteer rosters, training checks, meal and shirt counts, and a viewer for any report. This extension connects them to the Volunteer Management System (VMS) and cleans up VMS along the way.

Reports
- ✨ Open in VC Tools, on every report: sends the report straight to the matching tool. Reports without a dedicated tool open on the VC Tools home page, which shows every tool that can use them.
- 📊 Open in Google Sheets, on every report: copies the report and opens a new sheet, ready to paste into cell A1.
- Sort by any column, filter rows, and see a row count, with the header always in view.

Getting around VMS
- A slim top bar that shows where you are: the event name and dates, its tabs, and jump links for the page you're on, plus volunteer search, Help, and Account.
- Switch events with the arrow beside the event name: your pinned events first, or search them all. You stay on the same role or report.
- Multi-event view: compare roles across several events in one table, with assigned, target, and applicants for each. Use your pinned events or save groups, and mark favorite roles. Copy express invitation links for many roles and events at once.
- Edit several events together: change role targets, open or hide roles, copy one event's setup to others, and copy custom roles to other events. You review every change before anything is saved, and can undo target and open/hide changes.
- Dashboard: search your events, jump to a program, and pin the events you use most.
- Event page: filter roles to those that need volunteers, have applicants, or are Key roles, hide hidden roles, and see progress toward each target. All Reports becomes a grid of cards with icons.
- Role page: jump to any role that still needs volunteers from the role name, previous and next role links, the role target and "Allow volunteers to apply" in quick menus, and clearer action buttons, with the two Hide buttons marked as risky.
- Volunteer page: tabs in the top bar that take you straight to the section.
- A Back to event button and a loading screen while VMS works.

Easier to read
- A cleaner, full-width VMS style with compact tables that fit your window.
- Daily target colors you choose, colorblind-safe by default, with ✓ and ✗ marks so color is never the only signal.

Every feature can be turned on or off from the extension's toolbar menu.

How to use
1. Pin the extension and click its icon to choose your features.
2. In VMS, open your event and click All Reports.
3. Open any report and click Open in VC Tools or Open in Google Sheets.

Privacy
Reports go straight from your VMS tab to your VC Tools tab and are deleted as soon as the tool reads them. Combined reports are joined in your browser's memory and cleared once you export them or leave that screen. No other page feature reads or stores volunteer details. Your settings, pinned and grouped events (event name and date), and favorite roles are saved with Chrome sync in your own browser profile. The extension sends nothing to any other server, and VC Tools processes reports entirely in your browser. Privacy policy: https://volunteer.systems/privacy

VC Tools is a volunteer project and is not affiliated with or endorsed by FIRST. Questions or ideas: https://github.com/jaredhasenklein/vctools/issues

What's new

v1.5
- New Multi-event view: one table comparing roles across your pinned events or a saved group, with favorites and filters
- Copy express invitation links for many roles and events at once, as a table or a list, or open them in Google Sheets
- Change role targets, open or hide roles, copy one event's setup to others, and copy custom roles across events, with a review before anything is saved
- Combined reports: the same VMS report from several events in one CSV or Google Sheet
- The event name in the top bar links back to the event, and the arrow beside it switches events, with your pinned events first and a search across all of them
- On role pages, the arrow beside the role name opens a menu of roles that still need volunteers, with how many are assigned, or all roles
- Previous and next role links now open custom roles correctly

v1.4
- New toolbar menu: turn each feature on or off by category, with advanced options for each one. Replaces the style button in the top right
- New top bar with the event name, tabs, search, and jump links for each page
- Dashboard search, program links, and pinned events, with tables that fit any window size
- Event page filters, progress bars, tighter rows, and report cards with icons
- Role page previous / next links, target and applications menus, and clearer buttons
- Report sorting, filtering, and row counts
- Customizable, colorblind-safe daily target colors with ✓ / ✗ marks
- Cleaner full-width style, loading screen, Back to event button, and a VMS resources card with FIRST's help links

v1.3
- Open in VC Tools now appears on every report, not just four
- Names with accents and symbols (like é or ™) now come through correctly
- Google Sheets: values containing commas, quotes, or line breaks (like a list of team affiliations) now stay in one cell
- Asks for less access: runs only on VMS, VC Tools, and Google Sheets pages
- Fixed icon sizes

v1.2
- Fixed the improved style option appearing on FIRST websites outside VMS
- Original VMS style is now the default

v1.1
- Added 📊 Open in Google Sheets to all reports
- Added an optional improved VMS style that uses more of the screen (turn off with the style button in the top right)
- Buttons now match the size of VMS's own buttons

v1.0
- Added ✨ buttons to VMS reports to open them in VC Tools

**Category**
Productivity

**Single Purpose**
Sends a FIRST VMS report to VC Tools or Google Sheets with one click from the report page.

**Primary Language**
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon | 128×128 PNG | ✅ Ready | icon128.png |
| Screenshot 1 | 1280×800 | ✅ Ready | 1-multi-event-view.png |
| Screenshot 2 | 1280×800 | ✅ Ready | 2-edit-several-events.png |
| Screenshot 3 | 1280×800 | ✅ Ready | 3-links-and-reports.png |
| Screenshot 4 | 1280×800 | ✅ Ready | 4-switch-events-and-roles.png |
| Screenshot 5 | 1280×800 | ✅ Keep from 1.4 | 3-open-reports.png |
| Small Promo Tile | 440×280 | ⬜ Optional | |

Screenshots are kept outside the repo.

### Screenshot Notes
Use a test event or blur volunteer names and emails. Screenshots must not show real volunteer PII.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| storage | permissions | Holds the report the user chose to send, between the moment they click "Open in VC Tools" on the VMS tab and the moment the VC Tools tab opens and reads it. Deleted immediately after. Also saves the user's settings from the toolbar menu (feature switches, two colors) and the events they pinned or grouped (event ID, name, start date), their group names, and favorite roles (role ID and name) in chrome.storage.sync. No volunteer data is stored. |
| clipboardWrite | permissions | "Open in Google Sheets" copies the report to the clipboard so the user can paste it into the new sheet. The multi-event view copies express invitation links when the user clicks a copy button. Write only; the extension never reads the clipboard. |
| https://my.firstinspires.org/VMS/* | content script match | Adds the "Open in VC Tools" and "Open in Google Sheets" buttons to VMS report pages, marks reports that have a tool on the event page, and applies the optional usability features. On role pages it reads the event page the user already has access to, for role names, IDs, and counts only, to build the role menu and previous / next role links and to check that a role exists before switching events. For the multi-event view it reads the same role names, IDs, and counts from the event pages the user chose, and shows them in one table; when the user asks for express links, it reads those links from VMS's express invitation pages. When the user edits roles there and confirms the review screen, it sends those role changes (targets, whether volunteers can apply, and copies of custom roles) to VMS with the same requests VMS's own pages make. It never changes volunteers or assignments. For the event switcher and event groups it reads the user's own VMS dashboard, for event names, IDs, and dates only, and keeps that list in the tab's session storage. Requests the report export from the page the user is on, or for Combined reports, from each event the user selects, the same request VMS's own Export button makes. Combined rows are held in memory only and dropped when the user exports them or leaves that screen. |
| https://volunteer.systems/* | content script match | Puts the report the user just sent into the VC Tools page's file upload so it loads automatically. |
| https://docs.google.com/spreadsheets/* | content script match | Shows a short "click A1 and paste" tip in the new Google Sheet after "Open in Google Sheets". Reads nothing from the sheet. |

No `host_permissions`, `tabs`, `scripting`, or remote code.

## Privacy & Data Use

### Data Collection
**What user data does the extension handle?** Check **Personally identifiable information** and **Website content** only.

The Chrome Web Store requires disclosing data the extension handles even when it never leaves the device ("Extensions are required to disclose how they handle user data, even when data is processed or stored locally on a user's device", [User Data FAQ](https://developer.chrome.com/docs/webstore/user_data/)). VMS reports contain volunteer names, emails, phone numbers, and addresses, and the extension moves that report between the user's own tabs and onto their clipboard.

| Data Type | Check it? | Transmitted Off-Device? | Why |
|-----------|-----------|------------------------|-----|
| Personally identifiable information | ✅ Yes | No | VMS report contents (volunteer names, emails, phones, addresses) passed from the VMS tab to VC Tools or the clipboard at the user's request |
| Website content | ✅ Yes | No | The VMS report export itself |
| Health information | No | | Not handled. Reports can include self-reported dietary or accommodation notes, but the extension only passes reports through, or joins their rows for a combined report, and never looks at or uses those fields. |
| Financial and payment information | No | | |
| Authentication information | No | | |
| Personal communications | No | | |
| Location | No | | Addresses are in the report, covered under PII |
| Web history | No | | Runs only on its three pages; records nothing about browsing |
| User activity | No | | Responds to clicks on its own buttons; logs nothing |

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy
**Privacy Policy URL**: https://volunteer.systems/privacy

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
| 1.5 | | Multi-event view: roles by events in one table, for pinned events or saved groups, with favorite roles and filters, and express invitation links to copy. Bulk edits after a review: role targets, open or hide roles, copy custom roles, copy one event's setup to others. Combined reports, held in memory only. Custom roles open correctly from role links. Event switcher: the arrow beside the event name opens a menu of pinned events, or all events with search. Keeps the role or report. Role switcher: the arrow beside the role name opens a menu of roles below target, or all roles. | Not yet submitted |
| 1.4 | 2026-12-02 | Toolbar menu with a switch for every feature, saved with Chrome sync (replaces the floating style button). Customizable, colorblind-safe daily target colors with ✓ / ✗ marks. Loading indicator. Dashboard search and pinned events. Event page jump bar, progress bars, and filters. Clearer role page buttons and tabs, previous / next role links. Person page sticky tabs. Report sort, filter, and row count. | Submitted for review |
| 1.3 | 2026-10-21 | Open in VC Tools on every report (others open on the home page). Reports keep accented names and symbols. Google Sheets keeps commas, quotes, and line breaks in one cell. Removed broad firstinspires.org access and an unused background script. Correct icon sizes. | Published |
| 1.2 | | Previous store version | Superseded |

## Review Notes

### Known Issues / Limitations
- The manifest includes `browser_specific_settings` (a Firefox add-on id). Chrome ignores it and shows "Unrecognized manifest key" on chrome://extensions; it does not affect the store.
- VMS can change its page layout; if the Export button's id changes, the buttons won't appear.

### Rejection History
None.
