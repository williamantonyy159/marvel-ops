import {generateKeyPairSync} from 'node:crypto';
import {root,groups,seal,open} from './snapshot.mjs';
import {drill} from './restore.mjs';
import {audit} from './integrity.mjs';
import assert from 'node:assert/strict';

const value=stringValue=>({stringValue});
const documents=Array.from({length:55},(_,i)=>({path:'tickets/'+i,fields:{no:value(String(i))}}));
documents.push(
  {path:'boardPreferences/demo',fields:{views:value('[]')}},
  {path:'boardNotes/a',fields:{ticket:value('1'),kind:value('file')}},
  {path:'boardFiles/a',fields:{data:value('QUJD')}},
  {path:'unplanned/x',fields:{ticket:value('2')}},
  {path:'tickets/1/audit/head',fields:{eventId:value('e')}},
  {path:'activity/e',fields:{kind:value('tickets'),recordId:value('1'),after:{mapValue:{fields:{no:value('1')}}}}}
);
const counts=Object.fromEntries(groups.map(g=>[g,0]));
for(const row of documents)counts[row.path.endsWith('/audit/head')?'audit':row.path.split('/')[0]]++;
const sample={version:1,database:root,readTime:new Date().toISOString(),counts,documents};
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:3072});
const recovered=open(seal(sample,publicKey),privateKey);
assert.deepEqual(recovered,sample);
assert.ok(Object.values(audit(sample)).every(n=>!n));
await drill(recovered,8181);
documents.at(-1).fields.recordId=value('3');
documents.at(-3).fields.ticket=value('999');
assert.equal(audit(sample).staleHead,1);
assert.equal(audit(sample).missingTicket,1);
console.log('PASS: encrypted multi-batch restore, record comparison, audit and log reconciliation');
