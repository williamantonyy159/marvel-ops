import type firebase from 'firebase/compat/app'
import type {} from 'firebase/compat/firestore'
import type {
  Ticket,
  WorkLog,
  Leave,
  Directory,
  MemberPeriod,
  AccessRecord,
  ReviewRecord,
  Permissions,
  Identity,
  SprintPlan,
  SprintItem,
  Note,
  Presence,
  SavedView,
} from '../../shared/domain.mts'
import {
  createAuth,
  requireUser,
  userEmail,
  isPermissionDenied,
  friendlyAuthError,
} from './firebaseAuth.mts'
export { isPermissionDenied, friendlyAuthError }
type Timestamp = firebase.firestore.Timestamp
type Transaction = firebase.firestore.Transaction
type Snapshot<T> = firebase.firestore.DocumentSnapshot<T>
type Query<T> = firebase.firestore.Query<T>
type QueryResult<T> = firebase.firestore.QuerySnapshot<T>
type Cursor<T> = firebase.firestore.QueryDocumentSnapshot<T>
type Failure = (err: firebase.firestore.FirestoreError) => void
type Receive<T> = (value: T) => void
type Stop = () => void
type Stored<T> = Omit<T, 'id' | 'updatedAt'> & { updatedAt?: Timestamp | string }
type Records = { tickets: Stored<Ticket>; unplanned: Stored<WorkLog>; leave: Leave }
type WorkKind = 'tickets' | 'unplanned'
type WorkRecord = Records[WorkKind]
type PendingWork = Partial<Omit<Ticket, 'updatedAt'> | Omit<WorkLog, 'updatedAt'>> & {
  updatedAt: firebase.firestore.FieldValue
  revision: string
}
type Activity = {
  kind: WorkKind
  recordId: string
  before: WorkRecord | null
  after: WorkRecord | null
  uid: string
  email: string
  at: Timestamp
  undoOf?: string
  restoredFrom?: string
  baseRevision?: string | null
}
type ActivityWrite = Omit<Activity, 'at' | 'after'> & {
  at: firebase.firestore.FieldValue
  after: Activity['after'] | PendingWork
}
type BoardEntry = (Presence | Note) & { uid: string; at: Timestamp }
type FeedEntry = (Presence | Note) & { id: string; uid: string; at: number }
type Preferences = { views?: string; seen?: string }
type Collections = Records & {
  boardPreferences: Preferences
  boardEditors: BoardEntry
  boardNotes: BoardEntry
  boardFiles: { uid: string; data: string }
  accessRequests: AccessRecord
  teamAccess: AccessRecord
  leaveVersions: Record<string, string>
  activity: Activity
  sprints: SprintPlan
  sprintItems: SprintItem
  members: Directory
}
type Writes = {
  activity: ActivityWrite
  boardEditors: Presence & { at: firebase.firestore.FieldValue }
  boardNotes: Note & { uid: string; at: firebase.firestore.FieldValue }
  sprints: SprintPlan & { updatedAt: firebase.firestore.FieldValue }
}
type LiveCollection<T> = { docs: { id: string; data: () => T }[]; syncedAt: Date }
export type FirebaseConfig = { apiKey: string; projectId: string; [key: string]: unknown }
function parseDocPath(path: string) {
  const [collectionName, docId, ...rest] = path.split('/')
  if ((collectionName !== 'tickets' && collectionName !== 'unplanned') || !docId || rest.length)
    throw new Error('Invalid work document path')
  return { collectionName, docId }
}

function normalizeDocData<T extends { updatedAt?: Timestamp | string }>(raw: T) {
  const { updatedAt, ...fields } = raw
  return updatedAt === undefined
    ? fields
    : {
        ...fields,
        updatedAt: typeof updatedAt === 'string' ? updatedAt : updatedAt.toDate().toISOString(),
      }
}

export function createFirebaseAdapter(sdk: typeof firebase, firebaseConfig: FirebaseConfig) {
  if (!sdk?.initializeApp) throw new Error('Firebase SDK is not loaded.')
  const app = sdk.apps?.length ? sdk.app() : sdk.initializeApp(firebaseConfig)
  const fbAuth = sdk.auth(app)
  const firestore = sdk.firestore(app)
  const auth = createAuth(sdk, fbAuth)
  // Keep the SDK's untyped collection boundary in one place. Write permissions
  // and document invariants are still enforced by Firestore rules.
  function collection<K extends keyof Collections>(name: K) {
    return firestore.collection(name) as firebase.firestore.CollectionReference<Collections[K]>
  }
  // Compat reference types use one schema for both writes and reads. Only the
  // write side accepts server timestamp sentinels, resolved before delivery.
  function writeCollection<K extends keyof Writes>(name: K) {
    return firestore.collection(name) as firebase.firestore.CollectionReference<Writes[K]>
  }
  function directory() {
    return firestore.doc('members/directory') as firebase.firestore.DocumentReference<Directory>
  }

  function listen<T>(ref: Query<T>, next: Receive<QueryResult<T>>, error?: Failure): Stop
  function listen<T>(
    ref: firebase.firestore.DocumentReference<T>,
    next: Receive<Snapshot<T>>,
    error?: Failure,
  ): Stop
  function listen<S extends { metadata: firebase.firestore.SnapshotMetadata }>(
    ref: {
      onSnapshot(
        options: firebase.firestore.SnapshotListenOptions,
        next: Receive<S>,
        error: Failure,
      ): Stop
    },
    next: Receive<S>,
    error?: Failure,
  ): Stop {
    let active = true
    const stop = ref.onSnapshot(
      { includeMetadataChanges: true },
      (snap) => {
        if (active && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) next(snap)
      },
      (err) => {
        if (active) error?.(err)
      },
    )
    return () => {
      active = false
      stop()
    }
  }

  function ticketRow(doc: Snapshot<Records['tickets']>): Ticket {
    const data = doc.data()
    if (!data) throw new Error('Ticket no longer available')
    return { ...normalizeDocData(data), id: doc.id }
  }
  const requests = collection('accessRequests')
  const undoConflict = () =>
    Object.assign(new Error('Change no longer current'), { code: 'undo-conflict' })
  function undoAction(
    user: Identity,
    kind: WorkKind | 'leave',
    recordId: string,
    reverse: (tx: Transaction) => Promise<void>,
  ) {
    const expires = Date.now() + 10000
    let used = false
    return {
      kind,
      recordId,
      uid: user.uid,
      expires,
      async undo() {
        if (used || Date.now() >= expires || fbAuth.currentUser?.uid !== user.uid)
          throw undoConflict()
        used = true
        return firestore.runTransaction(reverse)
      },
    }
  }

  const db = {
    watchPreferences(next: Receive<Preferences>, error?: Failure) {
      return listen(
        collection('boardPreferences').doc(requireUser(fbAuth).uid),
        (snap) => next(snap.data() || {}),
        error,
      )
    },
    async savePreferences(
      ...[field, value]: ['views', SavedView[]] | ['seen', { member: string; at: number }]
    ) {
      const ref = collection('boardPreferences').doc(requireUser(fbAuth).uid)
      if (field === 'views') return ref.set({ views: JSON.stringify(value) }, { merge: true })
      await firestore.runTransaction(async (tx) => {
        const before = (await tx.get(ref)).data()?.seen
        const seen = new Map<string, number>(before ? JSON.parse(before) : [])
        seen.set(value.member, Math.max(value.at, seen.get(value.member) || 0))
        tx.set(ref, { seen: JSON.stringify([...seen]) }, { merge: true })
      })
    },
    watchBoardWork(
      kind: 'presence' | 'inbox' | 'ticket',
      value: string,
      next: (rows: FeedEntry[], more?: boolean) => void,
      error?: Failure,
      size = 25,
    ) {
      const presence = kind === 'presence',
        field = kind === 'inbox' ? 'mention' : 'ticket'
      const q = collection(presence ? 'boardEditors' : 'boardNotes').where(field, '==', value)
      const decode = (snap: QueryResult<BoardEntry>) =>
        snap.docs.map((d) => ({ ...d.data(), id: d.id, at: d.data().at.toMillis() }))
      if (presence) return listen(q, (snap) => next(decode(snap)), error)
      // Keep the newest window live. The extra row tells us if older work exists.
      let stop = listen(
        q.orderBy('at', 'desc').limit(size + 1),
        (snap) => {
          next(decode(snap).slice(0, size), snap.size > size)
        },
        (err) => {
          if (err.code !== 'failed-precondition') return error?.(err)
          // Legacy projects can still read during composite index creation.
          stop = listen(
            q,
            (snap) => {
              const rows = decode(snap).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
              next(rows.slice(0, size), rows.length > size)
            },
            error,
          )
        },
      )
      return () => stop()
    },
    async boardWork(kind?: Note['kind']) {
      const col = collection('boardNotes')
      const read = async (k: Note['kind']) => {
        const q = k === 'task' ? col.where('done', '==', false) : col.where('kind', '==', k)
        return (await q.get({ source: 'server' })).docs.map((d) => ({
          ...d.data(),
          id: d.id,
          at: d.data().at.toMillis(),
        }))
      }
      return kind ? read(kind) : (await Promise.all([read('task'), read('dependency')])).flat()
    },
    async removeAttachment(id: string) {
      const batch = firestore.batch()
      for (const name of ['boardNotes', 'boardFiles'] as const)
        batch.delete(collection(name).doc(id))
      await batch.commit()
    },
    async presence(...[ticket, author]: [null] | [string, string]) {
      const ref = writeCollection('boardEditors').doc(requireUser(fbAuth).uid)
      if (ticket === null) return ref.delete()
      return ref.set({ ticket, author, at: sdk.firestore.FieldValue.serverTimestamp() })
    },
    async addNote(note: Note, data?: string) {
      const ref = writeCollection('boardNotes').doc(
        ...(note.kind === 'dependency' ? ['edge_' + note.ticket + '_' + note.target] : []),
      )
      const uid = requireUser(fbAuth).uid
      const batch = firestore.batch()
      if (data) batch.set(collection('boardFiles').doc(ref.id), { uid, data })
      batch.set(ref, { ...note, uid, at: sdk.firestore.FieldValue.serverTimestamp() })
      await batch.commit()
      return ref.id
    },
    async attachment(id: string) {
      const file = await collection('boardFiles').doc(id).get({ source: 'server' })
      const data = file.data()
      if (!data) throw new Error('Attachment no longer available')
      return data.data
    },
    async changeTask(
      old: Pick<FeedEntry, 'id' | 'at'>,
      patch: { done: boolean; due?: string } | null,
      author: string,
    ) {
      const ref = collection('boardNotes').doc(old.id)
      const uid = requireUser(fbAuth).uid
      await firestore.runTransaction(async (tx) => {
        const doc = await tx.get(ref)
        if (!doc.exists || doc.data()?.at.toMillis() !== old.at) throw new Error('Record changed')
        if (!patch) tx.delete(ref)
        else
          tx.update(ref, { ...patch, author, uid, at: sdk.firestore.FieldValue.serverTimestamp() })
      })
    },

    accessVersion: 2,
    watchMembers(next: Receive<Directory>, error?: Failure) {
      return listen(directory(), (snap) => next(snap.data() || { version: 0, entries: {} }), error)
    },
    async saveMember(id: string | null, period: MemberPeriod, version: number) {
      const ref = directory()
      const key = id || 'm' + collection('members').doc().id
      await firestore.runTransaction(async (tx) => {
        const current: Directory = (await tx.get(ref)).data() || { version: 0, entries: {} }
        if (current.version !== version)
          throw Object.assign(new Error('Team changed'), { code: 'edit-conflict' })
        const prior = current.entries[key] || []
        tx.set(ref, {
          version: version + 1,
          changed: key,
          entries: { ...current.entries, [key]: [...prior, period] },
        })
      })
    },
    watchAccess(user: Identity, next: Receive<AccessRecord | null>, error?: Failure) {
      const email = userEmail(user)
      let stopRequest: Stop | undefined
      const stopTeam = listen(
        collection('teamAccess').doc(email),
        (snap) => {
          stopRequest?.()
          const record = snap.data()
          if (record) next({ ...record, email })
          else
            stopRequest = listen(requests.doc(user.uid), (req) => next(req.data() || null), error)
        },
        error,
      )
      return () => {
        stopTeam()
        stopRequest?.()
      }
    },
    watchQueue(next: Receive<ReviewRecord[]>, error?: Failure) {
      let members: ReviewRecord[] | undefined, guests: ReviewRecord[] | undefined
      function publish() {
        if (!members || !guests) return
        const assigned = new Set(members.map((r) => r.email))
        next([...members, ...guests.filter((r) => !assigned.has(r.email))])
      }
      const stopMembers = listen(
        collection('teamAccess'),
        (snap) => {
          members = snap.docs.map((d) => ({ ...d.data(), email: d.id, uid: d.id, team: true }))
          publish()
        },
        error,
      )
      const stopGuests = listen(
        requests,
        (snap) => {
          guests = snap.docs.map((d) => ({ ...d.data(), uid: d.id, team: false }))
          publish()
        },
        error,
      )
      return () => {
        stopMembers()
        stopGuests()
      }
    },
    requestAccess() {
      const user = requireUser(fbAuth)
      return requests.doc(user.uid).set({
        email: userEmail(user),
        status: 'pending',
        updatedAt: sdk.firestore.FieldValue.serverTimestamp(),
      })
    },
    reviewAccess(
      uid: string,
      permissions: Permissions | null,
      team = false,
      memberId?: string | null,
    ) {
      const ref = team ? collection('teamAccess') : requests
      return ref.doc(uid).update({
        status: permissions ? 'approved' : 'denied',
        permissions: permissions || null,
        ...(memberId === undefined ? {} : { memberId }),
        updatedAt: sdk.firestore.FieldValue.serverTimestamp(),
      })
    },
    async setLeave(person: string, dates: string[], minutes: number) {
      const user = requireUser(fbAuth)
      const refs = dates.map((date) => collection('leave').doc(person + '_' + date))
      // Mark each affected day, including cleared days. Reapplying the same value
      // must also invalidate older undo buttons. One small map per person/year.
      const years = [...new Set(dates.map((date) => date.slice(0, 4)))]
      const stamps = years.map((year) => collection('leaveVersions').doc(person + '_' + year))
      function write(tx: Transaction, values: number[]) {
        refs.forEach((ref, i) => {
          if (values[i]) tx.set(ref, { person, date: dates[i]!, minutes: values[i] })
          else tx.delete(ref)
        })
        const token = collection('leaveVersions').doc().id
        stamps.forEach((ref, i) => {
          const days = dates.filter((d) => d.startsWith(years[i]!))
          tx.set(ref, Object.fromEntries(days.map((d) => [d, token])), { merge: true })
        })
        return token
      }
      const saved = await firestore.runTransaction(async (tx) => {
        const rows = await Promise.all(refs.map((ref) => tx.get(ref)))
        const before = rows.map((row) => row.data()?.minutes || 0)
        return {
          before,
          token: write(
            tx,
            dates.map(() => minutes),
          ),
        }
      })
      return undoAction(user, 'leave', person, async (tx) => {
        const versions = await Promise.all(stamps.map((ref) => tx.get(ref)))
        const current = await Promise.all(refs.map((ref) => tx.get(ref)))
        for (const [i, date] of dates.entries()) {
          const version = versions[years.indexOf(date.slice(0, 4))]?.data()?.[date]
          if (version !== saved.token || (current[i]?.data()?.minutes || 0) !== minutes)
            throw undoConflict()
        }
        write(tx, saved.before)
      })
    },

    watchFirstLog(next: Receive<string>, error?: Failure) {
      return listen(
        collection('unplanned').orderBy('date').limit(1),
        (snap) => next(snap.docs[0]?.data().date || ''),
        error,
      )
    },
    async historyPage(
      cursor: Cursor<Records['unplanned']> | null = null,
      before: string | null = null,
    ) {
      let query = collection('unplanned').orderBy('date', 'desc')
      if (before) query = query.where('date', '<', before)
      if (cursor) query = query.startAfter(cursor)
      const snap = await query.limit(101).get({ source: 'server' })
      const docs = snap.docs.slice(0, 100)
      return {
        rows: docs.map((d) => ({ ...normalizeDocData(d.data()), id: d.id })),
        cursor: snap.size > 100 ? (docs.at(-1) ?? null) : null,
      }
    },
    async exportLogs() {
      // One consistent server snapshot, including legacy rows with no date.
      const snap = await collection('unplanned').get({ source: 'server' })
      return snap.docs.map((d) => ({ ...normalizeDocData(d.data()), id: d.id }))
    },
    watchTickets(
      archiveStages: readonly string[],
      archived: boolean,
      limit: number | null,
      next: Receive<Ticket[]>,
      error?: Failure,
    ) {
      let query = collection('tickets').where('status', archived ? 'in' : 'not-in', archiveStages)
      if (limit) query = query.limit(limit)
      return listen(query, (snap) => next(snap.docs.map(ticketRow)), error)
    },
    watchTicketNumbers(numbers: string[], next: Receive<Ticket[]>, error?: Failure) {
      const query = collection('tickets').where('no', 'in', numbers)
      return listen(query, (snap) => next(snap.docs.map(ticketRow)), error)
    },
    async listSprints() {
      const snap = await collection('sprints').orderBy('start', 'desc').get({ source: 'server' })
      return snap.docs.map((doc) => ({ ...doc.data(), id: doc.id }))
    },
    async readSprint(plan: SprintPlan & { id: string }) {
      const snap = await collection('sprintItems')
        .where('sprint', '==', plan.id)
        .get({ source: 'server' })
      const current = await collection('sprints').doc(plan.id).get({ source: 'server' })
      if (current.data()?.version !== plan.version)
        throw Object.assign(new Error('Sprint changed'), { code: 'edit-conflict' })
      return snap.docs.map((doc) => doc.data())
    },
    async saveSprint(plan: SprintPlan, items: SprintItem[], previous: SprintItem[]) {
      const ref = collection('sprints').doc(...(plan.id ? [plan.id] : []))
      const itemRef = (id: string) => collection('sprintItems').doc(ref.id + '_' + id)
      const next = new Map(items.map((row) => [row.ticket, row]))
      const prior = new Map(previous.map((row) => [row.ticket, row]))
      if (next.size !== items.length) throw new Error('Duplicate ticket')
      const { name, goal, start, end } = plan
      const version = plan.version + 1
      await firestore.runTransaction(async (tx) => {
        const current = await tx.get(ref)
        if ((current.data()?.version ?? 0) !== plan.version)
          throw Object.assign(new Error('Sprint changed'), { code: 'edit-conflict' })
        // Older plans have no snapshot. Freeze their pre-edit values, never the edited draft.
        const priorPlan = current.data()
        const baseline = priorPlan?.baseline ?? {
          version: priorPlan?.version ?? 1,
          legacy: !!priorPlan,
          start: priorPlan?.start ?? start,
          end: priorPlan?.end ?? end,
          estimates: Object.fromEntries(
            (priorPlan ? previous : items).map((i) => [i.ticket, i.estimate]),
          ),
        }
        tx.set(writeCollection('sprints').doc(ref.id), {
          name,
          goal,
          start,
          end,
          version,
          baseline,
          updatedAt: sdk.firestore.FieldValue.serverTimestamp(),
        })
        for (const { ticket, estimate, actual } of items) {
          const old = prior.get(ticket)
          if (old && old.estimate === estimate && old.actual === actual) continue
          tx.set(itemRef(ticket), { sprint: ref.id, ticket, estimate, actual })
        }
        for (const id of prior.keys()) if (!next.has(id)) tx.delete(itemRef(id))
      })
      return { ...plan, id: ref.id, version }
    },
    async planningInputs(start: string, end: string, historyStart: string, historyEnd: string) {
      const range = async <K extends 'leave' | 'unplanned'>(name: K, from: string, to: string) => {
        const snap = await collection(name)
          .where('date', '>=', from)
          .where('date', '<=', to)
          .get({ source: 'server' })
        return snap.docs.map((d) => d.data())
      }
      const [leave, logs] = await Promise.all([
        range('leave', start, end),
        range('unplanned', historyStart, historyEnd),
      ])
      return { leave, logs }
    },
    async allTickets() {
      const snap = await collection('tickets').get({ source: 'server' })
      return snap.docs.map(ticketRow)
    },
    async ticketById(id: string) {
      const snap = await collection('tickets').doc(id).get({ source: 'server' })
      return snap.exists ? ticketRow(snap) : null
    },
    collection<K extends keyof Records>(name: K, bounds?: readonly [string, string] | null) {
      let ref: Query<Collections[K]> = collection(name)
      if (bounds) ref = ref.where('date', '>=', bounds[0]).where('date', '<=', bounds[1])
      return {
        onSnapshot(
          cb: Receive<LiveCollection<Omit<Records[K], 'updatedAt'> & { updatedAt?: string }>>,
          errCb?: Receive<Error & { code: string }>,
        ) {
          return listen(
            ref,
            (snap) => {
              const docs = (snap.docs || []).map((d) => ({
                id: d.id,
                data: () =>
                  normalizeDocData<Records[K] & { updatedAt?: Timestamp | string }>(d.data()),
              }))
              cb({ docs, syncedAt: new Date() })
            },
            (err) => {
              if (errCb) {
                const wrapped = new Error(err?.message || 'Firestore listener error')
                errCb(
                  Object.assign(wrapped, {
                    code: isPermissionDenied(err) ? 'permission-denied' : err?.code || 'unknown',
                  }),
                )
              }
            },
          )
        },
      }
    },

    async activityPage(
      cursor: Cursor<Activity> | null = null,
      size = 30,
      kind: WorkKind | null = null,
      since: Timestamp | null = null,
    ) {
      let query: Query<Activity> = collection('activity')
      if (kind) query = query.where('kind', '==', kind)
      // Include the checkpoint timestamp so concurrent events sharing it are replayed.
      if (since != null) query = query.where('at', '>=', since)
      query = query.orderBy('at', 'desc')
      if (cursor) query = query.startAfter(cursor)
      const snap = await query.limit(size + 1).get({ source: 'server' })
      const rows = snap.docs.slice(0, size)
      return {
        events: rows.map((d) => ({ ...d.data(), id: d.id })),
        cursor: snap.size > size ? (rows.at(-1) ?? null) : null,
      }
    },

    async ticketHistory(id: string) {
      // Two equalities use Firestore index merging. Sort only this ticket's events.
      const snap = await collection('activity')
        .where('kind', '==', 'tickets')
        .where('recordId', '==', id)
        .get({ source: 'server' })
      return snap.docs
        .map((doc) => ({ ...doc.data(), id: doc.id }))
        .sort(
          (a, b) =>
            b.at.seconds - a.at.seconds ||
            b.at.nanoseconds - a.at.nanoseconds ||
            (a.id === b.id ? 0 : a.id < b.id ? 1 : -1),
        )
    },

    async restoreActivity(eventId: string) {
      const user = requireUser(fbAuth)
      const history = collection('activity')
      const event = writeCollection('activity').doc()
      const unavailable = () =>
        Object.assign(new Error('Deletion no longer current'), { code: 'restore-conflict' })
      await firestore.runTransaction(async (tx) => {
        const source = (await tx.get(history.doc(eventId))).data()
        if (!source?.before || source.after !== null) throw unavailable()
        const { kind, recordId, before } = source
        const ref = collection(kind).doc(recordId)
        const head = ref.collection('audit').doc('head')
        const pointer = await tx.get(head)
        if (pointer.data()?.eventId !== eventId || (await tx.get(ref)).exists) throw unavailable()

        // Keep the original work dates. The new event owns the recovery time.
        const after = { ...before, revision: event.id }
        tx.set(ref, after)
        tx.set(head, { eventId: event.id })
        tx.set(event, {
          kind,
          recordId,
          before: null,
          after,
          restoredFrom: eventId,
          uid: user.uid,
          email: userEmail(user),
          at: sdk.firestore.FieldValue.serverTimestamp(),
        })
      })
    },

    doc(path: string) {
      const { collectionName: kind, docId: recordId } = parseDocPath(path)
      const ref = collection(kind).doc(recordId)
      function save(
        operation: 'create' | 'update' | 'delete',
        fields: Partial<Ticket | WorkLog>,
        expectedRevision?: string | null,
      ) {
        const user = requireUser(fbAuth)
        const event = writeCollection('activity').doc()
        const head = ref.collection('audit').doc('head')
        let initial: Snapshot<WorkRecord> | undefined
        let previous: WorkRecord | null = null
        const conflict = () => Object.assign(new Error('Record changed'), { code: 'edit-conflict' })
        const commit = () =>
          firestore.runTransaction(async (tx) => {
            const current = await tx.get(ref)
            if (current.exists === (operation === 'create')) throw conflict()
            // Null explicitly means the form opened a legacy record with no revision.
            // Undefined is reserved for transactions that do not originate from a form.
            if (
              expectedRevision !== undefined &&
              (current.data()?.revision ?? null) !== expectedRevision
            )
              throw conflict()
            if (initial && !initial.isEqual(current)) {
              const old = initial.data(),
                fresh = current.data()
              const overlaps =
                operation !== 'update' ||
                !old ||
                !fresh ||
                Object.keys(fields).some(
                  (key) =>
                    JSON.stringify(Reflect.get(old, key)) !==
                    JSON.stringify(Reflect.get(fresh, key)),
                )
              if (overlaps) throw conflict()
            }
            initial = current
            const before = current.data() ?? null
            previous = before
            let after = null
            if (operation === 'delete') {
              tx.delete(ref)
            } else {
              const patch = {
                ...fields,
                revision: event.id,
                updatedAt: sdk.firestore.FieldValue.serverTimestamp(),
              }
              if ('id' in patch) delete patch.id
              after = { ...before, ...patch }
              tx.set(ref as firebase.firestore.DocumentReference<WorkRecord | PendingWork>, after)
            }
            tx.set(head, { eventId: event.id })
            tx.set(event, {
              kind,
              recordId,
              before,
              after,
              ...(after === null ? { baseRevision: before?.revision ?? null } : {}),
              uid: user.uid,
              email: userEmail(user),
              at: sdk.firestore.FieldValue.serverTimestamp(),
            })
          })
        // Rules may reject a stale before-image before the SDK retries the transaction.
        return commit()
          .catch(async (err) => {
            if (
              !isPermissionDenied(err) ||
              !initial ||
              operation === 'create' ||
              fbAuth.currentUser?.uid !== user.uid
            )
              throw err
            const latest = await ref.get({ source: 'server' })
            if (initial.isEqual(latest)) throw err
            if (operation === 'delete') throw conflict()
            return commit()
          })
          .then(() => {
            if (operation === 'create') return
            const before = previous
            if (!before) throw conflict()
            return undoAction(user, kind, recordId, async (tx) => {
              // Rules validate the private head and both snapshots without granting
              // editors access to the Activity feed.
              const current = await tx.get(ref)
              if (current.exists !== (operation !== 'delete')) throw undoConflict()
              const inverse = writeCollection('activity').doc()
              const after = { ...before, revision: inverse.id }
              tx.set(ref, after)
              tx.set(head, { eventId: inverse.id })
              tx.set(inverse, {
                kind,
                recordId,
                before: current.data() || null,
                after,
                undoOf: event.id,
                uid: user.uid,
                email: userEmail(user),
                at: sdk.firestore.FieldValue.serverTimestamp(),
              })
            })
          })
      }
      return {
        set: (fields: Omit<Ticket, 'id'> | Omit<WorkLog, 'id'>) => save('create', fields),
        update: (fields: Partial<Ticket | WorkLog>, revision?: string | null) =>
          save('update', fields, revision),
        delete: (revision?: string | null) => save('delete', {}, revision),
      }
    },
  }

  return { auth, db }
}

export type FirebaseAdapter = ReturnType<typeof createFirebaseAdapter>
export type Database = FirebaseAdapter['db']
