import type firebase from 'firebase/compat/app'
import { createFirebaseAdapter, type FirebaseConfig } from './firebaseDb.mts'

interface BrowserRuntime {
  firebase?: typeof firebase
  FirebaseDb?: { createFirebaseAdapter: typeof createFirebaseAdapter }
}
export function initializeFirebase(runtime: BrowserRuntime | Window, config?: FirebaseConfig) {
  if (
    !('firebase' in runtime) ||
    !runtime.firebase ||
    !config?.apiKey ||
    !config.projectId ||
    config.apiKey.startsWith('YOUR_') ||
    config.projectId.startsWith('YOUR_')
  )
    return null
  // The compat SDK is supplied by the page. The synthetic test harness supplies
  // a factory before startup, keeping Chrome tests disconnected from Firebase.
  const create = runtime.FirebaseDb?.createFirebaseAdapter ?? createFirebaseAdapter
  return create(runtime.firebase, config)
}
