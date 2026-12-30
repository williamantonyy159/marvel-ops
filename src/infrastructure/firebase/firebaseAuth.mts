import type firebase from 'firebase/compat/app'
import type {} from 'firebase/compat/auth'
import type { Identity } from '../../shared/domain.mts'

import { errorCode, type AuthClient } from '../../shared/auth.mts'
export function friendlyAuthError(err: unknown): string {
  return AUTH_ERRORS[errorCode(err)] || (err instanceof Error && err.message) || 'Sign-in failed.'
}
export function isPermissionDenied(err: unknown): boolean {
  const code = errorCode(err)
  return code === 'permission-denied' || code.endsWith('/permission-denied')
}
function authFailure(err: unknown) {
  return Object.assign(new Error(friendlyAuthError(err)), { code: errorCode(err) || 'auth/error' })
}
export function requireUser(auth: firebase.auth.Auth) {
  const user = auth.currentUser
  if (!user) throw new Error('Sign in again to continue.')
  return user
}
export function userEmail(user: Pick<Identity, 'email'>) {
  if (!user.email) throw new Error('This account has no email address.')
  return user.email.toLowerCase()
}
export function createAuth(sdk: typeof firebase, fbAuth: firebase.auth.Auth): AuthClient {
  const persistence = sdk.auth.Auth?.Persistence?.LOCAL
  if (persistence) void fbAuth.setPersistence(persistence).catch(() => {})

  async function signIn(request: () => Promise<firebase.auth.UserCredential>) {
    try {
      const { user } = await request()
      if (!user) throw new Error('Sign-in failed.')
      return user
    } catch (err) {
      throw authFailure(err)
    }
  }
  return {
    onAuthStateChanged(cb) {
      return fbAuth.onAuthStateChanged(cb)
    },
    currentUser() {
      return fbAuth.currentUser
    },
    signIn(email, password, create = false) {
      const method = create ? 'createUserWithEmailAndPassword' : 'signInWithEmailAndPassword'
      return signIn(() => fbAuth[method](email.trim(), password))
    },
    sendVerification() {
      return requireUser(fbAuth).sendEmailVerification()
    },
    async refreshVerification() {
      const user = requireUser(fbAuth)
      await user.reload()
      await user.getIdToken(true)
      return user
    },
    signInWithGoogle() {
      return signIn(() => {
        const provider = new sdk.auth.GoogleAuthProvider()
        provider.setCustomParameters({ prompt: 'select_account' })
        return fbAuth.signInWithPopup(provider)
      })
    },
    async sendPasswordReset(email) {
      const clean = email.trim()
      if (!clean)
        throw Object.assign(new Error('Enter your email address first.'), {
          code: 'auth/invalid-email',
        })
      try {
        await fbAuth.sendPasswordResetEmail(clean)
      } catch (err) {
        throw authFailure(err)
      }
    },
    signOut() {
      return fbAuth.signOut()
    },
  }
}

const AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/user-not-found': 'No account found for that email.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'Try signing in or resetting your password.',
  'auth/weak-password': 'Choose a stronger password with at least six characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-closed-by-user': 'Sign-in window was closed before completing.',
  'auth/popup-blocked':
    'Popup was blocked by the browser. Allow popups for this site and try again.',
}
