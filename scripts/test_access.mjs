// Run only against a local Firestore emulator. See SETUP.md.
import assert from 'node:assert/strict';
import FirebaseDb from '../firebaseDb.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, setLogLevel } from 'firebase/firestore';

const reviewer='reviewer@example.test';
const digest=createHash('sha256').update(reviewer).digest('hex').toUpperCase();
const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')
  .replace(/[A-F0-9]{64}/,digest);
setLogLevel('silent');
const env=await initializeTestEnvironment({
  projectId:'demo-marvel-access',firestore:{host:'127.0.0.1',port:8181,rules}
});
const account=(uid,email,verified=true,provider='google.com')=>env.authenticatedContext(uid,{
  email,email_verified:verified,firebase:{sign_in_provider:provider}
}).firestore();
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
  return FirebaseDb.createFirebaseAdapter({apps:[],initializeApp:()=>({}),auth:()=>({}),firestore},{}).db;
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
  await assertSucceeds(setDoc(log(owner),{minutes:35}));
  await assertSucceeds(setDoc(ticket(owner),{title:'Test'}));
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
    await (status==='editor'?assertSucceeds:assertFails)(updateDoc(ticket(applicant),{title:'Edited'}));
  }
  for(const board of ['none','view','edit']){
    for(const unplanned of ['none','view','edit']){
      if(board==='none'&&unplanned==='none')continue;
      await assertSucceeds(approve(permissions(board,unplanned,unplanned!=='none')));
      await (board==='none'?assertFails:assertSucceeds)(getDocs(tickets(applicant)));
      await (board==='edit'?assertSucceeds:assertFails)(updateDoc(ticket(applicant),{title:'Changed'}));
      await (unplanned==='none'?assertFails:assertSucceeds)(getDocs(logs(applicant)));
      const write=unplanned==='edit'?assertSucceeds:assertFails;
      await write(setDoc(doc(applicant,'unplanned/new'),{minutes:10}));
      await write(updateDoc(log(applicant),{longOk:true}));
      await write(deleteDoc(doc(applicant,'unplanned/new')));
      await assertFails(getDocs(queue(applicant)));
    }
  }
  await assertSucceeds(approve(permissions('view','view')));
  await assertFails(deleteDoc(ticket(applicant)));
  await assertSucceeds(approve(permissions('edit','edit',true)));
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
  await assertSucceeds(updateDoc(ticket(member),{title:'Outsource'}));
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
  await assertSucceeds(updateDoc(log(member),{minutes:33}));
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),'accessRequests/first-login'),{email,...promote}));
  await reviewerDb.reviewAccess(email,null,true);
  await assertFails(getDocs(logs(member)));
  await assertFails(getDocs(tickets(member)));
  await assertFails(deleteDoc(teamRef(owner)));
  console.log('PASS: access requests, reviewer, tab permissions, legacy roles and revocation');
} finally {
  await env.cleanup();
}
