import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
export type ActivityPage = Awaited<ReturnType<Database['activityPage']>>
type ActivityEvent = ActivityPage['events'][number]
export const activityTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  dateStyle: 'medium',
  timeStyle: 'medium',
})
export function activityItem(e: ActivityEvent, latest: boolean) {
  const before: Record<string, unknown> = e.before ?? {},
    after: Record<string, unknown> = e.after ?? {},
    item: Record<string, unknown> = e.after ?? e.before ?? {}
  const action = e.undoOf
    ? 'Undone'
    : e.restoredFrom
      ? 'Restored'
      : !e.before
        ? 'Added'
        : !e.after
          ? 'Deleted'
          : 'Edited'
  const title =
    e.kind === 'tickets'
      ? `Ticket #${item.no || e.recordId} · ${item.title || ''}`
      : `Unplanned work · ${item.date || ''} · ${item.desc || e.recordId}`
  return {
    before,
    after,
    latest,
    email: e.email,
    recordId: e.recordId,
    time: activityTime.format(e.at.toDate()),
    action,
    kind: e.kind,
    id: e.id,
    title,
    search: [e.email, e.recordId, title, JSON.stringify(before), JSON.stringify(after)]
      .join(' ')
      .toLowerCase(),
  }
}
export type ActivityRow = ReturnType<typeof activityItem>
