# Marvel Ops · private Firestore backups

**Initial state — disabled.** Manual runs create one archive without cleanup. Scheduled runs at 19:00 UTC (02:00 WIB the next day) require a repository variable matching the public key from a successful recovery drill. No billing upgrade, external packages, service account keys or changes to the rules publisher are required.

## 1. Set up the reader

Inspect setup-cloud.sh before running it in Google Cloud Shell as the project administrator. It verifies the project number, enables the Drive and identity APIs and creates a separate pool, provider, service account and conditional read-only role. Only this repository's backup workflow on main, dispatched or scheduled, can use that provider. This identity can read private Firestore data across the default database, including history, independently of application roles. Protect main and restrict who can modify workflows. This script stops on a name conflict. If interrupted, inspect the resources before retrying.

## 2. Connect personal Drive on your computer

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview?project=marvel-ops-4d6c2). For a dedicated OAuth app use External audience, your own support address and only the non-sensitive drive.file scope. Do not change the publishing status of an existing app used by others. If the project already has an unrelated consent setup, use a separate free Google Cloud project for OAuth and enable Drive API there. No billing is needed. Ensure the app is in production before granting offline access. External testing grants can expire in seven days.
2. In **Clients**, create a **Desktop app** and download its JSON into a private directory. Use a dedicated client. Do not send this file, tokens, keys or archives to chat or commit them.
3. On the computer with your browser, install Node.js 24 LTS, unpack the backup tools and open a terminal in their directory. Replace both arguments below. Use the approved personal Google account, even if the browser suggests a work account.

~~~sh
node setup.mjs "/path/to/client_secret.json" "your-account@gmail.com"
~~~

4. Open the link printed by the script in a browser on the same computer. The script uses a single-use local callback and PKCE. It verifies the selected account and creates a new private Marvel Ops/Backups folder pair. It can only see Drive files authorized for this app. Do this once. Repeating setup generates a new key and folders.
5. The terminal reports a private directory under your home folder. Store recovery.pem offline in two secure locations. This is an unencrypted private key. Use encrypted storage. Losing it makes all its backups unreadable. Never place it in GitHub or the destination Drive. Keep prior keys through their retention periods.
6. In [GitHub Environments](https://github.com/williamantonyy159/marvel-ops/settings/environments), create **backup**, restrict deployment branches to the branch **main**, and create its environment secret **MARVEL_DRIVE_CONFIG** with the complete contents of drive-secret.json. This file contains a refresh token and the public encryption key. Use a private text editor. Do not log it. Secure or remove local credential copies after provisioning. Repository integration access alone does not provision this secret.

## 3. Test a real archive before scheduling

1. In [Actions](https://github.com/williamantonyy159/marvel-ops/actions/workflows/backup.yml), run **Encrypted Firestore backup** manually from main. Confirm success and download the resulting .mops file from the private Backups folder. The uploader downloads the ciphertext again to verify its SHA-256 digest. No plaintext is written to runner disk by the backup script.
2. On a trusted local machine with the [Firestore emulator](https://firebase.google.com/docs/emulator-suite/install_and_configure) installed, start a fresh isolated instance. The command below uses the standalone emulator JAR and a compatible Java runtime. Bind only to localhost. Never use an exposed or shared emulator. No production credentials are needed.

~~~sh
java -jar "/path/to/cloud-firestore-emulator.jar" --host 127.0.0.1 --port 8184 --project_id demo-marvel-dr
~~~

3. In a second terminal run the following from the backup tools directory. The recovery script refuses other targets by design. It writes to a fresh named emulator database and compares every restored path and typed field. Compare totals and dates with your records. Stop the emulator and protect any local logs after the drill.

~~~sh
node restore.mjs "/path/to/recovery.pem" "/path/to/download.mops"
~~~

4. Only after the drill passes, create the **repository Actions variable** [BACKUP_VERIFIED_KEY](https://github.com/williamantonyy159/marvel-ops/settings/variables/actions) with just the fingerprint printed after the equals sign. This is a public fingerprint. Do not enter the private key. Delete this variable to pause scheduled runs. Manual runs stay available.
5. Enable email for failed Actions workflows in GitHub notification settings and check the first scheduled result. A skipped or delayed schedule may generate no alert. Independently check the latest verified copy daily. GitHub can disable schedules after 60 days of public repository inactivity. The schedule is best effort.

## Scope and limits

- Covers the fourteen known root collections (including boardNotes, boardFiles, boardEditors and boardPreferences) and nested audit heads, including those of deleted parents. Reads are pinned to one server readTime. Missing legacy history is allowed. New root collections stop the job. Review any new subcollection before adopting it. Firestore Auth accounts, deployed rules, indexes, IAM and document metadata are outside the document archive. This is an isolated recovery tool. No production overwrite command is included.
- Client-side gzip and AES-256-GCM with a new key and nonce per archive. RSA-OAEP SHA-256 wraps the key. Keep the private key separate. The workflow can read data and operate on its Drive files. It is important to protect workflow changes even with encryption.
- Scheduled runs trash only matching owned, unshared, checksum-matched archives older than 190 days in the configured folder after verifying a new upload. The newest eligible snapshot older than 190 days is retained across scheduling gaps. Drive trash can consume space for another 30 days. A failed or missed run cannot create a recovery point. Six months of history accrues over time.
- Stop for review if tickets, logs or teamAccess are empty, total documents exceed 10,000, raw data exceeds 256 MiB, the encrypted archive exceeds 20 MB or free space falls below two archive sizes. Check daily reads and network use periodically. These guards do not reserve quota. A full daily run currently needs roughly 295 document reads plus the time sample, count queries and metadata overhead.
- If OAuth is revoked, pause scheduling and reconnect using the same client. Preserve the old private keys and archives. If a credential leaks, revoke it and remove the environment secret. Disable the dedicated provider in Google IAM to stop token exchange.

## Recovery and integrity review

Every regression run restores an encrypted synthetic snapshot to a disposable emulator database and checks each record. Live private keys stay offline. Repeat the manual restore above quarterly and after changes to the recovery key or archive format. Capture the restore date and record count without copying private data into Git.

After each snapshot, review aggregate counts for unmatched ticket numbers, sprint references, missing attachments, replies, duplicate numbers and audit pointers. Some numbers refer to external tickets and some links point to deleted records. Review before repairing. A finding does not authorize deletion. The existing manifest checks still stop incomplete backups.

During an incident, pause writes, preserve the last known good archive, run the emulator drill, reconcile counts against the last healthy snapshot and review later changes separately. Restore individual deletions from Activity where possible. For wider recovery, validate in an isolated project and obtain explicit authorization before any live import. Verify roles, board and work logs, then resume writes and verify a fresh backup. Do not expose the private key to CI.
