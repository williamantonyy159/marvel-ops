import { Fragment, useState, useRef } from 'react'
import {
  accessFor,
  presets,
  type ReviewRecord,
  type Permissions,
  type TabPermission,
} from '../../shared/domain.mts'
import { createView } from '../../shared/view'

interface Review {
  queue: ReviewRecord[]
  people: { id: string; n: string; active: boolean; team: string; c: string; minutes: number }[]
  teamState: string
  hours: (n: number) => string
  edit: (id: string) => void
  save: (
    record: ReviewRecord,
    permissions: Permissions | null,
    memberId: string | null,
  ) => Promise<void>
  toast: (message: string) => void
}
const view = createView<Review>()
export const showAccess = view.publish
const levels: [TabPermission, string][] = [
  ['none', 'None'],
  ['view', 'View'],
  ['edit', 'Edit'],
]
const templates: Record<string, Permissions> = presets
function permissionSummary(p: Permissions | null) {
  return p
    ? 'Board ' + p.board + ' · Work log ' + p.unplanned + ' · Pulse ' + (p.pulse ? 'view' : 'none')
    : 'No access'
}
function Account({ review, record: r }: { review: Review; record: ReviewRecord }) {
  const row = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const current = accessFor(r),
    p = current ?? presets['Board viewer']
  const preset = Object.keys(templates).find((k) => {
    const t = templates[k]
    return t?.board === p.board && t.unplanned === p.unplanned && t.pulse === p.pulse
  })
  const select = (key: string, name: string, choices: string[][], value: string) => (
    <label>
      {name}
      <select
        className="in"
        name={key}
        aria-label={name + ' for ' + r.email}
        defaultValue={value}
        disabled={key === 'pulse' && p.unplanned === 'none'}
      >
        {choices.map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
  function control(name: string) {
    const element = row.current?.querySelector<HTMLSelectElement>('select[name="' + name + '"]')
    if (!element) throw Error('Missing permission control')
    return element
  }
  function update(target: EventTarget) {
    if (!(target instanceof HTMLSelectElement) || target.name === 'memberId') return
    const preset = control('preset'),
      board = control('board'),
      unplanned = control('unplanned'),
      pulse = control('pulse')
    if (target === preset) {
      const chosen = templates[preset.value]
      if (chosen) {
        board.value = chosen.board
        unplanned.value = chosen.unplanned
        pulse.value = chosen.pulse ? 'view' : 'none'
      }
    } else {
      preset.value = ''
      if (unplanned.value === 'none') pulse.value = 'none'
    }
    pulse.disabled = unplanned.value === 'none'
  }
  function level(name: string): TabPermission {
    const value = control(name).value
    return value === 'view' || value === 'edit' ? value : 'none'
  }
  async function submit(deny: boolean) {
    if (busy) return
    const permissions = deny
      ? null
      : {
          board: level('board'),
          unplanned: level('unplanned'),
          pulse: level('unplanned') !== 'none' && control('pulse').value === 'view',
        }
    if (permissions?.board === 'none' && permissions.unplanned === 'none') {
      review.toast('Choose at least one tab or revoke access.')
      return
    }
    const member = control('memberId'),
      before = review.people.find((m) => m.id === r.memberId)?.n || r.memberId || 'Unlinked'
    const action = deny ? (current ? 'Revoke' : 'Deny') : current ? 'Save' : 'Approve'
    const id = deny ? null : member.value || null
    setError('')
    if (
      !confirm(
        [
          action + ' for ' + r.email + '?',
          'Current · ' + permissionSummary(current) + ' · ' + before,
          'Proposed · ' +
            permissionSummary(permissions) +
            ' · ' +
            (deny ? 'Unlinked' : member.selectedOptions[0]?.textContent),
          'Edit permission includes deletion.',
        ].join('\n'),
      )
    )
      return
    setBusy(true)
    try {
      await review.save(r, permissions, id)
      if (row.current) review.toast('Access updated')
    } catch {
      setError('Change failed. Check the current permissions and retry.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      ref={row}
      className="access-row"
      data-uid={r.uid}
      data-team={String(r.team)}
      onChange={(e) => update(e.target)}
    >
      <strong>
        {r.email}
        <small>
          {current ? 'Active' : r.status} · {permissionSummary(current)}
        </small>
      </strong>
      {select(
        'memberId',
        'Default member',
        [
          ['', 'Unlinked'],
          ...review.people
            .filter((m) => m.active || m.id === r.memberId)
            .map((m) => [m.id, m.n + (m.active ? '' : ' (inactive)')]),
        ],
        r.memberId || '',
      )}
      {select(
        'preset',
        'Preset',
        [['', 'Custom'], ...Object.keys(templates).map((k) => [k, k])],
        preset || '',
      )}
      {select('board', 'Sprint board', levels, p.board)}
      {select('unplanned', 'Unplanned work', levels, p.unplanned)}
      {select('pulse', 'Pulse', levels.slice(0, 2), p.pulse ? 'view' : 'none')}
      <span role="alert" className="reviewError">
        {error}
      </span>
      <button
        disabled={busy}
        className="btn pri"
        data-action="approve"
        onClick={() => submit(false)}
      >
        {current ? 'Save' : 'Approve'}
      </button>
      {r.status !== 'denied' && (
        <button
          disabled={busy}
          className="btn danger"
          data-action="deny"
          onClick={() => submit(true)}
        >
          {current ? 'Revoke' : 'Deny'}
        </button>
      )}
    </div>
  )
}
// The session retains the record identity only while the reviewed revision is unchanged.
const keys = new WeakMap<ReviewRecord, number>()
let sequence = 0
export function showReview(review: Review) {
  for (const record of review.queue) if (!keys.has(record)) keys.set(record, ++sequence)
  showAccess(review)
}
export function AccessReview() {
  const review = view.useSnapshot()
  if (!review) return null
  const { people, queue, edit, teamState, hours } = review
  const active = people.filter((p) => p.active),
    inactive = people.filter((p) => !p.active)
  const pending = queue.filter((r) => r.status === 'pending').length
  const member = (p: (typeof people)[number]) => (
    <div key={p.id} className="memberRow">
      <span className="av" style={{ background: p.c }} title={p.n}>
        {p.n[0]}
      </span>
      <strong>{p.n}</strong>
      <span>{p.team}</span>
      <span>{p.active ? hours(p.minutes) + '/day' : 'Inactive'}</span>
      <button
        className="btn"
        data-member={p.id}
        aria-label={'Edit ' + p.n}
        onClick={() => edit(p.id)}
      >
        Edit
      </button>
    </div>
  )
  return (
    <>
      {teamState === 'ready' ? (
        <section className="teamPanel">
          <div className="bhead">
            <b>Team members</b>
            <span>{active.length} active</span>
            <button className="btn pri" data-member="" onClick={() => edit('')}>
              Add member
            </button>
          </div>
          {active.map(member)}
          {inactive.length > 0 && (
            <details>
              <summary>Inactive ({inactive.length})</summary>
              {inactive.map(member)}
            </details>
          )}
        </section>
      ) : (
        <p role="status">Team directory {teamState}</p>
      )}
      <div className="bhead">
        <b>Manage access</b>
        <span role="status">{pending} pending</span>
      </div>
      <p>Default member suggests who handled the work. Edit includes deletion.</p>
      {queue.length ? (
        queue.map((r, i) => (
          <Fragment key={keys.get(r)}>
            {(i === 0 || i === pending) && (
              <h3 className="accessGroup">
                {i < pending ? 'Awaiting review' : 'Reviewed accounts'}
              </h3>
            )}
            <Account record={r} review={review} />
          </Fragment>
        ))
      ) : (
        <p className="muted">New requests will appear here.</p>
      )}
    </>
  )
}
