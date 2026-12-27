# Marvel Ops field guide

## Using the new tools

Open **Operations** in the header (**Ops** on phones). The available actions follow your existing board, work-log and Pulse permissions.

- Open a saved ticket and choose **Discussion & tasks**. Board editors can post comments, reply and select one @mention from the active roster. Comments are shared with everyone who has board access. Names are display labels. The account suffix helps distinguish contributors. Readers can view discussions and download attachments.
- Follow mentions in Operations. Linked accounts follow their linked member. Other users can select a person in Today. The inbox and unread count are personal conveniences. They confer no extra access. Marking messages read and saving board filters are device-specific.
- Checklists support one-off tasks and recurring tasks every 1, 7, 14 or 28 calendar days. Completing a repeat advances to the first scheduled date after today. No tickets are created in the background. Create a dependency from a ticket to another active ticket. The app rejects self-links and cycles it can see. Concurrent links from two users can still require manual correction.
- Upload PNG, JPEG or PDF files up to 128 KiB each. Files are retrieved on demand. Only download trusted files. The format check does not scan for malware. Comments and files persist with the ticket number, even after a ticket is archived or deleted. Do not upload sensitive records. An editing indicator expires after 90 seconds without a heartbeat. Revision checks still control saves.
- A matching normalized title on another active ticket triggers a warning while typing. This is advisory. The ticket number remains the unique identifier.
- **Bulk edit work logs** uses the entire selected date range, including filtered-out rows. Select up to 25 entries and choose a status or category. Review the confirmation. Each write checks its original revision, creates Activity and has its own short Undo window. Closing the dialog stops subsequent writes. Earlier changes remain saved.
- **Redmine import** compares a local issue or issues JSON export with the active board. Alternatively fetch one numeric ID from the existing issue host using your browser session if the server permits credentialed cross-origin reads. Confirm a title individually. No API key is stored and no changes are sent to Redmine.

## Reports and scheduling

- **Morning briefing** and **Risk & SLA** flag blocked tickets, open dependencies, due tasks, old updates and aging stages. Five working days is an adjustable local warning threshold, not a contractual deadline. The queue counts describe the current board. Reviewers can use **Pulse → Sprint report** for existing historical transitions, delivery, delay and cycle time.
- **Daily stand-up** drafts yesterday's last recorded updates, current work and blockers from active assignments. Selecting yourself in Today narrows it. **Weekly report** includes four calendar weeks of recorded hours and repeated normalized production case descriptions. Missing data is labelled. Similar issues with different wording may be separate.
- **Sprint review** uses a saved Plan, current board and recorded hours. The forecast scales completed estimated minutes by total versus elapsed working days, capped at committed scope. Zero elapsed days and missing tickets suppress the projection. This is a pace estimate. The report separates actuals and estimates, flags coverage gaps, compares internal allocation against leave-adjusted capacity and suggests reassignment for review. The closure draft does not move or close tickets.
- Enable **Automatic briefings** on the device where you want drafts. The signed-in visible tab checks every minute, generates the day's draft on first use and includes a Friday report and sprint drafts on their end date when permissions allow. The first draft uses data available then. Regenerate on demand for later changes. A closed browser does not run these jobs. No email or team messages are sent.
- Existing check-in reminders prioritize blockers, missing updates and four or more working days without an update. Existing snooze and desktop notification choices still apply.
- **Session** offers optional inactivity sign-out. It signs out the Firebase session and may sign out other tabs. It is a browser timer, not an enforced server expiry. Password users can request a reset from the email sign-in form.

## Operating the service

The automated Chrome checks exercise synthetic desktop and phone workflows and scan the Operations menu with axe. They do not sign in to production, read actual tickets or contact Redmine. Production check summaries compare boot samples with recent cached samples for each width. Runner timings are synthetic. Excel's library loads when requested, with the existing CSV fallback.

The encrypted snapshot includes boardNotes, boardFiles and boardEditors. Reconciliation reports aggregate findings only. Review the [recovery runbook](scripts/backup/README.md) for manual verification, limits and incident steps. Regression restores use synthetic records and a disposable emulator.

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
