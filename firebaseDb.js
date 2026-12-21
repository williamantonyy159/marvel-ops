(function (root) {
  'use strict';

  const AUTH_ERRORS = {
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/wrong-password': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found for that email.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
    'auth/popup-closed-by-user': 'Sign-in window was closed before completing.',
    'auth/popup-blocked': 'Popup was blocked by the browser. Allow popups for this site and try again.'
  };

  function friendlyAuthError(err) {
    const code = err && err.code ? String(err.code) : '';
    return AUTH_ERRORS[code] || (err && err.message) || 'Sign-in failed.';
  }

  function isPermissionDenied(err) {
    const code = err && err.code ? String(err.code) : '';
    return code === 'permission-denied' || code.endsWith('/permission-denied');
  }

  function parseDocPath(path) {
    const parts = String(path).split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(`Invalid document path "${path}". Expected "<collection>/<id>".`);
    }
    return { collectionName: parts[0], docId: parts[1] };
  }

  function normalizeDocData(raw) {
    const out = Object.assign({}, raw || {});
    if (out.updatedAt && typeof out.updatedAt.toDate === 'function') {
      out.updatedAt = out.updatedAt.toDate().toISOString();
    }
    return out;
  }

  function createFirebaseAdapter(sdk, firebaseConfig) {
    if (!sdk || typeof sdk.initializeApp !== 'function') {
      throw new Error('Firebase SDK is not loaded.');
    }

    const app = sdk.apps && sdk.apps.length ? sdk.app() : sdk.initializeApp(firebaseConfig);
    const fbAuth = sdk.auth(app);
    const firestore = sdk.firestore(app);

    if (fbAuth.setPersistence && sdk.auth?.Auth?.Persistence?.LOCAL) {
      fbAuth.setPersistence(sdk.auth.Auth.Persistence.LOCAL).catch(() => {});
    }

    const auth = {
      onAuthStateChanged(cb) {
        return fbAuth.onAuthStateChanged(cb);
      },
      currentUser() {
        return fbAuth.currentUser || null;
      },
      async signIn(email, password) {
        try {
          const cred = await fbAuth.signInWithEmailAndPassword(String(email || '').trim(), String(password || ''));
          return cred.user;
        } catch (err) {
          const wrapped = new Error(friendlyAuthError(err));
          wrapped.code = err && err.code ? err.code : 'auth/error';
          throw wrapped;
        }
      },
      async signInWithGoogle() {
        try {
          const provider = new sdk.auth.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          const cred = await fbAuth.signInWithPopup(provider);
          return cred.user;
        } catch (err) {
          const wrapped = new Error(friendlyAuthError(err));
          wrapped.code = err && err.code ? err.code : 'auth/error';
          throw wrapped;
        }
      },
      async sendPasswordReset(email) {
        const clean = String(email || '').trim();
        if (!clean) {
          const err = new Error('Enter your email address first.');
          err.code = 'auth/invalid-email';
          throw err;
        }
        try {
          await fbAuth.sendPasswordResetEmail(clean);
        } catch (err) {
          const wrapped = new Error(friendlyAuthError(err));
          wrapped.code = err && err.code ? err.code : 'auth/error';
          throw wrapped;
        }
      },
      signOut() {
        return fbAuth.signOut();
      }
    };

    const db = {
      collection(name) {
        const ref = firestore.collection(name);
        return {
          onSnapshot(cb, errCb) {
            return ref.onSnapshot(
              (snap) => {
                const docs = (snap.docs || []).map((d) => ({
                  id: d.id,
                  data: () => normalizeDocData(d.data())
                }));
                cb({ docs, syncedAt: new Date() });
              },
              (err) => {
                if (errCb) {
                  const wrapped = new Error(err?.message || 'Firestore listener error');
                  wrapped.code = isPermissionDenied(err) ? 'permission-denied' : (err?.code || 'unknown');
                  errCb(wrapped);
                }
              }
            );
          }
        };
      },

      doc(path) {
        const { collectionName, docId } = parseDocPath(path);
        const ref = firestore.collection(collectionName).doc(docId);
        return {
          set(obj) {
            const payload = Object.assign({}, obj, {
              updatedAt: new Date().toISOString()
            });
            delete payload.id;
            return ref.set(payload);
          },
          update(partial) {
            const patch = Object.assign({}, partial, {
              updatedAt: new Date().toISOString()
            });
            delete patch.id;
            return ref.update(patch);
          },
          delete() {
            return ref.delete();
          }
        };
      }
    };

    return { auth, db };
  }

  root.FirebaseDb = {
    createFirebaseAdapter,
    isPermissionDenied,
    friendlyAuthError
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.FirebaseDb;
  }
})(typeof window !== 'undefined' ? window : globalThis);
