# Marvel ops setup and deployment guide

Marvel ops is a static web app backed by Firebase Authentication and Cloud Firestore on the free Spark plan. It runs on GitHub Pages with no build step and no backend server.

## 1. Create the Firebase project

Create the project under your personal Gmail account so Google Workspace policies do not block setup.

1. Open [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. Name the project `marvel-ops`, disable Google Analytics, and click **Create project**.
3. Leave the project on the free **Spark** plan. Do not add a billing account.

## 2. Enable Cloud Firestore and deploy access rules

1. Open **Build**, then **Firestore Database**, and click **Create database**.
2. Choose **Standard edition**, select the **asia-southeast1 (Singapore)** location, and click **Next**.
3. Start in **production mode** and click **Create**.
4. Open the **Rules** tab in Firestore Database.
5. For an existing project, save the deployed rules privately before replacing them. Keep real team addresses out of Git.

### Rolling out tab permissions

1. Enable Google and Email/Password sign-in and email verification. Keep the designated Google reviewer digest in `reviewerAddress()`. This account has full application access and alone manages permissions. Do not add it to either access collection.
2. **Before replacing the existing rules**, provision the five original addresses from the private rules in Firestore using administrator access. Create one `teamAccess/{lowercase-email}` per address, even if the person has not signed in. Do not overwrite existing decisions. Set `status` to `approved`, `updatedAt` to a timestamp and `permissions` to a map with these values.

   | Original list | board | unplanned | pulse (boolean) |
   |---|---|---|---|
   | Three internal | edit | edit | true |
   | Two outsourced | edit | view | true |

3. Confirm counts and assignments, then publish the rules and matching Pages files together. Refresh open tabs. Verify the reviewer sees the five rows under **Access**. If verification fails, restore the saved rules and previous Pages revision together. Reconcile decisions made during the release before rollback because old rules ignore team overrides.
4. Other verified users select **Request access**. Existing viewer/editor requests keep board-only access. Choose a preset or customize individual tabs, then **Approve** or **Save**. PM gives View on all tabs. Board viewer grants only sprint viewing. Only grant log access to users who can read and export the full log. Pulse is computed locally from that log. Hiding Pulse removes the report from navigation without restricting the underlying data.
5. **Revoke** or **Deny** retains a record for reconsideration. A team assignment takes priority over any older request, including after revocation. Team permissions follow the verified email, so revoke them before an address is reassigned. Guest approvals bind both UID and verified email. After an email change, an administrator must clear the stale guest request before the user reapplies.

### Rolling out Activity

Deploy the rules and matching page and adapter together, then reload existing sessions. Old clients cannot save under the new rules. Existing records need no migration. Past actions cannot be attributed retrospectively. Check the reviewer’s **Activity** tab with a test record and confirm other accounts cannot open it.

Each app mutation requires an online transaction, three document writes and reads for the transaction and permission checks. History retains previous values, deleted content and editor identifiers until removed administratively. Account for that retention when handling sensitive data. No automatic expiry is configured.

### Restoring tickets and work logs

Publish the recovery rules with the new page and Firebase adapter. No data migration is required. Earlier Activity deletions are eligible when the deletion is still the latest event for that ID. Records deleted before Activity was enabled have no snapshot to recover.

Sign in as the Google reviewer, open **Activity**, choose **Deleted**, expand the entry and confirm **Restore ticket** or **Restore work log**. Use **Load older activity** if needed. The original status or work date determines where the record appears. For example, check the archive for a closed ticket or change the date range for an older log. Choose **Restored** to review recovery events.

Deleted IDs are reserved. Restore the original ticket before editing it instead of creating a new ticket with its number. Retain both the Activity records and their audit pointers when administering the database.

### Testing the rules locally

Use Node 24 and Java 25. Run `npm ci --ignore-scripts` and `npm test` from the repository root. Download [Firestore emulator 1.23.0](https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.23.0.jar) and run `bash scripts/test_emulator.sh /path/to/cloud-firestore-emulator-v1.23.0.jar` on Linux. The script checks the JAR checksum, launches a dedicated process on localhost port 8181, runs both database suites and stops the emulator. The suites clear only the synthetic demo-marvel-ranges and demo-marvel-access databases. If you already have a dedicated emulator on that port, run `npm run test:firestore` directly.

The Marvel Ops regression workflow runs these checks on pull requests with read-only repository access. It uses synthetic users and records and needs no production credentials. To repeat the original workbook checks locally with the private export files, run `node scripts/test_app.mjs --snapshots`.

## 3. Configure sign-in for the original team

1. Open **Build**, then **Authentication**, and click **Get started**.
2. Enable **Email/Password** and **Google**.
3. For new setups, use the **Users** tab to add original team members or let them sign up using their preassigned addresses.
4. Assign a temporary password for each account, or tell team members to click **Reset password** on the Marvel ops sign-in form to set their own password.
5. Open **Settings**, then **Authorized domains**, and add `<your-github-username>.github.io` after you know your GitHub Pages domain. `localhost` is authorized by default.

## 4. Register the web app and fill in config.js

1. Open **Project settings** (gear icon), scroll to **Your apps**, and click the web icon (`</>`).
2. Name the app `marvel-ops-web`, leave Firebase Hosting unchecked, and click **Register app**.
3. Copy the `firebaseConfig` object (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. Open `config.js` (or copy `config.example.js` to `config.js`) and paste the `firebaseConfig` values.

## 5. Import the existing data into Firestore

Use only for an initial import. It records each addition under the importing account and rejects duplicate IDs. On partial failure, exclude already imported records before retrying.

Run the built-in Node importer with your internal Firebase account (`team1@example.test`). No `npm install` is required.

```powershell
# Preview counts without writing
node scripts/import_firestore.mjs --dry-run

# Import 32 tickets and 238 unplanned entries, then verify counts in Firestore
node scripts/import_firestore.mjs --email team1@example.test --password YOUR_PASSWORD --verify
```

Expected output confirms `tickets=32, unplanned=238`.

## 6. Test locally on localhost

Serve the project directory over HTTP (do not open `index.html` over `file://`):

```powershell
python -m http.server 5173
```

Open `http://localhost:5173` and verify these checks:
1. Sign in with an internal account (`team1@example.test`). Confirm **Sprint board**, **Unplanned work**, and **Pulse** all appear and show live counts in the header.
2. Open a second browser tab at `http://localhost:5173`. Drag a ticket on tab 1 and confirm tab 2 updates immediately without refreshing.
3. Click **Export Excel** on **Sprint board** and **Unplanned work**. Open both `.xlsx` files in Microsoft Excel or Google Sheets and check tabs, numbers, clickable Redmine links, and the `Summary` tab.
4. Click **Sign out**, then sign in with an outsourced developer account. Confirm all three tabs appear, sprint editing works and log creation, confirmation, editing and deletion are unavailable.

## 7. Deploy to GitHub Pages

1. Create a GitHub repository (for example, `marvel-ops`).
2. Commit and push the runtime files:
   - `index.html`, `app.js`, `diagnostics.js`, `reads.js` and `reports.js`
   - `daily.css` and `favicon.svg`
   - `workspace.js` and `workspace.css`
   - `productivity.js` and `productivity.css`
   - `planner.js` and `planner.css`
   - `sprint.js` and `holidays.js`
   - `firebaseDb.js`
   - `exporter.js`
   - `config.js`
   - `config.example.js`
   - `vendor/xlsx.full.min.js`
   - `firestore.rules`
   - `SETUP.md`
   Leave `data/`, `sheets-import/`, and `legacy/` out of a public repository so exported operational snapshots are not publicly readable in git.
3. Choose **Settings → Pages → GitHub Actions**. Include the workflow files, test scripts and npm manifests in the repository. Only files listed by `scripts/package_site.mjs` are packaged for public deployment.
4. Confirm `<your-github-username>.github.io` is listed in Firebase Authentication under **Settings** and **Authorized domains**.
5. Share the GitHub Pages URL with the team. Verify each account sees only its assigned tabs.

## Undo

Publish the new Firestore rules **before** releasing the updated page and Firebase adapter. Existing clients can continue to write. Reload older tabs to enable Undo and leave version tracking. No backfill is required.

Undo is available for 10 seconds after a confirmed edit or deletion. The rules allow 5 extra seconds for transport. The new Activity event must reference the same editor’s latest event for that record via `undoOf` and exactly reverse both snapshots. Activity reads and long-term deletion recovery remain reviewer-only. Creation is excluded.

Leave updates read each affected day in a transaction and merge a random version marker for each date into `leaveVersions/{person}_{YYYY}`. Clearing leave also changes the marker. Only leave editors can read individual version documents or write markers. Undo checks every marker and value before restoring the whole range in one transaction. This adds one version write per year touched, plus one version read per year on undo. Prior values live only in the current browser session.

## Member identity and team management

Deploy the member-aware backup scripts and Firestore rules before enabling the new page and adapter. Use the updated recovery tools for snapshots containing members. Check the first backup after a roster change in the isolated emulator.

The reviewer manages **Access → Team members**. The five original names remain permanent keys. New members receive generated keys. The first edit creates `members/directory`. Its version protects concurrent saves. Each entry appends a period with a start day, display name, team, active flag and daily minutes. New members can start on a past date. Edits take effect on the current local day and the last edit that day wins. Reserve previous names for their original owner. For this small team, monitor directory size against Firestore’s 1 MiB document limit.

Existing ticket, log and audit documents stay in place. New assignments store a memberId alongside the name. Daily capacity includes only active Internal members, excluding holidays and weekends. Raw log rows show the original label. Summary labels use the report end date. Inactive members keep previous assignments and leave. Reassign any open work manually.

The optional Default member on an access decision suggests a handler and reminders for that account. Saved personal preferences take precedence. Directory edits never grant or revoke permissions. Revoke sign-in access separately when someone leaves. Activity continues to identify the signed-in account.

## Shared leave and capacity

Deploy the updated Firestore rules before publishing the matching page, Firebase adapter and exporter. Reload open sessions. No migration is required. An empty `leave` collection means everyone is available on working days. If the listener fails, the page flags base hours, disables leave editing and omits capacity from Excel.

Each `leave/{person}_{YYYY-MM-DD}` document contains only `person`, `date` and `minutes` (240 or 480). The person field is a permanent member key. The values 240 and 480 represent half and full days scaled by the scheduled hours on that date. Read and write permissions follow Unplanned work. Clearing leave deletes the selected records. Leave changes do not appear in the ticket and work log Activity feed.

Run the Firestore rules tests above. The synthetic UI and workbook tests are included in `npm test`.

## GitHub Actions and Firestore Rules

Run `bash scripts/setup_federation.sh` once from this repository in an administrator's Google Cloud Shell. Review the script first. It creates a dedicated pool, provider, service account and custom role. Keep the pool exclusive to this provider. If setup stops on a name conflict, inspect the existing resources before continuing.

Only the named GitHub workflow on main can exchange a GitHub token for short-lived Google credentials. Protect main and review changes to the workflow, publisher and rules. Anyone who can change that workflow on main can exercise the role. The project-level role allows reading and creating rulesets and reading and updating existing Firebase Rules releases, including any Storage releases. It grants no direct document access. Changing rules can indirectly expose data.

Run **Actions → Publish Firestore rules → Run workflow** on main to verify the connection. Pushes changing firestore.rules on main also deploy. The workflow checks the previous source and logs the old ruleset ID for recovery. Investigate drift in Firebase before reconciling it. Never print private rules in Actions logs. Manual retries compare against the parent of the most recent rules change.

GitHub Pages runs independently. For changes requiring new permissions, publish the rules in a separate commit and verify the workflow before merging the frontend. To roll back, revert the dependent frontend first, then revert the rules change. To disable federation, disable the provider with the following command.

```sh
gcloud iam workload-identity-pools providers update-oidc github --workload-identity-pool=marvel-gh --location=global --project=marvel-ops-4d6c2 --disabled
```

## Versioned ticket and work log writes

Each new work document version carries the ID of the associated immutable Activity event in `revision`. The head remains reviewer-only. The UI supplies the revision captured at form open or drag start to the transaction. Explicit null means a legacy record. The adapter compares it on every transaction attempt. Deletes also include the observed baseRevision in Activity. A stale editor retains their draft until confirming **Load latest** or canceling the edit. Undo and reviewer recovery restore all prior values except revision, which advances even when the original updatedAt is restored. Existing Activity rows and work documents require no bulk rewrite.

New writes use an allowlist. Ordinary updates validate changed fields, keeping unchanged legacy fields and labels. Tickets require a numeric ID matching no, title, owner and known stage. New work logs require a real date, internal handler, known type, description, positive whole minutes and status. The current limits are 32 digits for issue numbers, 500 characters for ticket titles, 120 for owner and team, 250 for requester and 10,000 for free text. The numeric ceilings are 525,600 minutes and 100,000 story points in half steps. Validate these limits against actual usage before release. The import script supplies a revision and server timestamp for new records. Its inputs must match the new schema. Historical recovery uses the original data even for pre-validation records.

### Release and rollback

- Validate the current roster and legacy field formats on an isolated copy. Test two editors, a deletion and a recovery. Confirm the backup workflow is healthy.
- Coordinate a short pause on ticket and log writes. Publish and verify the rules first, then publish the matching adapter and page. Older tabs cannot write under the new rules. Reload all tabs before resuming work. Existing readers and leave workflows remain available.
- For rollback pause edits, restore the prior rules and matching frontend, reload tabs and retest. Do not delete Activity, audit heads or revisions. Old clients cannot maintain revisions, so reconcile writes made during rollback before re-enabling version checks.

## Report reads and retention

Each signed-in session with work log access watches the earliest dated entry for comparison coverage, logs from the start of the preceding comparison through the selected end date, and leave for the chart dates. Bounds include both endpoints. All time loads all records. Switching periods replaces the listeners and rejects late results. Older autocomplete and duplicate suggestions use pages of 100 strictly before the live window. A window change clears old pages and ignores late responses. Copy all and Excel request a complete server snapshot outside All time. The workbook retains filtered results and the full log sheet when filters apply.

The board watches tickets whose status is outside the archive stages, including the legacy stage mappings. Firestore excludes missing and null status values from these queries. Check legacy imports for missing statuses before release. New tickets require a known status. The header counts active tickets. Opening Archive starts a separate listener limited to the first 26 records. Show more expands that live window by 25 and can reread earlier rows. Searching or selecting a person while the archive is open watches the full archive for complete substring and roster matches. Closing it or leaving the board detaches that listener.

Excel, Copy for Sheets and Copy management summary load a complete server snapshot on demand. A failed read cancels the operation. Pulse requests missing ticket details for up to eight delayed ticket numbers only when the user has board access.

With the Firestore emulator on 127.0.0.1 port 8181, run `node scripts/test_ranges.mjs`. It clears only the isolated demo-marvel-ranges database. The synthetic fixture has 247 logs and seven leave days. A one-week query returned 14 documents versus 254 unbounded. This measures a single window before comparison, permission, metadata and reconnect reads. The console reports elapsed time per query pair. Emulator timing does not predict production latency or billing.

### Retention decisions

- Operational records, notes, requester names, member periods and leave remain until an authorized change. Limit personal data in free text. Avoid credentials and sensitive customer information.
- Deleting a ticket or log removes its live row. Reviewer-only Activity retains the before-image, editor UID and email, revisions and recovery links without automatic expiry. Preserve referenced activity and audit heads together. Removing an account does not erase prior activity. Review any erasure request against live records, historical snapshots, exports and backups.
- Encrypted private Drive backups keep 190 days plus the nearest eligible older snapshot across scheduling gaps. Cleanup runs only on scheduled uploads after verification. Manual runs do not prune. The schedule is best effort. Monitor failures, Drive space and gaps and repeat an isolated restore after schema changes. See scripts/backup/README.md for the recovery procedure.

## Pulse ticket history index

Release `index.html`, `firebaseDb.js` and `sprint.js` together. Check **Firestore Database → Indexes → Composite** in the target Firebase project. If absent, create a collection-scope index for `activity` with `kind` ascending followed by `at` descending. Wait for Enabled. No data migration or rule changes are required.

The first report reads all ticket events. Subsequent refreshes use the latest server timestamp inclusively, deduplicating by event ID. The checkpoint advances after all pages arrive. If the composite index is building, a failed precondition on page one retries without the kind filter and keeps the time boundary. Checkpoints live only in the current authorized session. Reload after any out-of-band database restore or historical backfill.

As a reviewer, compare deliveries and cycle times for the same dates before and after a refresh. Verify that the Activity tab still includes work logs. The emulator checks query results but does not enforce production composite indexes.

## Shared sprint plans

Deploy the sprint-aware backup and restore scripts and verify the new Firestore rules before enabling the planner. Publish `index.html`, `planner.js`, `planner.css` and `firebaseDb.js` together. No existing ticket or work log migration is required. The original board remains usable if the planner cannot read the new collections.

- `sprints/{id}` stores the sprint name, goal, dates, version and server timestamp. `sprintItems/{sprintId}_{ticketId}` stores a ticket reference, estimated minutes and nullable actual minutes. Each save checks the prior version and advances it atomically with scope changes.
- Board viewers and editors can read both collections. Editors can change plans and remove commitments. Removing a commitment removes its sprint-specific hours. These documents use version checks and backups, separate from ticket Activity and Undo. No additional work log or leave permissions are granted.
- Verify plan creation, a simultaneous edit conflict and viewer access. Check the first backup after creating a sprint and run the isolated restore drill. Keep the updated backup tools if rolling back the UI because the new collections remain present.

## Engineering checks

Run `npm ci --ignore-scripts`, `npm test`, `npm run test:engineering` and `npm run test:browser`. The browser test uses Chrome or Chromium. Set CHROME_PATH for a different executable location. Run the emulator with `bash scripts/test_emulator.sh /path/to/cloud-firestore-emulator-v1.23.0.jar`. The script verifies the artifact checksum.

Push a candidate to an engineering/ branch to exercise all checks before advancing main. On main the regression workflow verifies the current head and uploads the tested static files. The deploy job checks the Pages source and requests migration from legacy publishing. If the repository token cannot change that setting, a warning appears and the job verifies the branch deployment. In legacy mode direct main pushes can publish before tests finish. The gate is enforced only with the Actions source. The visual preview requires integration with app.js and the packaging list before any future release.

The production browser check runs after a successful release workflow and every six hours. It loads deployed static assets, substitutes sample accounts and records, and blocks external service calls. Check Actions for failures and boot/paint samples. It does not test live authentication, Firestore or individual sessions. To inspect an affected tab, use `MarvelDiagnostics.snapshot()` in its console. The last 50 events live in memory and are discarded on reload. They record categories and timings only. There is no third-party telemetry or change to device notification settings.

### Index and retention review

The adapter uses single-field indexes on work and leave dates, ticket status and number, sprint start and item sprint. The activity history range uses the composite index documented above. The timeline uses equality filters on kind and recordId. The emulator cannot confirm the deployed index state. Verify the composite index in Firebase before changing production indexes.

Concurrent complete reads share one pending request within the same subscription. A completed or failed request is dropped immediately. Offline ticket and work-log saves keep a local draft for 24 hours when storage is available. Reconnect and submit explicitly to run normal revision checks. Existing history and encrypted backup retention remain unchanged.
