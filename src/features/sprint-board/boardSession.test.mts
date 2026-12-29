import assert from 'node:assert/strict'
import test from 'node:test'
import { createBoardSession } from './boardSession.mts'
import type { Ticket } from '../../shared/domain.mts'

test('reconnecting invalidates old snapshots and pending full reads', async () => {
  let finish: (rows: Ticket[]) => void = () => assert.fail()
  const pending = new Promise<Ticket[]>((resolve) => {
    finish = resolve
  })
  const deliveries: Array<(rows: Ticket[]) => void> = []
  const received: Ticket[][] = []
  const session = createBoardSession({
    stages: [],
    normalize: (t) => t,
    publish: (rows) => received.push(rows),
    failed: () => assert.fail('stale error'),
    readFailed: () => assert.fail('stale read'),
    readOnce: (_, load) => load(),
  })
  const subscribe = () =>
    session.subscribe({
      allTickets: () => pending,
      watchTickets: (_stages, _archived, _limit, next) => {
        deliveries.push(next)
        return () => {}
      },
    })
  const stop = subscribe()
  const read = session.complete()
  const disconnect = subscribe()
  stop()
  deliveries[0]?.([])
  assert.equal(received.length, 0)
  deliveries[1]?.([])
  assert.equal(received.length, 1)
  finish([])
  assert.equal(await read, null)
  disconnect()
  assert.equal(await session.complete(), null)
})
