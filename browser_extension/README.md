# VC Tools browser extension

Adds two buttons next to **Export** on every VMS report page:

- **✨ Open in VC Tools**: sends the report straight to the matching tool (Name Badges, Training and Certifications, Assigned Volunteers, Attendance & Event Planning). Any other report opens on the VC Tools home page, which shows every tool that can use it, including the Report Viewer.
- **📊 Open in Google Sheets**: copies the report and opens a new Google Sheet to paste it into.

It also makes VMS easier to use, with every change switchable from the extension's toolbar menu (click the VC Tools icon):

- **Look and navigation:** a slim sticky top bar in place of the VMS header (event name, details, and tabs on event pages), a VMS resources card, an Enhanced by VC Tools badge, a cleaner style, colorblind-safe daily target colors (custom hex codes, or VMS's original green and yellow) with ✓ / ✗ marks, a loading indicator, and a Back to event button (Alt+E).
- **Event switcher:** the event name in the top bar links back to the event, and the arrow beside it opens a menu of your pinned events, with a button for all events (all are listed if none are pinned). Role and report pages keep the same role or report; volunteer pages go to the event's main page, and so does a role the other event doesn't have.
- **Dashboard:** event search, jump-to-program links, pinned events, no inner scroll boxes, one-line event names.
- **Event page:** Key / Non-key jump links, progress bars, filters (Needs volunteers, Has applicants, Key only, Hide hidden roles), and All Reports as a grid of cards.
- **Role page:** the arrow beside the role name opens a menu of roles that still need volunteers (assigned below target), with a button for all roles; clearer action buttons (the two Hide buttons marked as risky), tidier tabs, previous / next role links.
- **Multi-event view:** one table of roles by events, showing assigned / target, applicants, and how many volunteers are still needed, for your pinned events or a saved group of up to 60. Favorite roles, search, and filters. **Express links** collects the invitation links for the events and roles you choose, to copy as a table or a list, or open in Google Sheets. **Edit** changes targets and whether volunteers can apply across those events, one role at a time or by copying one event's whole setup to others, and **Copy custom roles** adds custom roles to other events. Nothing changes in VMS until you confirm a review of every change; it never touches volunteers or assignments. **Combined reports** puts one VMS report from several events in one file; the rows stay in memory and are cleared once exported. Open it from the top bar or the dashboard.
- **Person page:** sticky tabs and a jump link, a readable legend.
- **Reports:** matching toolbar buttons, sort, filter, row count, and a header that stays visible.

Settings, pinned and grouped events (event ID, name, start date), and favorite roles are saved with Chrome sync. Combined reports hold report rows in memory until they are exported or the screen closes; no other page feature reads or stores volunteer details.

It also marks reports that have a VC Tools tool with ✨.

The report goes from the VMS tab to the VC Tools tab through the extension's own storage on your computer, and is deleted as soon as the tool reads it. Nothing is sent anywhere else.

## Install

### Chrome, Edge, Brave, and other Chromium browsers (recommended)
Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/vc-tools-integration/bgndacoknekjiadmlogmnechjnabggjf). It updates itself.

### Chromium browsers, by hand
Use this to try a version before it reaches the store.
1. On the [repository page](https://github.com/jaredhasenklein/vctools), click **Code → Download ZIP** and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `browser_extension` folder.
4. To update later, download again and click the reload arrow on the extension's card.

### Firefox, by hand
The extension isn't published for Firefox. You can load it yourself, but Firefox removes extensions loaded this way when it quits, so you'll repeat these steps each time you start Firefox.
1. Download and unzip the repository as in step 1 above.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and choose `browser_extension/manifest.json`.
4. Open `about:addons`, click **VC Tools Integration → Permissions**, and allow access to `firstinspires.org`, `volunteer.systems`, and `docs.google.com`. Firefox doesn't grant these by default, and without them the buttons won't appear.

Firefox 128 or newer is required.

## Files
| File | Runs on | Does |
|---|---|---|
| `vms-content.js` | VMS report pages | Adds the two buttons; fetches the export |
| `vctools-content.js` | volunteer.systems | Puts a handed-off report into the page's file input |
| `reports-content.js` | VMS event page | Marks reports that have a tool |
| `settings.js` | VMS pages and the menu | Feature list, defaults, and saved settings |
| `vms-enhance.js` / `vms-enhance.css` | VMS pages | The page features; each is a class on `<html>` so menu changes apply live |
| `vms-common.js` | VMS pages | Helpers shared by `vms-enhance.js` and `multi-event.js`: reads an event's roles and counts, and your event list |
| `express-links.js` | VMS pages | Collects express invitation links for the multi-event view |
| `bulk-edit.js` | VMS pages | Saves role changes for the multi-event view, and reads each one back |
| `combined-report.js` | VMS pages | Exports one report from several events and joins the rows, in memory only |
| `multi-event.js` / `multi-event.css` | VMS pages | The multi-event view |
| `vms-page-bridge.js` | VMS pages (page context) | Clicks VMS's own postback links (Log Out, volunteer tabs, search) for the top bar; Chrome won't run them from the extension |
| `popup.html` / `popup.js` / `popup.css` | Toolbar menu | Feature switches and daily target colors |
| `google-sheets-content.js` | Google Sheets | Shows "click A1 and paste" after a Sheets export |

## Publishing a Chrome Web Store update
1. Bump `version` in `manifest.json` and add a row to Version History in `CHROMEWEBSTORE.md`. If permissions changed, update its Permissions Justification and `privacy.html`.
2. Get the zip: every CI run on GitHub builds it. Open the PR's **Checks → CI → Summary** and download the **chrome-web-store-upload** artifact (unzip it once; inside is the zip to upload). Or run `bash tools/package-extension.sh` from the repo root and use `dist/vc-tools-integration-v<version>.zip`.
3. Upload it in the Chrome Web Store Developer Dashboard. Copy listing text, permission justifications, and privacy answers from `CHROMEWEBSTORE.md`.

`README.md` and `CHROMEWEBSTORE.md` are left out of the zip. Don't commit zips; GitHub keeps the history.
