import type { Ticket } from '../../shared/domain.mts'
import { createView } from '../../shared/view'
const view = createView<Ticket[]>()
export const showBulk = view.publish
export function BulkList() {
  const rows = view.useSnapshot()
  return (
    <div id="bulkList">
      {rows?.map((t, i) => (
        <label key={t.id}>
          <input type="checkbox" value={i} />
          <span>
            <b>#{t.no}</b> {t.title}
            <small>
              {t.pic} · {t.status}
            </small>
          </span>
        </label>
      ))}
    </div>
  )
}
