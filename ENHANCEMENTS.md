# Marvel Ops enhancements

| Priority | Feature | Status |
| --- | --- | --- |
| High | Granular permissions | Implemented. The reviewer can manage access to each tab. |
| High | Activity history | Implemented. The reviewer can inspect who changed tickets and logs. |
| High | Soft deletion and recovery | Implemented. The reviewer can restore the latest deletion from Activity. |
| Medium | Automatic log attribution | Implemented for verified users with a matching name or a saved preference. |
| Medium | Individual capacity planning | Implemented. Shared full-day and half-day leave adjusts individual and team hours. |
| Medium | Sprint performance analytics | Open. Track delivery trends, cycle time and recurring bottlenecks from stage transitions. Current stages alone cannot reconstruct historical transitions. |
| Later | Automated reminders | Open. The board flags overdue check-ins. Developers do not receive automatic notifications. |
| Later | Weekly management summary | Implemented on demand. In Pulse choose This week or Last week and select Copy management summary. |

## Logging work

For a new request, the form matches the first name in the verified account's display name or the first part of its email address against the internal roster. Conflicting or missing matches leave the choice blank. Choose another person for a single request or check **Use this person as my default on this device** before saving. The preference is stored in this browser per Firebase user ID. Editing a record uses its original handler. Activity always attributes the change to the signed-in editor.

## Planning capacity

Open **Team capacity** in Unplanned work or Pulse. The report dates control the totals and list of leave days. For future planning, set the report dates to the entire upcoming week. The This week preset ends today.

Unplanned work editors can set 8h or 4h of leave per working day for any internal teammate. Select the person and inclusive dates, then choose **Apply**. Reapplying replaces the amount on matching days. Choose **Clear leave** to undo it. All users with Unplanned work access can see dates and hours. Leave reasons are never requested.

Each internal teammate starts with 8h per weekday excluding Indonesian public holidays. Personal leave reduces available hours without changing logged effort, check-in deadlines or the average effort per working day. When no hours are available, utilization is left blank. Excel's Summary tab compares filtered effort with available hours for the selected dates.

## Sharing progress

The combined summary requires Pulse and Sprint board access. It uses the selected date range for unplanned work and counts tickets currently in Review, Complete or Closed whose stage began in that range. A ticket that moved again only contributes to its latest stage. The active, waiting, overdue and blocked counts describe the board today. The original **Copy summary** still provides the detailed unplanned work report.

## Local verification

Install jsdom with `npm install --no-save --package-lock=false jsdom@26` and run `node scripts/test_log_summary.cjs`. The test uses synthetic records and a mock Firebase adapter.
