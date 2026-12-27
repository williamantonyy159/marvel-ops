# Marvel Ops enhancements

| Priority | Feature | Status |
| --- | --- | --- |
| High | Granular permissions | Implemented. The reviewer can manage access to each tab. |
| High | Activity history | Implemented. The reviewer can inspect who changed tickets and logs. |
| High | Soft deletion and recovery | Implemented. The reviewer can restore the latest deletion from Activity. |
| Medium | Automatic log attribution | Implemented for verified users with a matching name or a saved preference. |
| Medium | Individual capacity planning | Implemented. Shared full-day and half-day leave adjusts individual and team hours. |
| Medium | Sprint performance analytics | Implemented in Pulse for the reviewer. Load the report to see delivery trends, cycle time, stage delays and developer totals. |
| Later | Automated reminders | Implemented. Board editors receive in-app check-in reminders and can opt into desktop alerts while the app is open. |
| Later | Weekly management summary | Implemented on demand. In Pulse choose This week or Last week and select Copy management summary. |

## Daily views

An explicit link opens the requested workspace if you have access. Opening the app without a view restores your last selected workspace on this device for your account. If access changes, the app falls back to a permitted view.

**Sprint board** opens as a priority list on screens up to 700 px wide. Blocked tickets come first, followed by due check-ins. Use **Show board** or **Show list** to switch. Editors can choose **Move**, select the stage and save the check-in. The stage age counts calendar days and the due label uses working days.

**Mine** uses the person selected in **Insights → My workspace**. Combine it with **Blocked** or open **Filters** to search owners and select a stage. **Clear filters** restores the full board. **Find on this board** highlights visible matches. Search in the header includes other permitted work. **More** contains the attention shortcut, spreadsheet actions and bulk editing for editors.

**Unplanned work** uses a reporting period selector and date navigation. Open **Breakdown** for category filters or **Team capacity** for leave. **Log work** opens a new entry on a phone. A historical reporting period does not change the new entry date.

## Sprint planner

On **Sprint board**, select **Plan**. Switching back to **Board** keeps unsaved plan edits. Board viewers can inspect shared plans. Board editors can create and change them. A new sprint defaults to two weeks. Choose inclusive dates of up to 366 days, give the sprint a name and optional goal, then add active tickets. Each ticket needs a positive estimate. A ticket can appear in another sprint for carryover. Enter only the effort for that sprint.

**Save sprint** records the dates, scope and hours together. **Refresh** reloads the plan and ticket statuses. Switching plans or refreshing prompts before discarding edits. If another editor saved first, copy your changes before refreshing. Ordinary ticket and work log draft recovery does not cover this form.

### Comparing effort

Enter cumulative **Actual** hours manually for each committed ticket. The work timer and unplanned entries are separate. Zero means zero hours reported. Blank means no report yet. The total difference subtracts estimates only for tickets with actuals. A positive value means those tickets took longer than estimated. Decimal hours are rounded to whole minutes.

### Burndown

The solid line tracks the sum of estimates for unfinished tickets through today or sprint end, whichever comes first. The dashed line distributes estimates across working days. Expand **Daily values** for the table. Completing a ticket removes its whole estimate. Entering hours alone does not burn scope.

The chart reconstructs the current scope using the dates tickets entered their current Complete or Closed stage. Moving from Complete to Closed can shift the date. Reopened tickets return to outstanding work. Tickets with missing completion dates or missing records remain outstanding. Changing scope or estimates redraws earlier points. This chart cannot reproduce earlier daily snapshots.

### Capacity forecast

The forecast needs board and work log access. It uses internal team hours for the full sprint, adjusted for roster periods, configured holidays and leave. Only tickets assigned to internal team members contribute to the commitment comparison. The forecast shows excluded estimates separately. It does not account for overlapping sprint plans.

The default reserve equals counted unplanned minutes per working day over the 28 calendar days before sprint start or today, whichever is earlier, multiplied by sprint working days. Sparse logs can understate interruptions. Without usable history, enter a reserve manually. The preview affects only this view. A reserve of zero models no interruptions. Clear the input to return to the historical average.

## Draft recovery

Editors can use **Resume new entry** or **Resume new ticket** after reloading. To recover an edit, reopen the same record and select **Restore** before typing. Each account has one new draft of each kind and a separate draft for each edited record. Typing in that form replaces the previous local draft. If the saved revision has changed, **View draft** shows the old values for copying. Saving a record, selecting **Discard draft**, or explicitly canceling a work log edit clears its draft.

Drafts expire 24 hours after the last change. The app removes expired data when it reads the draft or starts a session. Browser storage is local to this browser profile and survives sign-out. It can contain work descriptions and notes in plain text. Avoid shared profiles and discard sensitive drafts before leaving. Blocked browser storage prevents recovery. Drafts do not appear in Firestore or backups.

## Work timer

In **Unplanned work**, open **Log work** if needed and select **Start**. Pause and resume as needed. The running timer continues through reloads and while the page is closed. Pause, then choose **Use time** to fill a new entry’s duration, rounded up to the next whole minute. Confirm before replacing existing minutes. Check the request date and time, then save the entry as usual. The timer resets when the duration is stored in the local draft. **Reset** discards the timer without logging time.

## Compact board and bulk edits

In the lane layout, toggle **Compact** to narrow columns and reduce spacing. The preference is saved for each signed-in account on this device. The full ticket opens normally.

Editors can filter the active board by person or stage, then choose **More → Bulk edit**. Select tickets individually or use **Select all visible tickets** to cover the filtered board, including columns off screen. Choose an owner, a stage, an update to append, or a combination. Check the ticket numbers before confirming. Archive stages are valid destinations. Reassignment alone keeps the last check-in date. Moving stage or appending an update counts as a check-in.

Each changed ticket has its own transaction, Activity record and short Undo window. Unchanged tickets are skipped. A concurrent change to one ticket leaves that ticket untouched. Review any failures shown on the board before retrying, especially when appending notes.

## Board insights

Open **Sprint board → Insights** and choose a panel. Select the same panel again to collapse it. All three panels use the full active board independent of the active board filters.

- **My workspace** suggests the linked roster entry or an unambiguous account name. Choose another active person to save that preference for this account on this device. Blocked tickets and due check-ins appear first. With log access, today’s entries appear even when the report covers a past period. Unconfirmed entries over eight hours stay visible and are excluded from the total.
- **Bottlenecks** shows tickets in the same stage for at least three working days. The stage entry day, weekends and configured holidays are excluded. Check-ins leave stage age unchanged. Missing or invalid start dates are counted separately.
- **Workload** compares open ticket counts across owners, including teammates with no assignments. A ticket can be both blocked and due. Select an owner to show their tickets across stages, then open a ticket to change its owner if you have edit permission. Ticket counts do not measure effort or availability.

## Search tickets and logs

Select Search in the header or use Ctrl+K or Command+K. Choose a scope, type one or more terms and press Enter. Each term must match somewhere in the record. Ticket numbers can include a leading #. Expand a log for its details or open a ticket in the usual editor. Log results are read-only.

Active board search uses live data. Other scopes can read the full ticket or work log collection on the first search. The search dialog reuses those snapshots until closed. Reopen it to refresh. Search only offers scopes available to this account.

## Ticket timeline

Reviewers can expand **Ticket timeline** inside an active or archived ticket. Events appear newest first with Jakarta timestamps and recorded changes. Collapse and reopen to refresh. The query selects only that ticket’s Activity events. Existing Firestore reviewer permissions apply. Changes made before Activity tracking began cannot be reconstructed.

## Logging work

For a new request, the form matches the first name in the verified account's display name or the first part of its email address against the internal roster. Conflicting or missing matches leave the choice blank. Choose another person for a single request or check **Use this person as my default on this device** before saving. The preference is stored in this browser per Firebase user ID. Editing a record uses its original handler. Activity always attributes the change to the signed-in editor.

## Planning capacity

Open **Team capacity** in Unplanned work or Pulse. The report dates control the totals and list of leave days. For future planning, set the report dates to the entire upcoming week. The This week preset ends today.

Unplanned work editors can set 8h or 4h of leave per working day for any internal teammate. Select the person and inclusive dates, then choose **Apply**. Reapplying replaces the amount on matching days. Choose **Clear leave** to undo it. All users with Unplanned work access can see dates and hours. Leave reasons are never requested.

After **Apply**, check the message below the form for confirmation, skipped dates or a Firestore error. If the leave dates fall outside the report, select **Show these dates** to switch the report to the affected period. Confirming the browser prompt starts a save. Only the Firestore acknowledgement confirms it.

Each internal teammate starts with 8h per weekday excluding Indonesian public holidays. Personal leave reduces available hours without changing logged effort, check-in deadlines or the average effort per working day. When no hours are available, utilization is left blank. Excel's Summary tab compares filtered effort with available hours for the selected dates.

## Finding archived tickets

Expand **Archive** to load 25 tickets. The count shows **25+** when more are available. Select **Show more tickets** to expand the list or search by ticket number (with or without #) or title. Search includes all archived tickets for the selected person. Tab to a result and press Enter or Space to open it. The main board finder searches visible cards. Closing Archive stops live archive reads.

## Sprint performance

In **Pulse**, choose a range such as **Last 30 days**, then select **Load report** under **Sprint performance**. Switch between Monday-based weeks and calendar months. The first and last buckets include only selected dates. Expand the delivered tickets list to check the totals against Redmine.

Only the reviewer can read Activity. The first report reads ticket history across all dates so earlier starts and completions count correctly. **Refresh history** reads changes since the previous successful load, including events at the same timestamp. The report keeps stage changes and current ticket numbers and titles in memory. It uses the latest recorded ticket snapshot to account for deletions, restorations and Undo. Refresh after edits. Changing dates or grouping reuses the loaded history. Signing out or reloading clears it.

- Each ticket still on the board or in its archive counts once at its first recorded transition to Complete or Closed. Review is a separate stage. Reopening, restoring or closing an already completed ticket adds no delivery. The assignee comes from the completion snapshot.
- Cycle time runs from the earliest known On Development entry to delivery. Durations count working days including the entry date and excluding the exit date, skipping weekends and configured public holidays. Unknown starts are excluded from averages. Activity cannot reconstruct all earlier work.
- Stage averages include completed visits ending in the period. Two distinct tickets spending at least three working days each in the same stage flag a recurring delay. In-progress visits are excluded.
- Remaining sprint capacity equals team availability after leave minus counted unplanned work. Actual planned hours are not recorded.

## Check-in reminders

On **Sprint board**, expand the check-in reminder section below the board. Due reminders appear above the tickets. Editors can choose their board name under **Remind me for**, switch reminders off, or snooze until the next working day. A unique match from the signed-in display name or email suggests a name automatically. This preference is separate from the default work log handler and is saved per account in this browser.

- On Development and SIT tickets need a check-in after two working days without an update. Active blocked tickets follow the same schedule even in a waiting stage. Missing check-ins are due immediately. Review, Complete and Closed are excluded.
- Reminders open automatically on working days, excluding weekends and holidays in the app calendar. Selecting a ticket opens the normal check-in form. A successful update removes it from the due list once synced.
- Desktop alerts require browser permission. On supported browsers, they show a count once per working day while Marvel Ops is open. They contain no ticket details. No messages are sent by email or chat, and closing the app stops checks.

## Sharing progress

The combined summary requires Pulse and Sprint board access. It uses the selected date range for unplanned work and counts tickets currently in Review, Complete or Closed whose stage began in that range. A ticket that moved again only contributes to its latest stage. The active, waiting, overdue and blocked counts describe the board today. The original **Copy summary** still provides the detailed unplanned work report.

## Local verification

Run `npm ci --ignore-scripts` and `npm test` with Node 24. See SETUP.md for the separate Firestore emulator tests. Both suites run on pull requests.

## P0 frontend decisions

| Choice | Alternatives considered | Reason |
|---|---|---|
| Default to a priority list at 700 px and below, with a layout switch | Narrow lanes, swipe-only navigation | Both mobile blockers fit in the first screen in the sample run. |
| Keep stage lanes on desktop with optional compact density | Shrink all eight columns to fit, replace lanes with a table | Retain readable titles and drag targets. |
| Use a single red blocker or amber check-in label, bold title and quiet metadata | Colored sidebars, extra freshness badges | Make the warning and its reason easy to scan. |
| Separate Board, Plan and Insights within Sprint | Stack panels, use an always-open sidebar | Keep the board position and unsaved plan intact when switching. |
| Keep Mine and Blocked visible, group owner and stage in Filters, put secondary actions in More | Permanent owner chips, hide all controls in menus | Give common actions a single tap without wrapping long rosters. |
| Put routine reminders after the board and due reminders above | Always keep the reminder row on top, hide all reminders in Insights | Recover screen space while preserving urgent notices. |
| Move opens the existing stage editor, readers get a plain-text detail view | Immediate move on selection, disabled input fields | Keep confirmation and revision checks, make long text readable. |
| Keep local find and global search separate, offer a handoff for missed matches | Search all history on each keystroke | Keep local queries fast and full reads intentional. |
| Use one period selector and collapsible breakdown, keep an idle timer in the composer | Always-visible presets, category chart and stopwatch | Make today's entries easier to reach. |
| Remember the last permitted top-level view per account on the device | Always open the work log, save a team-wide default | Respect individual routines and explicit links. |

## P1 design decisions

| Workflow | Choice and reason | Other options considered |
|---|---|---|
| Today | Put Today in Sprint alongside Board. Show personal assignments, blockers, check-ins and permitted work hours. Use the existing two-working-day rule and holiday calendar so reminders agree across views. | Make Today the landing page, add a separate deadlines calendar, or use elapsed days. |
| Ticket details | Use a right-side panel on wide screens and full-screen details on phones. Sticky controls keep actions reachable while reading long updates. | Center a modal or navigate to a separate ticket page. |
| Quick edit | Keep occasional actions in the card menu. Share confirmation, revision checks and Undo with bulk editing to protect concurrent changes. | Always-visible buttons on cards or instant changes on selection. |
| Pulse | Make chart segments buttons, open the matching entries in the work log and restore the period and position on return. | Show a read-only tooltip or duplicate log rows below the charts. |
| Timer | Use a floating control outside the inline timer area. Review elapsed time before adding it to a log so users can adjust interruptions. | Keep the timer in the form or save automatically on stop. |
| Templates | Offer five distinct recent combinations for the selected handler from loaded logs. Copy type, requester and description so old time and notes stay out of new entries. | Copy whole entries, show only the last entry or maintain a shared template library. |
| Planning | Pair delivery and capacity bars with numbers and show each owner's share of estimates. Stack inputs on narrow screens so they stay readable. | A dense table, separate analytics page or circular charts. |
| Activity | Put changes and restoration previews in the timeline. Keep reviewer confirmation so the original values are visible before a restore. | A separate comparison page or immediate one-click restore. |
| Search | Keep five recent searches in memory. Save up to ten per account on this device only by explicit request. Preserve historical filter values so roster changes cannot silently widen a query. | Automatically persist all history, sync it to Firestore or omit saved filters. |
| Access | Group pending and reviewed requests. Show current and proposed permissions with account identity before confirmation to reduce mistakes. | One chronological feed or one-click approvals. |
