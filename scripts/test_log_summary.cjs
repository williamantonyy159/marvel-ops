// npm install --no-save --package-lock=false jsdom@26
// node scripts/test_log_summary.cjs
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const html = readFileSync(__dirname + '/../index.html', 'utf8');
const {window:w} = new JSDOM(html, {url:'https://example.test/#unplanned', runScripts:'outside-only'});
const el = id => w.document.getElementById(id);
const selected = () => w.document.querySelector('input[name=l_by]:checked')?.value;
w.CSS = {escape:String}; // Test record IDs contain digits only.
w.HTMLDialogElement.prototype.close = function(){this.open=false};
w.HTMLDialogElement.prototype.showModal = function(){this.open=true};
function shortcut(key,target=w.document.body,modifiers={}){
  const event=new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...modifiers});
  target.dispatchEvent(event);
  return event.defaultPrevented;
}
w.HTMLElement.prototype.scrollIntoView = () => {};
w.localStorage.setItem('mops.by', '"Pengky"');
w.MARVEL_OPS_CONFIG = {firebaseConfig:{apiKey:'demo', projectId:'demo'}};
w.firebase = {};
let user, onAuth, copied, saved, undoCount=0;
w.navigator.clipboard = {writeText:async text => {copied=text}};
const auth = {currentUser:()=>user, onAuthStateChanged:fn=>{onAuth=fn}};
const days = new Map();
let publishLeave;
w.confirm=()=>true;
w.HOLIDAYS={'2027-01-06':'Test holiday'};
const archiveReads=[];
let fullReads=0;
const boardRows=()=>([{no:'1',status:'Complete',statusSince:el('l_date').value},{no:'2',status:'SIT',blocked:true},
        ...Array.from({length:26},(_,i)=>({no:String(100+i),title:'Issue '+i,status:'Closed'}))]).map((t,i)=>({...t,id:String(i)}));
const db = {
  watchTickets(stages,archived,limit,fn,fail){
    const rows=boardRows().filter(t=>stages.includes(t.status)===archived);
    const listener={limit,fn,fail};
    if(archived)archiveReads.push(listener);
    fn(rows.slice(0,limit??rows.length));
    return ()=>{listener.stopped=true};
  },
  async allTickets(){fullReads++;return boardRows()},
  setLeave(person,dates,minutes){
    for(const date of dates){
      const id=person+'_'+date;
      if(minutes)days.set(id,{date,person,minutes});
      else days.delete(id);
    }
    publishLeave();
  },
  restoreActivity(){},
  watchFirstLog(fn){fn('2026-01-01');return ()=>{}},
  async exportLogs(){return []},
  watchMembers(fn){fn({version:0,entries:{}});return ()=>{}},
  watchAccess(account, fn){
    fn({email:account.email,status:'approved',permissions:{board:account.board,unplanned:account.unplanned,pulse:true}});
    return ()=>{};
  },
  collection(name){
    if(name==='leave')return {onSnapshot(fn){
      publishLeave=()=>fn({docs:Array.from(days,([id,row])=>({id,data:()=>row}))});
      publishLeave();
      return ()=>{};
    }};
    const rows = [{by:'Pengky',desc:'Example',type:'Other',minutes:60,date:el('l_date').value}];
    return {onSnapshot(fn){
      fn({docs:rows.map((row,i)=>({id:String(i),data:()=>row}))});
      return ()=>{};
    }};
  },
  doc(){return {
    set:async row=>{saved=row},
    update:async()=>({kind:'unplanned',recordId:'0',uid:user.uid,expires:Date.now()+10000,undo:async()=>{undoCount++}})
  }}
};
w.FirebaseDb = {createFirebaseAdapter:()=>({auth,db})};
function login(uid,displayName,board='view',unplanned='edit'){
  user={uid,email:uid+'@example.test',emailVerified:true,displayName,board,unplanned};
  onAuth(user);
}
async function submit(remember){
  if(!el('openLog').hidden)el('openLog').click();
  el('l_desc').value='Example';
  el('l_by_Rani').click();
  el('l_type_0').click();
  el('l_min_30').click();
  el('rememberBy').checked=remember;
  assert.ok(shortcut('Enter',el('l_desc'),{ctrlKey:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saved.by,'Rani');
  assert.equal(saved.memberId,'Rani');
  assert.ok(el('openLog').hidden);
  assert.ok(el('logf').classList.contains('open'));
  assert.equal(el('l_desc').value,'');
  assert.equal(w.document.activeElement,el('l_desc'));
}
async function run(){
  w.SprintReport=require('../sprint.js');
  w.eval(readFileSync(__dirname+'/../workspace.js','utf8'));
  w.eval(require('node:fs').readFileSync(__dirname+'/../productivity.js','utf8'));
  w.eval(require('node:fs').readFileSync(__dirname+'/../planner.js','utf8'));
  require('./load-app.cjs')(w);
  login('a','William Example');
  assert.equal(selected(),'William');
  assert.ok(shortcut('?'));
  assert.ok(el('shortcutDialog').open);
  assert.doesNotMatch(el('keyList').textContent,/New sprint ticket|Activity|Access/);
  assert.match(el('keyList').textContent,/Focus Log work/);
  assert.ok(!shortcut('l'));
  el('closeKeys').click();
  assert.ok(!shortcut('n'));
  assert.ok(!shortcut('4'));
  assert.ok(shortcut('/'));
  assert.equal(w.document.activeElement,el('l_q'));
  for(const key of ['1','n','l','?','/'])assert.ok(!shortcut(key,el('l_q')));
  assert.ok(!shortcut('l',w.document.body,{isComposing:true}));
  assert.ok(!shortcut('l',w.document.body,{ctrlKey:true}));
  el('singleKeys').click();
  assert.ok(!shortcut('l'));
  el('singleKeys').click();
  assert.ok(shortcut('l'));
  assert.equal(w.document.activeElement,el('l_desc'));
  const kind=w.document.querySelector('[data-kind="Data patching"]');
  kind.click();
  assert.equal(el('l_fty').value,'Data patching');
  assert.equal(kind.getAttribute('aria-pressed'),'true');
  assert.equal(el('logList').querySelectorAll('tr.e').length,0);
  el('clearF').click();
  assert.equal(kind.getAttribute('aria-pressed'),'false');
  el('openLog').click();
  assert.ok(el('duplicateLog').hidden);
  el('l_by_Pengky').click();
  assert.ok(!el('duplicateLog').hidden);
  el('recentTemplates').open=true;
  el('recentTemplates').dispatchEvent(new w.Event('toggle'));
  assert.equal(el('templateRows').children.length,1);
  el('templateRows').firstChild.click();
  assert.equal(el('l_desc').value,'Example');
  assert.equal(el('l_minc').value,'');
  el('duplicateLog').click();
  assert.equal(el('l_desc').value,'Example');
  assert.equal(selected(),'Pengky');
  assert.equal(w.document.querySelector('input[name=l_type]:checked').value,'Other');
  assert.equal(w.document.querySelector('input[name=l_min]:checked'),null);
  assert.equal(el('l_minc').value,'');
  const typeDescription=value=>{
    el('l_desc').value=value;
    el('l_desc').dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  typeDescription('e');
  assert.ok(el('descOptions').hidden);
  typeDescription('EXA');
  assert.equal(el('descOptions').textContent,'Example');
  const key=k=>el('l_desc').dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
  key('Escape');
  assert.ok(el('descOptions').hidden);
  assert.ok(el('logf').classList.contains('open'));
  key('ArrowDown');
  key('Enter');
  assert.equal(el('l_desc').value,'Example');
  assert.ok(el('descOptions').hidden);
  el('l_desc').value='Draft';
  el('l_desc').dispatchEvent(new w.Event('input',{bubbles:true}));
  el('foldLog').click();
  assert.equal(el('openLog').textContent,'Resume draft');
  el('openLog').click();
  assert.equal(el('l_desc').value,'Draft');
  el('foldLog').click();
  await submit(false);
  assert.equal(el('openLog').textContent,'Log work');
  assert.equal(selected(),'William');
  await submit(true);
  assert.equal(selected(),'Rani');
  w.document.querySelector('#logList tr.e').click();
  assert.equal(selected(),'Pengky');
  assert.ok(el('rememberByLabel').hidden);
  assert.ok(el('duplicateLog').hidden);
  el('cancelEdit').click();
  assert.equal(selected(),'Rani');
  async function editMinutes(){
    w.document.querySelector('#logList tr.e').click();
    el('l_min_30').click();
    el('logf').requestSubmit();
    await new Promise(resolve=>setImmediate(resolve));
  }
  const originalDoc=db.doc;
  let expected;
  db.doc=()=>({update:async (_,revision)=>{expected=revision;throw {code:'edit-conflict'}}});
  await editMinutes();
  assert.equal(expected,null);
  assert.equal(el('logConflict').hidden,false);
  assert.equal(el('l_min_30').checked,true);
  assert.equal(el('undoTray').childElementCount,0);
  w.confirm=()=>false;
  el('logConflict').querySelector('button').click();
  assert.equal(el('l_min_30').checked,true);
  w.confirm=()=>true;
  el('logConflict').querySelector('button').click();
  assert.equal(el('l_min_60').checked,true);
  assert.equal(el('logConflict').hidden,true);
  el('cancelEdit').click();
  db.doc=originalDoc;
  console.log('PASS: conflict preserves unsaved work until confirmed reload');
  await editMinutes();
  const undo=el('undoTray').querySelector('button');
  assert.equal(undo.textContent,'Undo');
  undo.click();
  undo.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(undoCount,1);
  assert.equal(el('undoTray').childElementCount,0);
  await editMinutes();
  assert.equal(el('undoTray').childElementCount,1);
  login('unknown','Unknown');
  assert.equal(el('undoTray').childElementCount,0);
  console.log('PASS: undo is single-use and cleared when switching accounts');
  assert.equal(selected(),undefined);
  login('william.example','Rani');
  assert.equal(selected(),undefined);
  login('william.example',null);
  assert.equal(selected(),'William');
  w.location.hash='board';
  w.dispatchEvent(new w.Event('hashchange'));
  el('findTicket').value='#2';
  el('findTicket').dispatchEvent(new w.Event('input'));
  assert.equal(el('ticketGrid').querySelector('.found').dataset.health,'blocked');
  assert.equal(archiveReads.length,0);
  assert.equal(fullReads,0);
  el('archivePanel').open=true;
  el('archivePanel').dispatchEvent(new w.Event('toggle'));
  assert.equal(archiveReads[0].limit,26);
  assert.match(el('closedSum').textContent,/25\+/);
  const searchArchive=value=>{
    el('archiveSearch').value=value;
    el('archiveSearch').dispatchEvent(new w.Event('input'));
  };
  assert.equal(el('closedList').querySelectorAll('.crow').length,25);
  searchArchive('#125');
  assert.equal(archiveReads[0].stopped,true);
  assert.equal(archiveReads[1].limit,null);
  archiveReads[0].fn([]);
  assert.equal(el('archiveCount').textContent,'1 match');
  el('closedList').querySelector('button.crow').click();
  assert.equal(el('tHead').textContent,'#125');
  el('tdlg').close();
  searchArchive('ISSUE 25');
  assert.equal(el('archiveCount').textContent,'1 match');
  searchArchive('missing');
  assert.equal(el('archiveCount').textContent,'0 matches');
  searchArchive('');
  el('moreClosed').click();
  assert.equal(w.document.activeElement.dataset.id,'26');
  assert.equal(archiveReads.at(-1).limit,51);
  archiveReads.at(-1).fail();
  el('retryArchive').click();
  el('archivePanel').open=false;
  el('archivePanel').dispatchEvent(new w.Event('toggle'));
  assert.ok(archiveReads.at(-1).stopped);
  assert.equal(el('closedList').children.length,0);
  el('copyT').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(copied,/#125/);
  assert.equal(fullReads,1);
  let workbook;
  w.MarvelExporter={exportTicketsExcel:opts=>{
    workbook=opts;
    return {exported:true,rowCount:28,filename:'test.xlsx'};
  }};
  el('exportT').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(workbook.archived.length,27);
  assert.equal(workbook.active.length,1);
  const fetchBoard=db.allTickets;
  db.allTickets=async()=>{throw new Error('offline')};
  workbook=null;
  el('exportT').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(workbook,null);
  db.allTickets=fetchBoard;
  console.log('PASS: archive lifecycle, cross-page search, complete copy and fail-closed export');
  assert.equal(el('findTicket').value,'#2');
  el('nextAttention').click();
  assert.equal(el('matchCount').textContent,'1 of 1');
  w.location.hash='pulse';
  w.dispatchEvent(new w.Event('hashchange'));
  assert.ok(el('sprintReport').hidden);
  assert.ok(!el('copyManagement').hidden);
  const segment=w.document.querySelector('.pulseSegment');
  assert.match(segment.getAttribute('aria-label'),/Other/);
  segment.click();
  w.dispatchEvent(new w.Event('hashchange'));
  assert.match(el('drillBox').textContent,/Other.*Back to Pulse/);
  assert.match(el('logList').textContent,/Example/);
  w.location.hash='pulse';
  w.dispatchEvent(new w.Event('hashchange'));
  assert.equal(w.document.activeElement.className,'pulseSegment');
  el('copyManagement').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(copied,/Complete · 1/);
  assert.match(copied,/1 blocked/);
  assert.match(copied,/1 request, 1h/);
  assert.doesNotMatch(copied,/Pengky|Example/);
  copied=null;
  login('a','William Example','none');
  assert.equal(selected(),'Rani');
  assert.ok(el('copyManagement').hidden);
  el('copyManagement').click();
  assert.equal(copied,null);
  const from='2027-01-04',to='2027-01-10';
  function range(start,end){
    el('chooseDates').click();
    w.document.querySelector('.rfrom').value=start;
    w.document.querySelector('.rto').value=end;
    el('rangeEditor').requestSubmit();
  }
  const preset=k=>w.document.querySelector('[data-preset="'+k+'"]').click();
  const savedPeriod=()=>JSON.parse(w.localStorage.getItem('mops.range'));
  preset('week');
  el('prevPeriod').click();
  assert.equal(savedPeriod().p,'lastweek');
  el('prevPeriod').click();
  assert.equal(savedPeriod().p,'weeks');
  el('nextPeriod').click();el('nextPeriod').click();
  assert.equal(savedPeriod().p,'week');
  preset('month');
  el('prevPeriod').click();
  assert.equal(savedPeriod().f.slice(-2),'01');
  el('nextPeriod').click();
  assert.equal(savedPeriod().p,'month');
  preset('30d');
  const current=savedPeriod();
  el('prevPeriod').click();
  assert.equal(Date.parse(current.f)-Date.parse(savedPeriod().f),30*86400000);
  el('nextPeriod').click();
  assert.deepEqual(savedPeriod(),current);
  preset('all');
  assert.ok(el('prevPeriod').disabled&&el('nextPeriod').disabled);
  range('2028-02-28','2028-02-29');
  el('nextPeriod').click();
  assert.deepEqual(savedPeriod(),{p:'custom',f:'2028-03-01',t:'2028-03-02'});
  el('prevPeriod').click();
  assert.equal(savedPeriod().t,'2028-02-29');
  console.log('PASS: week, month, rolling 30 days, all time and leap-day navigation');
  range(from,to);
  const available=hours=>assert.ok(el('capacityTitle').textContent.includes('· '+hours+'h available'),el('capacityTitle').textContent);
  async function apply(person,minutes,end=to,start=from){
    el('leavePerson').value=person;
    el('leaveFrom').value=start;
    el('leaveTo').value=end;
    el('leaveMinutes').value=String(minutes);
    el('leaveForm').requestSubmit();
    await new Promise(resolve=>setImmediate(resolve));
  }
  available(96);
  await apply('Pengky',480,'2027-01-06','2027-01-06');
  assert.match(el('leaveResult').textContent,/Test holiday/);
  const write=db.setLeave;
  db.setLeave=async()=>{throw Object.assign(new Error(),{code:'permission-denied'})};
  await apply('Pengky',480);
  assert.match(el('leaveResult').textContent,/Firestore denied/);
  assert.ok(!el('saveLeave').disabled);
  available(96);
  db.setLeave=write;
  await apply('Pengky',480,'2027-01-11','2027-01-11');
  assert.match(el('leaveResult').textContent,/outside/);
  assert.ok(!el('showLeaveDates').hidden);
  available(96);
  el('showLeaveDates').click();
  available(16);
  assert.ok(el('showLeaveDates').hidden);
  await apply('Pengky',480,'2027-01-11','2027-01-11');
  assert.match(el('leaveResult').textContent,/already/);
  await apply('Pengky',0,'2027-01-11','2027-01-11');
  assert.match(el('leaveResult').textContent,/cleared/);
  available(24);
  range(from,to);
  console.log('PASS: holiday, denial, outside range, show saved dates, duplicate and clear');
  await apply('Rani',480);
  assert.deepEqual([...days.values()].map(l=>l.date),[from,'2027-01-05','2027-01-07','2027-01-08']);
  available(64);
  await apply('Rani',240,from);
  available(68);
  const exporter=require('../exporter.js'),xlsx=require('../vendor/xlsx.full.min.js');
  let rows;
  w.MarvelExporter={exportUnplannedExcel(opts){
    const {workbook}=exporter.buildUnplannedWorkbook(xlsx,opts);
    const data=xlsx.write(workbook,{type:'buffer',bookType:'xlsx'});
    rows=xlsx.utils.sheet_to_json(xlsx.read(data).Sheets.Summary,{header:1});
    return {exported:true,rowCount:1,filename:'test.xlsx'};
  }};
  el('exportLog').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(rows.find(row=>row[0]==='Team hours available')[1],68);
  assert.deepEqual(rows.at(-1).slice(0,3),['Rani',28,4]);
  await apply('Rani',0);
  available(96);
  // A person starts on Tuesday, works six hours and transfers out on Friday.
  const id='m12345678901234567890';
  let send;
  const watchMembers=db.watchMembers;
  const access=db.watchAccess;
  db.watchAccess=(_,fn)=>{fn({email:user.email,status:'approved',memberId:id,
    permissions:{board:'view',unplanned:'edit',pulse:true}});return ()=>{}};
  const start={name:'Ayu',team:'Internal',active:true,minutes:360,since:'2027-01-05'};
  const joined={version:1,entries:{[id]:[start]}};
  db.watchMembers=fn=>{send=fn;fn(joined);return ()=>{}};
  login('linked','William Example');
  assert.equal(selected(),'Ayu');
  assert.ok(el('tabAccess').hidden);
  range(from,to);
  available(114);
  await apply(id,240,'2027-01-05','2027-01-05');
  available(111);
  const renamed={...start,name:'Ayu P',minutes:240,since:'2027-01-07'};
  send({version:2,entries:{[id]:[start,renamed]}});
  assert.equal(selected(),'Ayu P');
  available(107);
  send({version:3,entries:{[id]:[start,renamed,{...renamed,team:'Outsource',since:'2027-01-08'}]}});
  available(103);
  assert.equal(selected(),undefined);
  range(from,'2027-01-05');
  available(51);
  assert.match(el('capacityRows').textContent,/Ayu3h3h/);
  assert.doesNotMatch(el('capacityRows').textContent,/Ayu P/);
  send({version:4,entries:{[id]:[start,renamed,{...renamed,active:false,since:'2027-01-08'}]}});
  available(51);
  assert.doesNotMatch(el('byChips').textContent,/Ayu/);
  days.clear();
  db.watchAccess=access;
  db.watchMembers=watchMembers;
  login('a','William Example','none');
  range(from,to);
  console.log('PASS: linked default, rename, reduced hours, leave, transfer and deactivation');
  for(const person of ['Pengky','William','Rani'])await apply(person,480);
  available(0);
  assert.doesNotMatch(el('capacityRows').textContent,/NaN|Infinity/);
  login('viewer',null,'none','view');
  assert.ok(!shortcut('n'));
  assert.ok(!shortcut('l'));
  assert.ok(!shortcut('1'));
  assert.ok(!shortcut('Enter',el('l_desc'),{ctrlKey:true}));
  el('shortcutButton').click();
  assert.doesNotMatch(el('keyList').textContent,/New sprint ticket|Focus Log work|Save entry|Sprint board/);
  el('closeKeys').click();
  console.log('PASS: keyboard shortcuts, input protection and permission-aware help');
  assert.ok(el('leaveForm').hidden);
  available(0);
  db.watchAccess=(_,fn)=>{fn(null);return ()=>{}};
  db.watchQueue=fn=>{fn([]);return ()=>{}};
  let pages=0;
  const kinds=[];
  db.activityPage=async (cursor,size,kind)=>{
    kinds.push(kind);
    pages++;
    return cursor?{events:[{id:'start',at:1,kind:'tickets',recordId:'0',before:null,
      after:{status:'On Development',statusSince:'2027-01-01'}}]}:
      {cursor:'next',events:[{id:'end',at:2,kind:'tickets',recordId:'0',before:{status:'On Development',statusSince:'2027-01-01'},
        after:{no:'1',status:'Closed',statusSince:'2027-01-08',pic:'Rani'}}]};
  };
  login('reviewer','Reviewer');
  assert.ok(!el('sprintReport').hidden);
  assert.equal(pages,0);
  el('loadSprint').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pages,2);
  assert.match(el('sprintData').textContent,/4.0d/); // Jan 1, 4, 5 and 7
  assert.match(el('sprintData').textContent,/Rani/);
  assert.equal(el('sprintData').querySelector('a').textContent,'#1');
  el('trendMonth').click();
  assert.equal(w.document.querySelector('.trendRows span').textContent,'2027-01');
  range(from,'2027-01-07');
  assert.match(el('sprintData').textContent,/No recorded completions/);
  assert.equal(pages,2);
  assert.deepEqual(kinds,['tickets','tickets']);
  const readPage=db.activityPage;
  const bounds=[];
  db.activityPage=async(cursor,size,kind,since)=>{
    bounds.push(since);
    if(kind)throw Object.assign(new Error('index building'),{code:'failed-precondition'});
    return readPage(cursor,size,kind);
  };
  el('loadSprint').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(kinds.slice(2),[null,null]);
  assert.deepEqual(bounds,[2,2,2]);
  db.activityPage=async()=>{throw new Error('offline')};
  el('loadSprint').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el('loadSprint').textContent,'Retry');
  let finish;
  db.activityPage=()=>new Promise(resolve=>{finish=resolve});
  el('loadSprint').click();
  user=null;
  onAuth(null);
  finish({events:[]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(el('sprintReport').hidden);
  assert.equal(el('sprintData').textContent,'');
  // Exercise asynchronous changes, late snapshots and full-history exports.
  const queries=[];
  db.watchAccess=access;
  db.collection=(name,bounds)=>({onSnapshot(fn){
    const listener={name,bounds,send:rows=>fn({docs:rows.map(row=>({id:row.id,data:()=>row}))})};
    queries.push(listener);
    return ()=>{listener.stopped=true};
  }});
  const one={id:'1',date:from,by:'William',desc:'Current',minutes:30,type:'Other'};
  const two={...one,id:'2',date:'2026-01-01',desc:'Historic item'};
  db.exportLogs=async()=>[one,two];
  let cutoff;
  db.historyPage=async(_,before)=>{cutoff=before;return {rows:[two],cursor:null}};
  w.location.hash='unplanned';
  login('range','William','none');
  queries.at(-2).send([]);queries.at(-1).send([one]);
  range(from,to);
  const old=queries.at(-1);
  assert.deepEqual([...old.bounds],['2026-12-28',to]);
  assert.deepEqual([...queries.at(-2).bounds],[from,to]);
  assert.ok(el('exportLog').disabled);
  queries.at(-2).send([]);old.send([one]);
  assert.ok(!el('exportLog').disabled);
  el('moreHistory').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cutoff,'2026-12-28');
  typeDescription('Hist');
  assert.match(el('descOptions').textContent,/Historic item/);
  let exported;
  w.MarvelExporter.exportUnplannedExcel=opts=>{exported=opts;return {exported:true}};
  el('exportLog').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(exported.all.length,2);
  assert.equal(exported.filtered.length,1);
  preset('all');
  assert.ok(old.stopped);
  assert.equal(queries.at(-1).bounds,null);
  queries.at(-2).send([]);queries.at(-1).send([one,two]);
  old.send([]);
  assert.match(el('logList').textContent,/Historic item/);
  onAuth(null);
  assert.ok(queries.every(q=>q.stopped));
  console.log('PASS: range changes, stale callbacks, on-demand history and complete export');
  console.log('PASS: reviewer history pages, working days, filters, retries and sign-out');
  console.log('PASS: full and half days, overlapping ranges, holidays, weekends, Excel, zero capacity and read-only access');
  console.log('PASS: account defaults, overrides, edits, management summary and board permissions');
}
run().finally(()=>w.close());
