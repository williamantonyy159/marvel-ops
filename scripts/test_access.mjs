// Run only against a local Firestore emulator. See SETUP.md.
import assert from 'node:assert/strict';
import * as FirebaseDb from '../src/infrastructure/firebase/firebaseDb.mts';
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
const ticket=db=>doc(db,'tickets/101');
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

const validEntry = {date:'2026-12-22',by:'Rani',type:'Other',desc:'Example',status:'Done',minutes:35};
const validTicket = {no:'101',pic:'William',title:'Test',status:'SIT'};
function recovered(actual, before){
  assert.ok(actual.revision && actual.revision!==before.revision);
  assert.deepEqual(actual,{...before,revision:actual.revision});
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
  await ownerApi.doc('unplanned/test').set(validEntry);
  await ownerApi.doc('tickets/101').set(validTicket);
  await assertFails(deleteDoc(ticket(owner)));
  await assertFails(updateDoc(log(owner),{minutes:36}));
  await assert.rejects(ownerApi.doc('tickets/101').set({title:'Duplicate'}));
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
    const after={...first.events[0].after,title:'Attempt',updatedAt:serverTimestamp(),revision:'fake'};
    batch.set(ticket(owner),after);
    batch.set(doc(owner,'tickets/101/audit/head'),{eventId:'fake'});
    batch.set(doc(owner,'activity/fake'),{
      kind:'tickets',recordId:'101',before:first.events[0].after,after,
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
    ownerApi.doc('tickets/101').update({status:'Dev Queue'}),
    ownerApi.doc('tickets/101').update({blocked:true})
  ]);
  const concurrent=(await ownerApi.activityPage()).events;
  assert.deepEqual(concurrent[0].before,concurrent[1].after);
  assert.equal(concurrent[0].after.blocked,true);
  assert.equal(concurrent[0].after.status,'Dev Queue');
  const overlap=await Promise.allSettled(['Review','Closed'].map(status=>ownerApi.doc('tickets/101').update({status})));
  assert.ok(overlap.some(r=>r.status==='fulfilled'));
  for(const result of overlap)if(result.status==='rejected')assert.equal(result.reason.code,'edit-conflict');
  const afterRace=(await ownerApi.activityPage()).events;
  assert.equal(afterRace.length,concurrent.length+overlap.filter(r=>r.status==='fulfilled').length);
  assert.deepEqual(afterRace[0].after,(await getDoc(ticket(owner))).data());
  await ownerApi.doc('tickets/101').update({status:'Dev Queue'});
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
    await (status==='editor'?assertSucceeds:assertFails)(guestApi.doc('tickets/101').update({title:'Edited'}));
  }
  for(const board of ['none','view','edit']){
    for(const unplanned of ['none','view','edit']){
      if(board==='none'&&unplanned==='none')continue;
      await assertSucceeds(approve(permissions(board,unplanned,unplanned!=='none')));
      await (board==='none'?assertFails:assertSucceeds)(getDocs(tickets(applicant)));
      await (board==='edit'?assertSucceeds:assertFails)(guestApi.doc('tickets/101').update({title:'Changed'}));
      await (unplanned==='none'?assertFails:assertSucceeds)(getDocs(logs(applicant)));
      const write=unplanned==='edit'?assertSucceeds:assertFails;
      await (unplanned==='none'?assertFails:assertSucceeds)(getDocs(collection(applicant,'leave')));
      await write(guestApi.setLeave('Rani',['2027-01-04','2027-01-05'],480));
      await write(guestApi.setLeave('Rani',['2027-01-04'],240));
      await write(guestApi.setLeave('Rani',['2027-01-04','2027-01-05'],0));
      const fresh='unplanned/new-'+board+'-'+unplanned;
      await write(guestApi.doc(fresh).set({...validEntry,minutes:10}));
      await write(guestApi.doc('unplanned/test').update({longOk:true}));
      await write(guestApi.doc(unplanned==='edit'?fresh:'unplanned/test').delete());
      await assertFails(getDocs(queue(applicant)));
    }
  }
  await assertSucceeds(approve(permissions('view','view')));
  await assertFails(deleteDoc(ticket(applicant)));
  {
  const sample={ticket:'101',author:'Sam',kind:'comment',body:'Can you review?',mention:'Rani',reply:''};
  await assertFails(guestApi.addNote(sample));
  await assertSucceeds(approve(permissions('edit','none')));
  const note=await guestApi.addNote(sample);
  await guestApi.addNote({...sample,reply:note});
  await assertFails(guestApi.addNote({...sample,ticket:'404'}));
  await assertFails(guestApi.addNote({...sample,reply:'not-valid'}));
  await assertFails(guestApi.addNote({ticket:'101',author:'Sam',kind:'dependency',body:'Blocked',target:'101'}));
  const task=await guestApi.addNote({kind:'task',ticket:'101',body:'Check',author:'Sam',done:false,due:'2027-01-05',repeat:7});
  const rows=await firstSnapshot((next,error)=>guestApi.watchBoardWork('ticket','101',next,error));
  assert.equal(rows.length,3);
  assert.equal((await guestApi.boardWork('task')).length,1);
  assert.equal((await guestApi.boardWork('dependency')).length,0);
  const windowRows=await firstSnapshot((next,error)=>guestApi.watchBoardWork('ticket','101',(rows,more)=>next({rows,more}),error,2));
  assert.equal(windowRows.rows.length,2);
  assert.equal(windowRows.more,true);
  await guestApi.savePreferences('views',[{name:'My filter'}]);
  await guestApi.savePreferences('seen',{member:'Rani',at:80});
  await guestApi.savePreferences('seen',{member:'Rani',at:20});
  const prefs=await firstSnapshot((next,error)=>guestApi.watchPreferences(next,error));
  assert.deepEqual(JSON.parse(prefs.seen),[['Rani',80]]);
  assert.equal(JSON.parse(prefs.views)[0].name,'My filter');
  await assertFails(getDoc(doc(owner,'boardPreferences/applicant')));
  await assertFails(setDoc(doc(applicant,'boardPreferences/owner'),{views:'[]'}));
  await assertFails(getDocs(collection(applicant,'boardPreferences')));
  await assertFails(setDoc(doc(applicant,'boardPreferences/applicant'),{views:'x'.repeat(16001)}));
  const beforeTask=rows.find(x=>x.id===task);
  await guestApi.changeTask(beforeTask,{due:'2027-01-12',done:false},'Sam');
  await assert.rejects(guestApi.changeTask(beforeTask,{done:true},'Sam'));
  await assertFails(updateDoc(doc(applicant,'boardNotes/'+note),{body:'Altered'}));
  await assertFails(setDoc(doc(applicant,'boardEditors/other'),{ticket:'101',author:'Sam',at:serverTimestamp()}));
  await guestApi.presence('101','Sam');
  await guestApi.presence(null);
  const file=await guestApi.addNote({ticket:'101',kind:'file',body:'test.png',author:'Sam'},'aGVsbG8=');
  assert.equal(await guestApi.attachment(file),'aGVsbG8=');
  await assertFails(deleteDoc(doc(applicant,'boardFiles/'+file)));
  await assertFails(deleteDoc(doc(applicant,'boardNotes/'+file)));
  const disposable=await guestApi.addNote({ticket:'101',kind:'file',body:'temp.png',author:'Sam'},'a'.repeat(349528));
  const owned=await ownerApi.addNote({ticket:'101',kind:'file',body:'owner.pdf',author:'Reviewer'},'JVBERi0=');
  await assertFails(guestApi.removeAttachment(owned));
  await ownerApi.removeAttachment(owned);
  await guestApi.removeAttachment(disposable);
  for(const col of ['boardFiles','boardNotes'])assert.equal((await getDoc(doc(applicant,col+'/'+disposable))).exists(),false);
  await assertFails(guestApi.addNote({ticket:'101',kind:'file',body:'test.png',author:'Sam'},'a'.repeat(349529)));
  await assertSucceeds(approve(permissions('none','edit')));
  await assertFails(guestApi.attachment(file));
  await assertFails(getDocs(collection(applicant,'boardNotes')));
  await assertFails(guestApi.addNote(sample));
  console.log('PASS: ticket notes, replies, file boundaries, recurrence, presence and revocation');
  }

  await assertSucceeds(approve(permissions('edit','edit',true)));
  const draftPlan={name:'January',goal:'Billing',start:'2027-01-04',end:'2027-01-15',version:0};
  const planned=Array.from({length:32},(_,i)=>({ticket:String(101+i),estimate:120,actual:null}));
  await assertSucceeds(approve(permissions('view','none')));
  await assertFails(guestApi.saveSprint(draftPlan,planned,[]));
  await assertSucceeds(approve(permissions('edit','none')));
  const plan=await guestApi.saveSprint(draftPlan,planned,[]);
  assert.equal(plan.version,1);
  assert.equal((await ownerApi.readSprint(plan)).length,32);
  const revised=await ownerApi.saveSprint(plan,[{...planned[0],actual:144},...planned.slice(2)],planned);
  assert.equal((await guestApi.readSprint(revised)).find(x=>x.ticket==='101').actual,144);
  assert.equal((await guestApi.readSprint(revised)).length,31);
  const frozen=(await guestApi.listSprints())[0].baseline;
  assert.equal(frozen.estimates['102'],120);
  assert.equal(frozen.legacy,false);
  assert.equal(frozen.version,1);
  await assertFails(updateDoc(doc(owner,'sprints/'+plan.id),{
    version:3,updatedAt:serverTimestamp(),baseline:{...frozen,estimates:{}}}));
  const legacyId='LegacyExample0000001';
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),'sprints/'+legacyId),{...draftPlan,version:4});
    await setDoc(doc(ctx.firestore(),'sprintItems/'+legacyId+'_101'),{...planned[0],sprint:legacyId});
  });
  await ownerApi.saveSprint({...draftPlan,version:4,id:legacyId,end:'2027-01-16'},[planned[1]],[planned[0]]);
  const legacyBaseline=(await ownerApi.listSprints()).find(p=>p.id===legacyId).baseline;
  assert.deepEqual(legacyBaseline,{start:draftPlan.start,end:draftPlan.end,version:4,legacy:true,estimates:{101:120}});
  await env.withSecurityRulesDisabled(async ctx=>{
    await deleteDoc(doc(ctx.firestore(),'sprintItems/'+legacyId+'_102'));
    await deleteDoc(doc(ctx.firestore(),'sprints/'+legacyId));
  });
  await assert.rejects(guestApi.saveSprint(plan,planned,planned),{code:'edit-conflict'});
  await assert.rejects(guestApi.readSprint(plan),{code:'edit-conflict'});
  await assertFails(guestApi.saveSprint({...draftPlan,end:'2027-01-01'},[],[]));
  await assertFails(guestApi.saveSprint(draftPlan,[{...planned[0],estimate:-1}],[]));
  await assertFails(guestApi.saveSprint(draftPlan,[{...planned[0],actual:0.5}],[]));
  await assertFails(updateDoc(doc(owner,'sprintItems/'+plan.id+'_101'),{actual:12}));
  await assertFails(guestApi.planningInputs(plan.start,plan.end,'2026-12-07','2027-01-03'));
  await assertSucceeds(approve(permissions('none','view')));
  await assertFails(guestApi.listSprints());
  await assertFails(guestApi.readSprint(revised));
  await assertSucceeds(approve(permissions('view','view')));
  assert.equal((await guestApi.listSprints()).length,1);
  await assertSucceeds(guestApi.planningInputs(plan.start,plan.end,'2026-12-07','2027-01-03'));
  await assertFails(guestApi.saveSprint(revised,[],planned));
  console.log('PASS: sprint access, concurrent saves, estimates, actuals, scope and capacity inputs');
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
  await assertFails(guestApi.ticketHistory("101"));
  await guestApi.doc('tickets/101').update({status:'SIT'});
  await guestApi.doc('tickets/101').delete();
  const recent=(await ownerApi.activityPage()).events;
  const history=await ownerApi.ticketHistory('101');
  assert.ok(history.length>=3);
  assert.deepEqual(history.map(e=>e.id),recent.filter(e=>e.kind==='tickets'&&e.recordId==='101').map(e=>e.id));
  assert.deepEqual(await ownerApi.ticketHistory('unknown'),[]);
  console.log('PASS: ticket timeline scope, ordering and reviewer-only access');
  assert.equal(recent[0].after,null);
  assert.equal(recent[0].before.status,'SIT');
  assert.equal(recent[0].email,pending.email);
  assert.equal(recent[1].uid,'applicant');
  assert.equal(recent[1].before.status,'Dev Queue');
  assert.equal(recent[1].after.status,'SIT');
  const deletion=recent[0];
  assert.equal((await getDoc(ticket(owner))).exists(),false);
  await assertFails(guestApi.restoreActivity(deletion.id));
  await assertFails(guestApi.doc('tickets/101').set(validTicket));
  await assert.rejects(ownerApi.restoreActivity(recent[1].id),{code:'restore-conflict'});

  // Even a manually constructed transaction must honor the reviewer and original data.
  async function invalidRestore(db,data,source){
    const batch=writeBatch(db);
    data={...data,revision:'invalid-restore'};
    batch.set(ticket(db),data);
    batch.set(doc(db,'tickets/101/audit/head'),{eventId:'invalid-restore'});
    batch.set(doc(db,'activity/invalid-restore'),{
      kind:'tickets',recordId:'101',before:null,after:data,restoredFrom:source,
      at:serverTimestamp(),...identities.get(db)
    });
    await assertFails(batch.commit());
  }
  await invalidRestore(applicant,deletion.before,deletion.id);
  await invalidRestore(owner,{...deletion.before,title:deletion.before.title+' altered'},deletion.id);
  await invalidRestore(owner,deletion.before,recent[1].id);
  assert.equal((await getDoc(ticket(owner))).exists(),false);

  await ownerApi.restoreActivity(deletion.id);
  recovered((await getDoc(ticket(owner))).data(),deletion.before);
  const restored=(await ownerApi.activityPage()).events[0];
  assert.equal(restored.restoredFrom,deletion.id);
  assert.equal(restored.email,reviewer);
  assert.equal(restored.before,null);
  recovered(restored.after,deletion.before);
  await guestApi.doc('tickets/101').update({title:'New version'});
  await assert.rejects(ownerApi.restoreActivity(deletion.id),{code:'restore-conflict'});
  assert.equal((await getDoc(ticket(owner))).data().title,'New version');
  await guestApi.doc('tickets/101').delete();
  const second=(await ownerApi.activityPage()).events[0];
  await assert.rejects(ownerApi.restoreActivity(deletion.id),{code:'restore-conflict'});
  await ownerApi.restoreActivity(second.id);
  assert.equal((await getDoc(ticket(owner))).data().title,'New version');

  const entry=ownerApi.doc('unplanned/recovery');
  await entry.set({...validEntry,date:'2026-12-22',minutes:555,longOk:true,notes:'Original',ts:123456});
  await entry.delete();
  const removed=(await ownerApi.activityPage()).events[0];
  const attempts=await Promise.allSettled([ownerApi.restoreActivity(removed.id),ownerApi.restoreActivity(removed.id)]);
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  recovered((await getDoc(doc(owner,'unplanned/recovery'))).data(),removed.before);
  assert.equal((await ownerApi.activityPage()).events.filter(e=>e.restoredFrom===removed.id).length,1);
  // Ordinary editors can undo their own latest write without reading Activity.
  const task=guestApi.doc('tickets/102');
  await task.set({...validTicket,no:'102',title:'Before',status:'Dev Queue'});
  const move=await task.update({status:'SIT'});
  await move.undo();
  assert.equal((await getDoc(doc(owner,'tickets/102'))).data().status,'Dev Queue');
  await assert.rejects(move.undo(),{code:'undo-conflict'});
  const stale=await task.update({status:'On Development'});
  await ownerApi.doc('tickets/102').update({title:'Changed by someone else'});
  await assertFails(stale.undo());
  assert.equal((await getDoc(doc(owner,'tickets/102'))).data().title,'Changed by someone else');
  const removeTicket=await task.delete();
  await removeTicket.undo();
  assert.equal((await getDoc(doc(owner,'tickets/102'))).data().status,'On Development');
  const logUndo=guestApi.doc('unplanned/undo');
  await logUndo.set({...validEntry,minutes:30});
  await (await logUndo.update({minutes:120})).undo();
  const removeLog=await logUndo.delete();
  const deletionSource=(await ownerApi.activityPage()).events[0];
  async function forgeUndo(db,source,after){
    const {uid,email}=identities.get(db);
    const batch=writeBatch(db);
    const event=doc(collection(db,'activity'));
    after={...after,revision:event.id};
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
  await assertFails(guestApi.ticketHistory("101"));
  // A snapshot opened before another user's save must never replace it, even
  // when an inverse has put all the original business data back.
  const legacyPath='unplanned/legacy';
  const legacy={...validEntry,source:'pre-activity',reqTime:'legacy'};
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),legacyPath),legacy));
  const legacyApi=ownerApi.doc(legacyPath);
  const change=await legacyApi.update({minutes:40},null);
  const rev=(await getDoc(doc(owner,legacyPath))).data().revision;
  assert.ok(rev);
  await assert.rejects(legacyApi.update({minutes:90},null),{code:'edit-conflict'});
  await assert.rejects(legacyApi.delete(null),{code:'edit-conflict'});
  await change.undo();
  const saved=(await getDoc(doc(owner,legacyPath))).data();
  recovered(saved,legacy);
  assert.notEqual(saved.revision,rev);
  await assert.rejects(legacyApi.update({minutes:90},rev),{code:'edit-conflict'});
  await assert.rejects(legacyApi.update({minutes:90},null),{code:'edit-conflict'});
  const current=(await getDoc(ticket(owner))).data();
  await guestApi.doc('tickets/101').update({title:'Another editor'},current.revision);
  await assert.rejects(ownerApi.doc('tickets/101').update({title:'Stale'},current.revision),{code:'edit-conflict'});
  await assert.rejects(ownerApi.doc('tickets/101').delete(current.revision),{code:'edit-conflict'});
  assert.equal((await getDoc(ticket(owner))).data().title,'Another editor');
  const fullTicket={...validTicket,no:'103',createdOn:'2024-02-29',updatedOn:'2026-12-27',
    statusSince:'2026-12-27',blocked:false,kendala:'',update:'checked',closed:false,team:'Internal'};
  await ownerApi.doc('tickets/103').set(fullTicket);
  const fullLog={...validEntry,reqTime:'23:59',ticket:'001',delayed:'',urgent:true,reqBy:'Example',
    sp:1.5,appFix:'Maybe',notes:'',ts:Date.now()};
  await ownerApi.doc('unplanned/full').set(fullLog);
  const count=(await ownerApi.activityPage(null,200)).events.length;
  for(const bad of [{title:'  '},{no:'101'},{status:'Unknown'},{title:'x'.repeat(501)},{blocked:'false'},
    {createdOn:'2026-02-29'},{closed:true},{hidden:true}]){
    await assertFails(ownerApi.doc('tickets/104').set({...fullTicket,no:'104',...bad}));
  }
  for(const bad of [{date:'2026-04-31'},{desc:' '},{by:'Unknown'},{type:'Unknown'},{minutes:0},
    {minutes:-1},{minutes:2.5},{reqTime:'24:00'},{urgent:'yes'},{sp:1.1},{status:'Bad'},{unexpected:1}]){
    await assertFails(ownerApi.doc('unplanned/bad').set({...fullLog,...bad}));
  }
  await assertFails(legacyApi.update({minutes:-5},saved.revision));
  await assertFails(ownerApi.doc('tickets/103').update({no:'999'}));
  await assertFails(guestApi.setLeave('Rani',['2026-02-29'],240));
  assert.equal((await ownerApi.activityPage(null,200)).events.length,count);
  console.log('PASS: stale edits and deletes, legacy first save, Undo revision, field and calendar validation');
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
  await assertSucceeds(adapter(member).doc('tickets/101').update({title:'Outsource'}));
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
  const mid='m12345678901234567890';
  const period={name:'Ayu',minutes:360,active:true,team:'Internal',since:'2026-12-27'};
  await assertFails(guestApi.saveMember(mid,period,0));
  await assertFails(ownerApi.saveMember(mid,{...period,minutes:-1},0));
  await ownerApi.saveMember(mid,period,0);
  await assert.rejects(ownerApi.saveMember(mid,period,0),{code:'edit-conflict'});
  const roster=await firstSnapshot((ok,err)=>ownerApi.watchMembers(ok,err));
  assert.deepEqual(roster.entries[mid],[period]);
  await assertFails(deleteDoc(doc(owner,'members/directory')));
  await assertFails(updateDoc(doc(owner,'members/directory'),{version:2,entries:{}}));
  const memberLog={...validEntry,by:'Ayu',memberId:mid,date:period.since};
  await ownerApi.doc('unplanned/ayu').set(memberLog);
  await ownerApi.doc('tickets/800').set({...validTicket,no:'800',pic:'Ayu',memberId:mid,team:'Internal'});
  await assertFails(ownerApi.doc('unplanned/wrong').set({...memberLog,by:'Rani'}));
  await assertFails(getDoc(doc(member,'members/directory')));
  await reviewerDb.reviewAccess(email,promote.permissions,true,mid);
  assert.equal((await getDoc(teamRef(member))).data().memberId,mid);
  await assertSucceeds(getDoc(doc(member,'members/directory')));
  await assertFails(adapter(member).saveMember(mid,period,1));
  await adapter(member).doc('unplanned/linked').set(memberLog);
  await assertFails(reviewerDb.reviewAccess(email,promote.permissions,true,'invalid'));
  await assertFails(ownerApi.doc('unplanned/null-label').set({...memberLog,by:null}));
  await ownerApi.setLeave(mid,['2026-12-28'],240);
  await ownerApi.saveMember(mid,{...period,active:false},1);
  assert.deepEqual((await getDoc(teamRef(member))).data().permissions,promote.permissions);
  await assertFails(ownerApi.doc('unplanned/retired').set(memberLog));
  await ownerApi.doc('unplanned/ayu').update({minutes:15});
  await assertFails(ownerApi.saveMember(mid,{...period,since:'2026-01-01'},2));
  console.log('PASS: member directory and assignments');
  // Bulk edits use separate transactions with the revisions captured at selection.
  for(const no of ['901','902'])await ownerApi.doc('tickets/'+no).set({...validTicket,no});
  const picked=await Promise.all(['901','902'].map(no=>ownerApi.ticketById(no)));
  await ownerApi.doc('tickets/902').update({update:'Someone else edited this'});
  const patch={pic:'Rani',team:'Internal',memberId:'Rani',status:'Closed',closed:true,
    statusSince:'2027-01-11',updatedOn:'2027-01-11',update:'Delivered'};
  const [bulkSaved,bulkStale]=await Promise.allSettled(picked.map(t=>ownerApi.doc('tickets/'+t.id).update(patch,t.revision)));
  assert.equal(bulkSaved.status,'fulfilled');
  assert.equal(bulkStale.reason.code,'edit-conflict');
  assert.equal((await ownerApi.ticketById('902')).update,'Someone else edited this');
  assert.equal((await ownerApi.ticketHistory('901'))[0].after.pic,'Rani');
  await bulkSaved.value.undo();
  assert.equal((await ownerApi.ticketById('901')).status,'SIT');
  console.log('PASS: simultaneous ticket edits, independent revision conflicts, audit and undo');
  console.log('PASS: reviewer recovery, activity integrity, concurrent edits, access requests, reviewer, tab permissions, legacy roles and revocation');
} finally {
  await env.cleanup();
}
