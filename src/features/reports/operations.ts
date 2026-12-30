import {
  mountReport,
  type BriefingProps,
  type Cell,
  type Sheet,
  type Monthly,
} from './ManagementReport'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import type {
  Identity,
  Ticket,
  WorkLog,
  Leave,
  Note,
  SavedView,
  SprintPlan,
} from '../../shared/domain.mts'
import { byId as $, field, element, selectField, button as getButton } from '../../shared/elements'
import * as C from './metrics.mts'
import * as SprintReport from './history.mts'

type Plan = SprintPlan & { id: string }
type Feed = Parameters<Parameters<Database['watchBoardWork']>[2]>[0][number]
type Entry = Extract<Feed, Note>
type NoteData<T extends Note = Note> = T extends Note ? Omit<T, 'author' | 'ticket'> : never
type Log = Awaited<ReturnType<Database['planningInputs']>>['logs'][number]
type State = {
  db: Database
  auth: { signOut: () => Promise<void> }
  user: Identity | null
  board: boolean
  log: boolean
  logReady: boolean
  edit: boolean
  logEdit: boolean
  pulse: boolean
  reviewer: boolean
  tickets: Ticket[]
  editT: Ticket | null
  people: { id: string; n: string; active: boolean }[]
  from: string
  to: string
  rm: string
  me?: string | null
  ticketRow: (t: NonNullable<Awaited<ReturnType<Database['ticketById']>>>) => Ticket
}
type Options = {
  esc: (value: unknown) => string
  LS: { get<T>(key: string, fallback: T): T; set: (key: string, value: unknown) => void }
  state: () => State
  openT: (id: string, t: Ticket) => void
  norm: (s?: string) => string
  workdaysFrom: (from: string, to: string) => number
  prepareWorkbook: () => Promise<unknown>
  selectedLogs: () => WorkLog[]
  filters: () => Omit<SavedView, 'name'>
  apply: (v: SavedView) => void
  onLimitChange: () => void
  shift: (d: string, n: number) => string
  today: () => string
  wdays: (date: string) => number
  H: (minutes: number) => string
  capacity: (start: string, end: string, leave: Leave[]) => C.Capacity
  isWork: (date: string) => boolean
  longQ: (l: Log) => boolean
  resolveWork: (l: Log, field: 'by') => Log
  completeBoard: () => Promise<Ticket[] | null>
  offerUndo: (change: unknown, message: string) => void
  toast: (s: string) => void
}
type ExcelSheet = Record<string, { t: string; z?: string } | { wch: number }[]>
declare global {
  interface Window {
    XLSX?: {
      utils: {
        book_new: () => object
        aoa_to_sheet: (rows: Cell[][]) => ExcelSheet
        book_append_sheet: (book: object, sheet: ExcelSheet, name: string) => void
      }
      writeFile: (book: object, name: string) => void
    }
  }
}
type Detail = {
  owners: ReturnType<typeof C.sprint>['owners']
  escalations: ReturnType<typeof C.escalations>
}
type Stop = (() => void) | null
const isEntry = (x: Feed): x is Entry => 'kind' in x
export function createOperations({
  esc: e,
  LS,
  state,
  openT,
  norm,
  workdaysFrom,
  prepareWorkbook,
  selectedLogs,
  filters,
  apply,
  onLimitChange,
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
}: Options) {
  const button = (id: string, text: string) =>
    `<button type="button" class="btn" id="${id}">${text}</button>`
  const option = (k: string | number, l: string) => `<option value="${e(k)}">${e(l)}</option>`
  const link = (a: string, id: string | number, label: string) =>
    `<button type="button" class="lk" data-op="${a}" data-key="${e(id)}">${e(label)}</button>`
  const list = (items: string[], empty = 'None') =>
    items.length
      ? '<ul>' + items.map((i) => '<li>' + i + '</li>').join('') + '</ul>'
      : '<p class="muted">' + e(empty) + '</p>'
  const author = () => String(state().user?.displayName || 'Board editor').slice(0, 100)
  const pref = (k: string) => 'ops.' + state().user?.uid + '.' + k
  const modal = element('opsDialog', HTMLDialogElement),
    body = $('opsBody'),
    notice = $('opsStatus')
  let page = '',
    token: object = {},
    activeTicket: Ticket | null = null,
    inbox: Entry[] = [],
    scope = '',
    stopInbox: Stop = null,
    stopPresence: Stop = null,
    stopNotes: Stop = null,
    heartbeat: ReturnType<typeof setInterval> | undefined,
    editingUntil = 0
  let editorUid: string | null | undefined = null,
    notes: Entry[] = [],
    editors: Feed[] = [],
    reply = '',
    bulk: WorkLog[] = [],
    mapping: { row: Ticket; title: string }[] = [],
    planList: Plan[] = [],
    viewFilters: SavedView[] = [],
    report = ''
  let stopPrefs: Stop = null,
    inboxMore = false,
    inboxLimit = 25,
    noteLimit = 25,
    historyCache: { time: number; day: string; lines: string[] } | null = null,
    accountSession: object = {}
  const stageLimit = () => LS.get(pref('sla'), 5)
  const seenKey = () => pref('seen.' + state().me)
  function savePref(...args: Parameters<Database['savePreferences']>) {
    const s = state(),
      session = accountSession
    if (!s.db.savePreferences) return
    s.db.savePreferences(...args).catch(() => {
      if (session === accountSession) toast('Saved on this device only. Check your connection.')
    })
  }
  function saveViews(views: SavedView[]) {
    LS.set(pref('filters'), views)
    showViews()
    savePref('views', views)
  }
  function followInbox(s: State, key: string) {
    if (!s.me) return
    stopInbox?.()
    stopInbox = s.db.watchBoardWork(
      'inbox',
      s.me,
      (rows, more) => {
        if (key !== scope) return
        inboxMore = !!more
        inbox = rows
          .filter(isEntry)
          .filter((n) => n.kind === 'comment')
          .sort((a, b) => b.at - a.at)
        updateBadge()
        if (document.getElementById('mentionList')) showInbox()
      },
      () => {
        if (key === scope) {
          inbox = []
          updateBadge()
          $('opsButton').title = 'Mention inbox unavailable'
          if (document.getElementById('mentionList'))
            $('mentionList').textContent = 'Mentions unavailable.'
        }
      },
      inboxLimit,
    )
  }
  function say(s: string) {
    notice.textContent = s
  }
  let reportRoot: ReturnType<typeof mountReport> | undefined
  function clearReport() {
    reportRoot?.unmount()
    reportRoot = undefined
  }
  function clear() {
    clearReport()
    monthlyData = null
    busy = false
    token = {}
    page = ''
    stopNotes?.()
    stopNotes = null
    notes = []
    bulk = []
    mapping = []
    planList = []
    reply = ''
    report = ''
    body.replaceChildren()
    say('')
  }
  function close() {
    clear()
    if (modal.open) modal.close()
  }
  modal.addEventListener('close', () => {
    if (!modal.open) clear()
  })
  $('opsClose').onclick = close
  function start(title: string, kind: string) {
    clear()
    page = kind
    $('opsTitle').textContent = title
    if (!modal.open) modal.showModal()
    modal.scrollTop = 0
    $('opsClose').focus()
    return token
  }
  function updateBadge() {
    const last = inbox.length ? LS.get(seenKey(), 0) : 0
    const n = inbox.filter((x) => x.at > last).length
    $('opsCount').textContent = n
      ? ' (' + (n > 99 ? '99+' : inboxMore && n === inbox.length ? n + '+' : n) + ')'
      : ''
    $('opsButton').setAttribute(
      'aria-label',
      n ? 'Operations, ' + n + ' unread mentions' : 'Operations',
    )
  }
  function stopTicket() {
    stopPresence?.()
    stopPresence = null
    clearInterval(heartbeat)
    if (editingUntil && state().user?.uid === editorUid && state().edit)
      state()
        .db.presence(null)
        .catch(() => {})
    editorUid = null
    editingUntil = 0
    editors = []
    activeTicket = null
    $('editingNotice').textContent = $('duplicateTitle').textContent = ''
  }
  function reset() {
    stopPrefs?.()
    stopPrefs = null
    checkpoint = null
    accountSession = {}
    inboxLimit = 25
    inboxMore = false
    historyCache = null
    prepared = null
    retryAfter = 0
    close()
    stopTicket()
    stopInbox?.()
    stopInbox = null
    scope = ''
    inbox = []
    viewFilters = []
    $('opsButton').hidden = true
    $('opsButton').title = ''
    updateBadge()
  }
  function sync() {
    const s = state()
    if (!s.user || !(s.board || s.log)) {
      if (scope) reset()
      return
    }
    const key = JSON.stringify([
      s.user?.uid,
      s.board,
      s.edit,
      s.log,
      s.logEdit,
      s.pulse,
      s.me,
      s.reviewer,
    ])
    if (key === scope) return
    const previous = scope
    reset()
    scope = key
    if (!previous) lastUse = Date.now()
    $('opsButton').hidden = false
    if (s.board && element('tdlg', HTMLDialogElement).open && s.editT) ticket(s.editT)
    if (s.board && s.me && typeof s.db.watchBoardWork === 'function') {
      if (LS.get(seenKey(), null) === null) LS.set(seenKey(), LS.get(pref('seen'), 0))
      followInbox(s, key)
    }
    if (s.board && s.db.watchPreferences) {
      const session = accountSession
      stopPrefs = s.db.watchPreferences(
        (data) => {
          if (session !== accountSession) return
          try {
            if (data.views) {
              const saved = JSON.parse(data.views)
              if (Array.isArray(saved))
                LS.set(
                  pref('filters'),
                  saved
                    .filter(
                      (x) =>
                        x &&
                        typeof x.name === 'string' &&
                        typeof x.pic === 'string' &&
                        typeof x.stageFilter === 'string',
                    )
                    .slice(0, 15),
                )
              if (page === 'home') showViews()
            }
            if (s.me && data.seen) {
              const at = new Map(JSON.parse(data.seen)).get(s.me)
              if (typeof at === 'number' && Number.isFinite(at))
                LS.set(seenKey(), Math.max(at, LS.get(seenKey(), 0)))
              updateBadge()
            }
          } catch {
            toast('Could not read synced preferences.')
          }
        },
        () => {
          if (session === accountSession)
            $('opsButton').title = 'Preferences available locally only'
        },
      )
    }
  }
  function presence(publish = true) {
    const now = Date.now(),
      s = state()
    const others = editors.filter((x) => x.id !== s.user?.uid && now - x.at < 90000)
    $('editingNotice').textContent = others.length
      ? 'Also editing · ' + others.map((x) => x.author).join(', ')
      : ''
    if (publish && s.user?.uid === editorUid && s.edit && activeTicket && editingUntil > now)
      s.db.presence(activeTicket.id, author()).catch(() => {})
  }
  function ticket(t: Ticket | null) {
    stopTicket()
    activeTicket = t
    editorUid = state().user?.uid
    $('teamTicket').hidden = !t
    if (!t || !state().db.watchBoardWork) return
    stopPresence = state().db.watchBoardWork(
      'presence',
      t.id,
      (rows) => {
        if (activeTicket !== t) return
        editors = rows
        presence(false)
      },
      () => {
        if (activeTicket === t) $('editingNotice').textContent = 'Editing indicators unavailable'
      },
    )
    heartbeat = setInterval(presence, 45000)
  }
  element('tdlg', HTMLDialogElement).addEventListener('close', () => {
    if (!element('tdlg', HTMLDialogElement).open) stopTicket()
  })
  $('tform').addEventListener('input', () => {
    if (!state().edit) return
    if (activeTicket) {
      const notify = editingUntil < Date.now()
      editingUntil = Date.now() + 90000
      if (notify) presence()
    }
    const normalized = C.key(field('t_title').value)
    const matches = state().tickets.filter(
      (t) => t.id !== activeTicket?.id && normalized && C.key(t.title) === normalized,
    )
    $('duplicateTitle').textContent = matches.length
      ? 'Possible duplicate · ' + matches.map((t) => '#' + t.no).join(', ')
      : ''
  })
  function thread() {
    const s = state(),
      t = activeTicket
    if (!t || !s.board) return
    const run = start('Team work · #' + t.no, 'thread')
    body.innerHTML = `<p>${e(t.title)}</p><div id="noteRows"></div><button type="button" class="btn" id="olderNotes" hidden>Show older ticket activity</button>${
      s.edit
        ? `
      <h3>Discussion</h3><p id="replyTo"></p>
      <textarea class="in" aria-label="Comment" id="noteText" maxlength="2000" placeholder="Write a comment"></textarea>
      <div class="opsLine"><select class="in" id="mention" aria-label="Mention a teammate">${
        option('', '@ Mention') +
        s.people
          .filter((p) => p.active)
          .map((p) => option(p.id, '@' + p.n))
          .join('')
      }</select>${button('postNote', 'Post comment')}</div>
      <h3>Checklist</h3><input class="in" id="subtask" aria-label="Task name" placeholder="Task name" maxlength="240">
      <div class="opsLine"><label>Due <input type="date" class="in" id="taskDue"></label>
      <select id="repeatTask" aria-label="Repeat" class="in">${[0, 1, 7, 14, 28].map((n, i) => option(n, ['Once', 'Daily', 'Weekly', 'Every two weeks', 'Every four weeks'][i]!)).join('')}</select>${button('addTask', 'Add task')}</div>
      <h3>Dependencies</h3><div class="opsLine"><select id="depends" class="in" aria-label="Waiting on">${
        option('', 'Waiting on…') +
        s.tickets
          .filter((x) => x.id !== t.id)
          .map((x) => option(x.id, '#' + x.no + ' ' + x.title))
          .join('')
      }</select>${button('addEdge', 'Link ticket')}</div>
      <h3>Attachments</h3><p>All board readers can download files. Use PNG, JPEG or PDF up to 256 KiB. Keep sensitive information out.</p>
      <input id="opsFile" type="file" aria-label="Choose attachment" accept=".png,.jpg,.jpeg,.pdf">${button('attach', 'Attach file')}`
        : ''
    }`
    noteLimit = 25
    followThread(s, t, run)
  }
  function followThread(s: State, t: Ticket, run: object) {
    stopNotes?.()
    say('Loading team work…')
    stopNotes = s.db.watchBoardWork(
      'ticket',
      t.id,
      (rows, more) => {
        if (run !== token) return
        $('olderNotes').hidden = !more
        notes = rows.filter(isEntry).sort((a, b) => a.at - b.at)
        renderNotes()
        say('')
      },
      () => {
        if (run === token) say('Team work unavailable. Check your connection and board access.')
      },
      noteLimit,
    )
  }
  function renderNotes() {
    const s = state(),
      byId = new Map(notes.map((x) => [x.id, x]))
    const rows = <K extends Note['kind']>(kind: K) =>
      notes.filter((x): x is Extract<Entry, { kind: K }> => x.kind === kind)
    const comment = (n: Extract<Entry, { kind: 'comment' }>) => {
      const parent = byId.get(n.reply),
        target = s.people.find((p) => p.id === n.mention)
      return `<small>${e(n.author)} · account …${e(n.uid?.slice(-6))} · ${e(new Date(n.at).toLocaleString())}</small>
        ${parent ? '<blockquote>' + e(parent.author) + ' · ' + e(parent.body.slice(0, 110)) + '</blockquote>' : ''}
        <p>${target ? '<b>@' + e(target.n) + '</b> ' : ''}${e(n.body)}</p>${s.edit ? link('reply', n.id, 'Reply') : ''}`
    }
    const edit = (n: Entry) => (s.edit ? ' ' + link('remove', n.id, 'Remove') : '')
    $('noteRows').innerHTML =
      ($('olderNotes').hidden
        ? ''
        : '<p>Showing recent activity only. Load older entries below for earlier tasks, links and files.</p>') +
      '<h3>Discussion</h3>' +
      list(rows('comment').map(comment), 'No comments yet.') +
      '<h3>Tasks</h3>' +
      list(
        rows('task').map(
          (n) =>
            `${n.done ? 'Done · ' : ''}${e(n.body)} ${e(n.due)} ${n.repeat ? ' · Every ' + n.repeat + ' days' : ''} ${s.edit ? link('toggle', n.id, n.done ? 'Reopen' : n.repeat ? 'Complete and advance' : 'Complete') : ''}${edit(n)}`,
        ),
      ) +
      '<h3>Waiting on</h3>' +
      list(rows('dependency').map((n) => e(n.body) + edit(n))) +
      '<h3>Files</h3>' +
      list(
        rows('file').map(
          (n) =>
            link('file', n.id, n.body) +
            (s.edit && (s.reviewer || n.uid === s.user?.uid)
              ? ' ' + link('removeFile', n.id, 'Remove file')
              : ''),
        ),
      )
  }
  $('teamTicket').onclick = thread
  function showInbox() {
    $('mentionList').innerHTML = state().me
      ? list(
          inbox.map(
            (n) => link('goto', n.ticket, '#' + n.ticket) + ' · ' + e(n.author) + ' · ' + e(n.body),
          ),
          'No mentions.',
        ) + (inboxMore ? button('olderInbox', 'Show older mentions') : '')
      : 'Select yourself in Today to follow mentions.'
  }
  function home() {
    const s = state()
    start('Operations', 'home')
    reportRoot = mountReport(body)
    const { board, log, pulse, reviewer, edit, logEdit } = s
    reportRoot.home({
      board,
      log,
      pulse,
      reviewer,
      edit,
      logEdit,
      automatic: LS.get(pref('auto'), false),
      idle: LS.get(pref('idle'), 0),
      onIdle(minutes) {
        LS.set(pref('idle'), minutes)
        lastUse = Date.now()
      },
      onAutomatic(enabled) {
        LS.set(pref('auto'), enabled)
        if (!enabled) prepared = null
        showReady()
        schedule()
      },
    })
    if (s.board) {
      showInbox()
      showViews()
      showReady()
    }
  }
  $('opsButton').onclick = home
  function showViews() {
    const saved = LS.get<SavedView[]>(pref('filters'), [])
    viewFilters = Array.isArray(saved) ? saved.filter((x) => x?.name).slice(0, 15) : []
    $('savedViews').innerHTML = list(
      viewFilters.map((x, i) => link('filter', i, x.name) + ' · ' + link('forget', i, 'Remove')),
      'No saved views.',
    )
  }
  function output(title: string, lines: string[], props: Omit<BriefingProps, 'report'> = {}) {
    page = 'report'
    report = [title, '', ...lines].join('\n')
    reportRoot ??= mountReport(body)
    reportRoot.briefing({ report, ...props })
    say('')
  }
  function brief(s: State, kind: string, work: Note[] = [], board = s.tickets) {
    const day = today(),
      limit = stageLimit()
    const mine = s.people.find((p) => p.id === s.me)?.n
    const past = shift(day, -1)
    const lines = ['Active board · ' + day]
    const format = (t: Ticket) => '#' + t.no + ' ' + t.title + ' · ' + t.pic
    const tasks = kind === 'standup' && mine ? s.tickets.filter((t) => t.pic === mine) : s.tickets
    const show = (title: string, rows: string[]) =>
      lines.push('', title, ...(rows.length ? rows : ['None']))
    if (kind === 'standup') {
      lines.push(mine || 'Team')
      show(
        'Yesterday · last recorded updates',
        tasks
          .filter((t) => t.updatedOn === past)
          .map((t) => format(t) + ' · ' + (t.update || 'No note')),
      )
      show('Today · active assignments', tasks.map(format))
      show(
        'Blocked',
        tasks.filter((t) => t.blocked).map((t) => format(t) + ' · ' + t.kendala),
      )
    } else {
      const risk = C.risk(tasks, work, day, wdays, limit, board)
      show(
        'Attention · stage threshold ' + limit + ' working days',
        risk.map(({ t, reasons }) => format(t) + ' · ' + reasons.join(' · ')),
      )
      show(
        'Stage queues · busiest first',
        C.groups(tasks, (t) => t.status)
          .sort((a, b) => b[1].length - a[1].length)
          .map(
            ([stage, rows]) =>
              stage +
              ' · ' +
              rows.length +
              ' tickets · ' +
              rows.filter((t) => t.blocked).length +
              ' blocked',
          ),
      )
      show(
        'Owner workload',
        C.groups(tasks, (t) => t.pic).map(([name, rows]) => name + ' · ' + rows.length + ' active'),
      )
    }
    return lines
  }

  const minutes = (rows: Log[]) => rows.reduce((n, x) => n + Number(x.minutes || 0), 0)
  async function personal(s: State, run: object) {
    const name = s.people.find((p) => p.id === s.me)?.n
    if (!name) return say('Choose yourself in Today to open My workspace.')
    const mine = s.tickets.filter((t) => t.pic === name)
    const ids = new Set(mine.map((t) => t.id))
    const tasks = mine.length
      ? (await s.db.boardWork('task'))
          .filter(isEntry)
          .filter(
            (r): r is Extract<Entry, { kind: 'task' }> =>
              r.kind === 'task' && !r.done && ids.has(r.ticket),
          )
      : []
    if (run !== token) return
    const day = today(),
      item = (t: Ticket) => link('goto', t.id, '#' + t.no + ' ' + t.title)
    const task = (r: Extract<Entry, { kind: 'task' }>) =>
      link('goto', r.ticket, '#' + r.ticket + ' ' + r.body) + ' · ' + e(r.due || 'No date')
    tasks.sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
    clearReport()
    page = 'personal'
    $('opsTitle').textContent = 'My workspace · ' + name
    body.innerHTML =
      button('opsBack', 'Back') +
      '<h3>Blocked</h3>' +
      list(mine.filter((t) => t.blocked).map((t) => item(t) + ' · ' + e(t.kendala))) +
      '<h3>Overdue tasks</h3>' +
      list(tasks.filter((r) => r.due && r.due < day).map(task)) +
      '<h3>Other open tasks</h3>' +
      list(tasks.filter((r) => !r.due || r.due >= day).map(task)) +
      '<h3>Active assignments</h3>' +
      list(mine.map((t) => item(t) + ' · ' + e(t.status))) +
      '<h3>Mentions</h3><div id="mentionList"></div>'
    showInbox()
  }
  async function weekly(s: State) {
    const day = today(),
      start = shift(day, -((new Date(day).getUTCDay() + 6) % 7)),
      first = shift(start, -21)
    const session = accountSession
    if (historyCache?.day === day && Date.now() - historyCache.time < 60000)
      return [...historyCache.lines, '', 'Cached for up to one minute.']
    const { logs, leave } = await s.db.planningInputs(start, day, first, day)
    if (session !== accountSession) return []
    const valid = logs.filter((l) => !longQ(l))
    const week = valid.filter((l) => l.date >= start)
    const capacityNow = capacity(start, day, leave).total
    const breakdown = C.groups(week, (l) => l.type).map(([k, ls]) => k + ' · ' + H(minutes(ls)))
    const incidents = C.incidents(valid)
    const lines = [
      start + ' to ' + day,
      'Board now · ' +
        s.tickets.length +
        ' active · ' +
        s.tickets.filter((t) => t.blocked).length +
        ' blocked',
      'Week to date · ' +
        week.length +
        ' requests · ' +
        H(minutes(week)) +
        ' unplanned · ' +
        H(capacityNow) +
        ' internal capacity',
      ...breakdown,
      '',
      'Weekly trend · last row is week to date',
      ...[0, 7, 14, 21].map((i) => {
        const from = shift(first, i),
          to = shift(from, 6),
          rows = valid.filter((l) => l.date >= from && l.date <= to)
        return (
          from +
          ' · ' +
          (rows.length ? rows.length + ' requests · ' + H(minutes(rows)) : 'No counted entries')
        )
      }),
      '',
      'Recurring production cases · four calendar weeks through today',
      ...(incidents.length
        ? incidents.slice(0, 12).map((i) => i.label + ' · ' + i.count + ' cases · ' + H(i.minutes))
        : ['No repeated descriptions']),
      logs.filter(longQ).length + ' long entries excluded across the period pending confirmation.',
    ]
    historyCache = { time: Date.now(), day, lines }
    return lines
  }
  let monthlyData: Monthly | null = null,
    checkpoint: SprintReport.Checkpoint | null = null
  const hours = (n: number) => Math.round((n / 60) * 100) / 100
  function scopeLines(plan: Plan, summary: ReturnType<typeof C.comparison>) {
    const x = summary.scope
    const ids = (a: string[]) => a.map((id) => '#' + id).join(', ') || 'None'
    const lines = [
      'Actuals on ' +
        summary.reported +
        ' of ' +
        summary.count +
        ' tickets · ' +
        (summary.reported
          ? H(summary.actual) + ' vs ' + H(summary.matched) + ' estimated on those tickets'
          : 'No reported hours'),
    ]
    if (!x || !plan.baseline)
      return [...lines, 'Baseline unavailable. The next save captures the previous saved scope.']
    const b = plan.baseline
    const diff = summary.planned - x.minutes
    return [
      ...lines,
      '',
      (b.legacy ? 'First tracked scope' : 'Original commitment') +
        ' · v' +
        b.version +
        ' · ' +
        b.start +
        ' to ' +
        b.end,
      x.finished +
        ' of ' +
        x.original +
        ' baseline tickets complete now · ' +
        x.missing +
        ' missing',
      H(x.minutes) +
        ' committed · ' +
        (diff >= 0 ? '+' : '−') +
        H(Math.abs(diff)) +
        ' net estimate change',
      'Added · ' + ids(x.added),
      'Removed · ' + ids(x.removed),
      'Re-estimated · ' +
        (x.changed
          .map((r) => '#' + r.id + ' ' + H(r.from ?? 0) + ' → ' + H(r.to ?? 0))
          .join(', ') || 'None'),
    ]
  }
  function utilization(n: number, available: number) {
    if (available <= 0) return n ? 'No capacity' : '—'
    const pct = (n / available) * 100
    if (pct > 0 && pct < 0.01) return '<0.01%'
    return Math.round(pct * 100) / 100
  }
  function loadTable(owners: Detail['owners']): Sheet {
    return [
      'Internal workload · share of available hours',
      ['Owner', 'Planned', 'Unplanned', 'Total'],
      owners.map((p) => [
        p.name,
        ...[p.planned, p.interrupted, p.planned + p.interrupted].map((n) =>
          utilization(n, p.available),
        ),
      ]),
      true,
    ]
  }
  function monthForm() {
    start('Monthly management report', 'monthly')
    const month = today().slice(0, 7)
    body.innerHTML =
      button('opsBack', 'Back') +
      '<div class="opsLine"><label>Through month <input class="in" type="month" id="mgMonth" min="2000-06" max="' +
      month +
      '" value="' +
      month +
      '"></label>' +
      button('buildMonth', 'Build report') +
      '</div><p class="muted">Six months of work logs, saved sprints and recorded deliveries. The first run reads ticket history.</p><div id="mgResult"></div>'
    field('mgMonth').onchange = () => {
      say('')
      monthlyData = null
      clearReport()
    }
  }
  async function buildMonth(s: State, run: object) {
    const month = field('mgMonth').value,
      day = today()
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < '2000-06' || month > day.slice(0, 7))
      return say('Select a valid month through this month.')
    const periods = C.monthWindow(month),
      last = periods.at(-1)!
    if (last.end > day) last.end = day
    const first = periods[0]!.start,
      end = last.end
    monthlyData = null
    clearReport()
    say('Loading recorded deliveries, work logs and sprint estimates…')
    const current = () =>
      run === token && document.querySelector<HTMLInputElement>('#mgMonth')?.value === month
    const [history, inputs, plans] = await Promise.all([
      SprintReport.refresh(checkpoint, (...args) => s.db.activityPage(...args), norm, current),
      s.db.planningInputs(first, end, first, end),
      s.db.listSprints(),
    ])
    if (!current()) return
    if (!history) return
    checkpoint = history
    const selected = plans
      .filter((p) => p.end >= first && p.end <= end)
      .sort((a, b) => a.end.localeCompare(b.end))
    const comparisons: Cell[][] = []
    for (let i = 0; i < selected.length; i += 4) {
      const part = selected.slice(i, i + 4)
      const scope = await Promise.all(part.map((p) => s.db.readSprint(p)))
      if (!current()) return
      part.forEach((p, j) => {
        const v = C.comparison(p, scope[j]!, []),
          x = v.scope
        comparisons.push([
          p.name,
          p.end,
          v.count,
          x ? hours(x.minutes) : null,
          hours(v.planned),
          v.reported,
          v.reported ? hours(v.matched) : null,
          v.reported ? hours(v.actual) : null,
          v.reported ? hours(v.actual - v.matched) : null,
        ])
      })
    }
    const { deliveries } = SprintReport.analyze(
      [...history.moves.values()],
      history.byId,
      first,
      end,
      (a, b) => workdaysFrom(a, shift(b, -1)),
    )
    const logs = inputs.logs.filter((l) => !longQ(l)).map((l) => resolveWork(l, 'by'))
    const trends = C.trends(periods, deliveries, logs)
    const team = periods.map((p) => capacity(p.start, p.end, inputs.leave).people)
    const names = [...new Set(team.flat().map((p) => p.name))]
    const load = names.map((name) => [
      name,
      ...periods.map((p, i) => {
        const person = team[i]!.find((x) => x.name === name)
        if (!person) return null
        return utilization(
          minutes(logs.filter((l) => l.by === name && l.date >= p.start && l.date <= p.end)),
          person.available,
        )
      }),
    ])
    const latest = trends.at(-1)!
    const heading =
      'Marvel Ops · ' +
      new Date(last.start).toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }) +
      (end === day ? ' · through ' + day : '')
    const summary =
      latest.delivered +
      (latest.delivered === 1 ? ' recorded delivery' : ' recorded deliveries') +
      ' · ' +
      latest.requests +
      (latest.requests === 1 ? ' request' : ' requests') +
      ' · ' +
      H(latest.minutes) +
      ' unplanned'
    const highlights: [string, Cell][] = [
      ['Deliveries', latest.delivered],
      ['Average cycle', latest.cycle == null ? 'No data' : latest.cycle + ' days'],
      ['Requests', latest.requests],
      ['Unplanned', H(latest.minutes)],
    ]
    const notes = [
      'Delivery counts use the first observed completion per retained ticket. Gaps in activity history can undercount deliveries.',
      'Cycle is the average working days from development to delivery for the measured tickets. A dash means unavailable.',
      'Load shows unplanned hours as a percentage of leave-adjusted internal capacity. ' +
        (inputs.logs.length - logs.length) +
        ' unconfirmed long entries excluded.',
      'Sprints are grouped by current end date. Matched estimates and variance use only tickets with reported actuals. Positive variance means more hours than estimated.',
    ]
    const sheets: Sheet[] = [
      [
        'Team trends',
        ['Month', 'Delivered', 'Cycle days', 'Measured', 'Requests', 'Unplanned h'],
        trends.map((r) => [r.month, r.delivered, r.cycle, r.samples, r.requests, hours(r.minutes)]),
      ],
      ['Unplanned load', ['Owner', ...trends.map((r) => r.month)], load, true],
      [
        'Sprint effort',
        [
          'Sprint',
          'End',
          'Tickets',
          'Baseline h',
          'Plan h',
          'Reported',
          'Matched h',
          'Actual h',
          'Variance h',
        ],
        comparisons,
      ],
    ]
    monthlyData = { month, heading, summary, sheets, notes }
    const data = monthlyData
    reportRoot = mountReport($('mgResult'))
    reportRoot.monthly(data, highlights)
    say('')
  }
  async function workbook(run: object) {
    const data = monthlyData
    await prepareWorkbook()
    if (run !== token || !data || monthlyData !== data) return
    const X = window.XLSX
    if (!X) return say('Excel library unavailable. Retry or use Print / Save PDF.')
    const book = X.utils.book_new()
    const add = (name: string, rows: Cell[][]) => {
      const sheet = X.utils.aoa_to_sheet(rows)
      sheet['!cols'] = rows[0]!.map((_, i) => ({ wch: i ? 16 : name === 'Overview' ? 115 : 32 }))
      X.utils.book_append_sheet(book, sheet, name)
      return sheet
    }
    add('Overview', [[data.heading], [data.summary], ...data.notes.map((n) => [n])])
    for (const [name, headers, rows, heat] of data.sheets) {
      const sheet = add(name, [headers, ...rows])
      if (heat)
        for (const [key, cell] of Object.entries(sheet)) {
          if (!key.startsWith('!') && !Array.isArray(cell) && cell.t === 'n') cell.z = '0.00"%"'
        }
    }
    X.writeFile(book, 'Marvel-Ops-' + data.month + '.xlsx')
  }
  function printMonthly() {
    const copy = $('mgReport').cloneNode(true)
    if (!(copy instanceof HTMLElement)) return
    copy.id = 'managementPrint'
    copy.hidden = true
    document.body.append(copy)
    try {
      window.print()
    } finally {
      copy.remove()
    }
  }
  async function sprintReport(s: State, plan: Plan, existingWork?: Note[] | null, detail?: Detail) {
    const { start, end } = plan
    const [board, items, inputs, work] = await Promise.all([
      completeBoard(),
      s.db.readSprint(plan),
      s.db.planningInputs(start, end, start, end),
      existingWork || s.db.boardWork().then((rows) => rows.filter(isEntry)),
    ])
    if (!board || state().user?.uid !== s.user?.uid) throw Error('Session changed')
    let days = 0,
      elapsed = 0
    for (let d = start; d <= end; d = shift(d, 1))
      if (isWork(d)) {
        days++
        if (d <= today()) elapsed++
      }
    const logs = inputs.logs.filter((l) => !longQ(l)).map((l) => resolveWork(l, 'by'))
    const available = capacity(start, end, inputs.leave)
    const m = C.sprint({ items, board, days, elapsed, available, logs })
    const active = m.rows.filter((r) => r.t && !C.delivered(r.t)).flatMap((r) => (r.t ? [r.t] : []))
    const escalations = C.escalations(active, work, board)
    if (detail) Object.assign(detail, { owners: m.owners, escalations })
    const comparison = C.comparison(plan, items, board)
    const risks = C.risk(active, work, today(), wdays, stageLimit(), board)
    const late = m.done.filter((r) => r.t?.statusSince && r.t.statusSince > end)
    const open = m.rows.filter((r) => r.t && !C.delivered(r.t))
    const lines = [
      plan.name + ' · ' + start + ' to ' + end,
      plan.goal || '',
      'Delivery confidence · ' + C.confidence(m, days, elapsed, escalations.length),
      ...scopeLines(plan, comparison),
      '',
      'Current scope · ' +
        items.length +
        ' tickets · ' +
        m.done.length +
        ' complete or closed · ' +
        open.length +
        ' outstanding · ' +
        m.unknown +
        ' missing',
      'Planned · ' +
        H(m.total) +
        ' estimated · ' +
        H(m.actual) +
        ' reported on ' +
        m.measured +
        ' of ' +
        items.length +
        ' items',
      'Unplanned · ' +
        H(m.used) +
        ' across all handlers · ' +
        (inputs.logs.length - logs.length) +
        ' long entries excluded',
      'Internal capacity · ' + H(available.total) + ' after leave',
      'Delivered estimate · ' + H(m.finished),
      ...(today() <= end
        ? [
            'Forecast at current pace · ' +
              (m.forecast == null || m.unknown
                ? 'Insufficient data'
                : H(m.forecast) + ' of ' + H(m.total)),
            'Linear projection based on estimated hours of tickets currently complete or closed and ' +
              elapsed +
              ' of ' +
              days +
              ' working days.',
          ]
        : []),
      '',
      'Internal allocation · estimates + logged interruptions against capacity',
      ...m.owners.map(
        (p) =>
          p.name +
          ' · ' +
          H(p.planned) +
          ' + ' +
          H(p.interrupted) +
          ' / ' +
          H(p.available) +
          ' · ' +
          H(Math.abs(p.margin)) +
          (p.margin < 0 ? ' over capacity' : ' spare'),
      ),
      'Estimates use today’s owners. Other handlers are excluded from internal allocation.',
    ]
    const overloaded = m.owners.find((p) => p.margin < 0),
      spare = m.owners.filter((p) => p.margin > 0).at(-1)
    if (overloaded && spare)
      lines.push(
        'Review moving up to ' +
          H(Math.min(-overloaded.margin, spare.margin)) +
          ' from ' +
          overloaded.name +
          ' to ' +
          spare.name +
          '. Confirm skills and availability first.',
      )
    lines.push(
      '',
      'Delivery risks · ' + risks.length,
      ...risks.map((r) => '#' + r.t.no + ' · ' + r.reasons.join(' · ')),
      '',
      'Retrospective and closure draft',
      'Completed now · ' + (m.done.map((x) => '#' + x.ticket).join(', ') || 'None'),
      'Current completion stage entered after end · ' +
        (late.map((x) => '#' + x.ticket).join(', ') || 'None'),
      'Review for carry-over · ' +
        (open.map((x) => '#' + x.ticket + ' ' + (x.t?.title || 'Missing record')).join(', ') ||
          'None'),
      'Next action · ' +
        (m.unknown
          ? 'Check missing tickets before interpreting progress.'
          : risks.length
            ? 'Review the first blocker or overdue item with its owner.'
            : open.length
              ? 'Confirm remaining scope and next owners.'
              : 'Check actual hours before archiving.'),
      'This uses current stage data. It does not reconstruct the board on the closing date.',
    )
    return lines
  }
  let lastUse = Date.now(),
    prepared: { day: string; lines: string[] } | null = null,
    preparing = false,
    retryAfter = 0
  function showReady() {
    if (!document.getElementById('briefReady')) return
    $('briefReady').innerHTML =
      prepared?.day === today() && LS.get(pref('auto'), false)
        ? link('prepared', '', 'Read prepared briefing · ' + today())
        : ''
  }
  function schedule() {
    const s = state()
    if (!s.user || !scope) return
    const idle = Number(LS.get(pref('idle'), 0))
    if (idle && Date.now() - lastUse >= idle * 60000) {
      lastUse = Date.now()
      s.auth.signOut().catch(() => toast('Sign out failed. Please sign out manually.'))
      return
    }
    if (
      Date.now() < retryAfter ||
      document.hidden ||
      !s.board ||
      !LS.get(pref('auto'), false) ||
      preparing ||
      prepared?.day === today() ||
      navigator.onLine === false
    )
      return
    const day = today(),
      session = scope
    const friday = new Date(day).getUTCDay() === 5 && s.pulse && s.log
    preparing = true
    Promise.all([
      friday ? weekly(s) : [],
      s.db.boardWork().then((rows) => rows.filter(isEntry)),
      s.pulse && s.log ? s.db.listSprints() : [],
    ])
      .then(async ([extra, work, plans]) => {
        if (scope !== session || !LS.get(pref('auto'), false)) return
        const closure = []
        for (const plan of plans.filter((p) => p.end === day)) {
          if (scope !== session) return
          closure.push('', 'Sprint closure draft', ...(await sprintReport(s, plan, work)))
        }
        if (scope !== session || !LS.get(pref('auto'), false)) return
        prepared = {
          day,
          lines: [
            ...brief(
              s,
              'brief',
              work.filter(isEntry).filter((n) => n.kind === 'task'),
            ),
            '',
            'Daily stand-up',
            ...brief(s, 'standup'),
            ...(extra.length ? ['', 'Friday report', ...extra] : []),
            ...closure,
          ],
        }
        showReady()
        if (LS.get(pref('notified'), '') !== day) {
          toast('Your briefing is ready in Operations.')
          LS.set(pref('notified'), day)
        }
      })
      .catch(() => {
        retryAfter = Date.now() + 900000
        if (session === scope && page === 'home')
          say('Could not prepare the briefing. Retrying in 15 minutes.')
      })
      .finally(() => {
        preparing = false
      })
  }
  for (const event of ['keydown', 'pointerdown'])
    document.addEventListener(
      event,
      () => {
        lastUse = Date.now()
      },
      { passive: true },
    )
  setInterval(schedule, 60000)
  document.addEventListener('visibilitychange', schedule)
  function edits(s: State, retry?: Set<string>, patch: Partial<WorkLog> = {}) {
    start('Bulk edit work logs', 'bulk')
    bulk = selectedLogs().filter((x) => !retry || retry.has(x.id))
    body.innerHTML =
      button('opsBack', 'Back') +
      `<p>${e(s.from)} to ${e(s.to)} · ${bulk.length} matching current work-log filters. Select up to 25.</p>
      <div class="opsLine"><label>Status <select class="in" id="bulkLogStatus">${option('', 'Keep status') + option('Done', 'Done') + option('In progress', 'In progress')}</select></label>
      <label>Type <select class="in" id="bulkLogType">${option('', 'Keep type') + ['Data patching', 'Production case', 'Regulatory task', 'Other'].map((x) => option(x, x)).join('')}</select></label>
      ${button('writeLogs', 'Review changes')}</div>` +
      list(
        bulk.map(
          (l, i) =>
            `<label><input type="checkbox" data-entry="${i}"> ${e(l.date)} · ${e(l.by)} · ${e(l.desc)} · ${e(l.status)} · ${e(l.type)}</label>`,
        ),
      )
    if (retry) {
      selectField('bulkLogType').value = patch.type || ''
      selectField('bulkLogStatus').value = patch.status || ''
      say(
        'Review the latest values and reselect entries. ' +
          (retry.size - bulk.length) +
          ' no longer match.',
      )
    }
  }
  async function writeLogs(s: State, run: object) {
    const rows: WorkLog[] = []
    for (const input of body.querySelectorAll<HTMLInputElement>('[data-entry]:checked')) {
      const row = bulk[Number(input.dataset.entry)]
      if (!row) return say('Reopen bulk edit to refresh the selection.')
      rows.push(row)
    }
    const current = new Set(selectedLogs().map((l) => l.id))
    if (rows.some((l) => !current.has(l.id)))
      return say('Some entries no longer match. Reopen bulk edit to refresh.')
    const patch: Partial<WorkLog> = {}
    if (selectField('bulkLogType').value) patch.type = selectField('bulkLogType').value
    if (selectField('bulkLogStatus').value) patch.status = selectField('bulkLogStatus').value
    if (!rows.length || rows.length > 25 || !Object.keys(patch).length)
      return say('Choose 1–25 entries and a change.')
    const preview = rows.map(
      (l) =>
        l.date +
        ' · ' +
        l.by +
        ' · ' +
        l.desc.slice(0, 55) +
        ' · ' +
        Object.keys(patch)
          .map(
            (k) =>
              ((k === 'type' ? l.type : l.status) || '—') +
              ' → ' +
              (k === 'type' ? patch.type : patch.status),
          )
          .join(', '),
    )
    if (!confirm('Apply changes to ' + rows.length + ' entries?\n\n' + preview.join('\n'))) return
    const failed: WorkLog[] = []
    for (const l of rows) {
      if (run !== token || !state().logEdit || !state().logReady) return
      try {
        const change = await s.db.doc('unplanned/' + l.id).update(patch, l.revision ?? null)
        if (run === token) offerUndo(change, 'Updated ' + l.desc.slice(0, 40))
      } catch {
        failed.push(l)
      }
    }
    if (run !== token) return
    getButton('writeLogs').disabled = true
    if (failed.length) {
      body.insertAdjacentHTML('afterbegin', button('retryEntries', 'Review failed entries'))
      $('retryEntries').onclick = () => edits(state(), new Set(failed.map((l) => l.id)), patch)
    }
    say(
      'Updated ' +
        (rows.length - failed.length) +
        ' of ' +
        rows.length +
        (failed.length
          ? '. Failed or changed: ' + failed.map((l) => l.date + ' · ' + l.desc).join(' / ')
          : '. Close to access Undo.'),
    )
  }
  function storage() {
    start('Firestore usage & retention', 'storage')
    body.innerHTML =
      button('opsBack', 'Back') +
      '<h3>Document costs</h3><p>Open a seven-day usage JSON export from scripts/usage.mjs. Data stays in this tab. Estimates exclude free quotas, storage, indexes, backups and network charges.</p>' +
      '<input id="usageJson" type="file" accept=".json" aria-label="Usage report JSON">' +
      button('viewUsage', 'View usage') +
      '<div id="usageResult" aria-live="polite"></div><h3>Attachment retention</h3>' +
      '<p>Review files older than the selected age. Only file labels are loaded. Removal requires confirmation for each file.</p>' +
      '<label>Review after <select class="in" id="retentionDays">' +
      [30, 90, 180, 365].map((d) => option(d, d + ' days')).join('') +
      '</select></label> ' +
      button('reviewFiles', 'Review older files') +
      '<div id="fileReview"></div>' +
      '<h3>Reconciliation</h3><p>Each scheduled backup checks audit links, duplicate ticket numbers, missing tickets and attachments. Review the counts in the latest successful backup summary.</p>' +
      '<a class="lk" target="_blank" rel="noopener" href="https://github.com/williamantonyy159/marvel-ops/actions/workflows/backup.yml">Backup runs</a>'
    selectField('retentionDays').value = String(LS.get(pref('retentionDays'), 180))
    selectField('retentionDays').onchange = () => {
      LS.set(pref('retentionDays'), Number(selectField('retentionDays').value))
      $('fileReview').replaceChildren()
      say('')
    }
  }
  async function usageReport(run: object) {
    const file = field('usageJson').files?.[0]
    $('usageResult').replaceChildren()
    const invalid = 'Choose a valid Marvel Ops usage JSON export.'
    if (!file || file.size > 32768) return say(invalid)
    let r: unknown
    try {
      r = JSON.parse(await file.text())
    } catch {
      if (run === token) say(invalid)
      return
    }
    if (run !== token) return
    if (
      !r ||
      typeof r !== 'object' ||
      !('project' in r) ||
      !('start' in r) ||
      typeof r.start !== 'string' ||
      !('end' in r) ||
      typeof r.end !== 'string' ||
      !('counts' in r) ||
      !r.counts ||
      typeof r.counts !== 'object'
    )
      return say(invalid)
    const counts = r.counts
    const fields = ['read', 'write', 'delete'] as const
    if (!('read' in counts && 'write' in counts && 'delete' in counts)) return say(invalid)
    if (
      r.project !== 'marvel-ops-4d6c2' ||
      Date.parse(r.end) - Date.parse(r.start) !== 7 * 86400000 ||
      !fields.every((k) => {
        const value = counts[k]
        return (
          value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
        )
      })
    )
      return say(invalid)
    const cost = 'operationEstimateUSD' in r ? r.operationEstimateUSD : null
    $('usageResult').innerHTML =
      '<p>' +
      e(new Date(r.start).toLocaleString()) +
      ' – ' +
      e(new Date(r.end).toLocaleString()) +
      '</p>' +
      list(fields.map((k) => k + 's · ' + (counts[k]?.toLocaleString() ?? 'No samples'))) +
      '<strong>' +
      (typeof cost === 'number' &&
      Number.isFinite(cost) &&
      cost >= 0 &&
      fields.every((k) => counts[k] != null)
        ? 'Estimated document cost · USD ' + cost.toFixed(6)
        : 'Estimate unavailable · check rates and samples') +
      '</strong>'
  }
  async function reviewFiles(s: State, run: object) {
    const days = Number(selectField('retentionDays').value)
    const files = await s.db.boardWork('file')
    if (run !== token || days !== Number(selectField('retentionDays').value)) return
    notes = files
      .filter(isEntry)
      .filter((f) => f.kind === 'file' && f.at < Date.now() - days * 86400000)
      .sort((a, b) => a.at - b.at)
    $('fileReview').innerHTML =
      '<p>' +
      notes.length +
      ' of ' +
      files.length +
      ' files older than ' +
      days +
      ' days</p>' +
      list(
        notes.map(
          (f) =>
            e(new Date(f.at).toLocaleDateString()) +
            ' · ' +
            link('goto', f.ticket, '#' + f.ticket) +
            ' · ' +
            link('file', f.id, f.body) +
            ' · ' +
            link('removeFile', f.id, 'Remove file'),
        ),
      )
  }
  function redmine() {
    start('Import Redmine titles', 'redmine')
    body.innerHTML = `<p>Compare active tickets with an issues JSON export, or fetch a single issue from the linked Redmine host using your browser session. Only selected title changes are written here.</p>
      <input type="file" accept=".json" id="rmFile" aria-label="Redmine issues JSON">
      ${button('compareRM', 'Compare JSON')}
      <div class="opsLine"><input id="rmID" type="number" class="in" aria-label="Redmine issue number" placeholder="Issue number">${button('fetchRM', 'Fetch issue')}</div>
      <div id="rmList"></div>`
  }
  function compare(s: State, source: unknown) {
    if (!source || typeof source !== 'object') return say('Invalid export.')
    const issues = 'issues' in source ? source.issues : 'issue' in source ? [source.issue] : []
    if (!Array.isArray(issues) || !issues[0])
      return say('Choose a Redmine issue or issues JSON export.')
    const byNumber = new Map(s.tickets.map((t) => [String(t.no), t]))
    mapping = []
    const candidates: unknown[] = issues
    for (const issue of candidates) {
      if (!issue || typeof issue !== 'object' || !('id' in issue) || !('subject' in issue)) continue
      const row = byNumber.get(String(issue.id))
      const title = typeof issue?.subject === 'string' ? issue.subject.trim() : ''
      if (row && title && title.length <= 500 && title !== row.title) {
        mapping.push({ row, title })
        byNumber.delete(String(row.no))
      }
    }
    $('rmList').innerHTML = list(
      mapping.map(
        ({ row, title }, i) =>
          `#${e(row.no)} · ${e(row.title)} → ${e(title)} ${link('import', i, 'Apply title')}`,
      ),
      'No matching title changes.',
    )
  }
  function fileType(data: string) {
    if (data.startsWith('iVBORw0KGgo')) return 'png'
    if (data.startsWith('/9j/')) return 'jpg'
    if (data.startsWith('JVBERi0')) return 'pdf'
    return ''
  }
  async function action(b: HTMLButtonElement, run: object) {
    const s = state(),
      id = b.dataset.key ?? '',
      a = b.dataset.op
    const row = notes.find((n) => n.id === id)
    if (b.id === 'olderNotes' && activeTicket) {
      noteLimit += 25
      followThread(s, activeTicket, run)
      return
    }
    if (a === 'removeFile' && row?.kind === 'file' && s.edit) {
      if (confirm('Permanently remove ' + row.body + ' for everyone? This cannot be undone.')) {
        await s.db.removeAttachment(id)
        if (run === token && page === 'storage') await reviewFiles(s, run)
      }
      return
    }
    if (a === 'file' && row) {
      const data = await s.db.attachment(id)
      if (run !== token) return
      const ext = fileType(data)
      if (!ext) return say('Unsupported file format.')
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], {
          type: 'application/octet-stream',
        }),
      )
      const download = document.createElement('a')
      download.href = url
      download.download = 'ticket-' + row.ticket + '-' + id + '.' + ext
      download.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      return
    }
    if (page === 'thread' && s.edit && activeTicket) {
      const base = { ticket: activeTicket.id, author: author() }
      const add = (data: NoteData, file?: string) => s.db.addNote({ ...base, ...data }, file)
      if (a === 'reply' && row) {
        reply = row.id
        $('replyTo').innerHTML =
          'Replying to ' + e(row.author) + ' ' + link('cancelReply', '', 'Cancel')
        element('noteText', HTMLTextAreaElement).focus()
      }
      if (a === 'cancelReply') {
        reply = ''
        $('replyTo').textContent = ''
      }
      if (a === 'remove' && row && confirm('Remove ' + row.body + '?'))
        await s.db.changeTask(row, null, author())
      if (a === 'toggle' && row?.kind === 'task')
        await s.db.changeTask(
          row,
          row.repeat
            ? { done: false, due: C.nextDue(row.due, row.repeat, today(), shift) }
            : { done: !row.done },
          author(),
        )
      if (b.id === 'postNote') {
        const text = element('noteText', HTMLTextAreaElement).value.trim()
        if (!text) return say('Enter a comment.')
        await add({ kind: 'comment', body: text, mention: selectField('mention').value, reply })
        if (run === token) {
          element('noteText', HTMLTextAreaElement).value = ''
          selectField('mention').value = reply = ''
          $('replyTo').textContent = ''
        }
      }
      if (b.id === 'addTask') {
        const text = field('subtask').value.trim(),
          due = field('taskDue').value,
          repeat = Number(selectField('repeatTask').value)
        if (!text || (repeat && !due)) return say('Name the task and set a due date for repeats.')
        await add({ kind: 'task', body: text, done: false, due, repeat })
        if (run === token) field('subtask').value = ''
      }
      if (b.id === 'addEdge') {
        const target = selectField('depends').value,
          t = s.tickets.find((x) => x.id === target)
        if (!t) return say('Choose a ticket.')
        const graph = (await s.db.boardWork('dependency')).filter(isEntry)
        if (run !== token) return
        if (C.cycle(graph, base.ticket, target))
          return say('This link would create a circular dependency.')
        await add({ kind: 'dependency', target, body: '#' + t.no + ' ' + t.title })
      }
      if (b.id === 'attach') {
        const file = field('opsFile').files?.[0]
        if (!file || file.size > 262144) return say('Select a file up to 256 KiB.')
        const bytes = new Uint8Array(await file.arrayBuffer())
        let binary = ''
        for (const byte of bytes) binary += String.fromCharCode(byte)
        const data = btoa(binary)
        if (run !== token) return
        if (!fileType(data)) return say('Choose PNG, JPEG or PDF.')
        await add({ kind: 'file', body: file.name }, data)
        if (run === token) field('opsFile').value = ''
      }
      return
    }
    if (a === 'goto' && s.board) {
      const t = await s.db.ticketById(id)
      if (run !== token) return
      if (!t) return say('Ticket no longer available.')
      close()
      openT(id, s.ticketRow(t))
      return
    }
    if (a === 'filter' && s.board) {
      const v = viewFilters[Number(id)]
      if (!v) return
      close()
      apply(v)
      return
    }
    if (a === 'forget') {
      saveViews(viewFilters.filter((_, i) => i !== Number(id)))
    }
    if (a === 'prepared' && prepared) output('Morning briefing', prepared.lines)
    if (a === 'plan' && s.pulse && s.board && s.log) {
      say('Loading sprint scope and work logs…')
      const detail: Detail = { owners: [], escalations: [] }
      const plan = planList[Number(id)]
      if (!plan) return say('Select a saved sprint.')
      const lines = await sprintReport(s, plan, null, detail)
      if (run === token) {
        output('Sprint review', lines, {
          load: loadTable(detail.owners),
          blocks: detail.escalations,
        })
      }
    }
    if (a === 'import' && s.edit) {
      const match = mapping[Number(id)]
      if (!match) return say('Compare the issues again.')
      const { row, title } = match
      if (!confirm('Replace the title of #' + row.no + ' with ' + title + '?')) return
      const change = await s.db.doc('tickets/' + row.id).update({ title }, row.revision ?? null)
      if (run === token) {
        offerUndo(change, 'Imported #' + row.no)
        b.replaceWith('Updated')
      }
    }
    switch (b.id) {
      case 'opsBack':
        home()
        break
      case 'storageOps':
        if (s.reviewer && s.board) storage()
        break
      case 'viewUsage':
        if (s.reviewer && page === 'storage') await usageReport(run)
        break
      case 'reviewFiles':
        if (s.reviewer && page === 'storage') await reviewFiles(s, run)
        break
      case 'readInbox': {
        if (!inbox.length || !s.me) break
        const at = inbox[0]!.at
        LS.set(seenKey(), at)
        updateBadge()
        savePref('seen', { member: s.me, at })
        break
      }
      case 'personal':
        await personal(s, run)
        break
      case 'olderInbox':
        inboxLimit += 25
        followInbox(s, scope)
        break
      case 'saveView': {
        const name = field('viewName').value.trim()
        if (!name) return say('Name this view.')
        saveViews(
          [{ ...filters(), name }, ...viewFilters.filter((x) => x.name !== name)].slice(0, 15),
        )
        break
      }
      case 'brief':
      case 'standup':
      case 'risks': {
        const work =
          b.id === 'standup' ? [] : await s.db.boardWork().then((rows) => rows.filter(isEntry))
        const board = b.id === 'standup' ? s.tickets : await completeBoard()
        if (run !== token) return
        if (!board) return say('The board could not be loaded. Try again.')
        const title = b.textContent
        const show = () =>
          output(
            title,
            brief(s, b.id, work, board),
            b.id === 'risks'
              ? {
                  blocks: C.escalations(s.tickets, work, board),
                  limit: stageLimit(),
                  apply(v) {
                    if (!Number.isInteger(v) || v < 1 || v > 365)
                      return say('Enter 1–365 working days.')
                    LS.set(pref('sla'), v)
                    onLimitChange()
                    show()
                  },
                }
              : {},
          )
        show()
        break
      }
      case 'monthlyOps':
        if (s.reviewer && s.board && s.log && s.pulse) monthForm()
        break
      case 'buildMonth':
        if (page === 'monthly' && s.reviewer) await buildMonth(s, run)
        break
      case 'mgExcel':
        if (monthlyData && s.reviewer) await workbook(run)
        break
      case 'mgPrint':
        if (monthlyData && s.reviewer) printMonthly()
        break
      case 'weekly': {
        const lines = await weekly(s)
        if (run === token) output('Weekly management report', lines)
        break
      }
      case 'sprintsOps': {
        const plans = await s.db.listSprints()
        if (run !== token) return
        clearReport()
        page = 'plans'
        planList = plans
        body.innerHTML =
          button('opsBack', 'Back') +
          '<h3>Select sprint</h3>' +
          list(
            plans.map((p, i) => link('plan', i, p.name + ' · ' + p.start + ' to ' + p.end)),
            'Save a sprint under Plan first.',
          )
        break
      }
      case 'copyOps':
        await navigator.clipboard.writeText(report)
        if (run === token) say('Copied.')
        break
      case 'changeLogs':
        if (!s.logReady) return say('Wait for the selected period to load, then try again.')
        if (s.logEdit) edits(s)
        break
      case 'writeLogs':
        if (s.logEdit && s.logReady) await writeLogs(s, run)
        break
      case 'syncRM':
        if (s.edit) redmine()
        break
      case 'compareRM': {
        const f = field('rmFile').files?.[0]
        if (!f || f.size > 5242880) return say('Choose JSON up to 5 MiB.')
        const data = JSON.parse(await f.text())
        if (run === token) compare(s, data)
        break
      }
      case 'fetchRM': {
        const no = field('rmID').value
        if (!/^\d{1,32}$/.test(no)) return say('Enter a numeric issue ID.')
        const response = await fetch(s.rm + no + '.json', {
          credentials: 'include',
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        })
        if (!response.ok) throw Error()
        const data = await response.json()
        if (run === token) compare(s, data)
        break
      }
    }
  }
  let busy = false
  body.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element)) return
    const b = event.target.closest('button')
    if (!b || busy || b.id === 'slaChange') return
    const run = token
    busy = true
    b.disabled = true
    say('')
    try {
      await action(b, run)
    } catch {
      if (run === token)
        say(
          page === 'redmine'
            ? 'Import failed. Check your session or try a JSON export.'
            : 'Unable to complete this action. Check access, connection and recent changes.',
        )
    } finally {
      if (run === token) {
        busy = false
        if (b.id !== 'writeLogs' || !notice.textContent.startsWith('Updated ')) b.disabled = false
      }
    }
  })
  return { sync, reset, ticket, stageLimit }
}
