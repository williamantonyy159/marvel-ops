import { activityItem, activityTime, type ActivityPage } from '../features/reports/activity'
import { showActivityRows } from '../features/reports/ActivityRows'
import { showCapacity, showReminders } from './TeamRows'
import { PRESETS } from './RangeBar'
import { showReview, showAccess } from '../features/access/AccessReview'
import { showPulse, clearPulse, delayedGroups } from '../features/reports/PulseGrid'
import { pulseSummary } from '../features/reports/summary'
import { delayedTickets } from '../features/reports/delayed.mts'
import { createPerformance } from '../features/reports/performance'
import { publish } from '../features/reports/SprintPerformance'
import { managementSummary } from '../features/reports/management.mts'
import { createOperations } from '../features/reports/operations'
import { workTypes as TYPES } from '../shared/workTypes.mts'
import { createComposer } from '../features/work-log/composer'
import { renderEntries } from '../features/work-log/EntryList'
import { createLogList } from '../features/work-log/controller'
import { createDrafts } from '../shared/drafts'
import { createTimer } from '../features/work-log/stopwatch'
import { renderTimer } from '../features/work-log/Timer.tsx'
import { stages as STAGES, archive as ARCH, ticketHealth } from '../features/sprint-board/board'

import { isPermissionDenied } from '../infrastructure/firebase/firebaseAuth.mts'
import { initializeFirebase } from '../infrastructure/firebase/initialize.mts'
import { createSession } from '../features/auth/session.mts'

import { mountPlanner } from '../features/sprint-board/planner'
import { createBoardSession } from '../features/sprint-board/boardSession.mts'
import { createBoard } from '../features/sprint-board/controller'
import { createEditor } from '../features/sprint-board/editor'

import { createWorkspace } from '../features/workspace/controller'
import { createBulk } from '../features/sprint-board/bulk'
import { installDiagnostics } from '../shared/diagnostics.mts'
import { concurrentReads } from '../shared/reads.mts'
import * as exportsApi from '../features/exports/workbooks.mts'
import { errorCode, type AuthClient } from '../shared/auth.mts'
import type { Database, FirebaseConfig } from '../infrastructure/firebase/firebaseDb.mts'
import type { SessionState } from '../features/auth/session.mts'
import type {
  Ticket,
  WorkLog,
  Identity,
  ReviewRecord,
  Permissions,
  Directory,
  MemberPeriod,
  Leave,
} from '../shared/domain.mts'
import type { Entry, Filters } from '../features/work-log/entries.mts'
import { byId as $, element, field, selectField, button as getButton } from '../shared/elements'
import type { GridHandle } from '../features/sprint-board/TicketGrid'
import type { AuthHandle } from '../features/auth/Authentication'
import type { PlannerHandle } from '../features/sprint-board/PlannerPanel'
import type { TicketActions } from '../features/sprint-board/editor'
type WindowRange = { key: string; start: string; stop: (() => void)[] }
type DateSession = {
  window: WindowRange | null
  older: Map<string, Entry>
  cursor: Awaited<ReturnType<Database['historyPage']>>['cursor']
  done: boolean
  ready?: boolean
  failed?: boolean
}
type Notice = { dates: string[] | null; text: string; error: boolean }

type Person = MemberPeriod & {
  periods: MemberPeriod[]
  n: string
  id: string
  c: string
  s: string | null | undefined
}
type Runtime = {
  MARVEL_OPS_CONFIG?: { boardUrl?: string; mode?: string; firebaseConfig?: FirebaseConfig }
  HOLIDAYS?: Record<string, string>
  HOLIDAY_YEARS?: number[]
}
export function startApp(
  renderGrid: GridHandle,
  renderAuth: AuthHandle,
  renderRows: PlannerHandle,
  editorRef: React.RefObject<TicketActions | null>,
) {
  const runtime: Runtime & Window = window
  const diagnostics = installDiagnostics(window)
  Object.assign(window, { MarvelDiagnostics: diagnostics })
  const readLogs = concurrentReads<WorkLog[]>()

  const CFG = runtime.MARVEL_OPS_CONFIG || {}
  const MODE = CFG.mode || 'auto'
  const SEEDS: { n: string; team: MemberPeriod['team']; c: string; s?: string }[] = [
    { n: 'Pengky', team: 'Internal', c: '#2f5bd3' },
    { n: 'William', team: 'Internal', c: '#6a4bd8' },
    { n: 'Rani', team: 'Internal', c: '#d6127e' },
    { n: 'Slamet Yulianto', team: 'Outsource', c: '#0b8a8a' },
    { n: 'Zulkifli Machmur', team: 'Outsource', c: '#a8680a', s: 'Zulkifli' },
  ]
  let PEOPLE = roster({ entries: {} })
  let INTERNAL = PEOPLE.filter((p) => p.team === 'Internal').map((p) => p.n)
  const SK = STAGES.map((s) => s.k)
  const LEGACY: Record<string, string> = {
    'IT - Dev. Queue': 'Dev Queue',
    'IT - Grooming': 'Dev Queue',
    Grooming: 'Dev Queue',
    'IT - On Development': 'On Development',
    'IT - SIT': 'SIT',
    'IT - UAT/Data Check Queue': 'UAT Queue',
    'IT - UAT/Data Check': 'UAT',
    'IT - Sign Off': 'Sign Off',
    'IT - Deploy Request': 'Deploy Request',
    'IT - Deployment': 'Deploy Request',
    'IT - Deploy Approval': 'Deploy Approval',
    'IT - Review': 'Review',
    'IT - Complete': 'Complete',
  }
  const norm = (s = '') => LEGACY[s] || s
  const archiveStages = [
    ...ARCH,
    ...Object.keys(LEGACY).filter((k) => ARCH.some((name) => name === norm(k))),
  ]
  const ticketRow = (t: Ticket) => resolveWork({ ...t, status: norm(t.status) }, 'pic')
  const stage = (k: string) => STAGES.find((s) => s.k === k)
  const slabel = (k: string) => k

  const tc = (n: string) => `var(${(TYPES.find((t) => t.n === n) || TYPES[3]!).v})`
  const HEALTH = {
    fresh: { l: 'Fresh', c: 'var(--good)', ink: '#fff' },
    due: { l: 'Check-in due', c: 'var(--warn)', ink: '#111' },
    wait: { l: 'Waiting on others', c: 'var(--wait)', ink: '#fff' },
    blocked: { l: 'Blocked', c: 'var(--bad)', ink: '#fff' },
    done: { l: 'Archived', c: 'transparent', ink: 'var(--ink)' },
  }

  const RM = 'https://simashelpdesk.simasjiwa.co.id/issues/'
  const DAY = 8 * 60

  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    )
  const pad = (n: number) => String(n).padStart(2, '0')
  const ymd = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  const today = () => ymd(new Date())
  const pd = (s: string) => {
    const [y, m, d] = String(s).split('-').map(Number)
    return new Date(y!, (m || 1) - 1, d || 1)
  }
  const since = (s?: string | null) =>
    s ? Math.round((pd(today()).getTime() - pd(s).getTime()) / 864e5) : null
  const wdays = (s: string) => workdaysFrom(shift(s, 1), today()) // working days since a date, without public holidays
  const ago = (s?: string | null) => {
    const n = since(s)
    return n === null ? 'never' : n === 0 ? 'today' : n === 1 ? 'yesterday' : n + 'd ago'
  }
  const fd = (s: string) =>
    pd(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const H = (m: number) => Math.round((m / 60) * 100) / 100 + 'h'
  const person = (n?: string) =>
    PEOPLE.find((p) => p.n === n) || {
      n: n || '?',
      id: n || '',
      c: '#868e96',
      s: null,
      team: '',
      periods: undefined,
    }
  const pname = (n?: string) => person(n).s || n || ''
  const av = (n?: string) => {
    const p = person(n)
    return `<span class="av" style="background:${p.c}" title="${esc(p.n)}">${esc((p.n || '?')[0])}</span>`
  }
  const isClosed = (t: Ticket) => ARCH.some((name) => name === t.status)
  const digits = (s: unknown) => String(s || '').replace(/\D/g, '')
  const sum = (a: { minutes: number }[]) => a.reduce((x, l) => x + (+l.minutes || 0), 0)
  function health(t: Ticket) {
    return ticketHealth(t, wdays)
  }
  let db: Database,
    auth: AuthClient | null = null,
    tickets: Ticket[] = [],
    logs: Entry[] = [],
    canBoard: boolean | null = null,
    canLog: boolean | null = null,
    boardReady = false,
    logReady = false
  let authState: SessionState['phase'] = 'loading',
    authEmail = '',
    unsubs: (() => void)[] = []
  let accessStatus: SessionState['access'] = '',
    reviewQueue: ReviewRecord[] | null = null
  let grants: Permissions | null = null
  const canEditBoard = () => canBoard === true && grants?.board === 'edit'
  const canEditLog = () => canLog === true && grants?.unplanned === 'edit'
  let drill: Filters['drill'] = null,
    DR: NonNullable<Filters['drill']>[] = [],
    warnOpen = false
  let view = 'board',
    pic = '',
    editLog: Entry | null = null,
    editT: Ticket | null = null,
    devOnly = false
  let rPreset = 'week',
    rFrom = '',
    rTo = ''
  const delayed = delayedTickets((...args) => db.watchTicketNumbers(...args), render)
  let dateSession: DateSession | null = null,
    firstLog = ''
  const LS = {
    get<T>(k: string, d: T): T {
      try {
        return JSON.parse(localStorage.getItem('mops.' + k) ?? 'null') ?? d
      } catch {
        return d
      }
    },
    set(k: string, v: unknown) {
      try {
        localStorage.setItem('mops.' + k, JSON.stringify(v))
      } catch {}
    },
  }

  const undoTray = $('undoTray'),
    pendingUndo = new Map<unknown, { remove: () => void }>()
  function clearUndo() {
    for (const item of pendingUndo.values()) item.remove()
  }
  function offerUndo(change: unknown, message: string, leaveNotice: Notice | null = null) {
    if (
      !change ||
      typeof change !== 'object' ||
      !('undo' in change) ||
      typeof change.undo !== 'function' ||
      !('uid' in change) ||
      !('kind' in change) ||
      !('recordId' in change) ||
      !('expires' in change) ||
      typeof change.expires !== 'number'
    ) {
      toast(esc(message))
      return
    }
    const { expires, undo } = change
    if (change.uid !== auth?.currentUser()?.uid) return
    const id = change.kind === 'leave' ? leaveNotice : change.kind + '/' + change.recordId
    pendingUndo.get(id)?.remove()
    const row = document.createElement('div'),
      label = document.createElement('span')
    const previous = $('toast')
    if (previous.textContent === 'Change undone') previous.classList.remove('on')
    const button = document.createElement('button'),
      timer = document.createElement('i')
    row.className = 'undoRow'
    label.textContent = message
    button.type = 'button'
    button.textContent = 'Undo'
    button.setAttribute('aria-label', 'Undo: ' + message)
    timer.setAttribute('aria-hidden', 'true')
    row.append(label, button, timer)
    const left = Math.max(0, change.expires - Date.now())
    timer.style.animationDuration = left + 'ms'
    const timeout = setTimeout(remove, left)
    function remove() {
      clearTimeout(timeout)
      row.remove()
      if (pendingUndo.get(id) === item) pendingUndo.delete(id)
    }
    const item = { remove }
    pendingUndo.set(id, item)
    undoTray.prepend(row)
    undoTray.scrollTop = 0
    button.onclick = async () => {
      if (button.disabled) return
      if (Date.now() >= expires) {
        remove()
        return
      }
      clearTimeout(timeout)
      button.disabled = true
      button.textContent = 'Undoing…'
      timer.remove()
      try {
        await undo()
        if (!row.isConnected) return
        if (leaveNotice && leaveResult === leaveNotice) leaveMessage('Previous leave restored.')
        if (change.kind === 'tickets') performanceReport.invalidate()
        if (view === 'activity' && reviewQueue) loadActivity()
        toast('Change undone')
      } catch (err) {
        if (!row.isConnected) return
        const conflict = errorCode(err) === 'undo-conflict' || isPermissionDenied(err)
        toast(
          conflict
            ? 'Cannot undo. The record, time window or access changed.'
            : 'Undo failed. Check your connection.',
        )
      } finally {
        remove()
      }
    }
  }
  let toastTimer: ReturnType<typeof setTimeout> | undefined
  function toast(h: string) {
    const t = $('toast')
    t.innerHTML = h
    t.classList.add('on')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => t.classList.remove('on'), 2600)
  }

  /* tooltip */
  const tip = $('tip')
  document.addEventListener('pointermove', (e) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null
    if (!el) {
      tip.hidden = true
      return
    }
    tip.textContent = el.dataset.tip ?? ''
    tip.hidden = false
    const w = tip.offsetWidth,
      h = tip.offsetHeight
    let x = e.clientX + 14,
      y = e.clientY + 14
    if (x + w > innerWidth - 8) x = e.clientX - w - 14
    if (y + h > innerHeight - 8) y = e.clientY - h - 14
    tip.style.left = x + 'px'
    tip.style.top = y + 'px'
  })
  document.addEventListener('pointerleave', () => (tip.hidden = true))
  addEventListener('scroll', () => (tip.hidden = true), true)
  document.addEventListener('focusin', (e) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null
    if (!el || !el.matches(':focus-visible')) {
      tip.hidden = true
      return
    }
    tip.textContent = el.dataset.tip ?? ''
    tip.hidden = false
    const r = el.getBoundingClientRect()
    tip.style.left = Math.max(8, Math.min(r.left, innerWidth - tip.offsetWidth - 8)) + 'px'
    tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px'
  })

  /* static controls */
  // Original names are permanent keys for existing work and leave. Never infer
  // identity from account names or use this directory to authorize a request.
  let directory: Directory = { version: 0, entries: {} },
    teamState = 'ready',
    memberEdit: { id: string | undefined; version: number } | null = null,
    linkedMember: string | null = null
  const byId = (id?: string | null) => PEOPLE.find((p) => p.id === id)
  const effective = (p: Person, date: string) => p.periods.findLast((x) => x.since <= date)
  function reportLabel(name: string) {
    const p = person(name)
    return p.periods ? effective(p, rTo)?.name || name : name
  }
  function roster(data: Pick<Directory, 'entries'>): Person[] {
    const ids = new Set([...SEEDS.map((p) => p.n), ...Object.keys(data.entries)])
    return [...ids].map((id) => {
      const seed = SEEDS.find((p) => p.n === id)
      const periods: MemberPeriod[] = seed
        ? [{ name: id, since: '0001-01-01', team: seed.team, active: true, minutes: 480 }]
        : []
      periods.push(...(data.entries[id] || []))
      const latest = periods.at(-1)
      if (!latest) throw Error('Member history is empty')
      return {
        id,
        periods,
        ...latest,
        n: latest.name,
        c: seed?.c || '#466ca8',
        s: latest.name === id ? seed?.s : null,
      }
    })
  }
  function resolveWork<
    T extends { memberId?: string; by?: string; pic?: string; originalLabel?: string },
  >(row: T, field: 'by' | 'pic'): T {
    const id = row.memberId || row[field],
      p = byId(id)
    return {
      ...row,
      originalLabel: row.originalLabel ?? row[field],
      memberId: id,
      [field]: p?.n || row[field],
    }
  }
  function handlerChoices(entry: Entry | null) {
    const names = [...new Set([...INTERNAL, ...(entry ? [entry.by] : [])])]
    $('byChips').innerHTML = names
      .map((n) => {
        const id = 'l_by_' + esc(person(n).id || n)
        return `<input type="radio" name="l_by" id="${id}" value="${esc(n)}"><label class="chip" for="${id}">${av(n)}${esc(n)}</label>`
      })
      .join('')
  }
  function ticketChoices(t: Ticket | null) {
    $('tPic').innerHTML = PEOPLE.map((p, i) =>
      !p.active && p.n !== t?.pic
        ? ''
        : `<input type="radio" name="t_pic" id="t_pic_${i}" value="${esc(p.n)}"><label class="chip" for="t_pic_${i}">${av(p.n)}${esc(p.s || p.n)}</label>`,
    ).join('')
  }
  function applyRoster(data: Directory) {
    const current = (name: string) =>
      person(document.querySelector<HTMLInputElement>('input[name=' + name + ']:checked')?.value).id
    const handler = current('l_by'),
      owner = current('t_pic'),
      filter = person(selectField('l_fby').value).id
    const selected = selectField('leavePerson').value,
      boardFilter = person(pic).id
    directory = data
    PEOPLE = roster(data)
    INTERNAL = PEOPLE.filter((p) => p.active && p.team === 'Internal').map((p) => p.n)
    tickets = tickets.map((t) => resolveWork(t, 'pic'))
    logs = logs.map((l) => resolveWork(l, 'by'))
    if (dateSession)
      for (const [id, row] of dateSession.older) dateSession.older.set(id, resolveWork(row, 'by'))
    if (editLog) editLog = resolveWork(editLog, 'by')
    if (editT) editT = resolveWork(editT, 'pic')
    pic = byId(boardFilter)?.n || ''
    handlerChoices(editLog)
    const id = teamState === 'loading' ? person(logDefault(auth?.currentUser())).id : handler
    const selectedHandler = document.getElementById('l_by_' + id)
    if (id && selectedHandler instanceof HTMLInputElement) selectedHandler.checked = true
    ticketChoices(editT)
    const radio = document.getElementById('t_pic_' + PEOPLE.findIndex((p) => p.id === owner))
    if (radio instanceof HTMLInputElement) radio.checked = true
    selectField('leavePerson').innerHTML = INTERNAL.map(
      (n) => `<option value="${esc(person(n).id)}">${esc(n)}</option>`,
    ).join('')
    if (INTERNAL.includes(byId(selected)?.n ?? '')) selectField('leavePerson').value = selected
    selectField('l_fby').innerHTML =
      '<option value="">Everyone</option>' +
      PEOPLE.filter((p) => p.periods.some((x) => x.team === 'Internal'))
        .map((p) => `<option>${esc(p.n)}</option>`)
        .join('')
    selectField('l_fby').value = byId(filter)?.n || ''
    reminderNames = PEOPLE.filter((p) => p.active).map((p) => p.n)
    selectField('remindFor').innerHTML =
      '<option value="">Choose a person</option>' +
      reminderNames.map((n) => `<option>${esc(n)}</option>`).join('') +
      '<option value="off">Off</option>'
    clearReminders()
  }
  function editMember(id: string) {
    if (!reviewQueue || teamState !== 'ready') return
    const p = byId(id)
    memberEdit = { id: p?.id, version: directory.version }
    $('memberHeading').textContent = p ? 'Edit member' : 'Add member'
    field('memberName').value = p?.n || ''
    selectField('memberTeam').value = p?.team || 'Internal'
    field('memberHours').value = String((p?.minutes ?? 480) / 60)
    field('memberActive').checked = p?.active ?? true
    field('memberStart').value = field('memberStart').max = today()
    field('memberStart').readOnly = !!p
    $('memberError').textContent = ''
    getButton('memberSave').disabled = false
    $('memberHistory').textContent =
      p?.periods
        .filter((x) => x.since !== '0001-01-01')
        .slice()
        .reverse()
        .map(
          (x) =>
            x.since +
            ' · ' +
            x.name +
            ' · ' +
            x.team +
            ' · ' +
            (x.active ? H(x.minutes) + '/day' : 'Inactive'),
        )
        .join('\n') || ''
    $('memberHistory').parentElement!.hidden = !$('memberHistory').textContent
    element('memberDialog', HTMLDialogElement).showModal()
  }
  getButton('memberCancel').onclick = () => element('memberDialog', HTMLDialogElement).close()
  element('memberForm', HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault()
    if (!reviewQueue || teamState !== 'ready') return
    if (!memberEdit) return
    const edit = memberEdit,
      error = $('memberError')
    const name = field('memberName').value.trim().replace(/\s+/g, ' ')
    const key = (s: string) => s.normalize('NFKC').toLowerCase()
    if (
      !name ||
      key(name) === 'off' ||
      Object.hasOwn(Object.prototype, name) ||
      /^m[a-z0-9]{20}$/i.test(name)
    ) {
      error.textContent = 'Choose a different display name.'
      return
    }
    if (PEOPLE.some((p) => p.id !== edit.id && p.periods.some((x) => key(x.name) === key(name)))) {
      error.textContent = 'Another member uses or previously used this name.'
      return
    }
    const period = {
      name,
      team: selectField('memberTeam').value,
      minutes: Number(field('memberHours').value) * 60,
      active: field('memberActive').checked,
      since: edit.id ? today() : field('memberStart').value,
    }
    getButton('memberSave').disabled = true
    try {
      await db.saveMember(
        edit.id ?? null,
        { ...period, team: period.team === 'Internal' ? 'Internal' : 'Outsource' },
        edit.version,
      )
      if (memberEdit === edit) {
        element('memberDialog', HTMLDialogElement).close()
        toast('Team updated')
      }
    } catch (err) {
      if (memberEdit === edit)
        error.textContent =
          errorCode(err) === 'edit-conflict'
            ? 'Team changed. Reopen the member and try again.'
            : 'Could not save. Check your connection and access.'
    } finally {
      if (memberEdit === edit) getButton('memberSave').disabled = false
    }
  }
  function logDefault(user?: Identity | null) {
    if (!user?.uid || !user.emailVerified) return ''
    const saved = byId(LS.get('by.' + user.uid, ''))?.n
    if (saved && INTERNAL.includes(saved)) return saved
    if (linkedMember) {
      const name = byId(linkedMember)?.n
      return name && INTERNAL.includes(name) ? name : ''
    }
    // A name is a suggestion only. Never use it to grant access or identify the audit actor.
    return rosterMatch(user, INTERNAL)
  }
  function rosterMatch(user: Identity | null | undefined, roster: string[]) {
    if (!user) return ''
    const first = (value: unknown) =>
      String(value || '')
        .trim()
        .toLowerCase()
        .split(/[\s._+@-]/)[0]
    const names = [first(user.displayName), first(user.email)]
    const matches = roster.filter((n) => names.includes(first(n)))
    return matches.length === 1 ? matches[0]! : ''
  }
  async function showConflict(ticket: boolean) {
    const current = ticket ? editT : editLog
    if (!current) return
    let latest
    try {
      latest = ticket ? await db.ticketById(current.id) : logs.find((x) => x.id === current.id)
    } catch {
      if (ticket && editT === current)
        $('tMeta').textContent = 'Could not fetch the current ticket. Try again.'
      return
    }
    if (ticket && (editT !== current || !element('tdlg', HTMLDialogElement).open || !canBoard))
      return
    const notice = $(ticket ? 'ticketConflict' : 'logConflict')
    const button = notice.querySelector('button')
    notice.querySelector('span')!.textContent = latest
      ? 'Someone updated this record. Your changes are still here.'
      : 'This record was deleted. You can still copy your changes.'
    button!.hidden = !latest
    notice.hidden = false
    notice.scrollIntoView({ block: 'nearest' })
  }
  async function reloadConflict(ticket: boolean) {
    const current = ticket ? editT : editLog
    if (!current) return
    let latest
    try {
      latest = ticket ? await db.ticketById(current.id) : logs.find((x) => x.id === current.id)
    } catch {
      if (ticket && editT === current)
        $('tMeta').textContent = 'Could not fetch the current ticket. Try again.'
      return
    }
    if (ticket && (current !== editT || !element('tdlg', HTMLDialogElement).open || !canBoard))
      return
    if (!latest) {
      showConflict(ticket)
      return
    }
    if (!confirm('Discard your changes and load the latest version?')) return
    toolsUI?.clear(ticket ? 'ticket' : 'log')
    if ('no' in latest) {
      element('tdlg', HTMLDialogElement).close()
      openT(current.id, ticketRow(latest))
    } else {
      resetComposer()
      editEntry(latest)
    }
  }
  $('logConflict').querySelector('button')!.onclick = () => reloadConflict(false)
  $('ticketConflict').querySelector('button')!.onclick = () => reloadConflict(true)
  function retainOffline(kind: 'ticket' | 'log') {
    if (navigator.onLine !== false) return false
    const stored = toolsUI?.save(kind)
    const message = stored
      ? 'Offline. Draft kept on this device. Save again when connected.'
      : 'Offline. Keep this form open and save again when connected.'
    if (kind === 'ticket') $('tMeta').textContent = message
    else toast(message)
    return true
  }
  function saveError(err: unknown, context?: 'ticket' | 'log' | null) {
    diagnostics.record('save')
    if (errorCode(err) === 'edit-conflict' && context) return showConflict(context === 'ticket')
    if (element('tdlg', HTMLDialogElement).open) {
      $('tMeta').textContent = 'Could not save. Check your input, connection and edit access.'
      return
    }
    toast(
      errorCode(err) === 'edit-conflict'
        ? 'This record changed. Reopen it and review the latest values.'
        : 'Could not save. Check your connection and edit access.',
    )
  }

  /* routing */
  function allowedViews() {
    const ok = []
    if (canLog === true) {
      ok.push('unplanned')
      if (grants?.pulse) ok.push('pulse')
    }
    if (canBoard === true) ok.push('board')
    if (reviewQueue) ok.push('access', 'activity')
    return ok
  }
  function route() {
    const h = location.hash.slice(1),
      ok = allowedViews()
    const uid = auth?.currentUser()?.uid
    const key = 'lastView.' + uid
    const preferred = h || LS.get(key, '')
    if (ok.length) {
      view = ok.includes(preferred) ? preferred : ok[0]!
      // An early snapshot may only contain a subset of the permitted views.
      if (uid && ok.includes(h)) LS.set(key, h)
    }
    render()
  }
  addEventListener('hashchange', () => {
    route()
    document.documentElement.scrollTop = 0
    if (view === 'pulse' && pulseOrigin) {
      const { index, label, top, from, to } = pulseOrigin
      pulseOrigin = null
      drill = null
      if (from === rFrom && to === rTo) {
        const match = DR[index]?.label === label ? index : DR.findIndex((d) => d.label === label)
        document
          .querySelector<HTMLElement>('[data-dr="' + match + '"]')
          ?.focus({ preventScroll: true })
        document.documentElement.scrollTop = top
      }
    }
  })
  function syncNotice() {
    const offline = navigator.onLine === false,
      failed = accessStatus === 'error'
    const checking =
      authState === 'signed_in' &&
      location.hash === '#board' &&
      !boardReady &&
      grants?.board &&
      grants.board !== 'none'
    const box = $('syncNotice')
    box.hidden = !(offline || failed || checking)
    box.firstElementChild!.textContent = offline
      ? 'Offline · displayed information may be out of date.'
      : failed
        ? 'Some workspace data could not load.'
        : checking
          ? 'Loading tickets…'
          : ''
    getButton('retrySync').hidden = !failed || offline
  }
  getButton('retrySync').onclick = () => {
    if (auth?.currentUser()) session.retry()
  }
  addEventListener('online', syncNotice)
  addEventListener('offline', syncNotice)
  function updateConn() {
    if (authState === 'adapter_error') {
      $('conn').textContent = 'Connection failed'
      return
    }
    if (authState === 'unconfigured') {
      $('conn').textContent = 'Setup required'
      return
    }
    if (authState === 'loading') {
      $('conn').textContent = 'Connecting…'
      return
    }
    if (authState === 'signed_out') {
      $('conn').textContent = 'Signed out'
      return
    }
    if (reviewQueue && view === 'activity') {
      $('conn').textContent = 'Reviewer only'
      return
    }
    if (reviewQueue && view === 'access') {
      $('conn').textContent = 'Access review'
      return
    }
    if (accessStatus === 'verify') {
      $('conn').textContent = 'Verify email'
      return
    }
    if (accessStatus === 'pending') {
      $('conn').textContent = 'Awaiting approval'
      return
    }
    if (view === 'board' && canBoard === true) {
      $('conn').textContent =
        `${tickets.length} active tickets · live${!canEditBoard() ? ' · View only' : ''}`
      return
    }
    if (view === 'pulse' && canLog && (!logReady || leaveState === 'loading')) {
      $('conn').textContent = 'Updating Pulse…'
      return
    }
    if ((view === 'unplanned' || view === 'pulse') && canLog === true) {
      $('conn').textContent = logReady
        ? `${inRange(rFrom, rTo).length} entries · live${!canEditLog() ? ' · View only' : ''}`
        : 'Loading entries…'
      return
    }
    if (
      (MODE === 'board' && boardReady) ||
      (MODE === 'internal' && logReady) ||
      (MODE === 'auto' && boardReady && logReady)
    ) {
      $('conn').textContent = 'No access'
      return
    }
    $('conn').textContent = 'Checking access…'
  }
  const navLine = document.createElement('span')
  navLine.className = 'navLine'
  navLine.setAttribute('aria-hidden', 'true')
  let navMotion: Animation | null | undefined = null
  function syncNav() {
    const active = document.querySelector('nav a[data-v="' + view + '"]')
    if (!active || active === navLine.parentNode) return
    const start = navLine.getBoundingClientRect()
    navMotion?.cancel()
    navLine.parentElement?.removeAttribute('aria-current')
    active.setAttribute('aria-current', 'page')
    active.append(navLine)
    navMotion = start.width ? slideIndicator(navLine, start) : null
  }
  function render() {
    const start = performance.now()
    try {
      return renderView()
    } finally {
      const elapsed = performance.now() - start
      if (elapsed >= 100) diagnostics.record('render', elapsed)
    }
  }
  // Keep only the rendered report during a range switch. The new query still
  // starts from empty arrays, so calculations cannot combine two date windows.
  let displayedPulse: { session: DateSession | null; board: boolean | null; label: string } | null =
    null
  function holdPulse() {
    if (
      view !== 'pulse' ||
      authState !== 'signed_in' ||
      !canLog ||
      !grants?.pulse ||
      displayedPulse?.session !== dateSession ||
      displayedPulse?.board !== canBoard
    )
      displayedPulse = null
    const holding = !!displayedPulse && (!logReady || leaveState === 'loading')
    const status = $('pulseRefresh')
    const wasHolding = !status.hidden
    if (holding !== wasHolding) {
      status.hidden = !holding
      status.textContent = holding ? 'Updating · Showing ' + displayedPulse?.label : ''
      for (const id of ['band', 'capacityPlan', 'v-pulse']) {
        const region = $(id)
        region.toggleAttribute('inert', holding)
        if (holding) region.setAttribute('aria-busy', 'true')
        else region.removeAttribute('aria-busy')
      }
    }
    return holding
  }
  function renderView() {
    ops?.sync()
    syncNotice()
    toolsUI?.sync()
    plannerUI?.sync()
    if (view !== 'board' || !canBoard) stopArchive()
    performanceReport.checkAccess()
    if (view !== 'pulse' || !canBoard || !canLog || !logReady) delayed.stop()
    applyPreset()
    syncDates()
    syncRange()
    DR = []
    workspace?.sync()
    const holding = holdPulse()
    if (!holding) element('capacityPlan', HTMLDetailsElement).hidden = true
    if (authState !== 'signed_in' || !canLog) {
      $('rangeBar').hidden = true
      closeEditor()
    }
    $('tabActivity').hidden = $('tabAccess').hidden = !reviewQueue
    $('v-activity').hidden = !reviewQueue || view !== 'activity'
    if ($('v-activity').hidden && activity) {
      activity = null
      showActivityRows(null)
    }
    getButton('shortcutButton').hidden = getButton('signOutBtn').hidden = authState !== 'signed_in'
    if (authState !== 'signed_in' || !allowedViews().length) delete document.body.dataset.view
    if (authState !== 'signed_in') {
      $('tabBoard').hidden =
        $('tabUnpl').hidden =
        $('tabPulse').hidden =
        $('boardLink').hidden =
          true
      for (const v of ['board', 'unplanned', 'pulse']) $('v-' + v).hidden = true
      updateConn()
      band()
      return
    }
    const ok = allowedViews()
    if (!canEditBoard() && reminders) clearReminders()
    $('tabBoard').hidden = !ok.includes('board')
    $('tabUnpl').hidden = !ok.includes('unplanned')
    $('tabPulse').hidden = !ok.includes('pulse')
    if (MODE === 'internal' && CFG.boardUrl) {
      element('boardLink', HTMLAnchorElement).href = CFG.boardUrl
      $('boardLink').hidden = false
    } else {
      $('boardLink').hidden = true
    }
    if (!ok.length) {
      for (const v of ['board', 'unplanned', 'pulse']) $('v-' + v).hidden = true
      const done =
        (MODE === 'board' && boardReady) ||
        (MODE === 'internal' && logReady) ||
        (MODE === 'auto' && boardReady && logReady)
      if (done && MODE === 'internal' && canLog === false && !reviewQueue && grants) {
        $('v-unplanned').hidden = false
        $('unplLocked').hidden = false
        $('unplBody').hidden = true
      }
      updateConn()
      band()
      return
    }
    if (!ok.includes(view)) view = ok[0]!
    syncNav()
    for (const v of ['board', 'unplanned', 'pulse']) $('v-' + v).hidden = v !== view
    document.body.dataset.view = view
    if (view === 'unplanned') {
      $('unplLocked').hidden = canLog !== false
      $('unplBody').hidden = canLog === false
    }
    element('logf', HTMLFormElement).hidden = !canEditLog()
    syncDuplicate()
    getButton('openLog').hidden =
      !canEditLog() || element('logf', HTMLFormElement).classList.contains('open')
    $('unplBody').classList.toggle('readonly', !canEditLog())
    $('rangeBar').hidden = view === 'board' || view === 'access' || view === 'activity' || !canLog
    getButton('copySum').hidden = view !== 'pulse'
    if (canEditBoard()) renderReminders()
    const pending = canLog && (!logReady || leaveState === 'loading')
    for (const id of ['copyManagement', 'copySum', 'exportLog', 'copyLog'])
      getButton(id).disabled = !!pending
    if (!pending) renderCapacity()
    getButton('copyManagement').hidden = view !== 'pulse' || !canBoard
    updateConn()
    if (holding) return
    band()
    if (pending && ['pulse', 'unplanned'].includes(view)) {
      renderEntries(null)
      clearPulse()
      publish(null)
      $('reqList').replaceChildren()
      return
    }
    if (view === 'activity') {
      if (!activity) loadActivity()
      return
    }
    if (view === 'access') return
    if (view === 'board') renderBoard()
    else if (view === 'unplanned') renderLog()
    else {
      renderPulse()
      displayedPulse = { session: dateSession, board: canBoard, label: rangeText(rFrom, rTo) }
    }
  }

  /* ranges */
  /* Public holidays bar. Ahead: the next one with the days off joined to it, only for periods that include today.
   Passed: only for a finished period, the ones inside it, with any hours still logged on them. */
  const holNames = (h: string[]) =>
    h.length < 3
      ? h.map((s) => `<b>${esc(fd(s))}</b>, ${esc(HOL[s])}`).join(' and ')
      : `<b>${esc(dspan(h[0]!, h.at(-1)!))}</b>, ${esc([...new Set(h.map((s) => HOL[s]!.replace(' (joint holiday)', '')))].join(' and '))}`
  // holidays with no working day between them belong together, such as the whole Idul Fitri break
  const holRun = (s: string) => {
    let e = s
    while (!isWork(shift(e, 1))) e = shift(e, 1)
    return { h: holidaysIn(s, e), e }
  }
  function holidaysAhead(within?: number) {
    const t = today()
    if (!within && rTo < t) return ''
    const all = Object.keys(HOL).sort(),
      nx = all.find((s) => s >= t)
    if (within && (!nx || nx > shift(t, within))) return ''
    if (!nx) return ''
    const r = holRun(nx)
    return `${nx === t ? 'Today' : 'Next holiday'} · ${holNames(r.h)}`
  }
  function holidaysPassed() {
    if (rTo >= today()) return ''
    const h = holidaysIn(rFrom, rTo)
    if (!h.length) return ''
    const g = []
    for (let i = 0; i < h.length;) {
      const r = holRun(h[i]!).h.filter((s) => s <= rTo)
      g.push(r)
      i += r.length
    }
    const E = counted(logs.filter((l) => h.includes(l.date)))
    const list =
      g.length <= 3
        ? g.map(holNames).join('; ')
        : `<b>${h.length} public holidays</b>, the latest ${holNames(g.at(-1)!).replace(/<\/?b>/g, '')}`
    return `${list}${E.length ? ` · ${H(sum(E))} logged` : ''}`
  }
  // the Sprint board only mentions a holiday in the week before it
  function holidayBar(board?: boolean) {
    const x = board ? holidaysAhead(7) : holidaysAhead() || holidaysPassed()
    return x ? `<div class="hbar" role="note" aria-label="Public holidays"><p>${x}</p></div>` : ''
  }
  function presetRange(k: string): [string, string] {
    const t = pd(today()),
      d = new Date(t)
    const mon = (x: Date) => {
      x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
      return x
    }
    if (k === 'week') return [ymd(mon(d)), today()]
    if (k === 'lastweek') {
      mon(d)
      d.setDate(d.getDate() - 7)
      const e = new Date(d)
      e.setDate(e.getDate() + 6)
      return [ymd(d), ymd(e)]
    }
    if (k === 'month') return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), today()]
    if (k === '30d') {
      d.setDate(d.getDate() - 29)
      return [ymd(d), today()]
    }
    const first =
      firstLog ||
      logs
        .map((l) => l.date)
        .filter(Boolean)
        .sort()[0] ||
      today()
    const start = k === 'all' && view === 'pulse' ? performanceReport.earliest(first) : first
    return [start, today()]
  }
  function applyPreset() {
    if (!['custom', 'weeks', 'months', 'blocks'].includes(rPreset))
      [rFrom, rTo] = presetRange(rPreset)
    if (!rFrom || !rTo) [rFrom, rTo] = presetRange('week')
    if (rFrom > rTo) [rFrom, rTo] = [rTo, rFrom]
  }
  const HOL = runtime.HOLIDAYS || {},
    HOLY = runtime.HOLIDAY_YEARS || []
  const isWork = (s: string) => {
    const w = pd(s).getDay()
    return w > 0 && w < 6 && !HOL[s]
  }
  // Working days: Monday to Friday, without the public holidays in holidays.js
  function workdaysFrom(from: string, to?: string) {
    let n = 0
    for (let s = from, e = to || today(); s <= e; s = shift(s, 1)) if (isWork(s)) n++
    return n
  }
  const holidaysIn = (from: string, to: string) =>
    Object.keys(HOL)
      .filter((s) => s >= from && s <= to)
      .sort()
  function holidayNote(from: string, to: string) {
    const h = holidaysIn(from, to),
      miss = []
    for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) if (!HOLY.includes(y)) miss.push(y)
    return (
      (h.length ? `${plural(h.length, 'public holiday')} taken out.` : '') +
      (miss.length ? ` Public holidays for ${miss.join(', ')} are not in the list yet.` : '')
    )
  }
  const shift = (s: string, n: number) => {
    const d = pd(s)
    d.setDate(d.getDate() + n)
    return ymd(d)
  }
  // "1–23 Dec", "28 Nov – 3 Dec"; the year only when it isn't this one
  function dspan(a: string, b: string) {
    const f = (s: string, o: Intl.DateTimeFormatOptions) => pd(s).toLocaleDateString('en-GB', o),
      y: Intl.DateTimeFormatOptions =
        b.slice(0, 4) === today().slice(0, 4) && a.slice(0, 4) === b.slice(0, 4)
          ? {}
          : { year: 'numeric' },
      dm: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', ...y }
    return a === b
      ? f(a, dm)
      : a.slice(0, 7) === b.slice(0, 7)
        ? +a.slice(8) + '–' + f(b, dm)
        : f(a, dm) + ' – ' + f(b, dm)
  }
  // the same stretch one period earlier, so a half-finished week is compared with half a week
  function prevRange(): [string, string] | null {
    if (rPreset === 'all') return null
    if (rPreset === 'months') {
      const d = pd(rFrom)
      return [ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), shift(rFrom, -1)]
    }
    if (rPreset === 'month') {
      const d = pd(rFrom),
        y = d.getFullYear(),
        m = d.getMonth(),
        last = new Date(y, m, 0).getDate()
      return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m - 1, Math.min(last, +rTo.slice(8))))]
    }
    const n =
      rPreset === 'week' || rPreset === 'lastweek'
        ? 7
        : Math.round((pd(rTo).getTime() - pd(rFrom).getTime()) / 864e5) + 1
    return [shift(rFrom, -n), shift(rTo, -n)]
  }
  const inRange = (from: string, to: string) => logs.filter((l) => l.date >= from && l.date <= to)
  // entries longer than a working day are usually elapsed time; leave them out of totals until someone confirms them
  const longQ = (l: Pick<WorkLog, 'minutes' | 'longOk'>) => (+l.minutes || 0) > DAY && !l.longOk
  const counted = (L: Entry[]) => L.filter((l) => !longQ(l))
  const presetGroup = $('rangeBar').querySelector<HTMLElement>('.seg')!
  const presetButtons = [...presetGroup.querySelectorAll('button')]
  const selection = document.createElement('span')
  let presetMotion: Animation | null | undefined = null
  selection.className = 'selection'
  selection.setAttribute('aria-hidden', 'true')
  // Stepped calendar periods are fixed dates. Returning to a live preset restores its rolling behavior.
  function adjacentPeriod(direction: number): [string, string, string] | null {
    if (rPreset === 'all') return null
    if (['week', 'lastweek', 'weeks'].includes(rPreset)) {
      const from = shift(rFrom, 7 * direction)
      for (const preset of ['week', 'lastweek']) {
        const [start, end] = presetRange(preset)
        if (from === start) return [preset, start, end]
      }
      return ['weeks', from, shift(from, 6)]
    }
    if (rPreset === 'month' || rPreset === 'months') {
      const date = pd(rFrom),
        year = date.getFullYear(),
        month = date.getMonth() + direction
      const from = ymd(new Date(year, month, 1))
      if (from === presetRange('month')[0]) return ['month', from, today()]
      return ['months', from, ymd(new Date(year, month + 1, 0))]
    }
    const days = Math.round((pd(rTo).getTime() - pd(rFrom).getTime()) / 864e5) + 1
    const from = shift(rFrom, direction * days),
      to = shift(rTo, direction * days)
    const rolling = rPreset === '30d' || rPreset === 'blocks'
    return [rolling ? (to === today() ? '30d' : 'blocks') : 'custom', from, to]
  }
  const periodLabel = $('periodLabel'),
    editor = element('rangeEditor', HTMLFormElement)
  const dateStart = editor.querySelector<HTMLInputElement>('.rfrom')!,
    dateEnd = editor.querySelector<HTMLInputElement>('.rto')!
  function rangeText(from: string, to: string) {
    const span = dspan(from, to)
    return from.slice(0, 4) === to.slice(0, 4) && to.slice(0, 4) === today().slice(0, 4)
      ? span + ' ' + to.slice(0, 4)
      : span
  }
  function syncNavigation() {
    const label = rangeText(rFrom, rTo)
    if (periodLabel.textContent !== label) periodLabel.textContent = label
    getButton('chooseDates').setAttribute('aria-label', 'Choose dates, ' + label)
    for (const [button, dir] of [
      [getButton('prevPeriod'), -1],
      [getButton('nextPeriod'), 1],
    ] as const) {
      const target = adjacentPeriod(dir)
      const valid = target && /^\d{4}-/.test(target[1]) && /^\d{4}-/.test(target[2])
      button.disabled = !valid
      const name = dir < 0 ? 'Previous period' : 'Next period'
      button.title = valid ? name + ' · ' + rangeText(target[1], target[2]) : name
      button.setAttribute('aria-label', button.title)
    }
  }
  function closeEditor() {
    editor.hidden = true
    getButton('chooseDates').setAttribute('aria-expanded', 'false')
  }
  function stepPeriod(dir: number) {
    const next = adjacentPeriod(dir)
    if (!next) return
    const start = selection.getBoundingClientRect()
    ;[rPreset, rFrom, rTo] = next
    saveRange()
    presetMotion = slideIndicator(selection, start)
    if (periodLabel.animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      periodLabel.getAnimations().forEach((a) => a.cancel())
      periodLabel.animate(
        [
          { transform: 'translateX(' + dir * 8 + 'px)', opacity: 0.45 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 180, easing: 'ease-out' },
      )
    }
  }
  getButton('prevPeriod').onclick = () => stepPeriod(-1)
  getButton('nextPeriod').onclick = () => stepPeriod(1)
  getButton('chooseDates').onclick = () => {
    if (!editor.hidden) {
      closeEditor()
      return
    }
    dateStart.value = rFrom
    dateEnd.value = rTo
    dateEnd.setCustomValidity('')
    editor.hidden = false
    getButton('chooseDates').setAttribute('aria-expanded', 'true')
    dateStart.focus()
  }
  function cancelDates() {
    closeEditor()
    getButton('chooseDates').focus()
  }
  getButton('cancelDates').onclick = cancelDates
  editor.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancelDates()
    }
  }
  editor.oninput = () => dateEnd.setCustomValidity('')
  editor.onsubmit = (e) => {
    e.preventDefault()
    if (dateStart.value > dateEnd.value) {
      dateEnd.setCustomValidity('Choose an end date on or after the start date.')
      dateEnd.reportValidity()
      return
    }
    rPreset = 'custom'
    rFrom = dateStart.value
    rTo = dateEnd.value
    saveRange()
    getButton('chooseDates').focus()
  }
  selectField('quickPeriod').onchange = () => {
    const button = presetButtons.find((b) => b.dataset.preset === selectField('quickPeriod').value)
    if (button) selectPreset(button)
    else {
      syncRange()
      if (editor.hidden) getButton('chooseDates').click()
    }
  }
  function syncRange() {
    selectField('quickPeriod').value = PRESETS.some(([k]) => k === rPreset) ? rPreset : ''
    const selected = presetButtons.find((b) => b.dataset.preset === rPreset)
    for (const button of presetButtons)
      button.setAttribute('aria-pressed', String(button === selected))
    if (selection.parentNode !== (selected || null)) {
      presetMotion?.cancel()
      presetMotion = null
      if (selected) selected.append(selection)
      else selection.remove()
    }
    syncNavigation()
  }
  function saveRange() {
    closeEditor()
    logList.resetPage()
    render()
    LS.set('range', { p: rPreset, f: rFrom, t: rTo })
  }
  function selectPreset(button: HTMLButtonElement) {
    closeEditor()
    if (button.dataset.preset === rPreset) return
    // Measure the current, possibly mid-flight position before updating the report.
    const start = selection.getBoundingClientRect()
    rPreset = button.dataset.preset ?? 'custom'
    saveRange()
    presetMotion = slideIndicator(selection, start)
  }
  function slideIndicator(element: HTMLElement, start: DOMRect) {
    if (!element.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const end = element.getBoundingClientRect()
    if (!end.width) return
    const from = start.width
      ? {
          transform: `translate(${start.left - end.left}px,${start.top - end.top}px) scaleX(${start.width / end.width})`,
        }
      : { opacity: 0 }
    return element.animate([from, { transform: 'none', opacity: 1 }], {
      duration: 260,
      easing: 'cubic-bezier(.2,.8,.2,1)',
    })
  }
  presetGroup.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return
    const button = e.target.closest<HTMLButtonElement>('[data-preset]')
    if (button) selectPreset(button)
  })
  presetGroup.addEventListener('keydown', (e) => {
    if (!(e.target instanceof HTMLButtonElement)) return
    const i = presetButtons.indexOf(e.target)
    if (i < 0 || e.ctrlKey || e.altKey || e.metaKey) return
    const n = presetButtons.length
    const keys: Record<string, number> = {
      ArrowRight: (i + 1) % n,
      ArrowLeft: (i + n - 1) % n,
      Home: 0,
      End: n - 1,
    }
    const next = keys[e.key]
    if (next === undefined) return
    e.preventDefault()
    presetButtons[next]!.focus()
    selectPreset(presetButtons[next]!)
  })
  addEventListener('hashchange', closeEditor)

  /* top band */
  function boardHealth(list: Ticket[]) {
    const c: Record<keyof typeof HEALTH, Ticket[]> = {
      fresh: [],
      due: [],
      wait: [],
      blocked: [],
      done: [],
    }
    list.forEach((t) => {
      const h = health(t)
      if (c[h]) c[h].push(t)
    })
    return c
  }
  function healthBar(c: ReturnType<typeof boardHealth>) {
    const order = ['fresh', 'due', 'blocked'] as const
    return `<div class="sbar">${order
      .filter((k) => c[k].length)
      .map(
        (k) =>
          `<i style="flex-grow:${c[k].length};flex-basis:0;background:${HEALTH[k].c}" data-tip="${esc(
            HEALTH[k].l +
              ': ' +
              c[k].length +
              '\n' +
              c[k]
                .slice(0, 8)
                .map((t) => '#' + t.no + ' ' + pname(t.pic))
                .join('\n'),
          )}"></i>`,
      )
      .join('')}</div>
  <div class="leg">${order.map((k) => `<span><i class="dot" style="background:${HEALTH[k].c}"></i><b>${c[k].length}</b> ${HEALTH[k].l}</span>`).join('')}<span class="muted">${c.wait.length} waiting</span></div>`
  }
  let pulseOrigin: { index: number; label: string; top: number; from: string; to: string } | null =
    null
  const dr = (label: string, test: (l: Entry) => boolean) => DR.push({ label, test }) - 1
  const pct = (a: number, b: number) => {
    if (!b) return '–'
    const p = (a / b) * 100
    return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'
  }
  const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's')
  const typeParts = (E: WorkLog[]) =>
    TYPES.map((t) => ({ t, m: sum(E.filter((l) => l.type === t.n)) }))
  const typeTip = (E: WorkLog[]) =>
    typeParts(E)
      .filter((p) => p.m)
      .map((p) => p.t.n + ': ' + H(p.m))
      .join('\n')
  // A person/date has a single shared leave record, even after overlapping edits.
  let leave: Leave[] = [],
    leaveState = 'loading'
  function capacity(from: string, to: string, leaveRows = leave) {
    const people = []
    for (const p of PEOPLE) {
      let base = 0,
        off = 0,
        internal = false
      for (const [i, x] of p.periods.entries()) {
        const next = p.periods[i + 1]?.since
        if (!x.active || x.team !== 'Internal' || x.since > to || (next && next <= from)) continue
        const start = x.since > from ? x.since : from,
          end = next && next <= to ? shift(next, -1) : to
        if (start > end) continue
        internal = true
        base += workdaysFrom(start, end) * x.minutes
      }
      if (!internal) continue
      for (const l of leaveRows) {
        if (
          l.person !== p.id ||
          l.date < from ||
          l.date > to ||
          ymd(pd(l.date)) !== l.date ||
          !isWork(l.date)
        )
          continue
        const x = effective(p, l.date)
        if (x?.active && x.team === 'Internal') off += (l.minutes * x.minutes) / DAY
      }
      people.push({ name: p.n, leave: off, available: base - off })
    }
    return {
      people,
      total: people.reduce((n, p) => n + p.available, 0),
      leave: people.reduce((n, p) => n + p.leave, 0),
    }
  }
  function renderCapacity() {
    element('capacityPlan', HTMLDetailsElement).hidden =
      !canLog || !['pulse', 'unplanned'].includes(view)
    if (element('capacityPlan', HTMLDetailsElement).hidden) return
    const { people, total } = capacity(rFrom, rTo),
      L = counted(inRange(rFrom, rTo))
    const ready = leaveState === 'ready',
      editable = canEditLog() && ready
    $('capacityTitle').textContent =
      `Team capacity · ${H(total)} available` + (ready ? '' : ' · leave ' + leaveState)
    $('capacityNote').textContent =
      `${dspan(rFrom, rTo)} · Internal team · working days` +
      (ready ? '' : ' · Personal leave unavailable')
    showCapacity(
      people.map((p) => {
        const m = sum(L.filter((l) => l.by === p.name))
        return {
          id: p.name,
          name: reportLabel(p.name),
          leave: ready ? H(p.leave) : '–',
          available: H(p.available),
          used: H(m) + (p.available ? ' · ' + pct(m, p.available) : ''),
        }
      }),
    )
    element('leaveForm', HTMLFormElement).hidden = !editable || !INTERNAL.length
    showLeaveResult()
    if (!field('leaveFrom').value) field('leaveFrom').value = field('leaveTo').value = today()
    $('leaveHint').textContent = editable ? 'Replaces existing leave on working days.' : ''
    const rows = leave.filter((l) => l.date >= rFrom && l.date <= rTo && isWork(l.date))
    $('leaveList').textContent = rows.length
      ? rows
          .map(
            (l) =>
              l.date +
              ' · ' +
              (byId(l.person)?.n || l.person) +
              ' · ' +
              (l.minutes === 480 ? 'Full day' : 'Half day'),
          )
          .join('\n')
      : ''
    $('leaveList').style.whiteSpace = 'pre-line'
  }
  let leaveRequest: object | null = null,
    leaveResult: Notice | null = null
  function showLeaveResult() {
    const result = leaveResult
    const outside = result?.dates?.some((date) => date < rFrom || date > rTo)
    $('leaveResult').textContent =
      (result?.text || '') + (outside ? ' Some dates are outside the report range.' : '')
    $('leaveResult').style.color = result?.error ? 'var(--bad)' : 'var(--ink)'
    getButton('showLeaveDates').hidden = !outside
  }
  function leaveMessage(text: string, error = false, dates: string[] | null = null) {
    leaveResult = { text, error, dates }
    showLeaveResult()
  }
  getButton('showLeaveDates').onclick = () => {
    if (!leaveResult?.dates) return
    rPreset = 'custom'
    rFrom = leaveResult.dates[0]!
    rTo = leaveResult.dates.at(-1)!
    saveRange()
  }
  element('leaveForm', HTMLFormElement).addEventListener('input', () => {
    if (!leaveRequest) leaveMessage('')
  })
  field('leaveFrom').addEventListener('change', () => {
    field('leaveTo').value = field('leaveFrom').value
  })
  element('leaveForm', HTMLFormElement).addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!canEditLog() || leaveState !== 'ready' || leaveRequest) return
    const from = field('leaveFrom').value,
      to = field('leaveTo').value,
      person = selectField('leavePerson').value,
      minutes = +selectField('leaveMinutes').value
    if (
      !from ||
      !to ||
      from.length !== 10 ||
      to.length !== 10 ||
      from > to ||
      pd(to).getTime() - pd(from).getTime() > 365 * 864e5
    ) {
      leaveMessage('Choose a valid range of up to one year.', true)
      return
    }
    const dates = []
    for (let s = from; ; s = shift(s, 1)) {
      if (isWork(s)) dates.push(s)
      if (s === to) break
    }
    if (!dates.length) {
      const reason =
        from === to && HOL[from]
          ? HOL[from] + ' is a holiday.'
          : 'This range contains only weekends or holidays.'
      leaveMessage(reason + ' Choose a working day. No changes made.', true)
      return
    }
    const member = byId(person),
      duration = minutes === 480 ? 'Full day' : 'Half day'
    if (
      !member ||
      (minutes &&
        dates.some((d) => {
          const x = effective(member, d)
          return !x?.active || x.team !== 'Internal'
        }))
    ) {
      leaveMessage('Choose dates when this member was active and Internal.', true)
      return
    }
    const saved = new Map(leave.filter((l) => l.person === person).map((l) => [l.date, l.minutes]))
    const changed = dates.filter((date) => (saved.get(date) || 0) !== minutes)
    const label = member.n + ' · ' + dspan(from, to)
    if (!changed.length) {
      leaveMessage(
        label +
          (minutes
            ? ' already has ' + duration + ' leave per working day.'
            : ' has no leave to clear.'),
        false,
        dates,
      )
      return
    }
    const action = minutes ? 'Set ' + duration + ' leave per working day' : 'Clear leave'
    if (
      !confirm(
        `${action} for ${member.n} from ${from} through ${to}? ${plural(changed.length, 'working day')} will change.`,
      )
    )
      return
    const request = (leaveRequest = {})
    const button = getButton('saveLeave')
    button.disabled = true
    button.textContent = 'Saving…'
    leaveMessage('Waiting for Firestore to confirm changes for ' + label + '…')
    try {
      const change = await db.setLeave(person, changed, minutes)
      if (request !== leaveRequest) return
      leaveMessage(
        label +
          ' · ' +
          (minutes ? duration + ' leave per working day saved.' : 'Leave cleared.') +
          ' ' +
          plural(changed.length, 'working day') +
          ' updated.',
        false,
        dates,
      )
      if (change)
        offerUndo(change, label + ' · Leave ' + (minutes ? 'updated' : 'cleared'), leaveResult)
    } catch (err) {
      if (request !== leaveRequest) return
      const denied = String(errorCode(err) || '').endsWith('permission-denied')
      leaveMessage(
        denied
          ? 'Firestore denied this change. Check Unplanned work edit access and the published leave rules.'
          : 'Could not save leave (' +
              (errorCode(err) || 'connection error') +
              '). Check your connection and retry.',
        true,
      )
    } finally {
      if (request === leaveRequest) {
        leaveRequest = null
        button.disabled = false
        button.textContent = 'Apply'
      }
    }
  })

  function periodFacts() {
    const A = inRange(rFrom, rTo),
      L = counted(A),
      min = sum(L),
      wd = workdaysFrom(rFrom, rTo),
      cap = capacity(rFrom, rTo).total
    const pr = prevRange(),
      first = firstLog || logs.reduce((a, l) => (l.date && l.date < a ? l.date : a), '9999')
    let prev = null
    if (pr && first <= pr[0]) {
      const P = counted(inRange(...pr))
      prev = { span: dspan(...pr), L: P, min: sum(P), wd: workdaysFrom(...pr) }
    }
    return { A, L, min, wd, cap, prev, long: A.filter(longQ) }
  }
  function reportPeriod() {
    return {
      rFrom,
      rTo,
      capacity,
      H,
      pct,
      plural,
      reportLabel,
      slabel,
      pname,
      typeParts,
      typeTip,
      dr,
      pd,
      pad,
      ymd,
      fd,
      workdaysFrom,
      chartEnd,
      holidaysIn,
      HOL,
      teamSize: INTERNAL.length,
      today,
    }
  }
  function summaryForPeriod() {
    return pulseSummary({
      ...reportPeriod(),
      facts: periodFacts(),
      firstLog,
      logs,
      rPreset,
      shift,
      isWork,
      counted,
      inRange,
      holidayBar,
      holidayNote,
      leaveState,
      leave: capacity(rFrom, rTo).leave,
      esc,
      longQ,
      dspan,
    })
  }
  function breakdown(list: Entry[]) {
    const parts = TYPES.map((t) => ({ ...t, minutes: sum(list.filter((l) => l.type === t.n)) }))
    const current = selectField('l_fty').value
    return `<div class="mix" role="group" aria-label="Filter work log by type">
    <div class="mixTrack" aria-hidden="true">${parts
      .filter((t) => t.minutes)
      .map((t) => `<i style="flex:${t.minutes};background:var(${t.v})"></i>`)
      .join('')}</div>
    <div class="mixKeys">${parts.map((t) => `<button type="button" data-kind="${t.n}" aria-pressed="${current === t.n}"><i class="dot" style="background:var(${t.v})"></i>${t.n} <b>${H(t.minutes)}</b></button>`).join('')}</div>
  </div>`
  }
  $('band').addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return
    const key = e.target.closest<HTMLButtonElement>('[data-kind]')
    if (!key) return
    const field = selectField('l_fty')
    field.value = field.value === key.dataset.kind ? '' : (key.dataset.kind ?? '')
    field.dispatchEvent(new Event('change'))
  })
  let showBreakdown = false
  function logBand() {
    const { L, min, long } = periodFacts()
    return `<div class="workTotal"><div class="hours"><strong>${H(min)}</strong><span>${plural(L.length, 'request')}</span></div>
  <details id="logBreakdown"${showBreakdown ? ' open' : ''}><summary>Breakdown</summary>${breakdown(L)}</details></div>
  <div class="periodFoot">${holidayBar()}${grants?.pulse ? '<a href="#pulse">View in Pulse</a>' : ''}</div>
  ${long.length ? `<details class="warnline"${warnOpen ? ' open' : ''}><summary><b>${long.length} ${long.length > 1 ? 'entries are' : 'entry is'} not counted (${H(sum(long))}).</b> Over 8h usually means elapsed time. Check the hours.</summary><div class="wls">${long.map((l) => `<div class="wrow"><span>${esc(l.desc)}, ${esc(fd(l.date))}, ${esc(l.by)}, <b>${H(+l.minutes)}</b></span>${canEditLog() ? `<button type="button" class="wl" data-log="${esc(l.id)}">Fix hours</button><button type="button" class="ok" data-ok="${esc(l.id)}">Hours are right</button>` : ''}</div>`).join('')}</div></details>` : ''}`
  }
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return
    const b = e.target.closest<HTMLButtonElement>('[data-dr]')
    if (!b) return
    drill = DR[Number(b.dataset.dr)] || null
    if (!drill) return
    const source = drill
    const index = Number(b.dataset.dr)
    if (source.test !== longQ)
      drill = { label: source.label, test: (l) => !longQ(l) && source.test(l) }
    pulseOrigin = {
      index,
      label: source.label,
      top: document.documentElement.scrollTop,
      from: rFrom,
      to: rTo,
    }
    clearFilters()
    location.hash = 'unplanned'
    setTimeout(() => {
      if (view !== 'unplanned') return
      $('logHead').focus({ preventScroll: true })
      $('logHead').scrollIntoView({ block: 'start' })
    }, 60)
  })
  $('band').addEventListener(
    'toggle',
    (e) => {
      if (e.target instanceof HTMLDetailsElement && e.target.matches('.warnline'))
        warnOpen = e.target.open
    },
    true,
  )
  $('band').addEventListener(
    'toggle',
    (e) => {
      if (e.target instanceof HTMLDetailsElement && e.target.id === 'logBreakdown')
        showBreakdown = e.target.open
    },
    true,
  )
  function band() {
    const b = $('band')
    const showAuth =
      authState !== 'signed_in' ||
      (!reviewQueue &&
        !allowedViews().length &&
        ((boardReady && logReady) || accessStatus === 'verify' || accessStatus === 'error'))
    renderAuth(
      showAuth
        ? {
            phase: authState,
            access: accessStatus,
            email: authEmail,
            auth,
            retry: authState === 'adapter_error' ? boot : session.retry,
            verify: session.verify,
            request: () => db.requestAccess(),
          }
        : null,
    )
    if (!showAuth && reviewQueue && view === 'access') {
      b.replaceChildren()
      showReview({
        queue: reviewQueue,
        people: PEOPLE,
        teamState,
        hours: H,
        edit: editMember,
        toast,
        save: async (record, permissions, memberId) => {
          if (!reviewQueue?.includes(record)) throw Error('Review changed')
          await db.reviewAccess(record.uid, permissions, record.team, memberId)
        },
      })
      return
    }
    showAccess(null)
    if (showAuth) {
      b.replaceChildren()
      return
    }
    if (reviewQueue && view === 'activity') {
      b.innerHTML =
        '<div class="bhead"><b>Activity history</b><span>Jakarta time (WIB)</span></div>'
      return
    }
    if (!allowedViews().length) {
      b.innerHTML = '<div class="bhead"><b>–</b><span>Checking access…</span></div>'
      return
    }
    if (view !== 'board' && canLog) {
      if (!logReady || leaveState === 'loading') {
        b.innerHTML = '<div class="bhead"><b>–</b><span>loading entries…</span></div>'
        return
      }
      b.innerHTML = view === 'pulse' ? summaryForPeriod().band() : logBand()
      return
    }
    if (!boardReady) {
      b.innerHTML = '<div class="bhead"><b>–</b><span>loading tickets…</span></div>'
      return
    }
    const c = boardHealth(tickets.filter((t) => !isClosed(t)))
    const act = c.fresh.length + c.due.length + c.blocked.length
    const need = c.due.length + c.blocked.length
    b.replaceChildren()
    $('boardReport').innerHTML =
      `${holidayBar(true)}<div class="bhead"><b>${need || 'All clear'}</b><span>${need ? (need === 1 ? 'ticket needs attention' : 'tickets need attention') : `${plural(act, 'ticket')} tracked`}</span></div>${healthBar(c)}
  <details class="how"><summary>Check-in rules</summary>Update Development and SIT tickets every two working days. Notes, stage moves and blocker changes count. Weekends and holidays are skipped. Blocked tickets count in any active stage.</details>`
  }

  /* board */
  // Per-account preferences on this device. Never use log attribution as a ticket assignment.
  let reminderNames: string[] = [],
    reminders:
      (ReturnType<typeof reminderSession> & { alert?: Notification | null; sent?: string }) | null =
      null
  applyRoster(directory)
  function clearReminders() {
    reminders?.alert?.close()
    reminders = null
    element('checkIns', HTMLDetailsElement).hidden = true
    element('checkIns', HTMLDetailsElement).open = false
    $('checkInSummary').textContent = $('reminderNote').textContent = ''
    showReminders(null)
    selectField('remindFor').value = ''
    field('desktopAlerts').checked = false
  }
  function reminderSession(user: Identity) {
    const key = 'reminders.' + user.uid
    const guess = linkedMember ? byId(linkedMember)?.n : rosterMatch(user, reminderNames)
    const id = LS.get(key + '.person', person(guess).id)
    const saved = id === 'off' ? id : (byId(id)?.n ?? '')
    return {
      key,
      person: reminderNames.includes(saved) || saved === 'off' ? saved : '',
      snooze: LS.get(key + '.snooze', ''),
      desktop: LS.get<boolean>(key + '.desktop', false) === true,
      opened: '',
    }
  }
  function renderReminders() {
    const user = auth?.currentUser()
    if (!canEditBoard() || !user?.emailVerified) {
      clearReminders()
      return
    }
    if (!reminders || reminders.key !== 'reminders.' + user.uid) {
      clearReminders()
      reminders = reminderSession(user)
    }
    const state = reminders,
      person = state.person,
      day = today()
    const active = reminderNames.includes(person)
    const paused = state.snooze === day
    const due = active
      ? tickets
          .filter((t) => {
            if (t.pic !== person || isClosed(t)) return false
            if (t.blocked) return !t.updatedOn || wdays(t.updatedOn) >= 2
            return health(t) === 'due'
          })
          .sort(
            (a, b) =>
              Number(!!b.blocked) - Number(!!a.blocked) ||
              (a.updatedOn || '').localeCompare(b.updatedOn || ''),
          )
      : []
    const urgent = due.filter((t) => t.blocked || !t.updatedOn || wdays(t.updatedOn) >= 4)
    const notify = due.length > 0 && isWork(day) && !paused
    const box = element('checkIns', HTMLDetailsElement)
    box.hidden = view !== 'board' && !notify
    box.classList.toggle('pending', notify)
    // Keep keyboard order consistent with the placement of routine settings.
    const anchor = notify ? element('capacityPlan', HTMLDetailsElement) : $('v-board')
    if (notify && box.nextElementSibling !== anchor) anchor.before(box)
    if (!notify && box.previousElementSibling !== anchor) anchor.after(box)
    const title = !active
      ? person === 'off'
        ? 'Check-in reminders off'
        : 'Check-in reminders'
      : `${person} · ${plural(due.length, 'check-in')} due` +
        (paused ? ' · snoozed' : !isWork(day) ? ' · non-working day' : '')
    $('checkInSummary').textContent = title
    selectField('remindFor').value = person
    getButton('snooze').hidden = !active || !isWork(day) || (!due.length && !paused)
    getButton('snooze').textContent = paused ? 'Resume reminders' : 'Snooze today'
    $('desktopLabel').hidden = !active || !window.Notification || !window.isSecureContext
    field('desktopAlerts').checked = state.desktop
    $('reminderNote').textContent = active
      ? 'Check in every two working days on development, SIT and blocked tickets.'
      : 'Select your name to enable reminders.'
    showReminders(
      due.map((t) => ({
        ticket: t,
        detail:
          (urgent.includes(t) ? 'Priority · ' : '') +
          (t.blocked ? 'Blocked · ' : '') +
          slabel(t.status) +
          ' · ' +
          (t.updatedOn
            ? plural(wdays(t.updatedOn), 'working day') + ' since check-in'
            : 'No check-in'),
      })),
    )
    if (!notify) {
      state.alert?.close()
      state.alert = null
      if (state.opened) box.open = false
      state.opened = ''
      return
    }
    if (state.opened !== day) {
      box.open = true
      state.opened = day
    }
    if (
      !state.desktop ||
      window.Notification?.permission !== 'granted' ||
      state.sent === day ||
      LS.get(state.key + '.sent', '') === day
    )
      return
    try {
      const alert = new Notification('Marvel Ops', {
        body:
          plural(due.length, 'ticket') +
          ' due for check-in' +
          (urgent.length ? ' · ' + urgent.length + ' priority' : ''),
        tag: 'marvel-check-ins',
      })
      state.alert = alert
      state.sent = day
      LS.set(state.key + '.sent', day)
      alert.onclick = () => {
        if (reminders === state && canEditBoard()) {
          window.focus()
          box.open = true
          box.scrollIntoView({ block: 'center' })
        }
        alert.close()
      }
    } catch {
      setDesktop(false)
      toast('Desktop alerts unavailable. In-app reminders are still on.')
    }
  }
  $('reminderRows').addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return
    const id = e.target.closest<HTMLButtonElement>('[data-ticket]')?.dataset.ticket
    if (canEditBoard() && id && tickets.some((t) => t.id === id && t.pic === reminders?.person))
      openT(id)
  })
  selectField('remindFor').addEventListener('change', () => {
    if (!reminders) return
    reminders.alert?.close()
    reminders.alert = null
    reminders.person = selectField('remindFor').value
    reminders.opened = reminders.snooze = ''
    LS.set(reminders.key + '.person', person(reminders.person).id || reminders.person)
    LS.set(reminders.key + '.snooze', '')
    if (!reminderNames.includes(reminders.person)) setDesktop(false)
    renderReminders()
  })
  getButton('snooze').onclick = () => {
    if (!reminders) return
    reminders.snooze = reminders.snooze === today() ? '' : today()
    LS.set(reminders.key + '.snooze', reminders.snooze)
    renderReminders()
  }
  function setDesktop(on: boolean) {
    if (!reminders) return
    reminders.desktop = on
    LS.set(reminders.key + '.desktop', on)
    field('desktopAlerts').checked = on
    if (!on) {
      reminders.alert?.close()
      reminders.alert = null
    }
  }
  field('desktopAlerts').addEventListener('change', async () => {
    const state = reminders
    if (!state) return
    if (!field('desktopAlerts').checked) {
      setDesktop(false)
      return
    }
    let allowed = false
    try {
      allowed = (await Notification.requestPermission()) === 'granted'
    } catch {}
    if (state !== reminders || !field('desktopAlerts').checked) return
    setDesktop(allowed)
    if (!allowed) toast('Desktop alerts are blocked. In-app reminders are still on.')
    renderReminders()
  })
  let reminderDay = today()
  function checkNewDay() {
    if (reminderDay === today()) return
    reminderDay = today()
    if (canBoard) render()
  }
  setInterval(checkNewDay, 60000)
  document.addEventListener('visibilitychange', checkNewDay)

  function mineName() {
    const user = auth?.currentUser()
    if (!user) return
    const active = PEOPLE.filter((p) => p.active)
    const suggested =
      linkedMember ||
      active.find(
        (p) =>
          p.n ===
          rosterMatch(
            user,
            active.map((p) => p.n),
          ),
      )?.id
    return active.find((p) => p.id === LS.get('workspace.' + user.uid, suggested))?.n
  }
  const writes = { db: () => db, tickets: () => tickets, today, canEditBoard, offerUndo, saveError }
  const boardSession = createBoardSession({
    stages: archiveStages,
    normalize: ticketRow,
    readOnce: concurrentReads<Ticket[]>(),
    publish: (rows) => {
      canBoard = boardReady = true
      tickets = rows
      route()
    },
    failed: () => {
      tickets = []
      canBoard = false
      boardReady = true
      stopArchive()
      delayed.stop()
      performanceReport.reset()
      accessStatus = 'error'
      diagnostics.record('listener')
      route()
    },
    readFailed: () => toast('Could not load the full board. Try again.'),
  })
  const boardController = createBoard({
    currentSession: boardSession.current,
    ...writes,
    since: (d) => since(d) ?? 0,
    wdays,
    ago,
    pname,
    mineName,
    openT,
    renderGrid,
    band,
    slabel,
    copyTickets,
    exportTickets,
    esc,
    av,
    LS,
    archiveStages,
    ticketRow,
    get pic() {
      return pic
    },
    set pic(value) {
      pic = value
    },
    get devOnly() {
      return devOnly
    },
    set devOnly(value) {
      devOnly = value
    },
    get canBoard() {
      return !!canBoard
    },
    get view() {
      return view
    },
    get workspace() {
      return workspace
    },
    get toolsUI() {
      return toolsUI
    },
    names: () => PEOPLE.map((p) => p.n),
    limit: () => ops?.stageLimit?.() ?? 5,
    watchTickets: (...args) => db.watchTickets(...args),
  })
  const { renderBoard, stopArchive, setSprintView, toggleTools, resetBoardFilters } =
    boardController
  const ticketEditor = createEditor({
    ...writes,
    current: () => editT,
    choose: (t) => {
      editT = t
    },
    owner: () => pic,
    people: () => PEOPLE,
    lookup: (id) => {
      const active = tickets.find((t) => t.id === id)
      if (active) return active
      const archived = boardController.lookup(id)
      return archived && ticketRow(archived)
    },
    person,
    ticketChoices,
    fd,
    slabel,
    RM,
    toast,
    isPermissionDenied,
    bind: (t) => {
      toolsUI?.bind('ticket')
      workspace?.setTicket(t)
      ops?.ticket(t)
    },
    capture: () => toolsUI?.capture('ticket'),
    saveDraft: () => toolsUI?.save('ticket'),
    retainOffline: () => retainOffline('ticket'),
  })
  editorRef.current = ticketEditor
  function openT(id?: string | null, latest?: Ticket | null) {
    ticketEditor.open(id, latest ?? undefined)
  }

  // this week and this month are drawn to their end, so the holidays still ahead can be seen
  const chartEnd = () =>
    rPreset === 'week'
      ? shift(rFrom, 6)
      : rPreset === 'month'
        ? shift(ymd(new Date(pd(rFrom).getFullYear(), pd(rFrom).getMonth() + 1, 1)), -1)
        : rTo
  /* unplanned */
  const TSVH = [
    'Date',
    'Ticket no.',
    'Ticket link',
    'Type',
    'Description',
    'Handled by',
    'Minutes spent',
    'Hours spent',
    'Story points',
    'Urgent',
    'Request time',
    'Requested by',
    'Status',
    'Delayed ticket no.',
    'Delayed ticket link',
    'Root cause / notes',
    'App fix could remove it?',
  ]
  const cell = (v: unknown) => String(v ?? '').replace(/[\t\r\n]+/g, ' ')
  getButton('copyLog').addEventListener('click', async () => {
    const all = await completeLogs()
    if (!all) return
    const L = [...all].sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    const rows = L.map((l) => {
      const d = pd(l.date)
      return [
        `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`,
        l.ticket,
        l.ticket ? '#' + l.ticket : '',
        l.type,
        l.desc,
        l.originalLabel ?? l.by,
        l.minutes,
        (l.minutes / 60).toFixed(1),
        l.sp ?? '',
        l.urgent ? 'TRUE' : 'FALSE',
        l.reqTime,
        l.reqBy,
        l.status,
        l.delayed,
        l.delayed ? '#' + l.delayed : '',
        l.notes,
        l.appFix,
      ]
        .map(cell)
        .join('\t')
    })
    try {
      await navigator.clipboard.writeText([TSVH.join('\t'), ...rows].join('\n'))
      toast(`Copied ${rows.length} rows. Paste into the Log tab.`)
    } catch {
      toast('Copy was blocked by the browser')
    }
  })
  let sheetLoader: Promise<void> | null = null
  function prepareWorkbook() {
    if (window.XLSX) return Promise.resolve()
    return (sheetLoader ??= new Promise<void>((resolve) => {
      const script = document.createElement('script')
      script.onload = () => resolve()
      script.onerror = () => {
        sheetLoader = null
        resolve()
      }
      script.src = 'vendor/xlsx.full.min.js'
      document.head.append(script)
    }))
  }
  getButton('exportLog').addEventListener('click', async () => {
    const session = dateSession,
      range = session?.window
    const [all] = await Promise.all([completeLogs(), prepareWorkbook()])
    if (!all || session !== dateSession || range !== dateSession?.window || !canLog) return
    const L = filteredLogs(all)
    const res = exportsApi.exportUnplannedExcel({
      filtered: L,
      all,
      from: rFrom,
      to: rTo,
      isFiltered: L.length !== all.length,
      rmBase: RM,
      types: TYPES,
      reportLabel,
      internalPeople: [
        ...new Set([...capacity(rFrom, rTo).people.map((p) => p.name), ...L.map((l) => l.by)]),
      ],
      longQ,
      capacity: leaveState === 'ready' ? capacity(rFrom, rTo) : null,
    })
    if (!res.exported) {
      toast('Nothing to export for this filter')
      return
    }
    toast(
      `Exported ${res.rowCount} rows to <i>${esc(res.filename)}</i>${res.format === 'csv' ? ' (CSV fallback)' : ''}`,
    )
  })
  async function completeBoard() {
    if (!canBoard) return null
    const rows = await boardSession.complete()
    return canBoard ? rows : null
  }
  async function exportTickets() {
    const { blockedOnly, dueOnly, stageFilter } = boardController.filters()
    const owner = pic,
      development = devOnly,
      onlyBlocked = blockedOnly,
      onlyDue = dueOnly,
      onlyStage = stageFilter
    const session = boardSession.current()
    const [board] = await Promise.all([completeBoard(), prepareWorkbook()])
    if (!board || view !== 'board' || session !== boardSession.current() || !canBoard) return
    const list = board.filter((t) => !owner || t.pic === owner)
    const rank = { blocked: 0, due: 1, fresh: 2, wait: 3, done: 4 }
    const stages = STAGES.filter((s) => !development || s.kind === 'dev')
    const active = []
    for (const s of stages) {
      const cs = list
        .filter(
          (t) =>
            !isClosed(t) &&
            t.status === s.k &&
            (!onlyStage || onlyStage === t.status) &&
            (!onlyBlocked || t.blocked) &&
            (!onlyDue || health(t) === 'due'),
        )
        .sort(
          (a, b) =>
            rank[health(a)] - rank[health(b)] ||
            (since(b.updatedOn) ?? 99) - (since(a.updatedOn) ?? 99),
        )
      active.push(...cs)
    }
    const archived = list.filter(isClosed)
    const healthLabels = Object.fromEntries(Object.entries(HEALTH).map(([k, v]) => [k, v.l]))
    const res = exportsApi.exportTicketsExcel({
      active,
      archived,
      todayStr: today(),
      rmBase: RM,
      stageLabel: slabel,
      healthOf: health,
      healthLabels,
      teamOf: (n) => person(n).team || '',
    })
    if (!res.exported) {
      toast('Nothing to export for this filter')
      return
    }
    toast(
      `Exported ${res.rowCount} tickets to <i>${esc(res.filename)}</i>${res.format === 'csv' ? ' (CSV fallback)' : ''}`,
    )
  }
  async function copyTickets() {
    const board = await completeBoard()
    if (!board || view !== 'board') return
    const rows = board.map((t) =>
      [
        '#' + t.no,
        t.title,
        t.pic,
        t.team || person(t.pic).team || '',
        slabel(t.status),
        t.blocked ? 'TRUE' : 'FALSE',
        t.kendala,
        t.update,
        t.updatedOn || '',
        HEALTH[health(t)]?.l || 'Closed',
      ]
        .map(cell)
        .join('\t'),
    )
    try {
      await navigator.clipboard.writeText(
        [
          [
            'Ticket #',
            'Title',
            'PIC',
            'Team',
            'Stage',
            'Blocked?',
            'Kendala',
            'Latest Update',
            'Last check-in',
            'Health',
          ].join('\t'),
          ...rows,
        ].join('\n'),
      )
      toast(`Copied ${rows.length} tickets`)
    } catch {
      toast('Copy was blocked by the browser')
    }
  }

  /* pulse */
  getButton('copyManagement').addEventListener('click', async () => {
    if (view !== 'pulse' || !canBoard || !canLog) return
    const from = rFrom,
      to = rTo
    const board = await completeBoard()
    if (!board || view !== 'pulse' || !canLog || !logReady || from !== rFrom || to !== rTo) return
    const text = managementSummary(board, periodFacts(), from, to, {
      boardHealth,
      ARCH,
      today,
      plural,
      H,
      leaveState,
      pct,
      typeParts,
      sum,
    })
    try {
      await navigator.clipboard.writeText(text)
      toast('Management summary copied')
    } catch {
      toast('Copy was blocked by the browser')
    }
  })
  getButton('copySum').addEventListener('click', async () => {
    const txt = summaryForPeriod().text()
    try {
      await navigator.clipboard.writeText(txt)
      toast('Summary copied')
    } catch {
      toast('Copy was blocked by the browser')
    }
  })
  const performanceReport = createPerformance(
    {
      canReport: () => !!(reviewQueue !== null && canBoard && canLog && grants?.pulse),
      active: () => view === 'pulse',
      render,
      read: (...args) => db.activityPage(...args),
      norm,
      period: () => ({ rFrom, rTo, leaveState }),
      periodFacts,
      H,
      plural,
      RM,
      elapsed: (start, end) => workdaysFrom(start, shift(end, -1)),
    },
    publish,
  )
  function renderPulse() {
    performanceReport.show()
    if (!canLog) {
      clearPulse()
      return
    }
    const L = counted(inRange(rFrom, rTo))
    if (!L.length) {
      delayed.stop()
      clearPulse(logReady)
      return
    }
    const groups = delayedGroups(L)
    showPulse(L, reportPeriod(), groups, delayed.linked(groups, tickets, !!canBoard, ticketRow))
  }

  /* Reviewer history. Keep the cursor and results scoped to this sign-in. */
  let activity: {
    rows: ReturnType<typeof activityItem>[]
    cursor: ActivityPage['cursor']
    seen: Set<string>
    restoring: string
    loading?: boolean
    error?: boolean
  } | null = null
  function showActivity() {
    if (!activity || !reviewQueue) return
    const query = field('activityFind').value.trim().toLowerCase(),
      kind = selectField('activityKind').value,
      action = selectField('activityAction').value
    const rows = activity.rows.filter(
      (r) =>
        (!kind || kind === r.kind) && (!action || action === r.action) && r.search.includes(query),
    )
    $('activityCount').textContent = activity.error
      ? 'Could not load activity. Try again.'
      : activity.loading
        ? 'Loading activity…'
        : activity.rows.length
          ? `${rows.length} of ${activity.rows.length} loaded changes`
          : 'No changes recorded yet.'
    if (activity.cursor && !activity.loading && !activity.error)
      $('activityCount').textContent +=
        ' · Filtering loaded events only. Load older activity to search further.'
    getButton('activityMore').hidden = !activity.cursor
    getButton('activityMore').disabled = getButton('activityRefresh').disabled =
      !!activity.loading || !!activity.restoring
    showActivityRows({
      rows,
      busy: !!activity.loading || !!activity.restoring,
      restoring: activity.restoring,
    })
  }
  async function loadActivity(older = false) {
    if (!reviewQueue || activity?.loading || activity?.restoring) return
    const state: NonNullable<typeof activity> =
      older && activity ? activity : { rows: [], cursor: null, seen: new Set(), restoring: '' }
    activity = state
    state.loading = true
    state.error = false
    showActivity()
    try {
      const page = await db.activityPage(state.cursor)
      if (activity !== state) return
      // Determine the newest event before applying filters, including across pages.
      for (const event of page.events) {
        const key = event.kind + '/' + event.recordId
        state.rows.push(activityItem(event, !state.seen.has(key)))
        state.seen.add(key)
      }
      state.cursor = page.cursor
    } catch {
      state.error = true
    } finally {
      state.loading = false
      if (activity === state) showActivity()
    }
  }
  $('activityRows').addEventListener('click', async (e) => {
    if (!(e.target instanceof Element)) return
    const button = e.target.closest<HTMLButtonElement>('[data-restore]'),
      state = activity
    if (!button || !reviewQueue || !state || state.loading || state.restoring) return
    const row = state.rows.find((r) => r.id === button.dataset.restore)
    if (
      !row ||
      !button.closest<HTMLDetailsElement>('.restorePreview')?.open ||
      !confirm(
        `Restore ${row.title}?\n\nThis brings back the original ID and all values shown here.`,
      )
    )
      return
    state.restoring = row.id
    showActivity()
    try {
      await db.restoreActivity(row.id)
      if (activity !== state) return
      toast(row.kind === 'tickets' ? 'Ticket restored' : 'Work log restored to its original date')
    } catch (err) {
      if (activity !== state) return
      if (errorCode(err) !== 'restore-conflict') {
        state.restoring = ''
        showActivity()
        toast('Could not restore. Refresh Activity and try again.')
        return
      }
      toast('This deletion is no longer current. Nothing was overwritten.')
    }
    state.restoring = ''
    loadActivity()
  })
  getButton('activityMore').onclick = () => loadActivity(true)
  getButton('activityRefresh').onclick = () => loadActivity()
  for (const id of ['activityFind', 'activityKind', 'activityAction']) $(id).oninput = showActivity

  /* data */
  function teardownSubs() {
    ops?.reset()
    toolsUI?.reset()
    plannerUI?.reset()
    workspace?.reset()
    boardController.reset()
    field('ownerQuery').value = ''
    showBreakdown = false
    $('boardMessage').textContent = ''
    toggleTools('Filters', false)
    toggleTools('More', false)
    stopArchive()
    delayed.stop()
    element('archivePanel', HTMLDetailsElement).open = false
    clearUndo()
    clearReminders()
    performanceReport.reset()
    leave = []
    leaveState = 'loading'
    leaveRequest = leaveResult = null
    showLeaveResult()
    getButton('saveLeave').disabled = false
    getButton('saveLeave').textContent = 'Apply'
    element('leaveForm', HTMLFormElement).reset()
    element('capacityPlan', HTMLDetailsElement).open = false
    showCapacity(null)
    $('leaveList').replaceChildren()
    $('capacityTitle').textContent = $('capacityNote').textContent = ''
    activity = null
    showActivityRows(null)
    $('activityCount').textContent = ''
    field('activityFind').value =
      selectField('activityKind').value =
      selectField('activityAction').value =
        ''
    unsubs.forEach((u) => {
      try {
        u()
      } catch {}
    })
    unsubs = []
    element('shortcutDialog', HTMLDialogElement).close()
    element('memberDialog', HTMLDialogElement).close()
    memberEdit = null
    teamState = 'ready'
    linkedMember = null
    element('memberForm', HTMLFormElement).reset()
    $('memberHistory').textContent = ''
    editLog = editT = null
    applyRoster({ version: 0, entries: {} })
    ticketEditor.reset()
    field('findTicket').value = ''
    getButton('logOptions').setAttribute('aria-expanded', 'false')
    $('matchCount').textContent = ''
    grants = null
    resetComposer()
    openForm(!!splitLog?.matches)
    field('archiveSearch').value = ''
    $('archiveCount').textContent = ''
    renderEntries(null)
    for (const id of [
      'ticketRead',
      'boardReport',
      'mobilePerson',
      'closedList',
      'closedSum',
      'reqList',
    ])
      $(id).replaceChildren()
    clearPulse()
    tip.hidden = true
    drill = null
    pulseOrigin = null
    DR = []
    tickets = []
    logs = []
    syncDuplicate()
    canBoard = null
    canLog = null
    boardReady = false
    logReady = false
  }

  const session = createSession({
    reset() {
      teardownSubs()
      reviewQueue = null
    },
    record: (kind) => diagnostics.record(kind),
    change(state) {
      const updatingQueue = reviewQueue !== null && state.queue !== null
      authState = state.phase
      authEmail = state.email
      accessStatus = state.access
      grants = state.grants
      linkedMember = state.memberId
      reviewQueue = state.queue
      if (grants) {
        if (!updatingQueue) subscribeCollections()
        if (reviewQueue) route()
      } else {
        if (accessStatus) boardReady = logReady = true
        render()
      }
    },
  })

  function subscribeCollections() {
    teamState = 'loading'
    unsubs.push(
      db.watchMembers(
        (data) => {
          const first = teamState === 'loading'
          applyRoster(data)
          teamState = 'ready'
          if (first) subscribeWork()
          else route()
        },
        () => {
          for (const stop of unsubs) stop()
          teamState = 'unavailable'
          accessStatus = 'error'
          diagnostics.record('listener')
          canBoard = canLog = false
          boardReady = logReady = true
          route()
        },
      ),
    )
  }
  // Keep the selected period and its comparison live. All time deliberately
  // leaves both listeners unbounded so legacy rows remain available.

  function resetDates() {
    const old = dateSession
    dateSession = null
    firstLog = ''
    old?.window?.stop.forEach((fn) => fn())
    getButton('moreHistory').hidden = true
    getButton('moreHistory').disabled = false
  }
  function beginDates() {
    const session: DateSession = { window: null, older: new Map(), cursor: null, done: false }
    dateSession = session
    unsubs.push(resetDates)
    unsubs.push(
      db.watchFirstLog(
        (date) => {
          if (session !== dateSession) return
          firstLog = date
          session.ready = true
          applyPreset()
          syncDates()
          route()
        },
        () => {
          if (session !== dateSession) return
          resetDates()
          canLog = false
          logReady = true
          accessStatus = 'error'
          diagnostics.record('listener')
          route()
        },
      ),
    )
  }
  function syncDates() {
    const session = dateSession
    if (!session?.ready || session.failed) return
    const previous = prevRange()
    const start = previous && previous[0] < rFrom ? previous[0] : rFrom
    const bounds: [string, string] | null = rPreset === 'all' ? null : [start, rTo]
    const key = bounds ? [start, rFrom, rTo, chartEnd()].join('/') : 'all'
    if (session.window?.key === key) return
    session.window?.stop.forEach((fn) => fn())
    // The history cursor belongs to this period's exclusive lower boundary.
    session.older.clear()
    session.cursor = null
    session.done = false
    getButton('moreHistory').disabled = false
    const current: WindowRange = { key, start, stop: [] }
    session.window = current
    const live = () => dateSession === session && session.window === current && !session.failed
    logReady = false
    logs = []
    leave = []
    leaveState = 'loading'
    closeMatches()
    const failed = () => {
      if (!live()) return
      session.failed = true
      current.stop.forEach((fn) => fn())
      session.older.clear()
      logs = []
      leave = []
      canLog = false
      logReady = true
      accessStatus = 'error'
      diagnostics.record('listener')
      route()
    }
    current.stop.push(
      db.collection('leave', bounds ? [rFrom, chartEnd()] : null).onSnapshot(
        (s) => {
          if (!live()) return
          leave = s.docs.map((d) => d.data()).sort((a, b) => a.date.localeCompare(b.date))
          leaveState = 'ready'
          route()
        },
        () => {
          if (!live()) return
          leave = []
          leaveState = 'unavailable'
          route()
        },
      ),
    )
    current.stop.push(
      db.collection('unplanned', bounds).onSnapshot((s) => {
        if (!live()) return
        canLog = true
        logReady = true
        logs = s.docs.map((d) => resolveWork({ id: d.id, ...d.data() }, 'by'))
        syncDuplicate()
        showMatches()
        route()
      }, failed),
    )
  }
  function suggestionRows() {
    if (!dateSession?.window || !dateSession.older.size || rPreset === 'all' || dateSession.failed)
      return logs
    const rows = new Map(dateSession.older)
    // Live dates supersede cached suggestions, including deletions.
    for (const [id, l] of rows)
      if (l.date >= dateSession.window.start && l.date <= rTo) rows.delete(id)
    for (const row of logs) rows.set(row.id, row)
    return [...rows.values()]
  }
  getButton('moreHistory').onclick = async () => {
    const session = dateSession,
      button = getButton('moreHistory')
    const range = session?.window
    if (!canEditLog() || !range || range.key === 'all' || session.done || button.disabled) return
    button.disabled = true
    try {
      const page = await db.historyPage(session.cursor, range.start)
      if (session !== dateSession || range !== session.window || !canEditLog()) return
      for (const row of page.rows) {
        const { id, by, desc, type, date, minutes } = row
        const match: WorkLog = { id, by, desc, type, date, minutes }
        if (row.memberId !== undefined) match.memberId = row.memberId
        if (row.reqBy !== undefined) match.reqBy = row.reqBy
        if (row.reqTime !== undefined) match.reqTime = row.reqTime
        if (row.ts !== undefined) match.ts = row.ts
        session.older.set(id, resolveWork(match, 'by'))
      }
      session.cursor = page.cursor
      session.done = !page.cursor
      syncDuplicate()
      renderLog()
      description.focus()
      showMatches()
    } catch {
      if (session === dateSession && range === session.window)
        toast('Could not load older suggestions. Try again.')
    } finally {
      if (session === dateSession && range === session.window) button.disabled = false
    }
  }
  async function completeLogs(): Promise<Entry[] | null> {
    const session = dateSession,
      range = session?.window
    if (!session || !range || !canLog || !logReady) return null
    try {
      if (range.key === 'all') return logs.slice()
      const rows = await readLogs(range, () => db.exportLogs())
      if (session !== dateSession || range !== session.window || !canLog) return null
      return rows.map((row) => resolveWork(row, 'by'))
    } catch {
      if (session === dateSession) toast('Could not load the full log. Try again.')
      return null
    }
  }

  function subscribeWork() {
    if (!grants) return
    if (MODE !== 'internal' && grants.board !== 'none') {
      unsubs.push(boardSession.subscribe(db))
    } else {
      canBoard = false
      boardReady = true
    }

    if (MODE !== 'board' && grants.unplanned !== 'none') {
      beginDates()
    } else {
      canLog = false
      logReady = true
    }
    route()
  }

  getButton('signOutBtn').addEventListener('click', () => {
    if (auth) auth.signOut().catch(() => {})
  })

  async function boot() {
    {
      const rg = LS.get<{ p?: string; f?: string; t?: string } | null>('range', null)
      if (rg && typeof rg === 'object') {
        rPreset = rg.p || 'week'
        rFrom = rg.f || ''
        rTo = rg.t || ''
      }
    }
    devOnly = LS.get('devOnly', false)
    resetComposer()
    openForm(!!splitLog?.matches)
    authState = 'loading'
    render()
    try {
      const adapter = initializeFirebase(runtime, CFG.firebaseConfig)
      if (!adapter) {
        authState = 'unconfigured'
        render()
        return
      }
      auth = adapter.auth
      db = adapter.db
      session.connect(adapter)
    } catch {
      authState = 'adapter_error'
      diagnostics.record('access')
      render()
    }
  }
  // Use the same permission checks, routes and save buttons as pointer input.
  const shortcutDialog = element('shortcutDialog', HTMLDialogElement),
    keyToggle = field('singleKeys')
  const keyTabs = [...document.querySelectorAll<HTMLAnchorElement>('nav a[data-v]')]
  const searchByView: Record<string, string> = {
    board: 'findTicket',
    unplanned: 'l_q',
    activity: 'activityFind',
  }
  keyToggle.checked = LS.get<boolean>('singleKeys', true) !== false
  keyToggle.onchange = () => LS.set('singleKeys', keyToggle.checked)
  function showShortcuts() {
    if (authState !== 'signed_in' || shortcutDialog.open || element('tdlg', HTMLDialogElement).open)
      return
    const ok = allowedViews(),
      list = $('keyList')
    list.replaceChildren()
    function row(label: string, ...keys: string[]) {
      const line = document.createElement('div'),
        name = document.createElement('span')
      name.textContent = label
      line.append(name)
      for (const key of keys) {
        const cap = document.createElement('kbd')
        cap.textContent = key
        line.append(cap)
      }
      list.append(line)
    }
    if (!getButton('globalButton').hidden)
      row('Search tickets and logs', /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl', 'K')
    if (canEditBoard()) row('New sprint ticket', 'N')
    if (canEditLog()) row('Focus Log work', 'L')
    if (ok.some((v) => searchByView[v])) row('Search the current view', '/')
    if (canEditBoard() || canEditLog())
      row(
        'Save entry or ticket',
        /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl',
        'Enter',
      )
    row('Close dialog or collapse form', 'Esc')
    if (ok.includes('unplanned')) {
      row('Previous period', 'Alt', '←')
      row('Next period', 'Alt', '→')
    }
    row('Show shortcuts', '?')
    keyTabs.forEach((link, i) => {
      if (ok.includes(link.dataset.v ?? ''))
        row(link.getAttribute('aria-label') || link.textContent.trim(), String(i + 1))
    })
    shortcutDialog.showModal()
  }
  getButton('shortcutButton').onclick = showShortcuts
  getButton('closeKeys').onclick = () => shortcutDialog.close()
  // Older browsers target the dialog for both backdrop and padding clicks.
  if (!Reflect.has(shortcutDialog, 'closedBy')) {
    const outside = (e: MouseEvent) => {
      const r = shortcutDialog.getBoundingClientRect()
      return (
        e.target === shortcutDialog &&
        (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom)
      )
    }
    let startedOutside = false
    shortcutDialog.addEventListener('pointerdown', (e) => {
      startedOutside = outside(e)
    })
    shortcutDialog.addEventListener('click', (e) => {
      if (startedOutside && outside(e)) shortcutDialog.close()
      startedOutside = false
    })
  }

  function useShortcut(e: KeyboardEvent) {
    if (element('opsDialog', HTMLDialogElement).open) return
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.keyCode === 229 ||
      authState !== 'signed_in' ||
      shortcutDialog.open ||
      element('memberDialog', HTMLDialogElement).open
    )
      return
    const ticket = element('tdlg', HTMLDialogElement).open,
      field = e.target instanceof HTMLElement ? e.target : document.body
    function run(action: () => void) {
      e.preventDefault()
      if (!e.repeat) action()
    }
    if (
      element('globalSearch', HTMLDialogElement).open ||
      element('bulkDialog', HTMLDialogElement).open
    )
      return
    if (
      !ticket &&
      !getButton('globalButton').hidden &&
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      !e.shiftKey &&
      e.key.toLowerCase() === 'k'
    ) {
      run(() => getButton('globalButton').click())
      return
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      if (ticket && canEditBoard()) run(() => getButton('tSave').click())
      else if (
        !ticket &&
        view === 'unplanned' &&
        canEditLog() &&
        element('logf', HTMLFormElement).contains(field) &&
        element('logf', HTMLFormElement).classList.contains('open')
      ) {
        run(() => {
          closeMatches()
          getButton('logBtn').click()
        })
      }
      return
    }
    if (ticket || e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape' && !e.altKey && !e.shiftKey) {
      if (!editor.hidden) run(cancelDates)
      else if (
        field instanceof HTMLInputElement &&
        field.matches?.('input[type=search]') &&
        !field.value
      )
        run(() => field.blur())
      return
    }
    if (
      field.isContentEditable ||
      field.closest?.('input,textarea,select,[role="textbox"],[role="combobox"]')
    )
      return
    if (e.altKey) {
      if (
        !e.shiftKey &&
        !$('rangeBar').hidden &&
        editor.hidden &&
        ['ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        run(() => $(e.key === 'ArrowLeft' ? 'prevPeriod' : 'nextPeriod').click())
      }
      return
    }
    if (!keyToggle.checked) return
    if (e.key === '?') {
      run(showShortcuts)
      return
    }
    if (e.shiftKey || !editor.hidden) return
    const key = e.key.toLowerCase()
    if (key === 'n' && canEditBoard()) run(() => openT(null))
    else if (key === 'l' && canEditLog())
      run(() => {
        function focusLog() {
          if (view !== 'unplanned' || !canEditLog()) return
          openForm(true)
          description.focus()
        }
        if (view === 'unplanned') focusLog()
        else {
          window.addEventListener('hashchange', focusLog, { once: true })
          location.hash = 'unplanned'
        }
      })
    else if (key === '/' && searchByView[view] && allowedViews().includes(view)) {
      run(() => {
        if (view === 'board') setSprintView('board')
        const search = element(searchByView[view]!, HTMLInputElement)
        search.focus()
        search.select()
      })
    } else if (/^[1-5]$/.test(key)) {
      const link = keyTabs[Number(key) - 1]
      if (link?.dataset.v && !link.hidden && allowedViews().includes(link.dataset.v))
        run(() => {
          link.focus()
          location.hash = link.dataset.v ?? 'board'
        })
    }
  }
  const plannerUI = mountPlanner({
    renderRows,
    esc,
    today,
    shift,
    isWork,
    H,
    capacity,
    holidayNote,
    longQ,
    ticketRow,
    state: () => ({
      board: !!canBoard,
      edit: canEditBoard(),
      canLog: !!canLog,
      logReady,
      tickets,
      db,
    }),
  })
  const composer = createComposer({
    get editLog() {
      return editLog
    },
    set editLog(value) {
      editLog = value
    },
    get view() {
      return view
    },
    uid: () => auth?.currentUser()?.uid,
    db: () => db,
    tools: () => toolsUI,
    defaultOwner: () => logDefault(auth?.currentUser()),
    moreHistory: () => !!dateSession && !dateSession.done && rPreset !== 'all',
    suggestionRows,
    person,
    canEditLog,
    longQ,
    handlerChoices,
    DAY,
    H,
    pad,
    fd,
    today,
    toast,
    esc,
    digits,
    offerUndo,
    saveError,
    retainOffline,
    LS,
  })
  const {
    description,
    closeMatches,
    showMatches,
    syncDuplicate,
    resetComposer,
    splitLog,
    openForm,
    getMin,
    editEntry,
    leaveEdit,
  } = composer
  const logList = createLogList({
    state: () => ({
      ready: !!canLog && logReady,
      editable: canEditLog(),
      view,
      logs,
      editing: editLog?.id,
      scope: dateSession,
    }),
    range: () => ({ from: rFrom, to: rTo, drill, excluded: longQ }),
    clearDrill: () => {
      drill = null
    },
    composer,
    db: () => db,
    offerUndo,
    saveError,
    suggestionRows,
    today,
    hours: H,
    dateLabel: fd,
    color: tc,
    link: RM,
  })
  const { renderLog, clearFilters, filteredLogs } = logList
  const workOptions = {
    $,
    esc,
    LS,
    today,
    openT,
    openForm,
    getMin,
    offerUndo,
    person,
    ARCH,
    toast,
    state: () => ({
      uid: auth?.currentUser()?.uid,
      project: CFG.firebaseConfig?.projectId,
      db,
      view,
      board: canBoard,
      log: canEditLog(),
      ticket: canEditBoard(),
      editLog,
      editT,
      tickets,
      people: PEOPLE,
    }),
    restored: (kind: 'ticket' | 'log') => {
      if (kind === 'log') {
        composer.restored()
      } else $('kWrap').hidden = !field('t_blocked').checked
    },
    discard: (kind: 'ticket' | 'log') => {
      if (kind === 'ticket') {
        const t = editT
        element('tdlg', HTMLDialogElement).close()
        openT(t?.id, t)
      } else if (editLog) leaveEdit(editLog.id)
      else resetComposer()
    },
  }
  const bulkUI = createBulk(workOptions)
  const drafts = createDrafts(workOptions)
  const timer = createTimer({ ...workOptions, drafts, render: renderTimer })
  const toolsUI = {
    quick: (id: string) => bulkUI?.quick(id),
    save: drafts.save,
    clear: drafts.clear,
    capture: drafts.capture,
    bind(kind: 'ticket' | 'log') {
      drafts.bind(kind)
      if (kind === 'log') timer.drawClock()
    },
    drawClock: timer.drawClock,
    sync() {
      bulkUI?.sync()
      drafts.sync()
      timer.sync()
    },
    reset() {
      bulkUI?.reset()
      drafts.reset()
      timer.reset()
    },
  }
  const workspace = createWorkspace({
    state: () => ({
      db,
      view,
      canBoard,
      canLog,
      logReady,
      reviewer: !!reviewQueue,
      people: PEOPLE,
      tickets,
      stages: [...SK, ...ARCH],
      user: auth?.currentUser(),
      linkedMember,
      editT,
      logs,
      windowKey: dateSession?.window?.key,
    }),
    esc,
    LS,
    rosterMatch,
    health,
    wdays,
    today,
    shift,
    isWork,
    fd,
    stage,
    slabel,
    isClosed,
    openT,
    activityTime,
    resolveWork,
    ticketRow,
    completeBoard,
    completeLogs,
    H,
    sum,
    longQ,
    showOwner: (name) => {
      resetBoardFilters()
      pic = name
      setSprintView('board')
      renderBoard()
      field('findTicket').focus({ preventScroll: true })
      $('picBar').scrollIntoView({ block: 'start' })
    },
  })
  const ops = createOperations({
    esc,
    LS,
    openT,
    shift,
    today,
    wdays,
    H,
    capacity,
    isWork,
    longQ,
    resolveWork,
    completeBoard,
    offerUndo,
    toast,
    state: () => ({
      db,
      auth,
      user: auth?.currentUser() ?? null,
      board: !!canBoard,
      log: !!canLog,
      logReady,
      edit: canEditBoard(),
      logEdit: canEditLog(),
      pulse: !!grants?.pulse,
      reviewer: !!reviewQueue,
      tickets,
      editT,
      people: PEOPLE,
      from: rFrom,
      to: rTo,
      rm: RM,
      ticketRow,
      me:
        canBoard && auth?.currentUser()
          ? linkedMember || PEOPLE.find((p) => p.n === mineName())?.id || null
          : null,
    }),
    norm,
    workdaysFrom,
    prepareWorkbook,
    selectedLogs: filteredLogs,
    onLimitChange: renderBoard,
    filters: boardController.filters,
    apply: (v) => {
      if (!canBoard) return
      boardController.apply(v)
      setSprintView('board')
      location.hash = 'board'
      renderBoard()
    },
  })
  document.addEventListener('keydown', useShortcut)
  boot()
}
