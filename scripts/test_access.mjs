// Run only against a local Firestore emulator. See SETUP.md.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, setLogLevel } from 'firebase/firestore';

const reviewer='reviewer@example.test';
const digest=createHash('sha256').update(reviewer).digest('hex').toUpperCase();
let i=0;
const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8')
  .replace(/[A-F0-9]{64}/,digest)
  .replace(/'[^'\s]+@[^'\s]+'/g,()=>`'team${++i}@example.test'`);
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
const internal=account('internal','team1@example.test');
const team=account('external','team4@example.test');
const request=db=>doc(db,'accessRequests/applicant');
const tickets=db=>collection(db,'tickets');
const ticket=db=>doc(db,'tickets/test');
const logs=db=>collection(db,'unplanned');
const queue=db=>collection(db,'accessRequests');
const decision=status=>({status,updatedAt:serverTimestamp()});
const pending={email:'new@example.test',...decision('pending')};

try {
  await env.clearFirestore();
  await assertFails(getDocs(tickets(env.unauthenticatedContext().firestore())));
  await assertFails(getDocs(queue(account('password',reviewer,true,'password'))));
  await assertFails(setDoc(doc(account('password',reviewer,true,'password'),'accessRequests/password'),
    {...pending,email:reviewer}));
  await assertFails(getDocs(queue(account('unverified',reviewer,false))));
  await assertFails(getDocs(queue(internal)));
  await assertFails(getDocs(tickets(owner)));
  await assertFails(getDocs(logs(owner)));
  await assertSucceeds(getDocs(logs(internal)));
  await assertSucceeds(setDoc(ticket(team),{title:'Test',status:'SIT',no:'101',pic:'Test'}));
  await assertFails(getDocs(logs(team)));
  await assertFails(getDocs(tickets(account('fake','team1@example.test',false))));
  await assertFails(setDoc(request(other),pending));
  await assertFails(setDoc(request(account('applicant',pending.email,false)),pending));
  await assertFails(setDoc(doc(internal,'accessRequests/internal'),{...pending,email:'team1@example.test'}));
  await assertFails(setDoc(request(applicant),{...pending,email:reviewer}));
  await assertFails(setDoc(request(applicant),{...pending,status:'editor'}));
  await assertFails(setDoc(request(applicant),{...pending,role:'editor'}));
  await assertSucceeds(setDoc(request(applicant),pending));
  await assertSucceeds(getDoc(request(applicant)));
  await assertFails(setDoc(request(applicant),pending));
  await assertFails(getDoc(request(other)));
  await assertFails(getDocs(queue(applicant)));
  await assertFails(getDocs(tickets(applicant)));
  await assertFails(updateDoc(request(applicant),decision('editor')));
  await assertSucceeds(getDocs(queue(owner)));
  await assertFails(updateDoc(request(owner),decision('admin')));
  await assertFails(updateDoc(request(owner),{...decision('viewer'),email:reviewer}));
  await assertSucceeds(updateDoc(request(owner),decision('viewer')));
  await assertSucceeds(getDocs(tickets(applicant)));
  await assertFails(getDocs(logs(applicant)));
  await assertFails(updateDoc(ticket(applicant),{title:'Changed'}));
  await assertFails(deleteDoc(ticket(applicant)));
  await assertSucceeds(updateDoc(request(owner),decision('editor')));
  await assertSucceeds(updateDoc(ticket(applicant),{title:'Changed'}));
  await assertFails(getDocs(logs(applicant)));
  await assertFails(getDocs(tickets(account('applicant','changed@example.test'))));
  await assertFails(getDocs(tickets(account('new-uid','new@example.test'))));
  await assertSucceeds(updateDoc(request(owner),decision('denied')));
  await assertFails(getDocs(tickets(applicant)));
  await assertFails(updateDoc(ticket(applicant),{title:'Revoked'}));
  await assertFails(updateDoc(request(applicant),decision('viewer')));
  await assertFails(deleteDoc(request(applicant)));
  console.log('PASS: access requests, reviewer, roles, revocation and existing teams');
} finally {
  await env.cleanup();
}
