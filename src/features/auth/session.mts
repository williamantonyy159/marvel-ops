import {
  accessFor,
  presets,
  type AccessRecord,
  type Identity,
  type Permissions,
  type ReviewRecord,
} from '../../shared/domain.mts'
import { isPermissionDenied, type Database } from '../../infrastructure/firebase/firebaseDb.mts'
import type { AuthClient } from '../../shared/auth.mts'

export type AuthStatus = 'loading' | 'unconfigured' | 'adapter_error' | 'signed_out' | 'signed_in'
export type AccessStatus = AccessRecord['status'] | 'new' | 'verify' | 'error' | ''
type Stop = () => void

export interface SessionState {
  phase: AuthStatus
  access: AccessStatus
  email: string
  grants: Permissions | null
  memberId: string | null
  queue: ReviewRecord[] | null
}

interface SessionHooks {
  reset: () => void
  change: (state: SessionState) => void
  record: (kind: 'access' | 'listener') => void
}

type AccessDb = Pick<Database, 'watchAccess' | 'watchQueue'>
type Adapter = { auth: AuthClient; db: AccessDb }

function empty(phase: AuthStatus): SessionState {
  return { phase, access: '', email: '', grants: null, memberId: null, queue: null }
}

// A callback can arrive after its listener was removed. An identity change
// invalidates both listeners. A new access record invalidates only the queue.
export function createSession(hooks: SessionHooks) {
  let adapter: Adapter | undefined
  let stopIdentity: Stop | undefined, stopAccess: Stop | undefined, stopQueue: Stop | undefined
  let generation = 0,
    queueVersion = 0
  let state = empty('loading')

  function publish(next: SessionState) {
    state = next
    hooks.change(next)
  }
  function detachQueue() {
    queueVersion++
    stopQueue?.()
    stopQueue = undefined
  }
  function detach() {
    generation++
    detachQueue()
    stopAccess?.()
    stopAccess = undefined
    hooks.reset()
  }
  function start(user: Identity | null) {
    detach()
    const current = adapter
    if (!user || !current) {
      publish(empty('signed_out'))
      return
    }
    const token = generation
    const identity = { ...empty('signed_in'), email: user.email || '' }
    const active = () => token === generation
    function fail() {
      if (!active()) return
      detach()
      hooks.record('listener')
      publish({ ...identity, access: 'error' })
    }
    if (!user.email) {
      fail()
      return
    }
    if (!user.emailVerified) {
      publish({ ...identity, access: 'verify' })
      return
    }
    publish(identity)
    const unsubscribe = current.db.watchAccess(
      user,
      (request) => {
        if (!active()) return
        detachQueue()
        hooks.reset()
        if (request) {
          const access = request.email === identity.email.toLowerCase() ? request.status : 'denied'
          const grants = access === 'denied' ? null : accessFor(request)
          publish({
            ...identity,
            access,
            grants,
            memberId: grants ? request.memberId || null : null,
          })
          return
        }
        // Only the reviewer may read both collections. An absent request by itself
        // never authorizes access.
        publish(identity)
        const version = queueVersion
        const watching = () => active() && version === queueVersion
        const stop = current.db.watchQueue(
          (records) => {
            if (!watching()) return
            const previous = new Map(state.queue?.map((row) => [row.uid, row]))
            const queue = records
              .map((row) => {
                const old = previous.get(row.uid)
                return old && old.updatedAt?.isEqual?.(row.updatedAt) && old.status === row.status
                  ? old
                  : row
              })
              .sort(
                (a, b) =>
                  Number(b.status === 'pending') - Number(a.status === 'pending') ||
                  a.email.localeCompare(b.email),
              )
            publish({ ...identity, access: 'approved', grants: presets.Internal, queue })
          },
          (error) => {
            if (!watching()) return
            if (!state.queue && isPermissionDenied(error)) {
              detachQueue()
              publish({ ...identity, access: 'new' })
            } else fail()
          },
        )
        if (watching()) stopQueue = stop
        else stop()
      },
      fail,
    )
    if (active()) stopAccess = unsubscribe
    else unsubscribe()
  }

  function connect(next: Adapter) {
    stopIdentity?.()
    if (adapter) {
      detach()
      publish(empty('loading'))
    }
    adapter = next
    stopIdentity = next.auth.onAuthStateChanged((user) => {
      if (adapter === next) start(user)
    })
  }
  function retry() {
    start(adapter?.auth.currentUser() ?? null)
  }
  async function verify() {
    const auth = adapter?.auth
    if (!auth) return
    const token = generation
    const refreshed = await auth.refreshVerification()
    if (!refreshed.emailVerified) return false
    if (token === generation && auth.currentUser()?.uid === refreshed.uid) start(refreshed)
    return true
  }
  return {
    connect,
    retry,
    verify,
    signOut: () => adapter?.auth.signOut(),
    stop() {
      stopIdentity?.()
      stopIdentity = undefined
      adapter = undefined
      detach()
      publish(empty('signed_out'))
    },
  }
}
