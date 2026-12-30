import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const XLSX = require(path.join(ROOT, 'vendor/xlsx.full.min.js'));
import * as FirebaseDb from '../src/infrastructure/firebase/firebaseDb.mts';
const Exporter = require(path.join(ROOT, 'src/features/exports/workbooks.mts'));

// A clean checkout must exercise real workbook generation without private snapshots.
const fixture = name => JSON.parse(fs.readFileSync(path.join(ROOT,'data',name+'.json'),'utf8'));
const snapshots = process.argv.includes('--snapshots');
const ticketsData = snapshots ? fixture('tickets') : Array.from({length:32}, (_, i) => ({
  id:String(40000+i), no:String(40000+i), title:'Test '+i, pic:'William',
  blocked:i%3===0, status:i%2?'Complete':'SIT'
}));
const unplannedData = snapshots ? fixture('unplanned') : Array.from({length:238}, (_, i) => ({
  id:'entry'+i, date:'2026-12-20', ticket:String(44566+i), desc:'Test '+i,
  type:'Other', by:'William', minutes:120, sp:0.5, urgent:false, status:'Done'
}));

function createMockFirebaseSdk(initialCollections, deniedCollections = new Set()) {
  const store = new Map();
  const listeners = new Map();
  let authUser = null;
  const authListeners = new Set();
  const resetEmailsSent = [];

  for (const [col, docs] of Object.entries(initialCollections)) {
    const map = new Map();
    for (const d of docs) {
      const copy = { ...d };
      const id = String(copy.id);
      delete copy.id;
      map.set(id, copy);
    }
    store.set(col, map);
    listeners.set(col, new Set());
  }

  function emitCollection(col) {
    const map = store.get(col) || new Map();
    const snap = {
      metadata: { fromCache: false, hasPendingWrites: false },
      docs: [...map.entries()].map(([id, data]) => ({
        id,
        data: () => ({ ...data })
      }))
    };
    for (const cb of listeners.get(col) || []) cb(snap);
  }

  const fbAuth = {
    get currentUser() { return authUser; },
    setPersistence: () => Promise.resolve(),
    onAuthStateChanged(cb) {
      authListeners.add(cb);
      cb(authUser);
      return () => authListeners.delete(cb);
    },
    async signInWithEmailAndPassword(email, password) {
      if (password !== 'secret123') {
        const err = new Error('Wrong password');
        err.code = 'auth/invalid-credential';
        throw err;
      }
      authUser = { email, uid:'mock-user' };
      for (const cb of authListeners) cb(authUser);
      return { user: authUser };
    },
    async signInWithPopup() {
      authUser = { email: 'team1@example.test', uid:'mock-user' };
      for (const cb of authListeners) cb(authUser);
      return { user: authUser };
    },
    async sendPasswordResetEmail(email) {
      resetEmailsSent.push(email);
    },
    async signOut() {
      authUser = null;
      for (const cb of authListeners) cb(null);
    }
  };

  let sequence=0;
  const firestore = {
    async runTransaction(fn) {
      const writes=[];
      await fn({
        get: ref=>ref.get(),
        set: (ref,data)=>writes.push(()=>ref.set(data)),
        delete: ref=>writes.push(()=>ref.delete())
      });
      for(const write of writes)await write();
    },
    collection(name) {
      if (!store.has(name)) {
        store.set(name, new Map());
        listeners.set(name, new Set());
      }
      return {
        onSnapshot(options, cb, errCb) {
          if (deniedCollections.has(name)) {
            const err = new Error('Missing or insufficient permissions.');
            err.code = 'permission-denied';
            if (errCb) errCb(err);
            return () => {};
          }
          listeners.get(name).add(cb);
          emitCollection(name);
          return () => listeners.get(name).delete(cb);
        },
        doc(id=String(++sequence)) {
          return {
            id,
            collection: sub=>firestore.collection(`${name}/${id}/${sub}`),
            get: ()=>({exists:store.get(name).has(id),data:()=>store.get(name).get(id)}),
            async set(obj) {
              store.get(name).set(String(id), { ...obj });
              emitCollection(name);
            },
            async update(partial) {
              const col = store.get(name);
              if (!col.has(String(id))) {
                const err = new Error('Not found');
                err.code = 'not-found';
                throw err;
              }
              col.set(String(id), { ...col.get(String(id)), ...partial });
              emitCollection(name);
            },
            async delete() {
              store.get(name).delete(String(id));
              emitCollection(name);
            }
          };
        }
      };
    }
  };

  const sdk = {
    apps: [],
    initializeApp(cfg) {
      const app = { cfg };
      sdk.apps.push(app);
      return app;
    },
    app() { return sdk.apps[0]; },
    auth: Object.assign(() => fbAuth, {
      Auth: { Persistence: { LOCAL: 'local' } },
      GoogleAuthProvider: class { setCustomParameters() {} }
    }),
    firestore: Object.assign(() => firestore,{FieldValue:{serverTimestamp:()=>new Date().toISOString()}})
  };

  return { sdk, store, resetEmailsSent, listeners };
}

async function testFirebaseAdapter() {
  // 1. Happy path: sign in, live snapshot, set/update/delete, updatedAt, Timestamp normalization
  const mock = createMockFirebaseSdk({
    tickets: ticketsData,
    unplanned: unplannedData
  });
  const { auth, db } = FirebaseDb.createFirebaseAdapter(mock.sdk, { apiKey: 'k', projectId: 'p' });

  await assert.rejects(() => auth.signIn('team1@example.test', 'bad'), /Incorrect email or password/);
  await auth.signIn('team1@example.test', 'secret123');
  assert.equal(auth.currentUser().email, 'team1@example.test');
  await auth.signOut();
  await auth.signInWithGoogle();
  assert.equal(auth.currentUser().email, 'team1@example.test');

  await auth.sendPasswordReset('team1@example.test');
  assert.deepEqual(mock.resetEmailsSent, ['team1@example.test']);

  let snapTickets = [];
  const unsub = db.collection('tickets').onSnapshot((s) => {
    snapTickets = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  assert.equal(snapTickets.length, 32);
  const [deliver] = mock.listeners.get('tickets');
  deliver({ docs: [], metadata: { fromCache: true, hasPendingWrites: false } });
  deliver({ docs: [], metadata: { fromCache: false, hasPendingWrites: true } });
  assert.equal(snapTickets.length, 32, 'Ignore cached and unconfirmed snapshots');

  await db.doc('tickets/99901').set({
    no: '99901',
    title: 'Firebase migration test',
    pic: 'William',
    team: 'Internal',
    status: 'On Development',
    blocked: false,
    closed: false,
    kendala: '',
    update: 'Created',
    createdOn: '2026-12-21',
    updatedOn: '2026-12-21',
    statusSince: '2026-12-21'
  });
  assert.equal(snapTickets.length, 33);
  const created = snapTickets.find((t) => t.id === '99901');
  assert.ok(created.updatedAt && created.updatedAt.includes('T'));

  await db.doc('tickets/99901').update({ status: 'SIT', blocked: true, kendala: 'Waiting QA' });
  const updated = snapTickets.find((t) => t.id === '99901');
  assert.equal(updated.status, 'SIT');
  assert.equal(updated.blocked, true);
  assert.equal(updated.title, 'Firebase migration test');

  await db.doc('tickets/99901').delete();
  assert.equal(snapTickets.length, 32);
  assert.equal(mock.store.get('activity').size,3);
  unsub();
  deliver({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } });
  assert.equal(snapTickets.length, 32, 'Ignore a queued snapshot after access ends');

  // 2. Permission-denied gating for outsourced developer
  const restricted = createMockFirebaseSdk(
    { tickets: ticketsData, unplanned: unplannedData },
    new Set(['unplanned'])
  );
  const outAdapter = FirebaseDb.createFirebaseAdapter(restricted.sdk, { apiKey: 'k', projectId: 'p' });
  let boardLoaded = false;
  let unplannedDenied = false;
  outAdapter.db.collection('tickets').onSnapshot((s) => { boardLoaded = s.docs.length === 32; });
  outAdapter.db.collection('unplanned').onSnapshot(
    () => { assert.fail('Outsourced account must not read unplanned'); },
    (err) => { unplannedDenied = FirebaseDb.isPermissionDenied(err); }
  );
  assert.equal(boardLoaded, true);
  assert.equal(unplannedDenied, true);
  console.log('PASS 1: firebaseDb.mts auth, CRUD, live snapshots, and permission-denied gating verified.');
}

function testUnplannedExcelExport() {
  const TYPES = [
    { n: 'Data patching', v: '--t1', s: 'Patching' },
    { n: 'Production case', v: '--t2', s: 'Prod case' },
    { n: 'Regulatory task', v: '--t3', s: 'Regulatory' },
    { n: 'Other', v: '--t4', s: 'Other' }
  ];
  const INTERNAL = ['Pengky', 'William', 'Rani'];
  const RM = 'https://simashelpdesk.simasjiwa.co.id/issues/';
  const longQ = (l) => (+l.minutes || 0) > 480 && !l.longOk;

  // Include an entry starting with "=" to verify formula injection protection
  const sampleWithFormula = [
    ...unplannedData.slice(0, 10),
    {
      ...unplannedData[0],
      id: 'formula_test',
      date: '2026-12-20',
      desc: '=HYPERLINK("http://evil.example","click")',
      minutes: 600,
      longOk: false,
      urgent: true
    }
  ];

  const built = Exporter.buildUnplannedWorkbook(XLSX, {
    filtered: sampleWithFormula,
    all: unplannedData,
    from: '2026-09-01',
    to: '2026-12-21',
    isFiltered: true,
    rmBase: RM,
    types: TYPES,
    internalPeople: INTERNAL,
    longQ
  });

  assert.equal(built.filename, 'marvel-unplanned-2026-09-01_to_2026-12-21.xlsx');
  assert.deepEqual(built.workbook.SheetNames, ['Unplanned log', 'Summary', 'All entries']);

  // Write to real .xlsx binary buffer and parse back to prove valid Excel output
  const buf = XLSX.write(built.workbook, { type: 'buffer', bookType: 'xlsx' });
  assert.ok(buf.length > 5000);
  const parsed = XLSX.read(buf, { type: 'buffer' });
  assert.deepEqual(parsed.SheetNames, ['Unplanned log', 'Summary', 'All entries']);

  const wsLog = parsed.Sheets['Unplanned log'];
  const wsAll = parsed.Sheets['All entries'];
  const logRows = XLSX.utils.sheet_to_json(wsLog, { header: 1 });
  const allRows = XLSX.utils.sheet_to_json(wsAll, { header: 1 });
  assert.equal(logRows.length, sampleWithFormula.length + 1);
  assert.equal(allRows.length, unplannedData.length + 1);
  assert.deepEqual(logRows[0], Exporter.UNPLANNED_HEADERS);

  // Check exact cell types on row 2 (rb44566): minutes=120 (n), hours=2 (n), sp=0.5 (n), urgent=false (b), link target
  assert.equal(wsLog['G2'].t, 'n');
  assert.equal(wsLog['G2'].v, 120);
  assert.equal(wsLog['H2'].t, 'n');
  assert.equal(wsLog['H2'].v, 2);
  assert.equal(wsLog['I2'].t, 'n');
  assert.equal(wsLog['I2'].v, 0.5);
  assert.equal(wsLog['J2'].t, 'b');
  assert.equal(wsLog['J2'].v, false);
  assert.equal(wsLog['C2'].l?.Target, RM + '44566');

  // Formula-prefixed description on last row (row 12) must remain plain string (no .f formula property)
  const formulaRowIdx = sampleWithFormula.length + 1;
  assert.equal(wsLog[`E${formulaRowIdx}`].t, 's');
  assert.equal(wsLog[`E${formulaRowIdx}`].f, undefined);
  assert.equal(wsLog[`E${formulaRowIdx}`].v, '=HYPERLINK("http://evil.example","click")');
  assert.equal(wsLog[`R${formulaRowIdx}`].v, 'Excluded (>8h)');

  // Check Summary sheet totals match counted entries (first 10 entries only; row 11 is excluded >8h)
  const wsSummary = parsed.Sheets['Summary'];
  const sumRows = XLSX.utils.sheet_to_json(wsSummary, { header: 1 });
  const expectedCountedMin = unplannedData.slice(0, 10).filter((l) => !longQ(l)).reduce((a, x) => a + (+x.minutes || 0), 0);
  assert.equal(sumRows[3][1], 10); // Counted entries
  assert.equal(sumRows[4][1], 1);  // Excluded entries (>8h)
  assert.equal(sumRows[5][1], Math.round((expectedCountedMin / 60) * 100) / 100);

  // Verify unfiltered export omits redundant "All entries" tab
  const unfiltered = Exporter.buildUnplannedWorkbook(XLSX, {
    filtered: unplannedData,
    all: unplannedData,
    from: '2026-09-01',
    to: '2026-12-21',
    isFiltered: false,
    rmBase: RM,
    types: TYPES,
    internalPeople: INTERNAL,
    longQ
  });
  assert.deepEqual(unfiltered.workbook.SheetNames, ['Unplanned log', 'Summary']);
  console.log('PASS 2: Unplanned Excel (.xlsx) workbook, types, hyperlinks, formula safety, and Summary totals verified.');
}

function testTicketsExcelExport() {
  const ARCH = ['Review', 'Complete', 'Closed'];
  const RM = 'https://simashelpdesk.simasjiwa.co.id/issues/';
  const active = ticketsData.filter((t) => !ARCH.includes(t.status));
  const archived = ticketsData.filter((t) => ARCH.includes(t.status));

  const built = Exporter.buildTicketsWorkbook(XLSX, {
    active,
    archived,
    todayStr: '2026-12-21',
    rmBase: RM,
    stageLabel: (s) => s,
    healthOf: (t) => (ARCH.includes(t.status) ? 'done' : t.blocked ? 'blocked' : 'fresh'),
    healthLabels: { fresh: 'Fresh', due: 'Check-in due', wait: 'Waiting on others', blocked: 'Blocked', done: 'Archived' },
    teamOf: () => 'Outsource'
  });

  assert.equal(built.filename, 'marvel-sprint-board-2026-12-21.xlsx');
  assert.equal(built.rowCount, 32);

  const buf = XLSX.write(built.workbook, { type: 'buffer', bookType: 'xlsx' });
  const parsed = XLSX.read(buf, { type: 'buffer' });
  assert.deepEqual(parsed.SheetNames, ['Active board', 'Archive']);

  const wsActive = parsed.Sheets['Active board'];
  const wsArchive = parsed.Sheets['Archive'];
  const activeRows = XLSX.utils.sheet_to_json(wsActive, { header: 1 });
  const archiveRows = XLSX.utils.sheet_to_json(wsArchive, { header: 1 });
  assert.equal(activeRows.length, active.length + 1);
  assert.equal(archiveRows.length, archived.length + 1);
  assert.deepEqual(activeRows[0], Exporter.TICKET_HEADERS);
  assert.equal(wsActive['G2'].t, 'b');
  assert.equal(wsActive['L2'].l?.Target, RM + active[0].no);

  // Verify CSV fallback output includes UTF-8 BOM
  const csv = Exporter.buildCsvFallback(['A', 'B'], [[{ v: 'hello, "world"' }, { v: '42' }]]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"hello, ""world""",42'));

  // Verify empty export returns exported: false
  assert.deepEqual(Exporter.exportTicketsExcel({ active: [], archived: [] }), { exported: false, reason: 'empty' });
  assert.deepEqual(Exporter.exportUnplannedExcel({ filtered: [] }), { exported: false, reason: 'empty' });
  console.log('PASS 3: Sprint board Excel (.xlsx) workbook, Archive tab, hyperlinks, CSV fallback, and empty guards verified.');
}

async function run() {
  await testFirebaseAdapter();
  testUnplannedExcelExport();
  testTicketsExcelExport();
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
