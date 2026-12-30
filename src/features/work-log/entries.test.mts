import assert from 'node:assert/strict'
import test from 'node:test'
import { filteredEntries, groupEntries, type Entry } from './entries.mts'

const base: Entry = {
  id: '1',
  date: '2026-12-30',
  type: 'Other',
  by: 'A',
  desc: 'Check invoice',
  minutes: 30,
}
const excluded = (entry: Entry) => entry.minutes > 480 && !entry.longOk

test('pagination retains day totals and excludes unconfirmed long entries', () => {
  const rows = [
    base,
    { ...base, id: '2', minutes: 510 },
    { ...base, id: '3', minutes: 510, longOk: true },
  ]
  const result = groupEntries(rows, 1, excluded)
  assert.equal(result.total, 540)
  assert.equal(result.omitted, 1)
  assert.deepEqual(result.groups.get(base.date), { minutes: 540, rows: [base] })
})
test('date bounds, Pulse drill, owner and text filters combine without changing source order', () => {
  const rows = [
    { ...base, id: '2', date: '2026-12-29' },
    base,
    { ...base, id: '3', by: 'B' },
    { ...base, id: '4', urgent: true },
  ]
  const result = filteredEntries(rows, {
    from: base.date,
    to: base.date,
    query: ' INVOICE ',
    by: 'A',
    type: 'Other',
    status: '',
    excluded,
    drill: { label: 'Routine', test: (l) => !l.urgent },
  })
  assert.deepEqual(result, [base])
  assert.equal(rows[0]?.id, '2')
})
