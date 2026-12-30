import test from 'node:test'
import assert from 'node:assert/strict'
import { parseClock, parseDraft, prefixFor } from './workStorage.mts'
test('existing project and user keys still load legacy drafts and timers', () => {
  assert.equal(prefixFor('demo', 'user/1'), 'mops.work.demo.user%2F1.')
  assert.equal(prefixFor('demo', undefined), '')
  const draft = { at: 42, expires: 84, revision: null, values: { l_desc: 'Example', l_urg: false } }
  assert.deepEqual(parseDraft(draft), draft)
  assert.deepEqual(parseClock({ ms: 81000, start: null }), { ms: 81000, start: null })
})
test('ignore malformed saved values without inventing timer duration or form fields', () => {
  for (const value of [
    null,
    { ms: -5, start: null },
    { ms: Infinity, start: null },
    { ms: 30, start: 'now' },
  ])
    assert.equal(parseClock(value), null)
  assert.equal(parseDraft({ at: 42, expires: 84, revision: null, values: { l_desc: {} } }), null)
})
