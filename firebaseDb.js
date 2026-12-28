(function (root) {
  'use strict';

  const AUTH_ERRORS = {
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
      async signIn(email, password, create = false) {
        try {
          const method = create ? 'createUserWithEmailAndPassword' : 'signInWithEmailAndPassword';
          const cred = await fbAuth[method](String(email || '').trim(), String(password || ''));
          return cred.user;
        } catch (err) {
          const wrapped = new Error(friendlyAuthError(err));
          wrapped.code = err && err.code ? err.code : 'auth/error';
          throw wrapped;
        }
      },
      sendVerification() {
        return fbAuth.currentUser.sendEmailVerification();
      },
      async refreshVerification() {
        const user = fbAuth.currentUser;
        await user.reload();
        await user.getIdToken(true);
        return user;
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

    // A previous account's local cache is not evidence of this account's permissions.
    function listen(ref, next, error) {
      let active = true;
      const stop = ref.onSnapshot({ includeMetadataChanges: true }, snap => {
        if (active && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) next(snap);
      }, err => {
        if (active && error) error(err);
      });
      return () => {
        active = false;
        stop();
      };
    }

    const ticketRow = doc => ({...normalizeDocData(doc.data()), id:doc.id});
    const requests = firestore.collection('accessRequests');
    const undoConflict = () => Object.assign(new Error('Change no longer current'), {code: 'undo-conflict'});
    function undoAction(user, kind, recordId, reverse) {
      const expires = Date.now() + 10000;
      let used = false;
      return {kind, recordId, uid: user.uid, expires, async undo() {
        if (used || Date.now() >= expires || fbAuth.currentUser?.uid !== user.uid) throw undoConflict();
        used = true;
        return firestore.runTransaction(reverse);
      }};
    }

    const db = {
      watchPreferences(next,error){
        return listen(firestore.collection('boardPreferences').doc(fbAuth.currentUser.uid),
          snap=>next(snap.data()||{}),error);
      },
      async savePreferences(field,value){
        const ref=firestore.collection('boardPreferences').doc(fbAuth.currentUser.uid);
        if(field==='views')return ref.set({views:JSON.stringify(value)},{merge:true});
        await firestore.runTransaction(async tx=>{
          const before=(await tx.get(ref)).data()?.seen;
          const seen=new Map(before?JSON.parse(before):[]);
          seen.set(value.member,Math.max(value.at,seen.get(value.member)||0));
          tx.set(ref,{seen:JSON.stringify([...seen])},{merge:true});
        });
      },
      watchBoardWork(kind,value,next,error,size=25){
        const presence=kind==='presence',field=kind==='inbox'?'mention':'ticket';
        const q=firestore.collection(presence?'boardEditors':'boardNotes').where(field,'==',value);
        const decode=snap=>snap.docs.map(d=>({...d.data(),id:d.id,at:d.data().at.toMillis()}));
        if(presence)return listen(q,snap=>next(decode(snap)),error);
        // Keep the newest window live. The extra row tells us if older work exists.
        let stop=listen(q.orderBy('at','desc').limit(size+1),snap=>{
          next(decode(snap).slice(0,size),snap.size>size);
        },err=>{
          if(err.code!=='failed-precondition')return error?.(err);
          // Legacy projects can still read during composite index creation.
          stop=listen(q,snap=>{
            const rows=decode(snap).sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id));
            next(rows.slice(0,size),rows.length>size);
          },error);
        });
        return ()=>stop();
      },
      async boardWork(kind){
        const col=firestore.collection('boardNotes');
        const read=async k=>{
          const q=k==='task'?col.where('done','==',false):col.where('kind','==',k);
          return (await q.get({source:'server'})).docs.map(d=>({...d.data(),id:d.id,at:d.data().at.toMillis()}));
        };
        return kind?read(kind):(await Promise.all([read('task'),read('dependency')])).flat();
      },
      async removeAttachment(id){
        const batch=firestore.batch();
        for(const collection of ['boardNotes','boardFiles'])batch.delete(firestore.collection(collection).doc(id));
        await batch.commit();
      },
      async presence(ticket,author){
        const ref=firestore.collection('boardEditors').doc(fbAuth.currentUser.uid);
        if(!ticket)return ref.delete();
        return ref.set({ticket,author,at:sdk.firestore.FieldValue.serverTimestamp()});
      },
      async addNote(note, data){
        const ref=firestore.collection('boardNotes').doc(...(note.kind==='dependency'?['edge_'+note.ticket+'_'+note.target]:[]));
        const uid=fbAuth.currentUser.uid;
        const batch=firestore.batch();
        if(data)batch.set(firestore.collection('boardFiles').doc(ref.id),{uid,data});
        batch.set(ref,{...note,uid,at:sdk.firestore.FieldValue.serverTimestamp()});
        await batch.commit();
        return ref.id;
      },
      async attachment(id){
        const file=await firestore.collection('boardFiles').doc(id).get({source:'server'});
        return file.data().data;
      },
      async changeTask(old, patch, author){
        const ref=firestore.collection('boardNotes').doc(old.id);
        const uid=fbAuth.currentUser.uid;
        await firestore.runTransaction(async tx=>{
          const doc=await tx.get(ref);
          if(!doc.exists||doc.data().at.toMillis()!==old.at)throw new Error('Record changed');
          if(!patch)tx.delete(ref);
          else tx.update(ref,{...patch,author,uid,at:sdk.firestore.FieldValue.serverTimestamp()});
        });
      },

      accessVersion: 2,
      watchMembers(next, error) {
        return listen(firestore.doc('members/directory'), snap => next(snap.data() || {version:0, entries:{}}), error);
      },
      async saveMember(id, period, version) {
        const ref = firestore.doc('members/directory');
        const key = id || 'm' + firestore.collection('members').doc().id;
        await firestore.runTransaction(async tx => {
          const current = (await tx.get(ref)).data() || {version:0, entries:{}};
          if (current.version !== version) throw Object.assign(new Error('Team changed'), {code:'edit-conflict'});
          const prior = current.entries[key] || [];
          tx.set(ref, {version:version+1, changed:key, entries:{...current.entries, [key]:[...prior, period]}});
        });
      },
      watchAccess(user, next, error) {
        const email = user.email.toLowerCase();
        let stopRequest;
        const stopTeam = listen(firestore.collection('teamAccess').doc(email), snap => {
          stopRequest?.();
          if (snap.exists) next({ ...snap.data(), email });
          else stopRequest = listen(requests.doc(user.uid), req => next(req.data() || null), error);
        }, error);
        return () => { stopTeam(); stopRequest?.(); };
      },
      watchQueue(next, error) {
        let members, guests;
        function publish() {
          if (!members || !guests) return;
          const assigned = new Set(members.map(r => r.email));
          next([...members, ...guests.filter(r => !assigned.has(r.email))]);
        }
        const stopMembers = listen(firestore.collection('teamAccess'), snap => {
          members = snap.docs.map(d => ({ ...d.data(), email: d.id, uid: d.id, team: true }));
          publish();
        }, error);
        const stopGuests = listen(requests, snap => {
          guests = snap.docs.map(d => ({ ...d.data(), uid: d.id, team: false }));
          publish();
        }, error);
        return () => { stopMembers(); stopGuests(); };
      },
      requestAccess() {
        const user = fbAuth.currentUser;
        return requests.doc(user.uid).set({
          email: user.email.toLowerCase(), status: 'pending',
          updatedAt: sdk.firestore.FieldValue.serverTimestamp()
        });
      },
      reviewAccess(uid, permissions, team = false, memberId) {
        const ref = team ? firestore.collection('teamAccess') : requests;
        return ref.doc(uid).update({
          status: permissions ? 'approved' : 'denied',
          permissions: permissions || null,
          ...(memberId === undefined ? {} : {memberId}),
          updatedAt: sdk.firestore.FieldValue.serverTimestamp()
        });
      },
      async setLeave(person, dates, minutes) {
        const user = fbAuth.currentUser;
        const refs = dates.map(date => firestore.collection('leave').doc(person + '_' + date));
        // Mark each affected day, including cleared days. Reapplying the same value
        // must also invalidate older undo buttons. One small map per person/year.
        const years = [...new Set(dates.map(date => date.slice(0, 4)))];
        const stamps = years.map(year => firestore.collection('leaveVersions').doc(person + '_' + year));
        function write(tx, values) {
          refs.forEach((ref, i) => {
            if (values[i]) tx.set(ref, {person, date: dates[i], minutes: values[i]});
            else tx.delete(ref);
          });
          const token = firestore.collection('leaveVersions').doc().id;
          stamps.forEach((ref, i) => {
            const days = dates.filter(d => d.startsWith(years[i]));
            tx.set(ref, Object.fromEntries(days.map(d => [d, token])), {merge: true});
          });
          return token;
        }
        const saved = await firestore.runTransaction(async tx => {
          const rows = await Promise.all(refs.map(ref => tx.get(ref)));
          const before = rows.map(row => row.data()?.minutes || 0);
          return {before, token: write(tx, dates.map(() => minutes))};
        });
        return undoAction(user, 'leave', person, async tx => {
          const versions = await Promise.all(stamps.map(ref => tx.get(ref)));
          const current = await Promise.all(refs.map(ref => tx.get(ref)));
          for (const [i, date] of dates.entries()) {
            const version = versions[years.indexOf(date.slice(0, 4))].data()?.[date];
            if (version !== saved.token || (current[i].data()?.minutes || 0) !== minutes) throw undoConflict();
          }
          write(tx, saved.before);
        });
      },

      watchFirstLog(next, error) {
        return listen(firestore.collection('unplanned').orderBy('date').limit(1),
          snap => next(snap.docs[0]?.data().date || ''), error);
      },
      async historyPage(cursor = null, before = null) {
        let query = firestore.collection('unplanned').orderBy('date','desc');
        if (before) query = query.where('date','<',before);
        if (cursor) query = query.startAfter(cursor);
        const snap = await query.limit(101).get({source:'server'});
        const docs = snap.docs.slice(0,100);
        return {rows:docs.map(d=>({ ...normalizeDocData(d.data()), id:d.id })),
          cursor:snap.size>100 ? docs.at(-1) : null};
      },
      async exportLogs() {
        // One consistent server snapshot, including legacy rows with no date.
        const snap = await firestore.collection('unplanned').get({source:'server'});
        return snap.docs.map(d=>({ ...normalizeDocData(d.data()), id:d.id }));
      },
      watchTickets(archiveStages, archived, limit, next, error) {
        let query = firestore.collection('tickets').where('status', archived ? 'in' : 'not-in', archiveStages);
        if (limit) query = query.limit(limit);
        return listen(query, snap => next(snap.docs.map(ticketRow)), error);
      },
      watchTicketNumbers(numbers, next, error) {
        const query = firestore.collection('tickets').where('no', 'in', numbers);
        return listen(query, snap => next(snap.docs.map(ticketRow)), error);
      },
      async listSprints() {
        const snap = await firestore.collection('sprints').orderBy('start','desc').get({source:'server'});
        return snap.docs.map(doc=>({...doc.data(),id:doc.id}));
      },
      async readSprint(plan) {
        const snap = await firestore.collection('sprintItems').where('sprint','==',plan.id).get({source:'server'});
        const current = await firestore.collection('sprints').doc(plan.id).get({source:'server'});
        if (current.data()?.version !== plan.version) throw Object.assign(new Error('Sprint changed'),{code:'edit-conflict'});
        return snap.docs.map(doc=>doc.data());
      },
      async saveSprint(plan, items, previous) {
        const ref = firestore.collection('sprints').doc(...(plan.id?[plan.id]:[]));
        const itemRef = id=>firestore.collection('sprintItems').doc(ref.id+'_'+id);
        const next = new Map(items.map(row=>[row.ticket,row]));
        const prior = new Map(previous.map(row=>[row.ticket,row]));
        if (next.size!==items.length) throw new Error('Duplicate ticket');
        const {name,goal,start,end}=plan;
        const version=plan.version+1;
        await firestore.runTransaction(async tx=>{
          const current=await tx.get(ref);
          if ((current.data()?.version??0)!==plan.version) throw Object.assign(new Error('Sprint changed'),{code:'edit-conflict'});
          // Older plans have no snapshot. Freeze their pre-edit values, never the edited draft.
          const priorPlan=current.data();
          const baseline=priorPlan?.baseline??{
            version:priorPlan?.version??1,legacy:!!priorPlan,
            start:priorPlan?.start??start,end:priorPlan?.end??end,
            estimates:Object.fromEntries((priorPlan?previous:items).map(i=>[i.ticket,i.estimate]))
          };
          tx.set(ref,{name,goal,start,end,version,baseline,updatedAt:sdk.firestore.FieldValue.serverTimestamp()});
          for (const {ticket,estimate,actual} of items) {
            const old=prior.get(ticket);
            if (old && old.estimate===estimate && old.actual===actual) continue;
            tx.set(itemRef(ticket),{sprint:ref.id,ticket,estimate,actual});
          }
          for (const id of prior.keys()) if (!next.has(id)) tx.delete(itemRef(id));
        });
        return {...plan,id:ref.id,version};
      },
      async planningInputs(start,end,historyStart,historyEnd) {
        const range=async (name,from,to)=>{
          const snap=await firestore.collection(name).where('date','>=',from).where('date','<=',to).get({source:'server'});
          return snap.docs.map(d=>d.data());
        };
        const [leave,logs]=await Promise.all([range('leave',start,end),range('unplanned',historyStart,historyEnd)]);
        return {leave,logs};
      },
      async allTickets() {
        const snap = await firestore.collection('tickets').get({source:'server'});
        return snap.docs.map(ticketRow);
      },
      async ticketById(id) {
        const snap = await firestore.collection('tickets').doc(id).get({source:'server'});
        return snap.exists ? ticketRow(snap) : null;
      },
      collection(name, bounds) {
        let ref = firestore.collection(name);
        if (bounds) ref = ref.where('date','>=',bounds[0]).where('date','<=',bounds[1]);
        return {
          onSnapshot(cb, errCb) {
            return listen(ref,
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

      async activityPage(cursor = null, size = 30, kind = null, since = null) {
        let query = firestore.collection('activity');
        if (kind) query = query.where('kind', '==', kind);
        // Include the checkpoint timestamp so concurrent events sharing it are replayed.
        if (since != null) query = query.where('at', '>=', since);
        query = query.orderBy('at', 'desc');
        if (cursor) query = query.startAfter(cursor);
        const snap = await query.limit(size + 1).get({ source: 'server' });
        const rows = snap.docs.slice(0, size);
        return {
          events: rows.map(d => ({ ...d.data(), id: d.id })),
          cursor: snap.size > size ? rows[rows.length - 1] : null
        };
      },

      async ticketHistory(id) {
        // Two equalities use Firestore index merging. Sort only this ticket's events.
        const snap = await firestore.collection('activity').where('kind','==','tickets')
          .where('recordId','==',id).get({source:'server'});
        return snap.docs.map(doc => ({...doc.data(), id:doc.id})).sort((a,b) =>
          b.at.seconds-a.at.seconds || b.at.nanoseconds-a.at.nanoseconds ||
          (a.id===b.id ? 0 : a.id<b.id ? 1 : -1));
      },

      async restoreActivity(eventId) {
        const user = fbAuth.currentUser;
        const history = firestore.collection('activity');
        const event = history.doc();
        const unavailable = () => Object.assign(new Error('Deletion no longer current'), { code: 'restore-conflict' });
        await firestore.runTransaction(async tx => {
          const source = (await tx.get(history.doc(eventId))).data();
          if (!source?.before || source.after !== null) throw unavailable();
          const { kind, recordId, before } = source;
          const ref = firestore.collection(kind).doc(recordId);
          const head = ref.collection('audit').doc('head');
          const pointer = await tx.get(head);
          if (pointer.data()?.eventId !== eventId || (await tx.get(ref)).exists) throw unavailable();

          // Keep the original work dates. The new event owns the recovery time.
          const after = {...before, revision: event.id};
          tx.set(ref, after);
          tx.set(head, { eventId: event.id });
          tx.set(event, {
            kind, recordId, before: null, after, restoredFrom: eventId,
            uid: user.uid, email: user.email.toLowerCase(),
            at: sdk.firestore.FieldValue.serverTimestamp()
          });
        });
      },

      doc(path) {
        const { collectionName: kind, docId: recordId } = parseDocPath(path);
        const ref = firestore.collection(kind).doc(recordId);
        function save(operation, fields, expectedRevision) {
          const user = fbAuth.currentUser;
          const event = firestore.collection('activity').doc();
          const head = ref.collection('audit').doc('head');
          let initial;
          const conflict = () => Object.assign(new Error('Record changed'), { code: 'edit-conflict' });
          const commit = () => firestore.runTransaction(async tx => {
            const current = await tx.get(ref);
            if (current.exists === (operation === 'create')) throw conflict();
            // Null explicitly means the form opened a legacy record with no revision.
            // Undefined is reserved for transactions that do not originate from a form.
            if (expectedRevision !== undefined && (current.data()?.revision ?? null) !== expectedRevision) throw conflict();
            if (initial && !initial.isEqual(current)) {
              const overlaps = operation !== 'update' || Object.keys(fields).some(key =>
                JSON.stringify(initial.data()[key]) !== JSON.stringify(current.data()[key]));
              if (overlaps) throw conflict();
            }
            initial = current;
            const before = current.exists ? current.data() : null;
            let after = null;
            if (operation === 'delete') {
              tx.delete(ref);
            } else {
              const patch = { ...fields, revision: event.id, updatedAt: sdk.firestore.FieldValue.serverTimestamp() };
              delete patch.id;
              after = { ...before, ...patch };
              tx.set(ref, after);
            }
            tx.set(head, { eventId: event.id });
            tx.set(event, {
              kind, recordId, before, after,
              ...(after === null ? {baseRevision: before.revision ?? null} : {}),
              uid: user.uid, email: user.email.toLowerCase(),
              at: sdk.firestore.FieldValue.serverTimestamp()
            });
          });
          // Rules may reject a stale before-image before the SDK retries the transaction.
          return commit().catch(async err => {
            if (!isPermissionDenied(err) || !initial || operation === 'create' ||
                fbAuth.currentUser?.uid !== user.uid) throw err;
            const latest = await ref.get({ source: 'server' });
            if (initial.isEqual(latest)) throw err;
            if (operation === 'delete') throw conflict();
            return commit();
          }).then(() => {
            if (operation === 'create') return;
            const before = initial.data();
            return undoAction(user, kind, recordId, async tx => {
              // Rules validate the private head and both snapshots without granting
              // editors access to the Activity feed.
              const current = await tx.get(ref);
              if (current.exists !== (operation !== 'delete')) throw undoConflict();
              const inverse = firestore.collection('activity').doc();
              const after = {...before, revision: inverse.id};
              tx.set(ref, after);
              tx.set(head, {eventId: inverse.id});
              tx.set(inverse, {
                kind, recordId, before: current.data() || null, after,
                undoOf: event.id, uid: user.uid, email: user.email.toLowerCase(),
                at: sdk.firestore.FieldValue.serverTimestamp()
              });
            });
          });
        }
        return {
          set: fields => save('create', fields),
          update: (fields, revision) => save('update', fields, revision),
          delete: revision => save('delete', null, revision)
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
