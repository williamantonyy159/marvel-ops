#!/usr/bin/env node
/**
 * One-time importer for data/tickets.json (32 docs) and data/unplanned.json (238 docs)
 * into Cloud Firestore using only built-in Node APIs (no npm install required).
 *
 * Reads apiKey and projectId from config.js, signs in with an internal Firebase Auth
 * account, and commits documents via the Firestore REST API.
 *
 * Usage:
 *   node scripts/import_firestore.mjs --dry-run
 *   node scripts/import_firestore.mjs --email team1@example.test --password YOUR_PASS
 *   node scripts/import_firestore.mjs --email team1@example.test --password YOUR_PASS --verify
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const out = { dryRun: false, verify: false, email: process.env.FIREBASE_EMAIL || '', password: process.env.FIREBASE_PASSWORD || '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--verify') out.verify = true;
    else if (a === '--email' && argv[i + 1]) out.email = argv[++i];
    else if (a === '--password' && argv[i + 1]) out.password = argv[++i];
  }
  return out;
}

function loadConfig() {
  const cfgPath = path.join(ROOT, 'config.js');
  if (!fs.existsSync(cfgPath)) {
    throw new Error('config.js not found. Copy config.example.js to config.js and fill in firebaseConfig.');
  }
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(cfgPath, 'utf8'), sandbox);
  const fc = sandbox.window.MARVEL_OPS_CONFIG?.firebaseConfig || {};
  if (!fc.apiKey || fc.apiKey.startsWith('YOUR_') || !fc.projectId || fc.projectId.startsWith('YOUR_')) {
    throw new Error('config.js still contains placeholder values. Fill in firebaseConfig first.');
  }
  return fc;
}

function toFirestoreValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return { integerValue: String(v) };
    return { doubleValue: v };
  }
  return { stringValue: String(v) };
}

function toFirestoreFields(docObj) {
  const fields = {};
  for (const [k, v] of Object.entries(docObj)) {
    if (k === 'id' || v === undefined) continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

async function signIn(apiKey, email, password) {
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(`Firebase Auth failed: ${data?.error?.message || resp.status}`);
  }
  return {idToken:data.idToken,uid:data.localId,email:data.email.toLowerCase()};
}

async function commitBatch(projectId, idToken, writes) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:commit`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ writes })
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(`Firestore commit failed (${resp.status}): ${JSON.stringify(data)}`);
  }
}

async function importCollection(projectId, user, collectionName, records) {
  const root = `projects/${projectId}/databases/(default)/documents`;
  // Import only new records. Keep each group under the rules' access-call limit.
  const batchSize = 2;
  for (let i = 0; i < records.length; i += batchSize) {
    const chunk = records.slice(i, i + batchSize);
    const writes = chunk.flatMap(rec => {
      const eventId = randomUUID();
      const name = `${root}/${collectionName}/${rec.id}`;
      const fields = toFirestoreFields({...rec,revision:eventId});
      const event = toFirestoreFields({
        kind: collectionName, recordId: String(rec.id), uid: user.uid, email: user.email, before: null
      });
      event.after = { mapValue: { fields } };
      return [
        { update: { name, fields }, currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] },
        { update: { name: name + '/audit/head', fields: toFirestoreFields({ eventId }) } },
        { update: { name: root + '/activity/' + eventId, fields: event },
          updateTransforms: [{ fieldPath: 'after.updatedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }
      ];
    });
    await commitBatch(projectId, user.idToken, writes);
    console.log(`  ${collectionName}: committed ${Math.min(i + batchSize, records.length)}/${records.length}`);
  }
}

async function countCollection(projectId, idToken, collectionName) {
  let count = 0;
  let pageToken = '';
  do {
    const qs = new URLSearchParams({ pageSize: '300' });
    if (pageToken) qs.set('pageToken', pageToken);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${collectionName}?${qs}`;
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
    const data = await resp.json();
    if (!resp.ok) throw new Error(`Verify failed for ${collectionName}: ${JSON.stringify(data)}`);
    count += (data.documents || []).length;
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return count;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tickets = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/tickets.json'), 'utf8'));
  const unplanned = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/unplanned.json'), 'utf8'));

  if (args.dryRun) {
    console.log(`Dry run OK: ${tickets.length} tickets and ${unplanned.length} unplanned entries ready to import.`);
    console.log('Sample ticket fields:', Object.keys(toFirestoreFields(tickets[0])).join(', '));
    console.log('Sample unplanned fields:', Object.keys(toFirestoreFields(unplanned[0])).join(', '));
    return;
  }

  const fc = loadConfig();
  if (!args.email || !args.password) {
    console.error('Provide --email and --password (or set FIREBASE_EMAIL and FIREBASE_PASSWORD).');
    process.exit(1);
  }

  console.log(`Signing in as ${args.email} on project ${fc.projectId}...`);
  const user = await signIn(fc.apiKey, args.email, args.password);

  const { idToken } = user;
  console.log('Importing tickets...');
  await importCollection(fc.projectId, user, 'tickets', tickets);

  console.log('Importing unplanned...');
  await importCollection(fc.projectId, user, 'unplanned', unplanned);

  if (args.verify) {
    const tCount = await countCollection(fc.projectId, idToken, 'tickets');
    const uCount = await countCollection(fc.projectId, idToken, 'unplanned');
    console.log(`Verified counts in Firestore: tickets=${tCount}, unplanned=${uCount}`);
    if (tCount < tickets.length || uCount < unplanned.length) {
      throw new Error('Document count in Firestore is smaller than expected.');
    }
  }
  console.log('Import complete.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
