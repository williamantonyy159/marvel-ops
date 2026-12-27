// Standalone integration checks against the page, using synthetic Firebase callbacks.
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const read=file=>require('node:fs').readFileSync(__dirname+'/../'+file,'utf8');
const {window:w}=new JSDOM(read('index.html'),{url:'https://example.test/#board',runScripts:'outside-only'});
const el=id=>w.document.getElementById(id);
const one=selector=>w.document.querySelector(selector);
const click=selector=>one(selector).click();
const wait=()=>new Promise(resolve=>setImmediate(resolve));
w.Date=class extends Date{
  constructor(...args){super(...(args.length?args:['2027-01-11T12:00:00']))}
};
w.HOLIDAYS={'2027-01-06':'Test holiday'};
w.HTMLElement.prototype.scrollIntoView=()=>{};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.HTMLDialogElement.prototype.close=function(){this.open=false};
w.MARVEL_OPS_CONFIG={firebaseConfig:{projectId:'demo',apiKey:'demo'}};
w.firebase={};
const ticket={title:'Release invoice',status:'SIT',pic:'William',statusSince:'2027-01-05',updatedOn:'2027-01-11'};
const tickets=[
  {...ticket,id:'1',no:'1',blocked:true,kendala:'<b>blocked</b>',updatedOn:'2027-01-04'},
  {...ticket,id:'2',no:'2',pic:'Rani',status:'UAT',statusSince:'2027-01-06'},
  {...ticket,id:'3',no:'3',pic:'Rani',status:'UAT',statusSince:'2027-01-07'},
  {...ticket,id:'4',no:'4',status:'Closed',title:'Archive invoice'}
];
const logs=[
  {by:'William',date:'2027-01-11',desc:'Invoice issue',minutes:90},
  {by:'William',date:'2027-01-11',desc:'Needs confirmation',minutes:600},
  {by:'Rani',date:'2025-02-01',desc:'Old invoice <img src=x>',minutes:45}
];
let user,signIn,boardReads=0,logReads=0,historyReads=0;
const auth={currentUser:()=>user,onAuthStateChanged:fn=>{signIn=fn}};
const db={
  watchAccess(account,fn){
    fn(account.reviewer?null:{email:account.email,status:'approved',permissions:account.permissions});
    return ()=>{};
  },
  watchQueue(fn){fn([]);return ()=>{}},
  watchMembers(fn){fn({version:0,entries:{}});return ()=>{}},
  watchTickets(stages,closed,limit,fn){fn(tickets.filter(t=>stages.includes(t.status)===closed));return ()=>{}},
  watchFirstLog(fn){fn('2025-02-01');return ()=>{}},
  collection(name,range){
    const rows=name==='leave'?[]:logs.filter(l=>!range||l.date>=range[0]&&l.date<=range[1]);
    return {onSnapshot(fn){fn({docs:rows.map((row,i)=>({id:String(i),data:()=>row}))});return ()=>{}}};
  },
  async allTickets(){boardReads++;return tickets},
  async ticketById(id){return tickets.find(t=>t.id===id)},
  async exportLogs(){logReads++;return logs},
  async ticketHistory(id){
    assert.equal(id,'4');
    historyReads++;
    return [{at:{toDate:()=>new Date()},email:'editor@example.test',
      before:{status:'SIT',pic:'William'},after:{status:'Closed',pic:'Rani',update:'<img src=x>'}}];
  },
  restoreActivity(){},setLeave(){}
};
w.FirebaseDb={createFirebaseAdapter:()=>({db,auth})};
function login(board,unplanned,reviewer=false){
  user={uid:board+unplanned+reviewer,displayName:'William',email:'william@example.test',emailVerified:true,
    reviewer,permissions:{board,unplanned,pulse:false}};
  signIn(user);
}
function shortcut(){
  const event=new w.KeyboardEvent('keydown',{key:'k',ctrlKey:true,cancelable:true,bubbles:true});
  w.document.body.dispatchEvent(event);
  assert.ok(event.defaultPrevented);
  assert.ok(el('globalSearch').open);
}
async function search(q){
  el('globalQuery').value=q;
  el('globalGo').click();
  await wait();
}
async function run(){
  w.localStorage.setItem('mops.range',JSON.stringify({p:'custom',f:'2025-02-01',t:'2025-02-02'}));
  w.eval(read('workspace.js'));
  w.eval([...w.document.scripts].at(-1).textContent);
  login('edit','view');
  click('[data-insight=mine]');
  assert.equal(el('myPerson').value,'William');
  assert.deepEqual([...el('insightBody').querySelectorAll('strong')].map(x=>x.textContent),['1','1','1','1.5h']);
  assert.match(el('insightBody').textContent,/Pending confirmation/);
  assert.match(el('insightBody').textContent,/<b>blocked<\/b>/);
  click('[data-work="1"]');
  assert.ok(el('timeline').hidden);
  el('tCancel').click();
  click('[data-insight=stages]');
  assert.equal(el('insightBody').querySelectorAll('[data-work]').length,2);
  assert.match(el('insightBody').textContent,/3 working days/);
  assert.ok(!one('[data-work="3"]'));
  click('[data-insight=team]');
  assert.equal(one('[data-owner="Rani"]').closest('tr').cells[1].textContent,'2');
  click('[data-owner="Rani"]');
  assert.equal(el('board').querySelectorAll('.card').length,2);
  assert.equal(boardReads+logReads,0);
  shortcut();
  await search('invoice');
  assert.equal(el('globalResults').children.length,6);
  assert.ok(!el('globalResults').querySelector('img'));
  await search('invoice William');
  assert.equal(el('globalResults').children.length,3);
  assert.equal(logReads,1);
  assert.equal(boardReads,1);
  el('globalClose').click();
  login('view','none');
  shortcut();
  assert.ok(!el('globalScope').querySelector('[value=logs]'));
  el('globalScope').value='active';
  await search('invoice');
  assert.equal(el('globalResults').children.length,3);
  assert.equal(boardReads,1);
  assert.equal(logReads,1);
  login('none','view');
  assert.ok(!el('globalSearch').open);
  shortcut();
  assert.equal(el('globalScope').value,'logs');
  await search('Old invoice');
  assert.match(el('globalResults').textContent,/2025-02-01/);
  assert.equal(boardReads,1);
  login('edit','edit',true);
  shortcut();
  await search('#4');
  click('[data-result="0"]');
  await wait();
  assert.equal(el('tHead').textContent,'#4');
  assert.ok(!el('timeline').hidden);
  assert.equal(historyReads,0);
  el('timeline').open=true;
  el('timeline').dispatchEvent(new w.Event('toggle'));
  await wait();
  assert.match(el('timelineRows').textContent,/William → Rani/);
  assert.ok(!el('timelineRows').querySelector('img'));
  el('tCancel').click();
  let finish;
  db.allTickets=()=>new Promise(resolve=>{finish=resolve});
  shortcut();
  await search('invoice');
  user=null;signIn(null);
  finish(tickets);
  await wait();
  assert.equal(el('globalResults').textContent,'');
  assert.equal(el('timelineRows').textContent,'');
  assert.ok(!el('globalSearch').open);
  console.log('PASS: personal totals, workday delays, workload drill-down, scoped search, timeline and sign-out');
}
run().finally(()=>w.close());
