# Marvel Ops field guide

## Using the new tools

Open **Operations** in the header (**Ops** on phones). The available actions follow your existing board, work-log and Pulse permissions.

- Open a saved ticket and choose **Discussion & tasks**. Board editors can post comments, reply and select one @mention from the active roster. Comments are shared with everyone who has board access. Names are display labels. The account suffix helps distinguish contributors. Readers can view discussions and download attachments.
- Follow mentions in Operations. Linked accounts follow their linked member. Other users can select a person in Today. Saved filters and mention read times sync across signed-in devices through a private preference document. Read times are separate per followed member. The most recent saved filter list wins if two devices edit at once. A local copy remains available if sync fails. The inbox grants no additional permissions. **Mark all read** includes older mentions. The badge shows a lower bound when additional unread results may exist.
- Checklists support one-off tasks and recurring tasks every 1, 7, 14 or 28 calendar days. Completing a repeat advances to the first scheduled date after today. No tickets are created in the background. Create a dependency from a ticket to another active ticket. The app rejects self-links and cycles it can see. Concurrent links from two users can still require manual correction.
- Upload PNG, JPEG or PDF files up to 256 KiB each. Files are retrieved on demand. Only download trusted files. The format check does not scan for malware. Archiving or deleting a ticket leaves comments and files associated with the number. The uploader with edit access or the reviewer can remove the file and label together. There is no Undo for this action. Encrypted archives retain historical copies until normal expiry. Do not upload sensitive records. An editing indicator expires after 90 seconds without a heartbeat. Revision checks still control saves.
- A matching normalized title on another active ticket triggers a warning while typing. This is advisory. The ticket number remains the unique identifier.
- **Bulk edit work logs** uses the active work-log filters and date range, including matches beyond the visible page. Select up to 25 entries and choose a status or category. Review the before and after values. **Review failed entries** reloads only failed IDs still matching your filters. Reselect them after reviewing current values. Each write checks its original revision, creates Activity and has its own short Undo window. Closing the dialog stops subsequent writes. Earlier changes remain saved.
- **Redmine import** compares a local issue or issues JSON export with the active board. Alternatively fetch one numeric ID from the existing issue host using your browser session if the server permits credentialed cross-origin reads. Confirm a title individually. No API key is stored and no changes are sent to Redmine.

## Daily workflow

- Open **Operations → My workspace** for active assignments, blockers, pending tasks on your tickets, overdue items and mentions. Use Today to choose a roster member if your account has no linked member.
- The existing three-dot card menu changes owner, stage and blocker. **New ticket** offers development, production incident and bug templates. Applying one populates the title and check-in for editing.
- In Unplanned work, **Duplicate** opens a new draft for today with the prior handler when available, description, requester, category and minutes. Review the time before saving. Ticket references and status do not carry over. **Duplicate previous** keeps its existing behavior of leaving duration blank.
- When a description matches loaded history, the optional suggestion uses the most frequent matching category and that category’s median duration. Unconfirmed long entries are excluded. Accepting fills the form without saving it.

## Reports and scheduling

- **Morning briefing** and **Risk & SLA** flag blocked tickets, open dependencies, due tasks, old updates and aging stages. Five working days is an adjustable local warning threshold, not a contractual deadline. The queue counts describe the current board. Reviewers can use **Pulse → Sprint report** for existing historical transitions, delivery, delay and cycle time.
- **Daily stand-up** drafts yesterday's last recorded updates, current work and blockers from active assignments. Selecting yourself in Today narrows it. **Weekly report** includes four calendar weeks of recorded hours and repeated normalized production case descriptions. Missing data is labelled. Similar issues with different wording may be separate.
- **Sprint review** uses a saved Plan, current board and recorded hours. The forecast scales completed estimated minutes by total versus elapsed working days, capped at committed scope. Zero elapsed days and missing tickets suppress the projection. This is a pace estimate. The report separates actuals and estimates, flags coverage gaps, compares internal allocation against leave-adjusted capacity and suggests reassignment for review. The closure draft does not move or close tickets.
- Enable **Automatic briefings** on the device where you want drafts. The signed-in visible tab checks every minute, generates the day's draft on first use and includes a Friday report and sprint drafts on their end date when permissions allow. The first draft uses data available then. Regenerate on demand for later changes. A closed browser does not run these jobs. No email or team messages are sent.
- Existing check-in reminders prioritize blockers, missing updates and four or more working days without an update. Existing snooze and desktop notification choices still apply.
- **Session** offers optional inactivity sign-out. It signs out the Firebase session and may sign out other tabs. It is a browser timer, not an enforced server expiry. Password users can request a reset from the email sign-in form.

Repeated weekly reports reuse a session-local summary for up to one minute. A cached result is labelled. Changing accounts or access clears it.

## Management reports

**Plan → Save sprint** freezes the ticket numbers, estimated minutes, dates and version of the first saved plan. For an existing plan, the first save after this release freezes the preceding saved version, labelled **First tracked scope**. Earlier history cannot be recovered from that plan. No migration rewrites old plans. Refresh an older open tab before saving so it sends the baseline. The baseline travels inside the sprint document in encrypted backups.

**Operations → Sprint review** compares current commitments with this frozen scope. Added and removed tickets and revised estimates represent the net change. A ticket added and later removed between reviews will not appear. Completion uses today's status, including for removed tickets, and missing records are labelled. Reported effort uses only entries with actuals for the matched comparison. An explicit zero is counted.

- Delivery confidence is a rule-based signal. A complete scope shows Complete now. Missing scope or no elapsed working days yields Unknown. Remaining work on the last working day, open blockers and overallocated internal staff flag risk. Otherwise the completed share of estimated minutes is compared with the elapsed share of working days, including today. The label describes pace. It does not estimate a statistical probability.
- The workload table uses current ticket owners, sprint estimates and recorded interruptions divided by internal hours after leave. Amber starts at 85% and red means above 100%. Zero available hours with assigned work displays No capacity. Use these indicators for planning.
- Both Sprint review and Risk & SLA show a follow-up list. The ticket owner handles a direct blocker and the dependency owner handles a waiting ticket. Select the affected ticket number to review it. Escalation stays inside the app.

**Operations → Monthly report** is available to the reviewer with board, log and Pulse access because delivery history uses reviewer-only Activity records. Select a month and choose **Build report**. The six-month window ends on the selected month's last day or today for the current month. The initial history fetch can be large. Later runs in the same session reuse the Activity checkpoint.

- Team trends use the first observed completion per retained ticket, excluding undone moves. Average cycle time uses only recorded development starts and counts working days before delivery. Empty history may understate delivery. The Measured column shows cycle coverage.
- Monthly load shows unplanned work only. The team request total includes all handlers. Unconfirmed entries over eight hours are excluded. Sprint effort lists saved plans ending in this window and counts each plan separately, including carry-over. Matched hours equal current estimates on tickets with reported actuals. Variance equals actual minus matched hours.
- **Download Excel** exports four worksheets. **Print / Save PDF** opens the browser's print dialog. Select Save as PDF for a file. Both formats contain internal data.

## Operating the service

The inbox and discussion start with the latest 25 records. Expanding increases the live window by 25 and resubscribes. The ticket limit covers comments, tasks, files and links together. Load older activity for missing context. Reports query dependencies and open tasks separately from discussion history.

For bounded server reads, create the two collection indexes in [firestore.indexes.json](firestore.indexes.json) in the default Firestore database. Each uses boardNotes with either ticket or mention ascending, then at descending. The rules publishing identity cannot create indexes. Add these individually, preserving other indexes. Until ready, the fallback reads all matching records and limits the display locally.

Reviewers can open **Operations → Usage & retention** and load the JSON output from `node scripts/usage.mjs usage.json`. The dashboard reads the file locally and shows the report interval, counts and estimated document costs. It does not request credentials. Choose a local attachment review age of 30, 90, 180 or 365 days. Reviews fetch file labels and timestamps without the contents. Removal is manual. The scheduled backup run summary lists reconciliation findings without ticket contents. A warning does not trigger a repair.


The automated Chrome checks exercise synthetic desktop and phone workflows and scan the Operations menu with axe. They do not sign in to production, read actual tickets or contact Redmine. Production check summaries compare boot samples with recent cached samples for each width. Runner timings are synthetic. Excel's library loads when requested, with the existing CSV fallback.

The encrypted snapshot includes boardNotes, boardFiles, boardEditors and boardPreferences. Reconciliation reports aggregate findings only. Review the [recovery runbook](scripts/backup/README.md) for manual verification, limits and incident steps. Regression restores use synthetic records and a disposable emulator.

For a read-only seven-day document-operation report run `node scripts/usage.mjs` with a short-lived Google Cloud Monitoring read token in MONITORING_TOKEN. The optional environment variables READ_USD_PER_100K, WRITE_USD_PER_100K and DELETE_USD_PER_100K set applicable regional rates. Missing prices or samples return a null estimate. This excludes free quotas, backups, storage, networking and index costs. Check Cloud Billing for the invoice. Keep tokens out of the repository, browser and chat.

## Design decisions

| Choice | Alternative considered | Reason |
|---|---|---|
| One Operations menu plus a ticket-level discussion dialog | Extra permanent tabs | Preserve the production layout and separate visual preview. |
| Board-wide comments with a roster mention picker | Free-form name matching or private messages | Use the current permissions and avoid ambiguous notifications. |
| Small attachments in separate Firestore documents | Public upload URLs or a new storage service | Keep downloads permission-checked and covered by the existing backup. |
| Editing hints with revision checks | Exclusive locks | Avoid abandoned locks when a tab closes. |
| Adjustable stage warnings and transparent pace estimates | Hard-coded business SLAs or opaque scoring | Let managers verify the inputs and review exceptions. |
| Local, opt-in drafts and one-way title review | Background email, automatic closure or bidirectional sync | Avoid sending team information or overwriting work without review. |
| Isolated recovery tests and read-only audits | Automatic production repair | Preserve the live dataset and keep private recovery keys offline. |
| My workspace inside Operations | A new landing page | Keep the board and existing navigation in place. |
| Optional category and median duration | Automatically fill and submit | Preserve review when work varies. |
| Live windows of 25 | Fixed pages or loading everything | Let new items appear immediately while limiting the initial display. |
| Review individual attachments | Automatic age-based deletion | Preserve records unless an authorized user confirms removal. |
| Import aggregate usage JSON | Collect cloud credentials in the browser | Keep monitoring tokens out of the web app. |
| Freeze the first saved scope inside each sprint | Separate snapshot collection or a manual lock | Commit scope and baseline together and include both in existing backups. |
| Show net scope differences and a pace label | Full edit history or a probability score | Keep each result traceable to observed data. |
| Use counts and percentages with heatmap shading | Color alone or developer rankings | Show coverage, workload and capacity without ranking people. |
| Show an owner follow-up queue | Automatically message assignees | Let a reviewer verify the blocker before escalating. |
| Local Excel and browser PDF | Upload reports to a document service | Keep internal records in the current session. |
