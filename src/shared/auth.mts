import type { Identity } from './domain.mts'

export interface AuthClient {
  onAuthStateChanged(cb: (user: Identity | null) => void): () => void
  currentUser(): Identity | null
  signIn(email: string, password: string, create?: boolean): Promise<Identity>
  signInWithGoogle(): Promise<Identity>
  sendVerification(): Promise<void>
  refreshVerification(): Promise<Identity>
  sendPasswordReset(email: string): Promise<void>
  signOut(): Promise<void>
}

export function errorCode(err: unknown): string {
  return err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
    ? err.code
    : ''
}
