import assert from 'node:assert/strict'
import test from 'node:test'
import { selectBoard, ticketHealth, type BoardInput, type Ticket } from './board.ts'

const base: Ticket = { id: '1', no: '1', title: 'Sample', status: 'SIT', pic: 'A' }
const input: BoardInput = {
  tickets: [
    { ...base, updatedOn: 'recent' },
    { ...base, id: '2', pic: 'B', updatedOn: 'old' },
    { ...base, id: '3', status: 'Deploy Approval', statusSince: 'old', blocked: true },
    { ...base, id: '4', status: 'Closed', blocked: true },
  ],
  mine: 'A',
  pic: '',
  devOnly: false,
  blockedOnly: false,
  dueOnly: false,
  stageFilter: '',
  limit: 5,
  since: (date) => (date === 'old' ? 7 : 1),
  wdays: (date) => (date === 'old' ? 5 : 1),
  ago: () => 'last week',
  pname: (name) => name,
}

test('check-ins use working days and missing dates only count in development stages', () => {
  assert.equal(
    ticketHealth(base, () => 0),
    'due',
  )
  const checked = { ...base, updatedOn: 'recent' }
  assert.equal(
    ticketHealth(checked, () => 1),
    'fresh',
  )
  assert.equal(
    ticketHealth(checked, () => 2),
    'due',
  )
  assert.equal(
    ticketHealth({ ...base, status: 'UAT' }, () => 7),
    'wait',
  )
})

test('priority list excludes archived tickets and respects the stage threshold', () => {
  const board = selectBoard(input)
  assert.deepEqual(
    board.rows.map((row) => row.ticket.id),
    ['3', '2', '1'],
  )
  assert.deepEqual(board.counts, { active: 3, blocked: 1, due: 1, mine: 2 })
  assert.equal(board.rows[0]?.waitingDays, 5)
  assert.equal(selectBoard({ ...input, limit: 6 }).rows[0]?.waitingDays, null)
})

test('combining owner, due and stage filters keeps all open counts and eligible lane totals', () => {
  const board = selectBoard({ ...input, pic: 'B', dueOnly: true, stageFilter: 'SIT' })
  assert.deepEqual(
    board.rows.map((row) => row.ticket.id),
    ['2'],
  )
  assert.equal(board.counts.active, 3)
  assert.equal(board.stageCounts.get('SIT'), 1)
  assert.equal(selectBoard({ ...input, pic: 'A', dueOnly: true }).rows.length, 0)
  assert.equal(selectBoard({ ...input, devOnly: true, blockedOnly: true }).rows.length, 0)
})
