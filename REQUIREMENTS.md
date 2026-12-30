# Firebase migration and Excel export requirements

This document defines the requirements and architecture for migrating Marvel ops to Firebase on the free Spark plan and adding Excel export to the Sprint board and Unplanned work views.

## Goal and scope

The team wants a zero-cost static web app hosted on GitHub Pages that tracks outsourced sprint tickets, logs internal unplanned work, and displays Pulse analytics. The current layout, visual design, interactions, and business rules in `index.html` stay intact.

The migration includes five deliverables:
1. Replace `sheetsDb.js` with a Firebase Firestore and Firebase Authentication adapter in `src/infrastructure/firebase/firebaseDb.mts`.
2. Enforce role-based access in `firestore.rules` for each tab as described below.
3. Add client-side Excel (`.xlsx`) export to both **Unplanned work** and **Sprint board**, keeping the existing **Copy for Sheets** buttons.
4. Provide a one-time migration script to import `data/tickets.json` (32 documents) and `data/unplanned.json` (238 documents) into Firestore.
5. Update `SETUP.md` and `config.example.js` for Firebase and GitHub Pages deployment.

The following items are out of scope:
- Visual redesign of `index.html`, new Pulse charts, or changes to ticket stages, health rules, story-point conversions, or `mops.*` localStorage keys.
- Backend servers, Cloud Functions, or paid Firebase Blaze features.
- Changing the list of names used to attribute work. Access grants are managed separately.

## UI preservation rules

The implementation must preserve the existing visual system in `index.html`:
- Keep the navy header (`--head`), light and dark theme variables (`:root`), typography (`IBM Plex Sans`), ruled sections, kanban layout, composer form, and all Pulse charts unchanged.
- Render the sign-in form inside `#band` using the existing `.in`, `.btn.pri`, `.btn.ghost`, and `.muted` classes.
- Place each new **Export Excel** button next to the existing **Copy for Sheets** button (`#copyLog` in `#v-unplanned .bar` and `#copyT` in `#picBar`) using the `.btn` class and the same CSS SVG mask pattern (`--i-dl`).
- Do not add modals, sidebars, or extra navigation items for export.

## Pulse and Unplanned work redesign (December 2026)

This section replaces the preservation rules above for these two views. The Sprint board's layout, header, fonts, data model and access rules stay as they were.

- **One period control** sits above both views, because it scopes every number below it.
- **Pulse is the report.** It compares each period with the same stretch one period earlier, and says so when the log is too short to compare. Every figure opens the entries behind it in the log.
- **Pace** forecasts this week and this month from hours per working day so far, and compares hours per working day with the whole week or month before, so a short holiday week is judged fairly. Within 10% counts as about the same.
- **Hours by day or week** always shows the dashed full-team line (24h a day, 120h a week) and a solid line for the average pace per working day.
- **Holidays ahead** shows the next public holiday, the date work resumes and the one after, in Pulse and Unplanned work. It is hidden for periods that ended before today. **Already passed** replaces it for finished periods such as last week: it names the holidays inside the period and any hours still logged on them. This week and this month are drawn to their last day with holidays shaded.
- A holiday week has less team time, so its dashed line sits lower.
- **Sprint board** check-ins count working days without public holidays, and the board names a holiday in the week before it.
- **Colours** are the original theme. Both heatmaps use the mint-to-navy ramp.
- **Unplanned work is the log.** It holds the form, search, filters and entry table. Charts live only in Pulse.
- **Totals must agree.** Entries over 8 hours stay out of every total until someone confirms them, and long lists end with an "others" row.
- **What to fix first** groups entries whose descriptions match once numbers are ignored. Jobs marked No for an app fix are left out.
- **Export Excel** follows the filters on screen. **Copy all for Sheets** always copies the whole log.
- Team time is working days × 3 people × 8 hours. Working days leave out the public and joint holidays in `holidays.js`. A monthly GitHub Actions job (`.github/workflows/update-holidays.yml`) refreshes that file from Google's public calendar with `scripts/update_holidays.mjs`, which keeps past dates as they were and stops if the reading looks wrong. Personal leave is not taken out.

## Data model and state ownership

Each piece of state has one owner:
- **Firestore `tickets` collection (`/tickets/{ticketId}`).** Owns sprint board tickets. Sprint board permissions govern reads and writes.
- **Firestore `unplanned` collection (`/unplanned/{entryId}`).** Owns work entries. Unplanned work permissions govern reads and writes.
- **Firestore access records.** Preassigned team members use `teamAccess/{lowercase-email}`. Others use `accessRequests/{uid}` with a matching verified email.
- **Firebase Authentication (`browserLocalPersistence`).** Owns the signed-in user session across page reloads and browser restarts.
- **Browser `localStorage` (`mops.*` keys via `LS`).** Owns personal UI preferences (`mops.by`, `mops.range`, `mops.devOnly`).

### Ticket document fields (`/tickets/{ticketId}`)

The document ID equals `no` (for example, `32445`).

| Field | Type | Notes |
| --- | --- | --- |
| `no` | string | Redmine ticket number digits |
| `title` | string | Ticket title |
| `pic` | string | Full person name matching `PEOPLE` |
| `team` | string | `Internal` or `Outsource` |
| `status` | string | Stage name, normalized with `LEGACY` on read |
| `blocked` | boolean | Defaults to `false` |
| `closed` | boolean | `true` when `status` is in `ARCH` |
| `kendala` | string | Blocker note when `blocked` is `true` |
| `update` | string | Latest check-in note |
| `createdOn` | string | `YYYY-MM-DD` |
| `updatedOn` | string | `YYYY-MM-DD` |
| `statusSince` | string | `YYYY-MM-DD`, updated on create and stage move |
| `updatedAt` | timestamp or legacy string | Server timestamp on app saves, normalized to ISO 8601 for display |

### Unplanned work document fields (`/unplanned/{entryId}`)

The document ID uses the existing import ID (`rb44566`) or a generated base-36 ID on new entries.

| Field | Type | Notes |
| --- | --- | --- |
| `date` | string | `YYYY-MM-DD` |
| `by` | string | `Pengky`, `William`, or `Rani` |
| `type` | string | One of the four `TYPES` values |
| `desc` | string | Work description |
| `minutes` | number or null | Hands-on effort in minutes |
| `ticket` | string | Redmine ticket number digits or empty string |
| `reqBy` | string | Requester name |
| `reqTime` | string | `HH:MM` in 24-hour WIB |
| `urgent` | boolean | Defaults to `false` |
| `status` | string | `Done` or `In progress` |
| `delayed` | string | Delayed sprint ticket number or empty string |
| `sp` | number or null | Story points |
| `appFix` | string | `""`, `Yes`, `No`, or `Maybe` |
| `notes` | string | Root cause or notes |
| `longOk` | boolean | `true` once a duration over 480 minutes is confirmed |
| `ts` | number | Creation epoch time in milliseconds |
| `updatedAt` | timestamp or legacy string | Server timestamp on app saves, normalized to ISO 8601 for display |

## Architecture and module boundaries

Two implementation shapes were evaluated:
1. **Direct Firebase calls inside `index.html`.** Replaces every `db.collection` and `db.doc` call in `index.html` with Firestore SDK functions. This couples UI handlers to SDK imports and makes isolated testing harder.
2. **Adapter and exporter modules (selected).** Keeps `index.html` wired to the existing `db` contract (`collection().onSnapshot()` and `doc().set`, `update`, and `delete`), puts Firestore and Auth in `src/infrastructure/firebase/firebaseDb.mts`, and puts Excel generation in `src/features/exports/workbooks.mts`.

The selected layout uses nine files:

| File | Responsibility |
| --- | --- |
| `index.html` | UI, styling, routing, board logic, unplanned log, and Pulse charts |
| `src/infrastructure/firebase/firebaseDb.mts` | Firebase Auth wrapper and Firestore adapter exposing `collection().onSnapshot()` and `doc().set`, `update`, and `delete` |
| `src/features/exports/workbooks.mts` | Pure functions that build `.xlsx` workbooks for Sprint board and Unplanned work, plus a browser download helper |
| `config.example.js` | Template holding `firebaseConfig`, optional `mode`, and `boardUrl` |
| `config.js` | Deployed Firebase web config containing non-secret client identifiers |
| `firestore.rules` | Enforces team permissions, sprint board roles and access request review |
| `scripts/import_firestore.mjs` | One-time importer for `data/tickets.json` and `data/unplanned.json` |
| `scripts/test_app.mjs` | Automated tests for `src/infrastructure/firebase/firebaseDb.mts` and `src/features/exports/workbooks.mts` |
| `SETUP.md` | Step-by-step Firebase setup, rule deployment, data import, and GitHub Pages guide |

The migration deletes `sheetsDb.js` and `scripts/import_sheets.py` so only one database path exists in the repository.

## Authentication and access control

1. **Sign-in.** Support Google and email/password. Password users can create an account, reset a password and verify email ownership before accessing Firestore.
2. **Team defaults.** Internal members edit both collections. Outsourced developers edit sprint tickets and view unplanned entries. Both see Pulse. The designated verified Google reviewer can edit both collections and exclusively manages Access.
3. **Access requests.** Other verified users may request access. Pending or denied grants permit no work data. Legacy viewer/editor approvals remain board-only. The reviewer can approve, change or revoke grants while users are signed in.
4. **Per-tab access.** Sprint board and Unplanned work each allow None, View (including copy and export) or Edit (including delete). PM can view all tabs. Pulse is a report with no writes, requires log access and may be hidden independently. Its source data remains accessible to log readers.
5. **Header status (`#conn`).** Display live counts (for example, `32 tickets, live` or `238 entries, live`) updated by Firestore `onSnapshot` listeners.

## Activity history

- The designated Google reviewer alone can read Activity. The feed shows the verified editor email and server time in Jakarta, regardless of assignee or who handled the work.
- For each ticket or log change, save the work record, its private `audit/head` pointer and a new `activity/{eventId}` in one atomic commit. The event stores the collection, record ID, UID, email, time and both snapshots. Null before means added or restored and null after means deleted. A restoration records the source deletion ID in `restoredFrom`.
- Rules compare snapshots with the database before and after the commit and forbid client changes to existing events. This includes drag-and-drop stage changes and log hour confirmations. Console and Admin SDK writes bypass client rules.
- Show changed fields only, excluding internal timestamps. Load 30 events at a time, newest first. Search and filters apply to loaded events. Refresh or reopen the tab for new changes.

## Soft deletion and recovery

- Deletion removes a ticket or log from active views, exports and calculations. The immutable Activity snapshot retains the work data. The surviving `audit/head` points to that deletion and reserves the original ID.
- The reviewer can expand the latest deletion in Activity, review the fields and confirm restoration. The database must reject stale, altered or duplicate restores and reuse of a reserved ID.
- Restore writes the exact original document, advances its history pointer and adds a Restored event in one transaction. Preserve the original work dates, including timestamps. Use the new event for the reviewer identity and recovery time.

## Excel export requirements

Both views keep their existing **Copy for Sheets** button (`#copyLog` and `#copyT`) and add a sibling **Export Excel** button (`#exportLog` and `#exportT`) that downloads a native `.xlsx` file generated in the browser.

### Export library and fallback

Load the SheetJS (`xlsx` community build) browser bundle from a pinned CDN URL (or vendor the single minified file) with zero build step. If SheetJS is unavailable (for example, on an offline network), fall back to downloading a UTF-8 CSV file with a BOM (`\uFEFF`) and show a toast noting the CSV fallback.

### Unplanned work export (`#exportLog`)

Clicking **Export Excel** in `#v-unplanned .bar` (next to **Copy for Sheets**) downloads `marvel-unplanned-<from>_to_<to>.xlsx` (for example, `marvel-unplanned-2026-12-14_to_2026-12-21.xlsx`).

The workbook contains up to three tabs:
1. **`Unplanned log`.** Exports entries matching the currently active date range, search query (`#l_q`), and person filter (`#l_fby`), sorted by `date` ascending and then `ts` ascending.
   - Columns (18 total, extending `TSVH`): `Date`, `Ticket no.`, `Ticket link`, `Type`, `Description`, `Handled by`, `Minutes spent`, `Hours spent`, `Story points`, `Urgent`, `Request time`, `Requested by`, `Status`, `Delayed ticket no.`, `Delayed ticket link`, `Root cause / notes`, `App fix could remove it?`, and `Counted in totals`.
   - Cell types: `Minutes spent`, `Hours spent`, and `Story points` are numeric cells. `Urgent` is a boolean cell (`TRUE` or `FALSE`). `Ticket link` and `Delayed ticket link` are clickable Excel hyperlinks to `https://simashelpdesk.simasjiwa.co.id/issues/<no>` displaying `#<no>`.
   - `Counted in totals` is `Yes` when `!longQ(l)` and `Excluded (>8h)` when `longQ(l)`.
2. **`Summary`.** Shows aggregated hours and request counts for the same filtered range (counted entries only), grouped by work type, by internal person, and by top requesters.
3. **`All entries` (included only when filters narrow tab 1).** Contains the complete unfiltered `logs` array using the same 18 columns so the workbook preserves full history.

### Sprint board export (`#exportT`)

Clicking **Export Excel** in `#picBar` (next to **Copy for Sheets**) downloads `marvel-sprint-board-<YYYY-MM-DD>.xlsx` (for example, `marvel-sprint-board-2026-12-21.xlsx`).

The workbook contains two tabs:
1. **`Active board`.** Contains non-archived tickets matching the current PIC filter and **Dev stages only** toggle, ordered by `STAGES` order and then health (`blocked`, `due`, `fresh`, `wait`).
   - Columns (12 total): `Ticket #`, `Title`, `PIC`, `Team`, `Stage`, `Health`, `Blocked`, `Kendala`, `Latest Update`, `Last Check-in`, `Stage Since`, and `Redmine Link`.
   - Cell types: `Blocked` is a boolean cell. `Redmine Link` is a clickable Excel hyperlink displaying `#<no>`.
2. **`Archive`.** Contains tickets whose `status` is `Review`, `Complete`, or `Closed` (matching the current PIC filter), using the same 12 columns.

### Formatting and safety rules for both exports

- Store every text cell with explicit string type (`t: 's'`) so descriptions starting with `=`, `+`, `-`, or `@` never execute as Excel formulas.
- Compute column widths from header and cell lengths, capped at 60 characters.
- Freeze row 1 on every sheet tab.
- Show a toast after download naming the file and row count (for example, `Exported 24 rows to marvel-unplanned-2026-12-14_to_2026-12-21.xlsx`).
- If the active filter matches zero rows, show a toast (`Nothing to export for this filter`) and skip downloading an empty file.

## Acceptance criteria and verification plan

1. **Automated unit tests (`node scripts/test_app.mjs`).**
   - Verify `src/infrastructure/firebase/firebaseDb.mts` runs `set`, `update`, and `delete`, stamps `updatedAt`, normalizes `LEGACY` ticket stages, and reports `permission-denied` without unhandled rejections.
   - Verify `src/features/exports/workbooks.mts` generates valid `.xlsx` buffers from all 32 tickets in `data/tickets.json` and all 238 entries in `data/unplanned.json`.
   - Assert exact tab names, row counts, numeric cell types (`minutes`, `hours`, `sp`), boolean cell types (`urgent`, `blocked`), Redmine hyperlink targets, summary totals matching `capBar()`, and explicit string typing for text starting with `=`.
2. **Static checks.**
   - Confirm zero references to `claude` or `sheetsDb` remain in `index.html`.
   - Confirm every JavaScript file passes `node --check`.
3. **Manual verification on `http://localhost:5173` against a Firebase project.**
   - Sign in as an internal user, verify all three tabs load, drag a ticket, edit an entry, and confirm live updates appear in a second browser window without refreshing.
   - Sign in as an outsourced user, verify Firestore accepts log reads but rejects writes, and confirm only sprint tickets are editable.
   - Click **Export Excel** on both **Unplanned work** and **Sprint board**, open both `.xlsx` files in Microsoft Excel and Google Sheets, and confirm columns, numbers, hyperlinks, and summary totals match the screen.

## Open decisions before implementation

1. **Export tab structure.** Confirm the multi-tab workbooks above (Tab 1 for the active filtered view, Tab 2 for Summary or Archive, and `All entries` when filtered) versus a single flat sheet per export.
2. **Cleanup of Sheets artifacts.** Confirm removing `sheetsDb.js` and `scripts/import_sheets.py` during this migration (keeping `data/` and `sheets-import/` as raw backups), and confirm whether to leave the two `[TEST]` spreadsheets in your Work Drive as-is.
