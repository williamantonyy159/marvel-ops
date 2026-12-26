// Run only against a local Firestore emulator. See SETUP.md.
import assert from 'node:assert/strict';
import FirebaseDb from '../firebaseDb.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, setLogLevel, writeBatch } from 'firebase/firestore';

const reviewer='reviewer@example.test';
const digest=createHash('sha256').update(reviewer).digest('hex').toUpperCase();
const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')
  .replace(/[A-F0-9]{64}/,digest);
setLogLevel('silent');
const env=await initializeTestEnvironment({
  projectId:'demo-marvel-access',firestore:{host:'127.0.0.1',port:8181,rules}
});
const identities=new WeakMap();
function account(uid,email,verified=true,provider='google.com'){
  const db=env.authenticatedContext(uid,{
    email,email_verified:verified,firebase:{sign_in_provider:provider}
  }).firestore();
  identities.set(db,{uid,email});
  return db;
}
const applicant=account('applicant','new@example.test');
const owner=account('owner',reviewer);
const other=account('other','other@example.test');
const log=db=>doc(db,'unplanned/test');
const permissions=(board,unplanned,pulse=false)=>({board,unplanned,pulse});
const approve=p=>updateDoc(request(owner),{...decision('approved'),permissions:p});
const request=db=>doc(db,'accessRequests/applicant');
const tickets=db=>collection(db,'tickets');
const ticket=db=>doc(db,'tickets/test');
const logs=db=>collection(db,'unplanned');
const queue=db=>collection(db,'accessRequests');
const decision=status=>({status,updatedAt:serverTimestamp()});
const pending={email:'new@example.test',...decision('pending')};

// Use the app adapter against the emulator's compat Firestore instance.
function adapter(db){
  const firestore=Object.assign(()=>db,{FieldValue:{serverTimestamp}});
  return FirebaseDb.createFirebaseAdapter({apps:[],initializeApp:()=>({}),auth:()=>({currentUser:identities.get(db)}),firestore},{}).db;
}
function firstSnapshot(subscribe){
  return new Promise((resolve,reject)=>{
    const stop=subscribe(value=>{stop();resolve(value)},reject);
  });
}

try {
  await env.clearFirestore();
  await assertFails(getDocs(tickets(env.unauthenticatedContext().firestore())));
  await assertFails(getDocs(queue(account('password',reviewer,true,'password'))));
  await assertFails(setDoc(doc(account('password',reviewer,true,'password'),'accessRequests/password'),
    {...pending,email:reviewer}));
  await assertFails(getDocs(queue(account('unverified',reviewer,false))));
  await assertSucceeds(getDocs(tickets(owner)));
  const ownerApi=adapter(owner),guestApi=adapter(applicant);
  await assertFails(setDoc(log(owner),{minutes:35}));
  await assertFails(setDoc(ticket(owner),{title:'Test'}));
  await ownerApi.doc('unplanned/test').set({minutes:35});
  await ownerApi.doc('tickets/test').set({title:'Test'});
  await assertFails(deleteDoc(ticket(owner)));
  await assertFails(updateDoc(log(owner),{minutes:36}));
  await assert.rejects(ownerApi.doc('tickets/test').set({title:'Duplicate'}));
  const first=await ownerApi.activityPage(null,1);
  assert.equal(first.events.length,1);
  assert.equal(first.events[0].before,null);
  assert.equal(first.events[0].after.title,'Test');
  assert.equal(first.events[0].at.toMillis(),first.events[0].after.updatedAt.toMillis());
  const older=await ownerApi.activityPage(first.cursor);
  assert.equal(older.events.length,1);
  assert.equal(older.events[0].after.minutes,35);
  const event=doc(owner,'activity/'+first.events[0].id);
  await assertFails(updateDoc(event,{uid:'someone'}));
  await assertFails(deleteDoc(event));
  // A forged event must reject the entire batch, including the ticket change.
  async function forged(overrides){
    const batch=writeBatch(owner);
    batch.set(ticket(owner),{title:'Attempt'});
    batch.set(doc(owner,'tickets/test/audit/head'),{eventId:'fake'});
    batch.set(doc(owner,'activity/fake'),{
      kind:'tickets',recordId:'test',before:first.events[0].after,after:{title:'Attempt'},
      at:serverTimestamp(),uid:'owner',email:reviewer,...overrides
    });
    await assertFails(batch.commit());
  }
  await forged({uid:'other'});
  await forged({email:'someone@example.test'});
  await forged({before:null});
  await forged({after:{title:'Different'}});
  await forged({at:new Date(0)});
  assert.equal((await getDoc(ticket(owner))).data().title,'Test');
  assert.equal((await ownerApi.activityPage()).events.length,2);
  await Promise.all([
    ownerApi.doc('tickets/test').update({status:'New'}),
    ownerApi.doc('tickets/test').update({blocked:true})
  ]);
  const concurrent=(await ownerApi.activityPage()).events;
  assert.deepEqual(concurrent[0].before,concurrent[1].after);
  assert.equal(concurrent[0].after.blocked,true);
  assert.equal(concurrent[0].after.status,'New');
  const overlap=await Promise.allSettled(['Review','Closed'].map(status=>ownerApi.doc('tickets/test').update({status})));
  assert.ok(overlap.some(r=>r.status==='fulfilled'));
  for(const result of overlap)if(result.status==='rejected')assert.equal(result.reason.code,'edit-conflict');
  const afterRace=(await ownerApi.activityPage()).events;
  assert.equal(afterRace.length,concurrent.length+overlap.filter(r=>r.status==='fulfilled').length);
  assert.deepEqual(afterRace[0].after,(await getDoc(ticket(owner))).data());
  await ownerApi.doc('tickets/test').update({status:'New'});
  await assertFails(getDocs(tickets(account('fake','team1@example.test',false))));
  await assertFails(setDoc(request(other),pending));
  await assertFails(setDoc(request(account('applicant',pending.email,false)),pending));
  await assertFails(setDoc(request(applicant),{...pending,email:reviewer}));
  await assertFails(setDoc(request(applicant),{...pending,status:'editor'}));
  await assertFails(setDoc(request(applicant),{...pending,role:'editor'}));
  await assertSucceeds(setDoc(request(applicant),pending));
  await assertSucceeds(getDoc(request(applicant)));
  const guest=await firstSnapshot((ok,fail)=>adapter(applicant).watchAccess({uid:'applicant',email:pending.email},ok,fail));
  assert.equal(guest.status,'pending');
  await assertFails(setDoc(request(applicant),pending));
  await assertFails(getDoc(request(other)));
  await assertFails(getDocs(queue(applicant)));
  await assertFails(getDocs(tickets(applicant)));
  await assertFails(updateDoc(request(applicant),decision('editor')));
  await assertSucceeds(getDocs(queue(owner)));
  await assertFails(updateDoc(request(owner),decision('admin')));
  await assertFails(updateDoc(request(owner),{...decision('viewer'),email:reviewer}));
  await assertFails(approve(permissions('edit','none',true)));
  await assertFails(approve(permissions('none','none')));
  await assertFails(approve(permissions('admin','edit')));
  await assertFails(approve({...permissions('edit','edit'),admin:true}));
  await assertFails(approve(permissions('view','view','edit')));
  await assertFails(updateDoc(request(applicant),{...decision('approved'),permissions:permissions('edit','edit',true)}));
  for(const status of ['viewer','editor']){
    await env.withSecurityRulesDisabled(ctx=>updateDoc(request(ctx.firestore()),decision(status)));
    await assertSucceeds(getDocs(tickets(applicant)));
    await assertFails(getDocs(logs(applicant)));
    await (status==='editor'?assertSucceeds:assertFails)(guestApi.doc('tickets/test').update({title:'Edited'}));
  }
  for(const board of ['none','view','edit']){
    for(const unplanned of ['none','view','edit']){
      if(board==='none'&&unplanned==='none')continue;
      await assertSucceeds(approve(permissions(board,unplanned,unplanned!=='none')));
      await (board==='none'?assertFails:assertSucceeds)(getDocs(tickets(applicant)));
      await (board==='edit'?assertSucceeds:assertFails)(guestApi.doc('tickets/test').update({title:'Changed'}));
      await (unplanned==='none'?assertFails:assertSucceeds)(getDocs(logs(applicant)));
      const write=unplanned==='edit'?assertSucceeds:assertFails;
      await (unplanned==='none'?assertFails:assertSucceeds)(getDocs(collection(applicant,'leave')));
      await write(guestApi.setLeave('Rani',['2027-01-04','2027-01-05'],480));
      await write(guestApi.setLeave('Rani',['2027-01-04'],240));
      await write(guestApi.setLeave('Rani',['2027-01-04','2027-01-05'],0));
      const fresh='unplanned/new-'+board+'-'+unplanned;
      await write(guestApi.doc(fresh).set({minutes:10}));
      await write(guestApi.doc('unplanned/test').update({longOk:true}));
      await write(guestApi.doc(unplanned==='edit'?fresh:'unplanned/test').delete());
      await assertFails(getDocs(queue(applicant)));
    }
  }
  await assertSucceeds(approve(permissions('view','view')));
  await assertFails(deleteDoc(ticket(applicant)));
  await assertSucceeds(approve(permissions('edit','edit',true)));
  // Confirm that the server-only subscription used by Team capacity sees every commit.
  const observed=[];
  let resolveLeave;
  const stopLeave=guestApi.collection('leave').onSnapshot(snapshot=>{
    const value=snapshot.docs.find(d=>d.id==='Pengky_2026-12-23')?.data().minutes||0;
    if(observed.at(-1)!==value){observed.push(value);resolveLeave?.(value)}
  },err=>resolveLeave?.(err));
  async function expectLeave(value){
    if(observed.at(-1)===value)return;
    let timer;
    try{
      const result=await new Promise(resolve=>{
        resolveLeave=resolve;
        timer=setTimeout(()=>resolve('No confirmed snapshot'),10000);
      });
      assert.equal(result,value);
    }finally{clearTimeout(timer);resolveLeave=null}
  }
  try{
    await expectLeave(0);
    for(const minutes of [480,240,0]){
      await guestApi.setLeave('Pengky',['2026-12-23'],minutes);
      await expectLeave(minutes);
    }
    assert.deepEqual(observed,[0,480,240,0]);
    console.log('PASS: leave listener confirmed full day, half day and clear');
  }finally{stopLeave()}
  await assertFails(guestApi.setLeave('Unknown',['2027-01-04'],480));
  await assertFails(guestApi.setLeave('William',['2027-01-04'],481));
  await assertFails(guestApi.setLeave('William',['bad-date'],240));
  const leave={person:'William',date:'2027-01-04',minutes:240};
  await assertFails(setDoc(doc(applicant,'leave/duplicate'),leave));
  await assertFails(setDoc(doc(applicant,'leave/William_2027-01-04'),{...leave,reason:'private'}));
  await assertFails(guestApi.activityPage());
  await guestApi.doc('tickets/test').update({status:'SIT'});
  await guestApi.doc('tickets/test').delete();
  const recent=(await ownerApi.activityPage()).events;
  assert.equal(recent[0].after,null);
  assert.equal(recent[0].before.status,'SIT');
  assert.equal(recent[0].email,pending.email);
  assert.equal(recent[1].uid,'applicant');
  assert.equal(recent[1].before.status,'New');
  assert.equal(recent[1].after.status,'SIT');
  const deletion=recent[0];
  assert.equal((await getDoc(ticket(owner))).exists(),false);
  await assertFails(guestApi.restoreActivity(deletion.id));
  await assertFails(guestApi.doc('tickets/test').set({title:'Reused'}));
  await assert.rejects(ownerApi.restoreActivity(recent[1].id),{code:'restore-conflict'});

  // Even a manually constructed transaction must honor the reviewer and original data.
  async function invalidRestore(db,data,source){
    const batch=writeBatch(db);
    batch.set(ticket(db),data);
    batch.set(doc(db,'tickets/test/audit/head'),{eventId:'invalid-restore'});
    batch.set(doc(db,'activity/invalid-restore'),{
      kind:'tickets',recordId:'test',before:null,after:data,restoredFrom:source,
      at:serverTimestamp(),...identities.get(db)
    });
    await assertFails(batch.commit());
  }
  await invalidRestore(applicant,deletion.before,deletion.id);
  await invalidRestore(owner,{...deletion.before,title:deletion.before.title+' altered'},deletion.id);
  await invalidRestore(owner,deletion.before,recent[1].id);
  assert.equal((await getDoc(ticket(owner))).exists(),false);

  await ownerApi.restoreActivity(deletion.id);
  assert.deepEqual((await getDoc(ticket(owner))).data(),deletion.before);
  const restored=(await ownerApi.activityPage()).events[0];
  assert.equal(restored.restoredFrom,deletion.id);
  assert.equal(restored.email,reviewer);
  assert.equal(restored.before,null);
  assert.deepEqual(restored.after,deletion.before);
  await guestApi.doc('tickets/test').update({title:'New version'});
  await assert.rejects(ownerApi.restoreActivity(deletion.id),{code:'restore-conflict'});
  assert.equal((await getDoc(ticket(owner))).data().title,'New version');
  await guestApi.doc('tickets/test').delete();
  const second=(await ownerApi.activityPage()).events[0];
  await assert.rejects(ownerApi.restoreActivity(deletion.id),{code:'restore-conflict'});
  await ownerApi.restoreActivity(second.id);
  assert.equal((await getDoc(ticket(owner))).data().title,'New version');

  const entry=ownerApi.doc('unplanned/recovery');
  await entry.set({date:'2026-12-22',minutes:555,longOk:true,notes:'Original',ts:123456});
  await entry.delete();
  const removed=(await ownerApi.activityPage()).events[0];
  const attempts=await Promise.allSettled([ownerApi.restoreActivity(removed.id),ownerApi.restoreActivity(removed.id)]);
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.deepEqual((await getDoc(doc(owner,'unplanned/recovery'))).data(),removed.before);
  assert.equal((await ownerApi.activityPage()).events.filter(e=>e.restoredFrom===removed.id).length,1);
  // Ordinary editors can undo their own latest write without reading Activity.
  const task=guestApi.doc('tickets/undo');
  await task.set({title:'Before',status:'New'});
  const move=await task.update({status:'SIT'});
  await move.undo();
  assert.equal((await getDoc(doc(owner,'tickets/undo'))).data().status,'New');
  await assert.rejects(move.undo(),{code:'undo-conflict'});
  const stale=await task.update({status:'Development'});
  await ownerApi.doc('tickets/undo').update({title:'Changed by someone else'});
  await assertFails(stale.undo());
  assert.equal((await getDoc(doc(owner,'tickets/undo'))).data().title,'Changed by someone else');
  const removeTicket=await task.delete();
  await removeTicket.undo();
  assert.equal((await getDoc(doc(owner,'tickets/undo'))).data().status,'Development');
  const logUndo=guestApi.doc('unplanned/undo');
  await logUndo.set({minutes:30});
  await (await logUndo.update({minutes:120})).undo();
  const removeLog=await logUndo.delete();
  const deletionSource=(await ownerApi.activityPage()).events[0];
  async function forgeUndo(db,source,after){
    const {uid,email}=identities.get(db);
    const batch=writeBatch(db);
    const event=doc(collection(db,'activity'));
    batch.set(doc(db,'unplanned/undo'),after);
    batch.set(doc(db,'unplanned/undo/audit/head'),{eventId:event.id});
    batch.set(event,{kind:'unplanned',recordId:'undo',before:null,after,uid,email,at:serverTimestamp(),undoOf:source.id});
    await assertFails(batch.commit());
  }
  await forgeUndo(owner,deletionSource,deletionSource.before);
  await forgeUndo(applicant,deletionSource,{minutes:999});
  await removeLog.undo();
  assert.equal((await getDoc(doc(owner,'unplanned/undo'))).data().minutes,30);
  assert.ok((await ownerApi.activityPage()).events[0].undoOf);
  await logUndo.delete();
  const expired=(await ownerApi.activityPage()).events[0];
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),'activity/'+expired.id),{at:new Date(0)}));
  await forgeUndo(applicant,expired,expired.before);
  assert.equal((await getDoc(doc(owner,'unplanned/undo'))).exists(),false);
  await assertFails(guestApi.activityPage());
  const dates=['2026-12-31','2027-01-04','2027-01-05'];
  const readDays=()=>Promise.all(dates.map(async date=>(await getDoc(doc(owner,'leave/William_'+date))).data()?.minutes||0));
  await guestApi.setLeave('William',dates.slice(0,1),240);
  await guestApi.setLeave('William',dates.slice(1,2),480);
  await (await guestApi.setLeave('William',dates,480)).undo();
  assert.deepEqual(await readDays(),[240,480,0]);
  await (await guestApi.setLeave('William',dates,0)).undo();
  assert.deepEqual(await readDays(),[240,480,0]);
  const rangeUndo=await guestApi.setLeave('William',dates,240);
  await ownerApi.setLeave('William',[dates[1]],480);
  await ownerApi.setLeave('William',[dates[1]],240);
  await assert.rejects(rangeUndo.undo(),{code:'undo-conflict'});
  assert.deepEqual(await readDays(),[240,240,240]);
  console.log('PASS: undo edits, moves, deletions, mixed leave and conflicting versions');
  await assertFails(getDocs(tickets(account('applicant','changed@example.test'))));
  await assertFails(getDocs(tickets(account('new-uid','new@example.test'))));
  await assertSucceeds(updateDoc(request(owner),decision('denied')));
  await assertFails(getDocs(tickets(applicant)));
  await assertFails(updateDoc(ticket(applicant),{title:'Revoked'}));
  await assertFails(getDocs(logs(applicant)));
  await assertFails(deleteDoc(log(applicant)));
  await assertFails(updateDoc(request(applicant),decision('viewer')));
  await assertFails(deleteDoc(request(applicant)));
  // A preassigned address works on first login, even without a prior request.
  const email='contractor@example.test',member=account('first-login',email);
  const teamRef=db=>doc(db,'teamAccess/'+email);
  const assigned={...decision('approved'),permissions:permissions('edit','view',true)};
  await assertFails(setDoc(teamRef(member),assigned));
  await env.withSecurityRulesDisabled(ctx=>setDoc(teamRef(ctx.firestore()),assigned));
  await assertSucceeds(getDoc(teamRef(member)));
  await assertSucceeds(getDocs(collection(owner,'teamAccess')));
  await assertFails(getDocs(collection(member,'teamAccess')));
  await assertFails(getDoc(teamRef(other)));
  await assertFails(getDoc(teamRef(account('unverified',email,false))));
  await assertFails(setDoc(doc(member,'accessRequests/first-login'),{...pending,email}));
  await assertSucceeds(adapter(member).doc('tickets/test').update({title:'Outsource'}));
  await assertSucceeds(getDocs(logs(member)));
  await assertFails(updateDoc(log(member),{minutes:33}));
  const promote={...decision('approved'),permissions:permissions('edit','edit',true)};
  await assertFails(updateDoc(teamRef(member),promote));
  const reviewerDb=adapter(owner);
  const records=await firstSnapshot((ok,fail)=>reviewerDb.watchQueue(ok,fail));
  assert.equal(records.find(r=>r.uid===email).team,true);
  assert.equal(records.find(r=>r.uid==='applicant').team,false);
  await reviewerDb.reviewAccess(email,promote.permissions,true);
  const profile=await firstSnapshot((ok,fail)=>adapter(member).watchAccess({uid:'first-login',email},ok,fail));
  assert.deepEqual(profile.permissions,promote.permissions);
  await assertSucceeds(adapter(member).doc('unplanned/test').update({minutes:33}));
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'accessRequests/first-login'),{email,...promote}));
  await reviewerDb.reviewAccess(email,null,true);
  await assertFails(getDocs(logs(member)));
  await assertFails(getDocs(tickets(member)));
  await assertFails(deleteDoc(teamRef(owner)));
  console.log('PASS: reviewer recovery, activity integrity, concurrent edits, access requests, reviewer, tab permissions, legacy roles and revocation');
} finally {
  await env.cleanup();
}
