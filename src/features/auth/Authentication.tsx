import { useImperativeHandle, useState, type Ref } from 'react'
import { errorCode, type AuthClient } from '../../shared/auth.mts'
import type { AccessStatus, AuthStatus } from './session.mts'

interface AuthView {
  phase: AuthStatus
  access: AccessStatus
  email: string
  auth: AuthClient | null
  retry: () => void
  verify: () => Promise<boolean | undefined>
  request: () => Promise<void>
}
export type AuthHandle = (view: AuthView | null) => void

const messages = {
  verify: [
    'Verify your email',
    'Send a verification link, open it in your inbox, then return here to continue.',
  ],
  pending: ['Request pending', 'You’ll get access here as soon as your request is approved.'],
  denied: ['Access denied', 'Contact the reviewer if you need this decision reconsidered.'],
  error: ['Could not check access', 'Check your connection and try again.'],
  approved: ['No tabs available', 'Open the full app to use your approved tabs.'],
  viewer: ['Board access only', 'Your role gives you access to the sprint board.'],
  editor: ['Board access only', 'Your role gives you access to the sprint board.'],
  new: ['Request access', 'The reviewer will choose which tabs you can use.'],
} satisfies Record<Exclude<AccessStatus, ''>, [string, string]>

type Action = 'google' | 'login' | 'create' | 'reset' | 'send' | 'refresh' | 'request'
function Controls({ view, auth }: { view: AuthView; auth: AuthClient }) {
  const [pending, setPending] = useState<Action | null>(null)
  const [info, setInfo] = useState('')
  const [error, setError] = useState('')
  const busy = pending !== null
  async function run(action: Action, form?: HTMLFormElement | null) {
    if (busy) return
    const email = form?.elements.namedItem('auth_email')
    const password = form?.elements.namedItem('auth_pass')
    setInfo('')
    setError('')
    setPending(action)
    try {
      if (action === 'google') await auth.signInWithGoogle()
      if (action === 'send') {
        await auth.sendVerification()
        setInfo('Verification email sent. Check your inbox.')
      }
      if (action === 'refresh' && (await view.verify()) === false)
        setInfo('Open the verification link first, then try again.')
      if (action === 'request') await view.request()
      if (email instanceof HTMLInputElement && password instanceof HTMLInputElement) {
        if (action === 'reset') {
          if (!email.reportValidity()) return
          try {
            await auth.sendPasswordReset(email.value.trim())
          } catch (err) {
            if (errorCode(err) !== 'auth/user-not-found') throw err
          }
          setInfo(
            'If this address uses a password, check your inbox and spam folder for a reset link. For a Google account, use Sign in with Google.',
          )
        } else if (action === 'login' || action === 'create') {
          await auth.signIn(email.value.trim(), password.value, action === 'create')
        }
      }
    } catch (err) {
      if (action === 'reset')
        setError('Could not request a reset. Check the address or try again later.')
      else if (view.phase === 'signed_in')
        setError('Could not complete this action. Please try again.')
      else setError(err instanceof Error ? err.message : 'Sign-in failed.')
    } finally {
      setPending(null)
    }
  }
  const notice = (
    <>
      {error && (
        <p className="bsub" role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      )}
      {info && (
        <p className="bsub" role="status" style={{ color: 'var(--good)' }}>
          {info}
        </p>
      )}
    </>
  )
  if (view.phase === 'signed_in') {
    const [title, description] = messages[view.access || 'error']
    return (
      <>
        <div className="bhead" role="status">
          <b>{title}</b>
          <span>{description}</span>
        </div>
        <p className="muted" style={{ overflowWrap: 'anywhere' }}>
          Signed in as {view.email}
        </p>
        {notice}
        <div className="authacts">
          {view.access === 'new' && (
            <button
              className="btn pri"
              data-action="request"
              disabled={busy}
              onClick={() => run('request')}
            >
              Request access
            </button>
          )}
          {view.access === 'verify' && (
            <>
              <button
                className="btn pri"
                data-action="send"
                disabled={busy}
                onClick={() => run('send')}
              >
                Send verification email
              </button>
              <button
                className="btn"
                data-action="refresh"
                disabled={busy}
                onClick={() => run('refresh')}
              >
                I’ve verified my email
              </button>
            </>
          )}
          {view.access === 'error' && (
            <button className="btn" data-action="retry" onClick={view.retry}>
              Try again
            </button>
          )}
        </div>
      </>
    )
  }
  return (
    <>
      <div className="bhead">
        <b>Sign in</b>
        <span>Sign in to open Marvel ops or request access.</span>
      </div>
      {notice}
      <div className="authacts">
        <button
          type="button"
          className="btn pri"
          id="googleSignInBtn"
          disabled={busy}
          onClick={() => run('google')}
        >
          {pending === 'google' ? 'Signing in…' : 'Sign in with Google'}
        </button>
      </div>
      <details style={{ marginTop: 14 }}>
        <summary className="muted" style={{ cursor: 'pointer', fontSize: 14 }}>
          Or sign in with email and password
        </summary>
        <form
          id="authForm"
          className="authform"
          onSubmit={(event) => {
            event.preventDefault()
            const native = event.nativeEvent
            const create = native instanceof SubmitEvent && native.submitter?.id === 'authCreateBtn'
            void run(create ? 'create' : 'login', event.currentTarget)
          }}
        >
          <div>
            <label className="lab" htmlFor="auth_email">
              Email
            </label>
            <input
              className="in"
              id="auth_email"
              name="auth_email"
              type="email"
              autoComplete="email"
              required
              placeholder="name@example.com"
            />
          </div>
          <div>
            <label className="lab" htmlFor="auth_pass">
              Password
            </label>
            <input
              className="in"
              id="auth_pass"
              name="auth_pass"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Password"
            />
          </div>
          <div className="authacts" style={{ margin: 0 }}>
            <button type="submit" className="btn" id="authSubmitBtn" disabled={busy}>
              {pending === 'login' ? 'Signing in…' : 'Sign in'}
            </button>
            <button
              type="button"
              className="btn ghost"
              id="authResetBtn"
              disabled={busy}
              onClick={(e) => run('reset', e.currentTarget.form)}
            >
              Reset password
            </button>
            <button type="submit" className="btn" id="authCreateBtn" disabled={busy}>
              {pending === 'create' ? 'Creating account…' : 'Create account'}
            </button>
          </div>
        </form>
      </details>
    </>
  )
}

export function Authentication({ ref }: { ref: Ref<AuthHandle> }) {
  const [view, setView] = useState<AuthView | null>(null)
  useImperativeHandle(ref, () => setView, [])
  if (!view) return null
  if (view.phase === 'adapter_error')
    return (
      <>
        <div className="bhead" role="alert">
          <b>Could not load sign-in</b>
          <span>Check your connection and try again.</span>
        </div>
        <button className="btn pri" id="retryLoad" onClick={view.retry}>
          Try again
        </button>
      </>
    )
  if (view.phase === 'unconfigured')
    return (
      <div className="bhead">
        <b>Setup needed</b>
        <span>
          Copy <code>config.example.js</code> to <code>config.js</code> and paste your Firebase Web
          App config. See <code>SETUP.md</code> for setup steps.
        </span>
      </div>
    )
  if (!view.auth || view.phase === 'loading')
    return (
      <div className="bhead">
        <b>–</b>
        <span>Connecting…</span>
      </div>
    )
  return (
    <Controls
      key={view.phase + ':' + view.email + ':' + view.access}
      view={view}
      auth={view.auth}
    />
  )
}
