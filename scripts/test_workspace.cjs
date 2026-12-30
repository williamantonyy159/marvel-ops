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
let refreshBoard,user,signIn,boardReads=0,logReads=0,historyReads=0;
const auth={currentUser:()=>user,onAuthStateChanged:fn=>{signIn=fn}};
const db={
  async presence(){},
  watchAccess(account,fn){
    fn(account.reviewer?null:{email:account.email,status:'approved',permissions:account.permissions});
    return ()=>{};
  },
  watchQueue(fn){fn([]);return ()=>{}},
  watchMembers(fn){fn({version:0,entries:{}});return ()=>{}},
  watchTickets(stages,closed,limit,fn){if(!closed)refreshBoard=fn;fn(tickets.filter(t=>stages.includes(t.status)===closed));return ()=>{}},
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
const phone={matches:true,addEventListener(){}};
w.matchMedia=query=>query==='(max-width:700px)'?phone:{matches:false,addEventListener(){}};
async function run(){
  w.localStorage.setItem('mops.range',JSON.stringify({p:'custom',f:'2025-02-01',t:'2025-02-02'}));
  w.eval(read('workspace.js'));
  w.eval(require('node:fs').readFileSync(__dirname+'/../productivity.js','utf8'));
  require('./load-app.cjs')(w);
  await testDailyViews();
  await testApprovals();
  w.localStorage.setItem('mops.range',JSON.stringify({p:'custom',f:'2025-02-01',t:'2025-02-02'}));
  login('edit','view');
  el('insightsTab').click();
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
  assert.equal(el('ticketGrid').querySelectorAll('.card').length,2);
  assert.equal(boardReads+logReads,0);
  shortcut();
  await search('invoice');
  assert.equal(el('globalResults').children.length,6);
  el('searchPerson').value='Rani';
  el('searchStatus').value='UAT';
  await search('');
  assert.equal(el('globalResults').children.length,2);
  el('saveSearch').click();
  assert.match(el('searchHistory').textContent,/Saved/);
  el('searchPerson').value=el('searchStatus').value='';
  el('searchPerson').querySelector('option[value="Rani"]').remove();
  click('#searchHistory button');
  assert.equal(el('searchPerson').value,'Rani');
  assert.equal(el('searchStatus').value,'UAT');
  el('searchPerson').value=el('searchStatus').value='';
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
  db.activityPage=async()=>({events:[{id:'deleted',at:{toDate:()=>new Date()},email:'editor@example.test',
    kind:'tickets',recordId:'5',before:{no:'5',title:'<img src=x>',pic:'Rani'},after:null}],cursor:'older'});
  w.history.replaceState(null,'','/#activity');
  w.dispatchEvent(new w.Event('hashchange'));
  await wait();
  assert.match(el('activityCount').textContent,/loaded events only/);
  assert.match(one('.restorePreview').textContent,/Rani/);
  assert.ok(!one('.restorePreview img'));
  assert.ok(!one('.restorePreview').open);
  w.history.replaceState(null,'','/#board');
  w.dispatchEvent(new w.Event('hashchange'));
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
run().then(testProductivity).then(testPlanner).finally(()=>w.close());
async function testProductivity(){
  w.confirm=()=>true;
  w.CSS={escape:String};
  const writes=[];
  const type=(id,value)=>{
    el(id).value=value;
    el(id).dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  const route=v=>{w.location.hash=v;w.dispatchEvent(new w.Event('hashchange'))};
  let time=Date.parse('2027-01-11T12:00:00Z');
  w.Date.now=()=>time;
  db.doc=path=>({
    async set(data){writes.push({path,data})},
    async update(data,revision){
      writes.push({path,data,revision});
      if(path==='tickets/2')throw Object.assign(new Error('changed'),{code:'edit-conflict'});
      return {kind:'tickets',recordId:path.split('/')[1],uid:user.uid,expires:time+10000,undo:async()=>{}};
    }
  });
  route('unplanned');
  login('edit','edit');
  el('openLog').click();
  type('l_desc','Handle billing exception');
  el('l_by_Rani').click();
  el('l_type_0').click();
  el('l_urg').click();
  type('l_notes','<img src=x>');
  el('clockToggle').click();
  route('board');
  assert.ok(!el('timerDock').hidden);
  assert.equal(el('dockToggle').textContent,'Pause');
  time+=61000;
  login('view','view');
  assert.ok(el('bulkOpen').hidden&&el('workClock').hidden&&el('timerDock').hidden);
  route('unplanned');
  assert.ok(el('logDraft').hidden);
  login('edit','edit');
  assert.ok(!el('resumeLog').hidden);
  assert.equal(el('elapsed').textContent,'00:01:01');
  el('clockToggle').click();
  time+=60000;
  el('clockToggle').click();
  time+=59000;
  el('clockToggle').click();
  assert.equal(el('elapsed').textContent,'00:02:00');
  el('resumeLog').click();
  assert.equal(el('l_notes').value,'<img src=x>');
  assert.ok(el('l_by_Rani').checked&&el('l_type_0').checked&&el('l_urg').checked);
  assert.equal(el('l_desc').value,'Handle billing exception');
  el('clockUse').click();
  assert.equal(el('l_minc').value,'2');
  assert.equal(el('elapsed').textContent,'00:00:00');
  assert.equal(writes.length,0);
  el('logf').requestSubmit();
  await wait();
  assert.equal(writes[0].data.minutes,2);
  assert.equal(writes[0].data.by,'Rani');
  login('edit','edit');
  assert.ok(el('resumeLog').hidden);
  console.log('PASS: timed draft, recovery, pause, account switch, duration and confirmed save');

  route('board');
  el('compactBoard').click();
  assert.ok(el('ticketGrid').classList.contains('compact'));
  el('newT').click();
  type('t_no','888');
  type('t_title','Recovered ticket');
  el('t_pic_1').click();
  el('tCancel').click();
  login('view','view');
  assert.ok(!el('ticketGrid').classList.contains('compact'));
  assert.ok(el('resumeTicket').hidden);
  login('edit','edit');
  assert.ok(el('ticketGrid').classList.contains('compact'));
  el('resumeTicket').click();
  assert.equal(el('t_no').value,'888');
  assert.equal(el('t_title').value,'Recovered ticket');
  el('tSave').click();
  await wait();
  assert.equal(writes.at(-1).path,'tickets/888');
  assert.ok(el('resumeTicket').hidden);
  click('.card[data-id="1"]');
  type('t_update','Local note');
  el('tCancel').click();
  tickets[0].revision='latest';
  tickets[0].update='Newer server note';
  login('edit','edit');
  click('.card[data-id="1"]');
  click('#ticketDraft [data-recover]');
  assert.equal(el('t_update').value,'Newer server note');
  assert.match(one('#ticketDraft textarea').value,/Local note/);
  click('#ticketDraft [data-discard]');
  el('tCancel').click();
  console.log('PASS: density preference, new ticket recovery and revision-safe draft review');

  writes.length=0;
  el('bulkOpen').click();
  assert.equal(el('bulkList').children.length,3);
  el('bulkAll').click();
  type('bulkOwner','Pengky');
  type('bulkStage','Closed');
  type('bulkNote','Delivered');
  w.confirm=()=>false;
  el('bulkApply').click();
  assert.equal(writes.length,0);
  w.confirm=()=>true;
  el('bulkApply').click();
  await wait();
  assert.equal(writes.length,3);
  assert.equal(writes.find(x=>x.path==='tickets/1').revision,'latest');
  assert.equal(writes.find(x=>x.path==='tickets/1').data.update,'Newer server note\nDelivered');
  assert.ok(writes.every(x=>x.data.pic==='Pengky'&&x.data.memberId==='Pengky'&&x.data.closed&&x.data.statusSince==='2027-01-11'));
  assert.ok(!el('bulkDialog').open);
  assert.match(el('bulkReport').textContent,/Updated 2 of 3.*#2 changed/);
  assert.equal(el('undoTray').children.length,2);
  el('dismissBulk').click();
  el("mobilePerson").value="William";el("mobilePerson").dispatchEvent(new w.Event("change"));
  el('bulkOpen').click();
  assert.equal(el('bulkList').children.length,1);
  el('bulkAll').click();
  type('bulkOwner','Rani');
  el('bulkApply').click();
  await wait();
  assert.equal(writes.at(-1).data.updatedOn,undefined);
  assert.equal(writes.at(-1).data.status,undefined);
  click('.quickTicket');
  type('blockAction','clear');
  el('bulkApply').click();
  await wait();
  assert.equal(writes.at(-1).data.blocked,false);
  assert.equal(writes.at(-1).data.kendala,'');
  assert.equal(writes.at(-1).data.updatedOn,'2027-01-11');
  assert.ok(!el('bulkDialog').open);
  login('view','view');
  el('bulkOpen').click();
  assert.ok(!el('bulkDialog').open);
  route('unplanned');
  login('edit','edit');
  el('openLog').click();
  type('l_desc','Expiring draft');
  el('clockToggle').click();
  time+=1000;
  el('clockToggle').click();
  assert.equal(el('clockUse').textContent,'Use 1 min');
  el('clockReset').click();
  time+=24*60*60*1000;
  login('edit','edit');
  assert.ok(el('resumeLog').hidden);
  assert.equal(el('elapsed').textContent,'00:00:00');
  assert.ok(!Object.values(w.localStorage).some(v=>v.includes('Expiring draft')));
  console.log('PASS: draft expiration and partial minute rounding');
  el('openLog').click();
  type('l_desc','Submitted version');
  el('l_by_Rani').click();
  el('l_type_0').click();
  el('l_min_30').click();
  const original=db.doc;
  let complete;
  db.doc=()=>({set:()=>new Promise(resolve=>{complete=resolve})});
  el('logf').requestSubmit();
  type('l_desc','Edited during save');
  complete();
  await wait();
  assert.equal(el('l_desc').value,'Edited during save');
  assert.match(el('logDraft').textContent,/Newer edits/);
  login('edit','edit');
  el('resumeLog').click();
  assert.equal(el('l_desc').value,'Edited during save');
  db.doc=original;
  click('#logDraft [data-discard]');
  console.log('PASS: a completed write preserves newer edits and their recovery data');
  console.log('PASS: visible selection, cancellation, revision errors, partial success, undo and permissions');
}

async function testPlanner(){
  let plan,items,reads=0;
  const fill=(node,value)=>{
    node.value=value;
    node.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  db.listSprints=async()=>plan?[plan]:[];
  db.readSprint=async()=>items;
  db.saveSprint=async(draft,rows)=>{
    plan={...draft,id:'test',version:draft.version+1};
    items=rows;
    return plan;
  };
  db.planningInputs=async()=>{
    reads++;
    return {logs:[{minutes:240}],leave:[{person:'Rani',date:'2027-01-12',minutes:240}]};
  };
  const expand=async()=>{
    el('planner').open=true;
    el('planner').dispatchEvent(new w.Event('toggle'));
    await wait();
  };
  w.location.hash='board';
  login('edit','view');
  await expand();
  fill(el('planName'),'Release');
  el('planTab').click();
  fill(el('planGoal'),'Ship billing');
  click('[data-mode=board]');
  assert.ok(el('planPane').hidden);
  el('planTab').click();
  assert.equal(el('planGoal').value,'Ship billing');
  fill(el('planStart'),'2027-01-11');
  fill(el('planEnd'),'2027-01-15');
  el('planPick').value='1';
  el('planAdd').click();
  fill(one('[data-hours=estimate]'),'8.5');
  fill(one('[data-hours=actual]'),'9');
  assert.match(el('planProgress').textContent,/William/);
  assert.equal(one('.planOwner progress').value,510);
  assert.equal(one('[data-variance]').textContent,'+0.5h');
  assert.ok(one('#planChart svg'));
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.match(el('planCapacity').textContent,/116h/);
  fill(el('planReserve'),'16');
  assert.match(el('planCapacity').textContent,/91.5h/);
  el('planSave').click();
  await wait();
  assert.equal(plan.version,1);
  assert.equal(items[0].estimate,510);
  assert.equal(items[0].actual,540);
  assert.equal(el('planSelect').value,'test');
  items=[{...items[0],estimate:600}];
  el('planReload').click();
  await wait();
  assert.equal(one('[data-hours=estimate]').value,'10','refresh replaces the previous input');
  assert.equal(one('[data-variance]').textContent,'-1h');
  db.saveSprint=async()=>{throw {code:'edit-conflict'}};
  fill(el('planName'),'Unsaved');
  el('planSave').click();
  await wait();
  assert.match(el('planStatus').textContent,/Another editor/);
  assert.equal(el('planName').value,'Unsaved');
  items=[{ticket:'4',estimate:240,actual:null}];
  const before=reads;
  login('view','none');
  await expand();
  assert.ok(el('planFields').disabled);
  assert.ok(el('planSave').hidden&&el('planForecast').hidden);
  assert.match(el('planRows').textContent,/Archive invoice/);
  assert.match(el('planChart').textContent,/0h remaining/);
  assert.equal(reads,before);
  login('none','edit');
  assert.ok(el('planner').hidden);
  assert.equal(el('planRows').children.length,0);
  console.log('PASS: sprint creation, leave forecast, saved hours, concurrent edits, archived commitments and permissions');
}
async function testDailyViews(){
  const grid=el('ticketGrid'),finder=el('findTicket');
  const route=hash=>{w.history.replaceState(null,'','/'+hash);w.dispatchEvent(new w.Event('hashchange'))};
  const change=(id,value)=>{
    el(id).value=value;
    el(id).dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  const cards=()=>[...grid.querySelectorAll('.card')];
  route('#board');
  login('edit','edit');
  assert.equal(el('board'),null,'route must not scroll past the toolbar');
  assert.ok(grid.classList.contains('priority'));
  assert.equal(cards()[0].dataset.health,'blocked');
  assert.equal(cards()[0].textContent.match(/Blocked/g).length,1);
  assert.ok(!cards()[0].draggable);
  click('.quickTicket');
  assert.ok(el('bulkDialog').open&&!el('quickBlock').hidden);
  change('blockAction','clear');
  assert.ok(!el('bulkApply').disabled);
  el('bulkClose').click();
  click('.moveTicket');
  assert.equal(w.document.activeElement,el('t_status'));
  assert.equal(el('tdlg').getAttribute('aria-labelledby'),'tHead');
  el('closeTicketPanel').click();
  assert.ok(!el('tdlg').open);
  el('myTickets').click();
  assert.equal(cards().length,1);
  el('blockedOnly').click();
  change('stageFilter','UAT');
  assert.match(el('boardMessage').textContent,/No tickets match/);
  assert.doesNotMatch(grid.textContent,/Drop/);
  finder.value='invoice';
  finder.dispatchEvent(new w.Event('input'));
  assert.match(el('matchCount').textContent,/filters/);
  el('searchOutside').click();
  assert.equal(el('globalQuery').value,'invoice');
  el('globalClose').click();
  el('clearBoard').click();
  assert.equal(cards().length,3);
  el('layoutSwitch').click();
  assert.ok(cards()[0].draggable);
  const writes=[];
  db.doc=path=>({update:async(data,revision)=>{writes.push({path,data,revision})}});
  const drag=()=>{
    const event=new w.Event('dragstart',{bubbles:true});
    event.dataTransfer={setData(){}};
    one('.card[data-id="1"]').dispatchEvent(event);
  };
  const drop=()=>one('.col[data-s="UAT"]').dispatchEvent(new w.Event('drop',{bubbles:true,cancelable:true}));
  drag();
  refreshBoard(tickets.slice(0,3).map(t=>({...t,revision:'new'})));
  drop();
  assert.equal(writes.length,0,'a changed revision invalidates a drag');
  drag();
  drop();
  await wait();
  assert.deepEqual(writes.map(w=>[w.path,w.data.status,w.revision]),[['tickets/1','UAT','new']]);
  delete db.doc;
  refreshBoard(tickets.slice(0,3));
  click('.card[data-id="1"]');
  el('tDel').click();
  assert.equal(el('tDel').dataset.armed,'1');
  el('tCancel').click();
  click('.card[data-id="2"]');
  assert.notEqual(el('tDel').dataset.armed,'1','delete confirmation belongs to one ticket');
  el('tCancel').click();
  el('nextMatch').click();
  const match=one('.found').dataset.id;
  grid.scrollLeft=343;
  finder.focus();
  finder.setSelectionRange(1,4);
  refreshBoard(tickets.slice(0,3).map(t=>({...t,title:t.title+' changed'})));
  assert.equal(one('.found').dataset.id,match);
  assert.equal(grid.scrollLeft,343);
  assert.equal(w.document.activeElement,finder);
  assert.equal(finder.selectionStart,1);
  assert.equal(finder.selectionEnd,4);
  cards()[0].focus();
  refreshBoard(tickets.slice(0,3).map(t=>t.id==='1'?{...t,status:'Deploy Approval'}:t));
  assert.equal(w.document.activeElement.dataset.id,'1');
  assert.match(el('boardMessage').textContent,/moved to Deploy Approval/);
  el('todayTab').click();
  assert.match(el('insightBody').textContent,/Needs attention/);
  assert.ok(el('insightMenu').hidden);
  el('insightsTab').click();
  assert.ok(el('boardPane').hidden&&!el('reportsPane').hidden);
  click('[data-mode=board]');
  assert.equal(grid.scrollLeft,343);
  route('#unplanned');
  assert.equal(el('l_minc').labels[0].textContent,'Custom minutes');
  change('quickPeriod','week');
  assert.equal(one('[data-preset=week]').getAttribute('aria-pressed'),'true');
  route('');
  assert.ok(!el('v-unplanned').hidden);
  route('#board');
  route('');
  assert.ok(!el('v-board').hidden);
  login('view','none');
  assert.equal(one('.moveTicket'),null);
  assert.equal(one('.quickTicket'),null);
  assert.ok(el('newT').hidden&&!cards()[0].draggable);
  cards()[0].click();
  assert.ok(el('t_status').disabled&&el('tSave').hidden);
  assert.ok(el('ticketFields').hidden&&!el('ticketRead').hidden);
  assert.match(el('ticketRead').textContent,/<b>blocked<\/b>/);
  assert.ok(!el('ticketRead').querySelector('b'));
  el('tCancel').click();
  refreshBoard([]);
  assert.match(el('boardMessage').textContent,/No active tickets/);
  route('#board');
  login('none','edit');
  assert.ok(el('v-board').hidden&&!el('v-unplanned').hidden);
  phone.matches=false;
  console.log('PASS: daily views, priority order, filters, scoped search, live focus, saved routes and reader controls');
}
async function testApprovals(){
  const watch=db.watchQueue;
  let refreshQueue;
  db.watchQueue=fn=>{
    refreshQueue=()=>fn([{uid:'demo',email:'demo@example.test',status:'pending',
      updatedAt:{isEqual:other=>other?.version===1,version:1}}]);
    refreshQueue();
    return ()=>{};
  };
  const calls=[];
  db.reviewAccess=async(...args)=>calls.push(args);
  w.history.replaceState(null,'','/#access');
  login('edit','edit',true);
  const approve=one('[data-action=approve]');
  assert.match(one('.accessGroup').textContent,/Awaiting review/);
  const board=one('.access-row [name=board]');
  board.value='edit';
  refreshQueue();
  assert.equal(one('.access-row [name=board]').value,'edit');
  board.value='view';
  let prompt;
  w.confirm=text=>{prompt=text;return false};
  approve.click();
  await wait();
  assert.equal(calls.length,0);
  assert.match(prompt,/demo@example.test/);
  assert.match(prompt,/Board view/);
  w.confirm=()=>true;
  approve.click();
  await wait();
  assert.equal(calls.length,1);
  assert.equal(calls[0][1].board,'view');
  db.watchQueue=watch;
  w.history.replaceState(null,'','/#board');
}
