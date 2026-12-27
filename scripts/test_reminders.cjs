// Run with jsdom@26. All users, tickets and browser alerts are synthetic.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const html=readFileSync(__dirname+'/../index.html','utf8');
const {window:w}=new JSDOM(html,{url:'https://example.test/#board',runScripts:'outside-only'});
const el=id=>w.document.getElementById(id);
let day='2027-01-05',user,signIn,publish,alerts=0;
w.Date=class extends Date {
  constructor(...args){super(...(args.length?args:[day+'T12:00:00']))}
};
w.HOLIDAYS={'2027-01-06':'Test holiday'};
w.HTMLDialogElement.prototype.close=function(){this.open=false};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.MARVEL_OPS_CONFIG={firebaseConfig:{apiKey:'demo',projectId:'demo'}};
w.firebase={};
w.isSecureContext=true;
w.Notification=class {
  static permission='granted';
  static async requestPermission(){return this.permission}
  constructor(title,opts){alerts++;assert.ok(!opts.body.includes('Example'))}
  close(){}
};
const ticket={pic:'William',status:'SIT',title:'Example',updatedOn:'2027-01-04'};
const tickets=[ticket,{...ticket,blocked:true},{...ticket,status:'Closed'},{...ticket,status:'UAT'},
  {...ticket,pic:'Rani'},{...ticket,updatedOn:null},{...ticket,pic:'Slamet Yulianto'}];
const db={
  restoreActivity(){},setLeave(){},
  watchFirstLog(){assert.fail('No log permission')},
  watchMembers(fn){fn({version:0,entries:{}});return ()=>{}},
  watchAccess(u,fn){
    fn({email:u.email,status:'approved',permissions:{board:u.role,unplanned:'none',pulse:false}});
    return ()=>{};
  },
  watchTickets(stages,archived,limit,fn){
    assert.equal(archived,false);
    publish=()=>fn(tickets.map((t,i)=>({...t,id:String(i+1),no:String(i+1)}))
      .filter(t=>!stages.includes(t.status)));
    publish();return ()=>{};
  }
};
const auth={currentUser:()=>user,onAuthStateChanged:fn=>{signIn=fn}};
w.FirebaseDb={createFirebaseAdapter:()=>({db,auth})};
function login(uid,role='edit'){
  user={uid,email:uid+'@example.test',emailVerified:true,role};
  signIn(user);
}
function advance(date){
  day=date;
  w.document.dispatchEvent(new w.Event('visibilitychange'));
}
const rows=()=>[...el('reminderRows').children].map(el=>el.dataset.ticket);
async function run(){
  w.eval(readFileSync(__dirname+'/../workspace.js','utf8'));
  w.eval(require('node:fs').readFileSync(__dirname+'/../productivity.js','utf8'));
  w.eval(require('node:fs').readFileSync(__dirname+'/../planner.js','utf8'));
  w.eval([...w.document.scripts].at(-1).textContent);
  login('william');
  assert.deepEqual(rows(),['6']);
  assert.ok(el('checkIns').open);
  el('desktopAlerts').click();
  await new Promise(resolve=>setImmediate(resolve));
  publish();
  assert.equal(alerts,1);
  advance('2027-01-06');
  assert.ok(!el('checkIns').open);
  assert.equal(alerts,1);
  advance('2027-01-07');
  assert.deepEqual(rows(),['2','6','1']);
  assert.equal(alerts,2);
  el('reminderRows').firstElementChild.click();
  assert.equal(el('tHead').textContent,'#2');
  el('tCancel').click();
  tickets[1].updatedOn=day;
  publish();
  assert.deepEqual(rows(),['6','1']);
  el('snooze').click();
  login('william');
  assert.match(el('checkInSummary').textContent,/snoozed/);
  assert.ok(!el('checkIns').open);
  advance('2027-01-08');
  assert.ok(el('checkIns').open);
  assert.equal(alerts,3);
  advance('2027-01-09');
  assert.ok(!el('checkIns').open);
  assert.equal(alerts,3);
  advance('2027-01-11');
  assert.equal(alerts,4);
  login('slamet');
  assert.deepEqual(rows(),['7']);
  assert.ok(!el('desktopAlerts').checked);
  el('remindFor').value='off';
  el('remindFor').dispatchEvent(new w.Event('change'));
  login('slamet');
  assert.deepEqual(rows(),[]);
  login('william','view');
  assert.ok(el('checkIns').hidden);
  assert.deepEqual(rows(),[]);
  login('unknown');
  assert.equal(el('remindFor').value,'');
  el('remindFor').value='Rani';
  el('remindFor').dispatchEvent(new w.Event('change'));
  assert.deepEqual(rows(),['5']);
  user=null;signIn(null);
  assert.ok(el('checkIns').hidden);
  assert.deepEqual(rows(),[]);
  console.log('PASS: check-ins, blockers, holidays, daily alerts, snooze, roster, permissions and sign-out');
}
run().finally(()=>w.close());
