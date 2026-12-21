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
5. Open [firestore.rules](firestore.rules), replace the two placeholder outsource emails with Mas Anto's and Mas Zul's actual email addresses, paste the rules into the **Rules** tab, and click **Publish**.

## 3. Enable Email and Password authentication

1. Open **Build**, then **Authentication**, and click **Get started**.
2. Select **Email/Password**, enable the first toggle (**Email/Password**), and click **Save**.
3. Open the **Users** tab and click **Add user** for each of the five team members:
   - `william.antony@simasjiwa.co.id`
   - `pengky@simasjiwa.co.id`
   - `silviana.putri@simasjiwa.co.id`
   - Mas Anto's email (matching `firestore.rules`)
   - Mas Zul's email (matching `firestore.rules`)
4. Assign a temporary password for each account, or tell team members to click **Reset password** on the Marvel ops sign-in form to set their own password.
5. Open **Settings**, then **Authorized domains**, and add `<your-github-username>.github.io` after you know your GitHub Pages domain. `localhost` is authorized by default.

## 4. Register the web app and fill in config.js

1. Open **Project settings** (gear icon), scroll to **Your apps**, and click the web icon (`</>`).
2. Name the app `marvel-ops-web`, leave Firebase Hosting unchecked, and click **Register app**.
3. Copy the `firebaseConfig` object (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
4. Open `config.js` (or copy `config.example.js` to `config.js`) and paste the `firebaseConfig` values.

## 5. Import the existing data into Firestore

Run the built-in Node importer with your internal Firebase account (`william.antony@simasjiwa.co.id`). No `npm install` is required.

```powershell
# Preview counts without writing
node scripts/import_firestore.mjs --dry-run

# Import 32 tickets and 238 unplanned entries, then verify counts in Firestore
node scripts/import_firestore.mjs --email william.antony@simasjiwa.co.id --password YOUR_PASSWORD --verify
```

Expected output confirms `tickets=32, unplanned=238`.

## 6. Test locally on localhost

Serve the project directory over HTTP (do not open `index.html` over `file://`):

```powershell
python -m http.server 5173
```

Open `http://localhost:5173` and verify these checks:
1. Sign in with an internal account (`william.antony@simasjiwa.co.id`). Confirm **Sprint board**, **Unplanned work**, and **Pulse** all appear and show live counts in the header.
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
