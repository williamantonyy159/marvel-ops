# Marvel ops setup and deployment guide

Marvel ops is a static web app backed by Firebase Authentication and Cloud Firestore on the free Spark plan. It runs on GitHub Pages with no build step and no backend server.

## 1. Create the Firebase project

Create the project under your personal Gmail account so Google Workspace policies do not block setup.

1. Open [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. Name the project `marvel-ops`, disable Google Analytics, and click **Create project**.
3. Leave the project on the free **Spark** plan. Do not add a billing account.

## 2. Enable Cloud Firestore and deploy access rules

1. Open **Build**, then **Firestore Database**, and click **Create database**.
2. Choose **Standard edition**, select the **asia-southeast1 (Singapore)** location, and click **Next**.
3. Start in **production mode** and click **Create**.
4. Open the **Rules** tab in Firestore Database.
5. The public [firestore.rules](firestore.rules) template uses example addresses. Save the current production rules for rollback. In the Firebase console, preserve both deployed team lists when replacing the rest of the rules. Keep real addresses out of Git.

### Rolling out access requests

- Enable Google and Email/Password sign-in and allow account creation under Authentication. Verify that the email verification template works for your domain. Existing password users must verify their address once if it is still unverified, including anyone running the importer.
- Publish the new rules and the matching Pages files together during a coordinated release. The old page cannot send verification links. The new page needs the new rules to check access. Reload open tabs after rollout.
- Sign in to **Marvel ops** with the designated Google account. Its lowercase address is matched by SHA-256 in `reviewerAddress()`. The digest avoids printing the address in the source and is not a secret. Firestore checks the verified email and Google provider. The reviewer only manages requests.
- A verified user outside the existing team lists selects **Request access**. The reviewer sees the request in the app, selects **Viewer** (read and export) or **Editor** (also add, edit and delete tickets), and chooses **Approve** or **Deny**. Reopen the app to manage requests at any time. There are no notification emails for decisions.
- **Save role** and **Revoke** apply to request-based access only. Denied requests stay available for reconsideration. Each `accessRequests/{uid}` document is bound to the verified email at submission. After a change of email on the same UID, an administrator must clear the old request before the new address can apply.

### Testing the rules locally

Use Java 25 (for Firestore emulator 1.23.0) and a disposable checkout with Node. Install test tools locally with `npm install --no-save --package-lock=false firebase@12 @firebase/rules-unit-testing@5 firebase-tools`. Run `npx firebase setup:emulators:firestore`, then launch the downloaded emulator JAR with `java -jar <path-to-jar> --host 127.0.0.1 --port 8181 --project_id demo-marvel-access`. In another terminal run `node scripts/test_access.mjs`. The suite substitutes synthetic identities and clears only the local demo database.

## 3. Configure sign-in for the original team

1. Open **Build**, then **Authentication**, and click **Get started**.
2. Enable **Email/Password** and **Google**.
3. For new setups, use the **Users** tab to add original team members whose addresses match the private Firestore lists.
4. Assign a temporary password for each account, or tell team members to click **Reset password** on the Marvel ops sign-in form to set their own password.
5. Open **Settings**, then **Authorized domains**, and add `<your-github-username>.github.io` after you know your GitHub Pages domain. `localhost` is authorized by default.

## 4. Register the web app and fill in config.js

1. Open **Project settings** (gear icon), scroll to **Your apps**, and click the web icon (`</>`).
2. Name the app `marvel-ops-web`, leave Firebase Hosting unchecked, and click **Register app**.
3. Copy the `firebaseConfig` object (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. Open `config.js` (or copy `config.example.js` to `config.js`) and paste the `firebaseConfig` values.

## 5. Import the existing data into Firestore

Run the built-in Node importer with your internal Firebase account (`team1@example.test`). No `npm install` is required.

```powershell
# Preview counts without writing
node scripts/import_firestore.mjs --dry-run

# Import 32 tickets and 238 unplanned entries, then verify counts in Firestore
node scripts/import_firestore.mjs --email team1@example.test --password YOUR_PASSWORD --verify
```

Expected output confirms `tickets=32, unplanned=238`.

## 6. Test locally on localhost

Serve the project directory over HTTP (do not open `index.html` over `file://`):

```powershell
python -m http.server 5173
```

Open `http://localhost:5173` and verify these checks:
1. Sign in with an internal account (`team1@example.test`). Confirm **Sprint board**, **Unplanned work**, and **Pulse** all appear and show live counts in the header.
2. Open a second browser tab at `http://localhost:5173`. Drag a ticket on tab 1 and confirm tab 2 updates immediately without refreshing.
3. Click **Export Excel** on **Sprint board** and **Unplanned work**. Open both `.xlsx` files in Microsoft Excel or Google Sheets and check tabs, numbers, clickable Redmine links, and the `Summary` tab.
4. Click **Sign out**, then sign in with an outsourced developer account. Confirm only **Sprint board** appears and **Unplanned work** and **Pulse** stay hidden.

## 7. Deploy to GitHub Pages

1. Create a GitHub repository (for example, `marvel-ops`).
2. Commit and push the runtime files:
   - `index.html`
   - `firebaseDb.js`
   - `exporter.js`
   - `config.js`
   - `config.example.js`
   - `vendor/xlsx.full.min.js`
   - `firestore.rules`
   - `SETUP.md`
   Leave `data/`, `sheets-import/`, and `legacy/` out of a public repository so exported operational snapshots are not publicly readable in git.
3. In GitHub, open **Settings**, then **Pages**. Set **Source** to **Deploy from a branch**, pick `main` and `/ (root)`, and click **Save**.
4. Confirm `<your-github-username>.github.io` is listed in Firebase Authentication under **Settings** and **Authorized domains**.
5. Share the GitHub Pages URL with the team. Internal members see all three tabs, and outsourced developers see only **Sprint board**.
