import assert from 'node:assert/strict'
import test from 'node:test'
import type { WorkLog, Ticket } from '../../shared/domain.mts'
import { delayedTickets } from './delayed.mts'
import { fixJobs, groupBy, reqKey, commonest } from './requests.mts'
import { monthWindow, trends } from './metrics.mts'

const log: WorkLog = {
  id: '1',
  date: '2028-02-29',
  minutes: 30,
  by: 'Sam',
  type: 'Other',
  desc: 'Repair policy 101',
  reqBy: ' Alice ',
}
test('Pulse groups repeated requests without losing requester labels or changing the source', () => {
  const entries = [
    log,
    { ...log, id: '2', reqBy: 'alice', desc: 'Repair policy 102', appFix: 'Yes' },
    { ...log, id: '3', reqBy: '', desc: 'Other job', minutes: 45 },
  ]
  assert.deepEqual(
    groupBy(entries, reqKey).map((g) => [g.k, g.m]),
    [
      ['alice', 60],
      ['', 45],
    ],
  )
  assert.deepEqual(
    fixJobs(entries).map((g) => [g.n, g.fix]),
    [['Repair policy', 'Yes (1 of 2)']],
  )
  assert.deepEqual(fixJobs(entries.map((l) => ({ ...l, appFix: 'No' }))), [])
  assert.equal(commonest(['constructor', '__proto__', '__proto__']), '__proto__')
  assert.equal(log.desc, 'Repair policy 101')
})
test('Monthly reporting includes leap day, preserves a zero cycle and excludes unknown starts from the mean', () => {
  const periods = monthWindow('2028-02')
  assert.equal(periods[0]?.start, '2027-09-01')
  assert.equal(periods.at(-1)?.end, '2028-02-29')
  const deliveries = [null, 0, 2].map((cycle, i) => ({
    cycle,
    id: String(i),
    person: 'Sam',
    date: log.date,
  }))
  assert.deepEqual(trends(periods, deliveries, [log, { ...log, date: '2028-03-01' }]).at(-1), {
    month: '2028-02',
    delivered: 3,
    samples: 2,
    cycle: 1,
    requests: 1,
    minutes: 30,
  })
})
test('Delayed ticket listeners are reused, then discarded on permission loss including late callbacks', () => {
  const ticket: Ticket = { id: '1', no: '1', title: 'Test', status: 'SIT' }
  const callbacks: ((rows: Ticket[]) => void)[] = []
  let renders = 0,
    stops = 0
  const tracker = delayedTickets(
    (numbers, receive) => {
      assert.deepEqual(numbers, ['1'])
      callbacks.push(receive)
      return () => {
        stops++
      }
    },
    () => {
      renders++
    },
  )
  const read = (allowed: boolean) => tracker.linked([{ k: '1' }], [], allowed, (t) => t)
  assert.deepEqual(read(true), [])
  callbacks[0]?.([ticket])
  assert.deepEqual(read(true), [ticket])
  assert.equal(callbacks.length, 1)
  assert.deepEqual(read(false), [])
  assert.equal(stops, 1)
  callbacks[0]?.([ticket])
  assert.equal(renders, 1)
  assert.deepEqual(read(true), [])
  tracker.stop()
  assert.equal(stops, 2)
})
