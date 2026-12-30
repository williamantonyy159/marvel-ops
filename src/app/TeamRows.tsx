import { createView } from '../shared/view'
import type { Ticket } from '../shared/domain.mts'
const reminders = createView<{ ticket: Ticket; detail: string }[]>()
export const showReminders = reminders.publish
export function ReminderRows() {
  const rows = reminders.useSnapshot()
  return (
    <div id="reminderRows">
      {rows?.map(({ ticket: t, detail }) => (
        <button key={t.id} type="button" data-ticket={t.id}>
          <span>
            <b>#{t.no}</b> {t.title}
          </span>
          <small>{detail}</small>
        </button>
      ))}
    </div>
  )
}
const capacity =
  createView<{ id: string; name: string; leave: string; available: string; used: string }[]>()
export const showCapacity = capacity.publish
export function CapacityRows() {
  const rows = capacity.useSnapshot()
  return (
    <tbody id="capacityRows">
      {rows?.map((p) => (
        <tr key={p.id}>
          <td>{p.name}</td>
          <td className="n">{p.leave}</td>
          <td className="n">{p.available}</td>
          <td className="n">{p.used}</td>
        </tr>
      ))}
    </tbody>
  )
}
