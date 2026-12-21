// Copy this file to config.js and paste your Firebase Web App config
// from Firebase Console -> Project settings -> Your apps -> SDK setup.
//
// Firebase web config values are public client identifiers (access is enforced
// by Firebase Authentication and firestore.rules), so committing config.js for
// GitHub Pages deployment is safe.
window.MARVEL_OPS_CONFIG = {
  firebaseConfig: {
    apiKey: 'YOUR_API_KEY',
    authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
    projectId: 'YOUR_PROJECT_ID',
    storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
    messagingSenderId: 'YOUR_SENDER_ID',
    appId: 'YOUR_APP_ID'
  },

  // 'auto' shows Sprint board + Unplanned + Pulse for internal users,
  // and Sprint board only when Firestore denies access to unplanned.
  mode: 'auto',

  // Optional: only needed if deploying two separate pages with mode: 'internal'
  boardUrl: ''
};
