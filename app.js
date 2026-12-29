import { workTypes as TYPES } from './src/shared/workTypes.mts'
import { createComposer } from './src/features/work-log/composer'
import { renderEntries } from './src/features/work-log/EntryList'
import { createLogList } from './src/features/work-log/controller'
import { createDrafts } from './src/shared/drafts'
import { createTimer } from './src/features/work-log/stopwatch'
import { renderTimer } from './src/features/work-log/Timer.tsx'
import { stages as STAGES, archive as ARCH, ticketHealth } from './src/features/sprint-board/board'

import { accessFor, presets } from './src/shared/domain.mts'
import { isPermissionDenied } from './src/infrastructure/firebase/firebaseAuth.mts'
import { initializeFirebase } from './src/infrastructure/firebase/initialize.mts'
import { createSession } from './src/features/auth/session.mts'

import { mountPlanner } from './src/features/sprint-board/planner'
import { createBoardSession } from './src/features/sprint-board/boardSession.mts'
import { createBoard } from './src/features/sprint-board/controller'
import { createEditor } from './src/features/sprint-board/editor'
export function startApp(renderGrid,renderAuth,renderRows,editorRef) {
const CFG=window.MARVEL_OPS_CONFIG||{};
const MODE=CFG.mode||'auto';
const SEEDS=[{n:'Pengky',team:'Internal',c:'#2f5bd3'},{n:'William',team:'Internal',c:'#6a4bd8'},{n:'Rani',team:'Internal',c:'#d6127e'},{n:'Slamet Yulianto',team:'Outsource',c:'#0b8a8a'},{n:'Zulkifli Machmur',team:'Outsource',c:'#a8680a',s:'Zulkifli'}];
let PEOPLE=roster({entries:{}});
let INTERNAL=PEOPLE.filter(p=>p.team==='Internal').map(p=>p.n);
const SK=STAGES.map(s=>s.k);
const LEGACY={'IT - Dev. Queue':'Dev Queue','IT - Grooming':'Dev Queue','Grooming':'Dev Queue','IT - On Development':'On Development','IT - SIT':'SIT','IT - UAT/Data Check Queue':'UAT Queue','IT - UAT/Data Check':'UAT','IT - Sign Off':'Sign Off','IT - Deploy Request':'Deploy Request','IT - Deployment':'Deploy Request','IT - Deploy Approval':'Deploy Approval','IT - Review':'Review','IT - Complete':'Complete'};
const norm=s=>LEGACY[s]||s;
const archiveStages=[...ARCH,...Object.keys(LEGACY).filter(k=>ARCH.includes(norm(k)))];
const ticketRow=t=>resolveWork({...t,status:norm(t.status)},'pic');
const stage=k=>STAGES.find(s=>s.k===k);
const slabel=k=>stage(k)?.l||k;

const tc=n=>`var(${(TYPES.find(t=>t.n===n)||TYPES[3]).v})`;
const HEALTH={fresh:{l:'Fresh',c:'var(--good)',ink:'#fff'},due:{l:'Check-in due',c:'var(--warn)',ink:'#111'},wait:{l:'Waiting on others',c:'var(--wait)',ink:'#fff'},blocked:{l:'Blocked',c:'var(--bad)',ink:'#fff'},done:{l:'Archived',c:'transparent',ink:'var(--ink)'}};


const RM='https://simashelpdesk.simasjiwa.co.id/issues/';
const DAY=8*60;
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>ymd(new Date());
const pd=s=>{const[y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
const since=s=>s?Math.round((pd(today())-pd(s))/864e5):null;
const wdays=s=>s?workdaysFrom(shift(s,1),today()):null; // working days since a date, without public holidays
const ago=s=>{const n=since(s);return n===null?'never':n===0?'today':n===1?'yesterday':n+'d ago'};
const fd=s=>pd(s).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
const H=m=>Math.round(m/60*100)/100+'h';
const person=n=>PEOPLE.find(p=>p.n===n)||{n:n||'?',c:'#868e96'};
const pname=n=>person(n).s||n;
const av=n=>{const p=person(n);return `<span class="av" style="background:${p.c}" title="${esc(p.n)}">${esc((p.n||'?')[0])}</span>`};
const isClosed=t=>ARCH.includes(t.status);
const digits=s=>String(s||'').replace(/\D/g,'');
const sum=a=>a.reduce((x,l)=>x+(+l.minutes||0),0);
function health(t){return ticketHealth(t,wdays)}
function hText(t,h){if(h==='fresh')return `Fresh · ${ago(t.updatedOn)}`;if(h==='due')return t.updatedOn?`Due · last ${ago(t.updatedOn)}`:'Due · no check-in';if(h==='wait'){const d=since(t.statusSince||t.updatedOn);return d===null?'':`in ${slabel(t.status)} ${d}d`}if(h==='blocked')return 'Blocked';return 'Nothing left for dev'}
let db=null,auth=null,tickets=[],logs=[],canBoard=null,canLog=null,boardReady=false,logReady=false;
let authState='loading',authEmail='',unsubs=[];
let accessStatus='',reviewQueue=null;
let grants=null;
const canEditBoard=()=>canBoard===true&&grants?.board==='edit';
const canEditLog=()=>canLog===true&&grants?.unplanned==='edit';
let drill=null,DR=[],warnOpen=false;
let view='board',pic='',editLog=null,editT=null,devOnly=false;
let rPreset='week',rFrom='',rTo='';
let delayed=null;
let dateSession=null,firstLog='';
const LS={get(k,d){try{return JSON.parse(localStorage.getItem('mops.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('mops.'+k,JSON.stringify(v))}catch{}}};

const undoTray=$('undoTray'),pendingUndo=new Map();
function clearUndo(){
  for(const item of pendingUndo.values())item.remove();
}
function offerUndo(change,message,leaveNotice=null){
  if(!change?.undo){toast(esc(message));return}
  if(change.uid!==auth?.currentUser()?.uid)return;
  const id=change.kind==='leave'?leaveNotice:change.kind+'/'+change.recordId;
  pendingUndo.get(id)?.remove();
  const row=document.createElement('div'),label=document.createElement('span');
  const previous=$('toast');
  if(previous.textContent==='Change undone')previous.classList.remove('on');
  const button=document.createElement('button'),timer=document.createElement('i');
  row.className='undoRow';
  label.textContent=message;
  button.type='button';button.textContent='Undo';
  button.setAttribute('aria-label','Undo: '+message);
  timer.setAttribute('aria-hidden','true');
  row.append(label,button,timer);
  const left=Math.max(0,change.expires-Date.now());
  timer.style.animationDuration=left+'ms';
  const timeout=setTimeout(remove,left);
  function remove(){
    clearTimeout(timeout);
    row.remove();
    if(pendingUndo.get(id)===item)pendingUndo.delete(id);
  }
  const item={remove};
  pendingUndo.set(id,item);
  undoTray.prepend(row);
  undoTray.scrollTop=0;
  button.onclick=async()=>{
    if(button.disabled)return;
    if(Date.now()>=change.expires){remove();return}
    clearTimeout(timeout);
    button.disabled=true;button.textContent='Undoing…';timer.remove();
    try{
      await change.undo();
      if(!row.isConnected)return;
      if(leaveNotice&&leaveResult===leaveNotice)leaveMessage('Previous leave restored.');
      if(change.kind==='tickets'&&sprint){sprint={checkpoint:sprint.checkpoint};if(view==='pulse')render()}
      if(view==='activity'&&reviewQueue)loadActivity();
      toast('Change undone');
    }catch(err){
      if(!row.isConnected)return;
      const conflict=err.code==='undo-conflict'||isPermissionDenied(err);
      toast(conflict?'Cannot undo. The record, time window or access changed.':'Undo failed. Check your connection.');
    }finally{remove()}
  };
}
function toast(h){const t=$('toast');t.innerHTML=h;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),2600)}

/* tooltip */
const tip=$('tip');
document.addEventListener('pointermove',e=>{const el=e.target.closest?.('[data-tip]');if(!el){tip.hidden=true;return}tip.textContent=el.dataset.tip;tip.hidden=false;const w=tip.offsetWidth,h=tip.offsetHeight;let x=e.clientX+14,y=e.clientY+14;if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;tip.style.left=x+'px';tip.style.top=y+'px'});
document.addEventListener('pointerleave',()=>tip.hidden=true);
addEventListener('scroll',()=>tip.hidden=true,true);
document.addEventListener('focusin',e=>{const el=e.target.closest?.('[data-tip]');if(!el||!el.matches(':focus-visible')){tip.hidden=true;return}tip.textContent=el.dataset.tip;tip.hidden=false;const r=el.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(r.left,innerWidth-tip.offsetWidth-8))+'px';tip.style.top=Math.max(8,r.top-tip.offsetHeight-8)+'px'});

/* static controls */
// Original names are permanent keys for existing work and leave. Never infer
// identity from account names or use this directory to authorize a request.
let directory={version:0,entries:{}},teamState='ready',memberEdit=null,linkedMember=null;
const byId=id=>PEOPLE.find(p=>p.id===id);
const effective=(p,date)=>p.periods.findLast(x=>x.since<=date);
function reportLabel(name){
  const p=person(name);
  return p.periods?effective(p,rTo)?.name||name:name;
}
function roster(data){
  const ids=new Set([...SEEDS.map(p=>p.n),...Object.keys(data.entries)]);
  return [...ids].map(id=>{
    const seed=SEEDS.find(p=>p.n===id);
    const periods=seed?[{name:id,since:'0001-01-01',team:seed.team,active:true,minutes:480}]:[];
    periods.push(...(data.entries[id]||[]));
    const latest=periods.at(-1);
    return {id,periods,...latest,n:latest.name,c:seed?.c||'#466ca8',s:latest.name===id?seed?.s:null};
  });
}
function resolveWork(row,field){
  const id=row.memberId||row[field],p=byId(id);
  return {...row,originalLabel:row.originalLabel??row[field],memberId:id,[field]:p?.n||row[field]};
}
function handlerChoices(entry){
  const names=[...new Set([...INTERNAL,...(entry?[entry.by]:[])])];
  $('byChips').innerHTML=names.map(n=>{
    const id='l_by_'+esc(person(n).id||n);
    return `<input type="radio" name="l_by" id="${id}" value="${esc(n)}"><label class="chip" for="${id}">${av(n)}${esc(n)}</label>`;
  }).join('');
}
function ticketChoices(t){
  $('tPic').innerHTML=PEOPLE.map((p,i)=>!p.active&&p.n!==t?.pic?'':`<input type="radio" name="t_pic" id="t_pic_${i}" value="${esc(p.n)}"><label class="chip" for="t_pic_${i}">${av(p.n)}${esc(p.s||p.n)}</label>`).join('');
}
function applyRoster(data){
  const current=name=>person(document.querySelector('input[name='+name+']:checked')?.value).id;
  const handler=current('l_by'),owner=current('t_pic'),filter=person($('l_fby').value).id;
  const selected=$('leavePerson').value,boardFilter=person(pic).id;
  directory=data;
  PEOPLE=roster(data);
  INTERNAL=PEOPLE.filter(p=>p.active&&p.team==='Internal').map(p=>p.n);
  tickets=tickets.map(t=>resolveWork(t,'pic'));
  logs=logs.map(l=>resolveWork(l,'by'));
  if(dateSession)for(const [id,row] of dateSession.older)dateSession.older.set(id,resolveWork(row,'by'));
  if(editLog)editLog=resolveWork(editLog,'by');
  if(editT)editT=resolveWork(editT,'pic');
  pic=byId(boardFilter)?.n||'';
  handlerChoices(editLog);
  const id=teamState==='loading'?person(logDefault(auth?.currentUser())).id:handler;
  if(id&&$('l_by_'+id))$('l_by_'+id).checked=true;
  ticketChoices(editT);
  const radio=$('t_pic_'+PEOPLE.findIndex(p=>p.id===owner));
  if(radio)radio.checked=true;
  $('leavePerson').innerHTML=INTERNAL.map(n=>`<option value="${esc(person(n).id)}">${esc(n)}</option>`).join('');
  if(INTERNAL.includes(byId(selected)?.n))$('leavePerson').value=selected;
  $('l_fby').innerHTML='<option value="">Everyone</option>'+PEOPLE.filter(p=>p.periods.some(x=>x.team==='Internal')).map(p=>`<option>${esc(p.n)}</option>`).join('');
  $('l_fby').value=byId(filter)?.n||'';
  reminderNames=PEOPLE.filter(p=>p.active).map(p=>p.n);
  $('remindFor').innerHTML='<option value="">Choose a person</option>'+reminderNames.map(n=>`<option>${esc(n)}</option>`).join('')+'<option value="off">Off</option>';
  clearReminders();
}
function memberPanel(){
  if(teamState!=='ready')return `<p role="status">Team directory ${teamState}</p>`;
  const active=PEOPLE.filter(p=>p.active);
  const row=p=>`<div class="memberRow">${av(p.n)}<strong>${esc(p.n)}</strong><span>${p.team}</span><span>${p.active?H(p.minutes)+'/day':'Inactive'}</span><button class="btn" data-member="${esc(p.id)}" aria-label="Edit ${esc(p.n)}">Edit</button></div>`;
  const inactive=PEOPLE.filter(p=>!p.active);
  return `<section class="teamPanel"><div class="bhead"><b>Team members</b><span>${active.length} active</span><button class="btn pri" data-member="">Add member</button></div>
    ${active.map(row).join('')}${inactive.length?`<details><summary>Inactive (${inactive.length})</summary>${inactive.map(row).join('')}</details>`:''}</section>`;
}
$('band').addEventListener('click',e=>{
  const btn=e.target.closest('[data-member]');
  if(!btn||!reviewQueue||teamState!=='ready')return;
  const p=byId(btn.dataset.member);
  memberEdit={id:p?.id,version:directory.version};
  $('memberHeading').textContent=p?'Edit member':'Add member';
  $('memberName').value=p?.n||'';
  $('memberTeam').value=p?.team||'Internal';
  $('memberHours').value=(p?.minutes??480)/60;
  $('memberActive').checked=p?.active??true;
  $('memberStart').value=$('memberStart').max=today();
  $('memberStart').readOnly=!!p;
  $('memberError').textContent='';
  $('memberSave').disabled=false;
  $('memberHistory').textContent=p?.periods.filter(x=>x.since!=='0001-01-01').slice().reverse().map(x=>x.since+' · '+x.name+' · '+x.team+' · '+(x.active?H(x.minutes)+'/day':'Inactive')).join('\n')||'';
  $('memberHistory').parentElement.hidden=!$('memberHistory').textContent;
  $('memberDialog').showModal();
});
$('memberCancel').onclick=()=>$('memberDialog').close();
$('memberForm').onsubmit=async e=>{
  e.preventDefault();
  if(!reviewQueue||teamState!=='ready')return;
  const edit=memberEdit,error=$('memberError');
  const name=$('memberName').value.trim().replace(/\s+/g,' ');
  const key=s=>s.normalize('NFKC').toLowerCase();
  if(!name||key(name)==='off'||Object.hasOwn(Object.prototype,name)||/^m[a-z0-9]{20}$/i.test(name)){
    error.textContent='Choose a different display name.';return;
  }
  if(PEOPLE.some(p=>p.id!==edit.id&&p.periods.some(x=>key(x.name)===key(name)))){
    error.textContent='Another member uses or previously used this name.';return;
  }
  const period={name,team:$('memberTeam').value,minutes:Number($('memberHours').value)*60,
    active:$('memberActive').checked,since:edit.id?today():$('memberStart').value};
  $('memberSave').disabled=true;
  try{
    await db.saveMember(edit.id,period,edit.version);
    if(memberEdit===edit){$('memberDialog').close();toast('Team updated')}
  }catch(err){
    if(memberEdit===edit)error.textContent=err.code==='edit-conflict'?'Team changed. Reopen the member and try again.':'Could not save. Check your connection and access.';
  }finally{if(memberEdit===edit)$('memberSave').disabled=false}
};
function logDefault(user){
  if(!user?.uid||!user.emailVerified)return '';
  const saved=byId(LS.get('by.'+user.uid,''))?.n;
  if(INTERNAL.includes(saved))return saved;
  if(linkedMember)return INTERNAL.includes(byId(linkedMember)?.n)?byId(linkedMember).n:'';
  // A name is a suggestion only. Never use it to grant access or identify the audit actor.
  return rosterMatch(user,INTERNAL);
}
function rosterMatch(user,roster){
  const first=value=>String(value||'').trim().toLowerCase().split(/[\s._+@-]/)[0];
  const names=[first(user.displayName),first(user.email)];
  const matches=roster.filter(n=>names.includes(first(n)));
  return matches.length===1?matches[0]:'';
}
async function showConflict(ticket){
  const current=ticket?editT:editLog;
  if(!current)return;
  let latest;
  try{latest=ticket?await db.ticketById(current.id):logs.find(x=>x.id===current.id)}
  catch{if(ticket&&editT===current)$('tMeta').textContent='Could not fetch the current ticket. Try again.';return}
  if(ticket&&(editT!==current||!$('tdlg').open||!canBoard))return;
  const notice=$(ticket?'ticketConflict':'logConflict');
  const button=notice.querySelector('button');
  notice.querySelector('span').textContent=latest?'Someone updated this record. Your changes are still here.':'This record was deleted. You can still copy your changes.';
  button.hidden=!latest;
  notice.hidden=false;
  notice.scrollIntoView({block:'nearest'});
}
async function reloadConflict(ticket){
  const current=ticket?editT:editLog;
  if(!current)return;
  let latest;
  try{latest=ticket?await db.ticketById(current.id):logs.find(x=>x.id===current.id)}
  catch{if(ticket&&editT===current)$('tMeta').textContent='Could not fetch the current ticket. Try again.';return}
  if(ticket&&(current!==editT||!$('tdlg').open||!canBoard))return;
  if(!latest){showConflict(ticket);return}
  if(!confirm('Discard your changes and load the latest version?'))return;
  toolsUI?.clear(ticket?'ticket':'log');
  if(ticket){$('tdlg').close();openT(current.id,ticketRow(latest))}
  else{resetComposer();editEntry(latest)}
}
$('logConflict').querySelector('button').onclick=()=>reloadConflict(false);
$('ticketConflict').querySelector('button').onclick=()=>reloadConflict(true);
function retainOffline(kind){
  if(navigator.onLine!==false)return false;
  const stored=toolsUI?.save(kind);
  const message=stored?'Offline. Draft kept on this device. Save again when connected.':
    'Offline. Keep this form open and save again when connected.';
  if(kind==='ticket')$('tMeta').textContent=message;
  else toast(message);
  return true;
}
function saveError(err,context){
  window.MarvelDiagnostics?.record('save');
  if(err?.code==='edit-conflict' && context)return showConflict(context==='ticket');
  if($('tdlg').open){$('tMeta').textContent='Could not save. Check your input, connection and edit access.';return}
  toast(err?.code==='edit-conflict'?'This record changed. Reopen it and review the latest values.':'Could not save. Check your connection and edit access.');
}

/* routing */
function allowedViews(){
  const ok=[];
  if(canLog===true){
    ok.push('unplanned');
    if(grants?.pulse)ok.push('pulse');
  }
  if(canBoard===true)ok.push('board');
  if(reviewQueue)ok.push('access','activity');
  return ok;
}
function route(){
  const h=location.hash.slice(1),ok=allowedViews();
  const uid=auth?.currentUser()?.uid;
  const key='lastView.'+uid;
  const preferred=h||LS.get(key,'');
  if(ok.length){
    view=ok.includes(preferred)?preferred:ok[0];
    // An early snapshot may only contain a subset of the permitted views.
    if(uid&&ok.includes(h))LS.set(key,h);
  }
  render();
}
addEventListener('hashchange',()=>{
  route();
  document.documentElement.scrollTop=0;
  if(view==='pulse'&&pulseOrigin){
    const {index,label,top,from,to}=pulseOrigin;
    pulseOrigin=null;drill=null;
    if(from===rFrom&&to===rTo){
      const match=DR[index]?.label===label?index:DR.findIndex(d=>d.label===label);
      document.querySelector('[data-dr="'+match+'"]')?.focus({preventScroll:true});
      document.documentElement.scrollTop=top;
    }
  }
});
function syncNotice(){
  const offline=navigator.onLine===false, failed=accessStatus==='error';
  const checking=authState==='signed_in'&&location.hash==='#board'&&!boardReady&&grants?.board&&grants.board!=='none';
  const box=$('syncNotice');
  box.hidden=!(offline||failed||checking);
  box.firstElementChild.textContent=offline?'Offline · displayed information may be out of date.':
    failed?'Some workspace data could not load.':checking?'Loading tickets…':'';
  $('retrySync').hidden=!failed||offline;
}
$('retrySync').onclick=()=>{if(auth?.currentUser())session.retry()};
addEventListener('online',syncNotice);
addEventListener('offline',syncNotice);
function updateConn(){
  if(authState==='adapter_error'){$('conn').textContent='Connection failed';return}
  if(authState==='unconfigured'){$('conn').textContent='Setup required';return}
  if(authState==='loading'){$('conn').textContent='Connecting…';return}
  if(authState==='signed_out'){$('conn').textContent='Signed out';return}
  if(reviewQueue&&view==='activity'){$('conn').textContent='Reviewer only';return}
  if(reviewQueue&&view==='access'){$('conn').textContent='Access review';return}
  if(accessStatus==='verify'){$('conn').textContent='Verify email';return}
  if(accessStatus==='pending'){$('conn').textContent='Awaiting approval';return}
  if(view==='board'&&canBoard===true){$('conn').textContent=`${tickets.length} active tickets · live${!canEditBoard()?' · View only':''}`;return}
  if(view==='pulse'&&canLog&&(!logReady||leaveState==='loading')){$('conn').textContent='Updating Pulse…';return}
  if((view==='unplanned'||view==='pulse')&&canLog===true){$('conn').textContent=logReady?`${inRange(rFrom,rTo).length} entries · live${!canEditLog()?" · View only":""}`:'Loading entries…';return}
  if((MODE==='board'&&boardReady)||(MODE==='internal'&&logReady)||(MODE==='auto'&&boardReady&&logReady)){$('conn').textContent='No access';return}
  $('conn').textContent='Checking access…';
}
const navLine=document.createElement('span');
navLine.className='navLine';
navLine.setAttribute('aria-hidden','true');
let navMotion=null;
function syncNav(){
  const active=document.querySelector('nav a[data-v="'+view+'"]');
  if(!active||active===navLine.parentNode)return;
  const start=navLine.getBoundingClientRect();
  navMotion?.cancel();
  navLine.parentNode?.removeAttribute('aria-current');
  active.setAttribute('aria-current','page');
  active.append(navLine);
  navMotion=start.width?slideIndicator(navLine,start):null;
}
function render(){
  const start=performance.now();
  try{return renderView()}
  finally{
    const elapsed=performance.now()-start;
    if(elapsed>=100)window.MarvelDiagnostics?.record('render',elapsed);
  }
}
// Keep only the rendered report during a range switch. The new query still
// starts from empty arrays, so calculations cannot combine two date windows.
let displayedPulse=null;
function holdPulse(){
  if(view!=='pulse'||authState!=='signed_in'||!canLog||!grants?.pulse||
     displayedPulse?.session!==dateSession||displayedPulse?.board!==canBoard)displayedPulse=null;
  const holding=!!displayedPulse&&(!logReady||leaveState==='loading');
  const status=$('pulseRefresh');
  const wasHolding=!status.hidden;
  if(holding!==wasHolding){
    status.hidden=!holding;
    status.textContent=holding?'Updating · Showing '+displayedPulse.label:'';
    for(const id of ['band','capacityPlan','v-pulse']){
      const region=$(id);
      region.toggleAttribute('inert',holding);
      if(holding)region.setAttribute('aria-busy','true');
      else region.removeAttribute('aria-busy');
    }
  }
  return holding;
}
function renderView(){
  ops?.sync();
  syncNotice();
  toolsUI?.sync();
  plannerUI?.sync();
  if(view!=='board'||!canBoard)stopArchive();
  if(sprint&&!canReport())resetSprint();
  if(view!=='pulse'||!canBoard||!canLog||!logReady)stopDelayed();
  applyPreset();syncDates();syncRange();DR=[];
  workspace?.sync();
  const holding=holdPulse();
  if(!holding)$('capacityPlan').hidden=true;
  if(authState!=='signed_in'||!canLog){$('rangeBar').hidden=true;closeEditor()}
  $('tabActivity').hidden=$('tabAccess').hidden=!reviewQueue;
  $('v-activity').hidden=!reviewQueue||view!=='activity';
  if($('v-activity').hidden&&activity){activity=null;$('activityRows').replaceChildren()}
  $('shortcutButton').hidden=$('signOutBtn').hidden=authState!=='signed_in';
  if(authState!=='signed_in'||!allowedViews().length)delete document.body.dataset.view;
  if(authState!=='signed_in'){
    $('tabBoard').hidden=$('tabUnpl').hidden=$('tabPulse').hidden=$('boardLink').hidden=true;
    for(const v of['board','unplanned','pulse'])$('v-'+v).hidden=true;
    updateConn();band();return;
  }
  const ok=allowedViews();
  if(!canEditBoard()&&reminders)clearReminders();
  $('tabBoard').hidden=!ok.includes('board');
  $('tabUnpl').hidden=!ok.includes('unplanned');
  $('tabPulse').hidden=!ok.includes('pulse');
  if(MODE==='internal'&&CFG.boardUrl){$('boardLink').href=CFG.boardUrl;$('boardLink').hidden=false}else{$('boardLink').hidden=true}
  if(!ok.length){
    for(const v of['board','unplanned','pulse'])$('v-'+v).hidden=true;
    const done=(MODE==='board'&&boardReady)||(MODE==='internal'&&logReady)||(MODE==='auto'&&boardReady&&logReady);
    if(done&&MODE==='internal'&&canLog===false&&!reviewQueue&&grants){
      $('v-unplanned').hidden=false;$('unplLocked').hidden=false;$('unplBody').hidden=true;
    }
    updateConn();band();return;
  }
  if(!ok.includes(view))view=ok[0];
  syncNav();
  for(const v of['board','unplanned','pulse'])$('v-'+v).hidden=v!==view;
  document.body.dataset.view=view;
  if(view==='unplanned'){$('unplLocked').hidden=canLog!==false;$('unplBody').hidden=canLog===false}
  $('logf').hidden=!canEditLog();
  syncDuplicate();
  $('openLog').hidden=!canEditLog()||$('logf').classList.contains('open');
  $('unplBody').classList.toggle('readonly',!canEditLog());
  $('rangeBar').hidden=view==='board'||view==='access'||view==='activity'||!canLog;$('copySum').hidden=view!=='pulse';
  if(canEditBoard())renderReminders();
  const pending=canLog&&(!logReady||leaveState==='loading');
  for(const id of ['copyManagement','copySum','exportLog','copyLog'])$(id).disabled=!!pending;
  if(!pending)renderCapacity();
  $('copyManagement').hidden=view!=='pulse'||!canBoard;
  updateConn();
  if(holding)return;
  band();
  if(pending&&['pulse','unplanned'].includes(view)){
    renderEntries(null);
    for(const id of ['pgrid','sprintData','reqList'])$(id).replaceChildren();
    return;
  }
  if(view==='activity'){if(!activity)loadActivity();return}
  if(view==='access')return;
  if(view==='board')renderBoard();else if(view==='unplanned')renderLog();else{
    renderPulse();
    displayedPulse={session:dateSession,board:canBoard,label:rangeText(rFrom,rTo)};
  }
}

/* ranges */
const PRESETS=[['week','This week'],['lastweek','Last week'],['month','This month'],['30d','Last 30 days'],['all','All time']];
/* Public holidays bar. Ahead: the next one with the days off joined to it, only for periods that include today.
   Passed: only for a finished period, the ones inside it, with any hours still logged on them. */
const holNames=h=>h.length<3?h.map(s=>`<b>${esc(fd(s))}</b>, ${esc(HOL[s])}`).join(' and '):`<b>${esc(dspan(h[0],h.at(-1)))}</b>, ${esc([...new Set(h.map(s=>HOL[s].replace(' (joint holiday)','')))].join(' and '))}`;
// holidays with no working day between them belong together, such as the whole Idul Fitri break
const holRun=s=>{let e=s;while(!isWork(shift(e,1)))e=shift(e,1);return{h:holidaysIn(s,e),e}};
function holidaysAhead(within){
  const t=today();if(!within&&rTo<t)return '';
  const all=Object.keys(HOL).sort(),nx=all.find(s=>s>=t);
  if(within&&(!nx||nx>shift(t,within)))return '';
  if(!nx)return '';
  const r=holRun(nx);
  return `${nx===t?'Today':'Next holiday'} · ${holNames(r.h)}`}
function holidaysPassed(){
  if(rTo>=today())return '';
  const h=holidaysIn(rFrom,rTo);if(!h.length)return '';
  const g=[];for(let i=0;i<h.length;){const r=holRun(h[i]).h.filter(s=>s<=rTo);g.push(r);i+=r.length}
  const E=counted(logs.filter(l=>h.includes(l.date)));
  const list=g.length<=3?g.map(holNames).join('; '):`<b>${h.length} public holidays</b>, the latest ${holNames(g.at(-1)).replace(/<\/?b>/g,'')}`;
  return `${list}${E.length?` · ${H(sum(E))} logged`:''}`}
// the Sprint board only mentions a holiday in the week before it
function holidayBar(board){
  const x=board?holidaysAhead(7):holidaysAhead()||holidaysPassed();
  return x?`<div class="hbar" role="note" aria-label="Public holidays"><p>${x}</p></div>`:''}
function presetRange(k){const t=pd(today()),d=new Date(t);const mon=x=>{x.setDate(x.getDate()-(x.getDay()+6)%7);return x};
  if(k==='week')return[ymd(mon(d)),today()];
  if(k==='lastweek'){mon(d);d.setDate(d.getDate()-7);const e=new Date(d);e.setDate(e.getDate()+6);return[ymd(d),ymd(e)]}
  if(k==='month')return[ymd(new Date(t.getFullYear(),t.getMonth(),1)),today()];
  if(k==='30d'){d.setDate(d.getDate()-29);return[ymd(d),today()]}
  const first=firstLog||logs.map(l=>l.date).filter(Boolean).sort()[0]||today();
  const start=k==='all'&&view==='pulse'&&sprint?.time?sprint.changes.reduce((s,c)=>c.date<s?c.date:s,first):first;
  return[start,today()]}
function applyPreset(){if(!['custom','weeks','months','blocks'].includes(rPreset))[rFrom,rTo]=presetRange(rPreset);if(!rFrom||!rTo)[rFrom,rTo]=presetRange('week');if(rFrom>rTo)[rFrom,rTo]=[rTo,rFrom]}
const HOL=window.HOLIDAYS||{},HOLY=window.HOLIDAY_YEARS||[];
const isWork=s=>{const w=pd(s).getDay();return w>0&&w<6&&!HOL[s]};
// Working days: Monday to Friday, without the public holidays in holidays.js
function workdaysFrom(from,to){let n=0;for(let s=from,e=to||today();s<=e;s=shift(s,1))if(isWork(s))n++;return n}
const holidaysIn=(from,to)=>Object.keys(HOL).filter(s=>s>=from&&s<=to).sort();
function holidayNote(from,to){
  const h=holidaysIn(from,to),miss=[];for(let y=+from.slice(0,4);y<=+to.slice(0,4);y++)if(!HOLY.includes(y))miss.push(y);
  return (h.length?`${plural(h.length,'public holiday')} taken out.`:'')+(miss.length?` Public holidays for ${miss.join(', ')} are not in the list yet.`:'')}
const shift=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ymd(d)};
// "1–23 Dec", "28 Nov – 3 Dec"; the year only when it isn't this one
function dspan(a,b){const f=(s,o)=>pd(s).toLocaleDateString('en-GB',o),y=b.slice(0,4)===today().slice(0,4)&&a.slice(0,4)===b.slice(0,4)?{}:{year:'numeric'},dm={day:'numeric',month:'short',...y};
  return a===b?f(a,dm):a.slice(0,7)===b.slice(0,7)?+a.slice(8)+'–'+f(b,dm):f(a,dm)+' – '+f(b,dm)}
// the same stretch one period earlier, so a half-finished week is compared with half a week
function prevRange(){
  if(rPreset==='all')return null;
  if(rPreset==='months'){const d=pd(rFrom);return [ymd(new Date(d.getFullYear(),d.getMonth()-1,1)),shift(rFrom,-1)]}
  if(rPreset==='month'){const d=pd(rFrom),y=d.getFullYear(),m=d.getMonth(),last=new Date(y,m,0).getDate();return[ymd(new Date(y,m-1,1)),ymd(new Date(y,m-1,Math.min(last,+rTo.slice(8))))]}
  const n=rPreset==='week'||rPreset==='lastweek'?7:Math.round((pd(rTo)-pd(rFrom))/864e5)+1;return[shift(rFrom,-n),shift(rTo,-n)]}
const inRange=(from,to)=>logs.filter(l=>l.date>=from&&l.date<=to);
// entries longer than a working day are usually elapsed time; leave them out of totals until someone confirms them
const longQ=l=>(+l.minutes||0)>DAY&&!l.longOk;
const counted=L=>L.filter(l=>!longQ(l));
$('rangeBar').innerHTML=`<div class="seg" role="group" aria-label="Date presets">${PRESETS.map(([k,l])=>`<button type="button" data-preset="${k}">${l}</button>`).join('')}</div>
<select class="in" id="quickPeriod" aria-label="Reporting period"><option value="">Custom dates</option>${PRESETS.map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select>
<div class="periodNav" role="group" aria-label="Period navigation">
  <button type="button" id="prevPeriod"></button>
  <button type="button" id="chooseDates" aria-expanded="false" aria-controls="rangeEditor"><span id="periodLabel" aria-live="polite" aria-atomic="true"></span></button>
  <button type="button" id="nextPeriod"></button>
</div><span class="sp"></span><button class="btn" type="button" id="copySum">Copy summary</button><button class="btn" type="button" id="copyManagement" hidden>Copy management summary</button>
<span id="pulseRefresh" role="status" hidden></span>
<form id="rangeEditor" hidden>
  <label>From <input type="date" class="rfrom" required min="1000-01-01" max="9999-12-31"></label>
  <label>To <input type="date" class="rto" required min="1000-01-01" max="9999-12-31"></label>
  <button type="submit" class="btn pri">Apply dates</button>
  <button type="button" class="btn" id="cancelDates">Cancel</button>
</form>`;
const presetGroup=$('rangeBar').querySelector('.seg');
const presetButtons=[...presetGroup.querySelectorAll('button')];
const selection=document.createElement('span');
let presetMotion=null;
selection.className='selection';
selection.setAttribute('aria-hidden','true');
// Stepped calendar periods are fixed dates. Returning to a live preset restores its rolling behavior.
function adjacentPeriod(direction){
  if(rPreset==='all')return null;
  if(['week','lastweek','weeks'].includes(rPreset)){
    const from=shift(rFrom,7*direction);
    for(const preset of ['week','lastweek']){
      const [start,end]=presetRange(preset);
      if(from===start)return [preset,start,end];
    }
    return ['weeks',from,shift(from,6)];
  }
  if(rPreset==='month'||rPreset==='months'){
    const date=pd(rFrom),year=date.getFullYear(),month=date.getMonth()+direction;
    const from=ymd(new Date(year,month,1));
    if(from===presetRange('month')[0])return ['month',from,today()];
    return ['months',from,ymd(new Date(year,month+1,0))];
  }
  const days=Math.round((pd(rTo)-pd(rFrom))/864e5)+1;
  const from=shift(rFrom,direction*days),to=shift(rTo,direction*days);
  const rolling=rPreset==='30d'||rPreset==='blocks';
  return [rolling?(to===today()?'30d':'blocks'):'custom',from,to];
}
const periodLabel=$('periodLabel'),editor=$('rangeEditor');
const dateStart=editor.querySelector('.rfrom'),dateEnd=editor.querySelector('.rto');
function rangeText(from,to){
  const span=dspan(from,to);
  return from.slice(0,4)===to.slice(0,4)&&to.slice(0,4)===today().slice(0,4)?span+' '+to.slice(0,4):span;
}
function syncNavigation(){
  const label=rangeText(rFrom,rTo);
  if(periodLabel.textContent!==label)periodLabel.textContent=label;
  $('chooseDates').setAttribute('aria-label','Choose dates, '+label);
  for(const [button,dir] of [[$('prevPeriod'),-1],[$('nextPeriod'),1]]){
    const target=adjacentPeriod(dir);
    const valid=target&&/^\d{4}-/.test(target[1])&&/^\d{4}-/.test(target[2]);
    button.disabled=!valid;
    const name=dir<0?'Previous period':'Next period';
    button.title=valid?name+' · '+rangeText(target[1],target[2]):name;
    button.setAttribute('aria-label',button.title);
  }
}
function closeEditor(){
  editor.hidden=true;
  $('chooseDates').setAttribute('aria-expanded','false');
}
function stepPeriod(dir){
  const next=adjacentPeriod(dir);
  if(!next)return;
  const start=selection.getBoundingClientRect();
  [rPreset,rFrom,rTo]=next;
  saveRange();
  presetMotion=slideIndicator(selection,start);
  if(periodLabel.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    periodLabel.getAnimations().forEach(a=>a.cancel());
    periodLabel.animate([{transform:'translateX('+(dir*8)+'px)',opacity:.45},{transform:'none',opacity:1}],{duration:180,easing:'ease-out'});
  }
}
$('prevPeriod').onclick=()=>stepPeriod(-1);
$('nextPeriod').onclick=()=>stepPeriod(1);
$('chooseDates').onclick=()=>{
  if(!editor.hidden){closeEditor();return}
  dateStart.value=rFrom;dateEnd.value=rTo;
  dateEnd.setCustomValidity('');
  editor.hidden=false;
  $('chooseDates').setAttribute('aria-expanded','true');
  dateStart.focus();
};
function cancelDates(){closeEditor();$('chooseDates').focus()}
$('cancelDates').onclick=cancelDates;
editor.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancelDates()}};
editor.oninput=()=>dateEnd.setCustomValidity('');
editor.onsubmit=e=>{
  e.preventDefault();
  if(dateStart.value>dateEnd.value){
    dateEnd.setCustomValidity('Choose an end date on or after the start date.');
    dateEnd.reportValidity();return;
  }
  rPreset='custom';rFrom=dateStart.value;rTo=dateEnd.value;
  saveRange();
  $('chooseDates').focus();
};
$('quickPeriod').onchange=e=>{
  const button=presetButtons.find(b=>b.dataset.preset===e.target.value);
  if(button)selectPreset(button);
  else{syncRange();if(editor.hidden)$('chooseDates').click()}
};
function syncRange(){
  $('quickPeriod').value=PRESETS.some(([k])=>k===rPreset)?rPreset:'';
  const selected=presetButtons.find(b=>b.dataset.preset===rPreset);
  for(const button of presetButtons)button.setAttribute('aria-pressed',button===selected);
  if(selection.parentNode!==(selected||null)){
    presetMotion?.cancel();
    presetMotion=null;
    if(selected)selected.append(selection);
    else selection.remove();
  }
  syncNavigation();
}
function saveRange(){
  closeEditor();
  logList.resetPage();
  render();
  LS.set('range',{p:rPreset,f:rFrom,t:rTo});
}
function selectPreset(button){
  closeEditor();
  if(button.dataset.preset===rPreset)return;
  // Measure the current, possibly mid-flight position before updating the report.
  const start=selection.getBoundingClientRect();
  rPreset=button.dataset.preset;
  saveRange();
  presetMotion=slideIndicator(selection,start);
}
function slideIndicator(element,start){
  if(!element.animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const end=element.getBoundingClientRect();
  if(!end.width)return;
  const from=start.width?
    {transform:`translate(${start.left-end.left}px,${start.top-end.top}px) scaleX(${start.width/end.width})`}:
    {opacity:0};
  return element.animate([from,{transform:'none',opacity:1}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
}
presetGroup.addEventListener('click',e=>{
  const button=e.target.closest('[data-preset]');
  if(button)selectPreset(button);
});
presetGroup.addEventListener('keydown',e=>{
  const i=presetButtons.indexOf(e.target);
  if(i<0||e.ctrlKey||e.altKey||e.metaKey)return;
  const n=presetButtons.length;
  const next={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[e.key];
  if(next===undefined)return;
  e.preventDefault();
  presetButtons[next].focus();
  selectPreset(presetButtons[next]);
});
addEventListener('hashchange',closeEditor);

/* top band */
function boardHealth(list){const c={fresh:[],due:[],wait:[],blocked:[],done:[]};list.forEach(t=>{const h=health(t);if(c[h])c[h].push(t)});return c}
function healthBar(c){const order=['fresh','due','blocked'];
  return `<div class="sbar">${order.filter(k=>c[k].length).map(k=>`<i style="flex-grow:${c[k].length};flex-basis:0;background:${HEALTH[k].c}" data-tip="${esc(HEALTH[k].l+': '+c[k].length+'\n'+c[k].slice(0,8).map(t=>'#'+t.no+' '+pname(t.pic)).join('\n'))}"></i>`).join('')}</div>
  <div class="leg">${order.map(k=>`<span><i class="dot" style="background:${HEALTH[k].c}"></i><b>${c[k].length}</b> ${HEALTH[k].l}</span>`).join('')}<span class="muted">${c.wait.length} waiting</span></div>`}
let pulseOrigin=null;
const dr=(label,test)=>DR.push({label,test})-1;
const pct=(a,b)=>{if(!b)return '–';const p=a/b*100;return p>0&&p<1?'<1%':Math.round(p)+'%'};
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
const typeParts=E=>TYPES.map(t=>({t,m:sum(E.filter(l=>l.type===t.n))}));
const typeTip=E=>typeParts(E).filter(p=>p.m).map(p=>p.t.n+': '+H(p.m)).join('\n');
const bars=(E,max,trk)=>`<span class="bars${trk?' trk':''}">${typeParts(E).filter(p=>p.m).map(p=>`<i style="width:${p.m/max*100}%;background:var(${p.t.v})"></i>`).join('')}</span>`;
// A person/date has a single shared leave record, even after overlapping edits.
let leave=[],leaveState='loading';
function capacity(from,to,leaveRows=leave){
  const people=[];
  for(const p of PEOPLE){
    let base=0,off=0,internal=false;
    for(const [i,x] of p.periods.entries()){
      const next=p.periods[i+1]?.since;
      if(!x.active||x.team!=='Internal'||x.since>to||next<=from)continue;
      const start=x.since>from?x.since:from,end=next&&next<=to?shift(next,-1):to;
      if(start>end)continue;
      internal=true;
      base+=workdaysFrom(start,end)*x.minutes;
    }
    if(!internal)continue;
    for(const l of leaveRows){
      if(l.person!==p.id||l.date<from||l.date>to||ymd(pd(l.date))!==l.date||!isWork(l.date))continue;
      const x=effective(p,l.date);
      if(x?.active&&x.team==='Internal')off+=l.minutes*x.minutes/DAY;
    }
    people.push({name:p.n,leave:off,available:base-off});
  }
  return {people,total:people.reduce((n,p)=>n+p.available,0),leave:people.reduce((n,p)=>n+p.leave,0)};
}
function renderCapacity(){
  $('capacityPlan').hidden=!canLog||!['pulse','unplanned'].includes(view);
  if($('capacityPlan').hidden)return;
  const {people,total}=capacity(rFrom,rTo),L=counted(inRange(rFrom,rTo));
  const ready=leaveState==='ready',editable=canEditLog()&&ready;
  $('capacityTitle').textContent=`Team capacity · ${H(total)} available`+(ready?'':' · leave '+leaveState);
  $('capacityNote').textContent=`${dspan(rFrom,rTo)} · Internal team · working days`+(ready?'':' · Personal leave unavailable');
  $('capacityRows').innerHTML=people.map(p=>{
    const m=sum(L.filter(l=>l.by===p.name));
    return `<tr><td>${esc(reportLabel(p.name))}</td><td class="n">${ready?H(p.leave):'–'}</td><td class="n">${H(p.available)}</td><td class="n">${H(m)}${p.available?' · '+pct(m,p.available):''}</td></tr>`;
  }).join('');
  $('leaveForm').hidden=!editable||!INTERNAL.length;
  showLeaveResult();
  if(!$('leaveFrom').value)$('leaveFrom').value=$('leaveTo').value=today();
  $('leaveHint').textContent=editable?'Replaces existing leave on working days.':'';
  const rows=leave.filter(l=>l.date>=rFrom&&l.date<=rTo&&isWork(l.date));
  $('leaveList').textContent=rows.length?rows.map(l=>l.date+' · '+(byId(l.person)?.n||l.person)+' · '+(l.minutes===480?'Full day':'Half day')).join('\n'):'';
  $('leaveList').style.whiteSpace='pre-line';
}
let leaveRequest=null,leaveResult=null;
function showLeaveResult(){
  const result=leaveResult;
  const outside=result?.dates?.some(date=>date<rFrom||date>rTo);
  $('leaveResult').textContent=(result?.text||'')+(outside?' Some dates are outside the report range.':'');
  $('leaveResult').style.color=result?.error?'var(--bad)':'var(--ink)';
  $('showLeaveDates').hidden=!outside;
}
function leaveMessage(text,error=false,dates=null){
  leaveResult={text,error,dates};
  showLeaveResult();
}
$('showLeaveDates').onclick=()=>{
  if(!leaveResult?.dates)return;
  rPreset='custom';rFrom=leaveResult.dates[0];rTo=leaveResult.dates.at(-1);
  saveRange();
};
$('leaveForm').addEventListener('input',()=>{
  if(!leaveRequest)leaveMessage('');
});
$('leaveFrom').addEventListener('change',()=>{$('leaveTo').value=$('leaveFrom').value});
$('leaveForm').addEventListener('submit',async e=>{
  e.preventDefault();
  if(!canEditLog()||leaveState!=='ready'||leaveRequest)return;
  const from=$('leaveFrom').value,to=$('leaveTo').value,person=$('leavePerson').value,minutes=+$('leaveMinutes').value;
  if(!from||!to||from.length!==10||to.length!==10||from>to||pd(to)-pd(from)>365*864e5){
    leaveMessage('Choose a valid range of up to one year.',true);return;
  }
  const dates=[];
  for(let s=from;;s=shift(s,1)){
    if(isWork(s))dates.push(s);
    if(s===to)break;
  }
  if(!dates.length){
    const reason=from===to&&HOL[from]?HOL[from]+' is a holiday.':'This range contains only weekends or holidays.';
    leaveMessage(reason+' Choose a working day. No changes made.',true);return;
  }
  const member=byId(person),duration=minutes===480?'Full day':'Half day';
  if(!member||minutes&&dates.some(d=>{
    const x=effective(member,d);return !x?.active||x.team!=='Internal';
  })){leaveMessage('Choose dates when this member was active and Internal.',true);return}
  const saved=new Map(leave.filter(l=>l.person===person).map(l=>[l.date,l.minutes]));
  const changed=dates.filter(date=>(saved.get(date)||0)!==minutes);
  const label=member.n+' · '+dspan(from,to);
  if(!changed.length){
    leaveMessage(label+(minutes?' already has '+duration+' leave per working day.':' has no leave to clear.'),false,dates);return;
  }
  const action=minutes?'Set '+duration+' leave per working day':'Clear leave';
  if(!confirm(`${action} for ${member.n} from ${from} through ${to}? ${plural(changed.length,'working day')} will change.`))return;
  const request=leaveRequest={};
  const button=$('saveLeave');
  button.disabled=true;button.textContent='Saving…';
  leaveMessage('Waiting for Firestore to confirm changes for '+label+'…');
  try{
    const change=await db.setLeave(person,changed,minutes);
    if(request!==leaveRequest)return;
    leaveMessage(label+' · '+(minutes?duration+' leave per working day saved.':'Leave cleared.')+' '+plural(changed.length,'working day')+' updated.',false,dates);
    if(change)offerUndo(change,label+' · Leave '+(minutes?'updated':'cleared'),leaveResult);
  }catch(err){
    if(request!==leaveRequest)return;
    const denied=String(err?.code||'').endsWith('permission-denied');
    leaveMessage(denied?'Firestore denied this change. Check Unplanned work edit access and the published leave rules.':
      'Could not save leave ('+(err?.code||'connection error')+'). Check your connection and retry.',true);
  }finally{
    if(request===leaveRequest){
      leaveRequest=null;button.disabled=false;button.textContent='Apply';
    }
  }
});

function periodFacts(){
  const A=inRange(rFrom,rTo),L=counted(A),min=sum(L),wd=workdaysFrom(rFrom,rTo),cap=capacity(rFrom,rTo).total;
  const pr=prevRange(),first=firstLog||logs.reduce((a,l)=>l.date&&l.date<a?l.date:a,'9999');let prev=null;
  if(pr&&first<=pr[0]){const P=counted(inRange(...pr));prev={span:dspan(...pr),L:P,min:sum(P),wd:workdaysFrom(...pr)}}
  return{A,L,min,wd,cap,prev,long:A.filter(longQ)}}
const diffText=(a,b)=>{const d=Math.round((a-b)/6)/10;return d?`${Math.abs(d)}h ${d>0?'more':'less'}`:'same'};
function compareText(f){
  if(rPreset==='all')return '';
  if(!f.prev)return 'The log doesn’t go back far enough to compare with the period before.';
  const p=f.prev,d=diffText(f.min,p.min),w=p.wd-f.wd;
  return `${d==='same'?'The same as':d+' than'} ${p.span} (${H(p.min)}${w?`, with ${plural(Math.abs(w),(w>0?'more':'fewer')+' working day')}`:''}).`}
/* Pace. This week and this month are unfinished, so they get a forecast: hours per working day so far, carried to the
   end of the period, against the whole week or month before. Finished periods compare hours per working day. */
function paceFacts(f){
  if(!f.wd||!f.L.length)return null;
  const rate=f.min/f.wd,first=firstLog||logs.reduce((a,l)=>l.date&&l.date<a?l.date:a,'9999');
  const judge=(a,b)=>{const r=a/b;return r>1.1?'hi':r<.9?'lo':'eq'};
  if(rPreset==='week'||rPreset==='month'){
    const d=pd(rFrom),wk=rPreset==='week',end=wk?shift(rFrom,6):ymd(new Date(d.getFullYear(),d.getMonth()+1,0));
    const bf=wk?shift(rFrom,-7):ymd(new Date(d.getFullYear(),d.getMonth()-1,1)),bt=shift(rFrom,-1);
    let last=end;while(last>=rFrom&&!isWork(last))last=shift(last,-1);
    const tot=workdaysFrom(rFrom,end),bwd=workdaysFrom(bf,bt),exp=Math.max(f.min,rate*tot),base=first<=bf&&bwd?sum(counted(inRange(bf,bt))):0;
    const name=wk?'last week':pd(bf).toLocaleDateString('en-GB',{month:'long'}),brate=bwd?base/bwd:0;
    return{live:true,rate,now:f.min,exp,end:last,over:last<rTo,base,name,st:base?judge(rate,brate):null,brate,bwd,tot,wd:f.wd,hols:holidaysIn(rFrom,end).length,unit:wk?'week':'month'}}
  const p=f.prev,base=p&&p.wd?p.min/p.wd:0;
  return{live:false,rate,now:rate,exp:rate,base,brate:base,name:p?p.span:'',st:base?judge(rate,base):null,wd:f.wd}}
const rateText=m=>Math.round(m/6)/10+'h a working day';
function paceText(p){
  const cmp=p.st&&{hi:`${pct(p.rate-p.brate,p.brate)} higher a day than ${p.name}`,lo:`${pct(p.brate-p.rate,p.brate)} lower a day than ${p.name}`,eq:`about the same a day as ${p.name}`}[p.st];
  return p.live?(p.over?`${H(p.now)} this ${p.unit}, no working days left`:`On pace for ${H(p.exp)} by ${fd(p.end)}`)+(cmp?', '+cmp:''):`${rateText(p.rate)}${cmp?', '+cmp.replace(' a day',''):''}`}
function paceBox(f){
  const p=paceFacts(f);if(!p)return '';
  const mx=Math.max(p.exp,p.base)*1.04,w=v=>Math.min(100,v/mx*100)+'%',unit=H;
  return `<section class="pace" aria-label="Pace"><h2>Pace</h2><p class="st ${p.st||''}">${esc(paceText(p))}</p>
  <div class="pbar" aria-hidden="true">${p.live?`<i class="ex" style="width:${w(p.exp)}"></i>`:''}<i class="so" style="width:${w(p.now)}"></i>${p.base?`<i class="mk" style="left:${w(p.base)}"></i>`:''}</div>
  <ul><li><i class="pk-so"></i>${p.live?'Logged so far':'This period, per day'} ${unit(p.now)}</li>${p.live?`<li><i class="pk-ex"></i>Expected ${unit(p.exp)}</li>`:''}${p.base?`<li><i class="pk-mk"></i>${esc(p.name[0].toUpperCase()+p.name.slice(1))}${p.live?' total':', per day'} ${unit(p.base)}</li>`:''}</ul>
  <details class="note"><summary>How pace is calculated</summary>${p.live?`${rateText(p.rate)} so far, over ${plural(p.wd,'working day')}${isWork(rTo)?' with today counted as a full day':''}. This ${p.unit} has ${plural(p.tot,'working day')}${p.hols?`, with ${plural(p.hols,'public holiday')} taken out`:''}.${p.base?` ${esc(p.name[0].toUpperCase()+p.name.slice(1))} had ${p.bwd} and ran at ${rateText(p.brate)}.`:` There is nothing to compare with in ${esc(p.name)} yet.`}`:'Hours of unplanned work for each working day in the period.'}</details></section>`}
function pulseBand(){
  const f=periodFacts(),{L,min,cap,prev,long,wd}=f,max=Math.max(min,cap)||1,cmp=compareText(f);
  return `${holidayBar()}<div class="rep"><div><b class="big-n">${H(min)}</b>
  <p class="main">${plural(L.length,'request')}${cap?` · <b>${pct(min,cap)}</b> of team time`:''}</p>
  ${min?`<button type="button" class="lk" data-dr="${dr('Counted work',l=>!longQ(l))}">Explore counted entries →</button>`:''}
  ${paceBox(f)}</div>
  <div><div class="cap"><div class="sbar">${typeParts(L).filter(p=>p.m).map(p=>`<button type="button" class="pulseSegment" style="flex:${p.m} 0 0;background:var(${p.t.v})" aria-label="Explore ${esc(p.t.n)}, ${H(p.m)}" data-dr="${dr(p.t.n,l=>l.type===p.t.n)}"></button>`).join('')}${max>min?`<i style="flex:${max-min} 0 0"></i>`:''}</div>${cap&&min>cap?`<span class="mark" style="left:${cap/max*100}%"></span>`:''}</div>
  <div class="axis"><span style="left:0">0h</span>${cap&&min>cap?`<span class="r" style="left:${cap/max*100}%">team time ${Math.round(cap/60)}h</span>`:`<span class="r" style="left:100%">team time ${Math.round(cap/60)}h</span>`}</div>
  <table class="tb"><thead><tr><th>Kind of work</th><th class="n">Requests</th><th class="n">Hours</th><th class="n">Share</th>${prev?`<th class="n">vs ${esc(prev.span)}</th>`:''}</tr></thead><tbody>${TYPES.map(t=>{const E=L.filter(l=>l.type===t.n),m=sum(E);return `<tr><td><span class="kind"><i class="dot" style="background:var(${t.v})"></i>${E.length?`<button type="button" class="lk" data-dr="${dr(t.n,l=>l.type===t.n)}">${t.n}</button>`:t.n}</span></td><td class="n sub">${E.length}</td><td class="n">${H(m)}</td><td class="n sub">${pct(m,min)}</td>${prev?`<td class="n sub">${diffText(m,sum(prev.L.filter(l=>l.type===t.n)))}</td>`:''}</tr>`}).join('')}</tbody></table>
  <div class="rnote">${cmp?`<p>${esc(cmp)}</p>`:''}
  <p class="note">${leaveState!=='ready'?'Leave '+leaveState+' · Base hours only':wd?`${plural(wd,'working day')} · ${H(capacity(rFrom,rTo).leave)} leave · ${esc(holidayNote(rFrom,rTo))}`:'No working days'}</p>
  ${long.length?`<p class="note"><button type="button" class="lk" data-dr="${dr('Not counted: over 8h',longQ)}">${long.length} ${long.length>1?'entries':'entry'} (${H(sum(long))})</button> left out for being over 8h.</p>`:''}</div></div></div>`}
function breakdown(list){
  const parts=TYPES.map(t=>({...t,minutes:sum(list.filter(l=>l.type===t.n))}));
  const current=$('l_fty').value;
  return `<div class="mix" role="group" aria-label="Filter work log by type">
    <div class="mixTrack" aria-hidden="true">${parts.filter(t=>t.minutes).map(t=>`<i style="flex:${t.minutes};background:var(${t.v})"></i>`).join('')}</div>
    <div class="mixKeys">${parts.map(t=>`<button type="button" data-kind="${t.n}" aria-pressed="${current===t.n}"><i class="dot" style="background:var(${t.v})"></i>${t.n} <b>${H(t.minutes)}</b></button>`).join('')}</div>
  </div>`;
}
$('band').addEventListener('click',e=>{
  const key=e.target.closest('[data-kind]');
  if(!key)return;
  const field=$('l_fty');
  field.value=field.value===key.dataset.kind?'':key.dataset.kind;
  field.dispatchEvent(new Event('change'));
});
let showBreakdown=false;
function logBand(){
  const{L,min,long}=periodFacts();
  return `<div class="workTotal"><div class="hours"><strong>${H(min)}</strong><span>${plural(L.length,'request')}</span></div>
  <details id="logBreakdown"${showBreakdown?' open':''}><summary>Breakdown</summary>${breakdown(L)}</details></div>
  <div class="periodFoot">${holidayBar()}${grants?.pulse?'<a href="#pulse">View in Pulse</a>':''}</div>
  ${long.length?`<details class="warnline"${warnOpen?' open':''}><summary><b>${long.length} ${long.length>1?'entries are':'entry is'} not counted (${H(sum(long))}).</b> Over 8h usually means elapsed time. Check the hours.</summary><div class="wls">${long.map(l=>`<div class="wrow"><span>${esc(l.desc)}, ${esc(fd(l.date))}, ${esc(l.by)}, <b>${H(+l.minutes)}</b></span>${canEditLog()?`<button type="button" class="wl" data-log="${esc(l.id)}">Fix hours</button><button type="button" class="ok" data-ok="${esc(l.id)}">Hours are right</button>`:''}</div>`).join('')}</div></details>`:''}`}
document.addEventListener('click',e=>{const b=e.target.closest('[data-dr]');if(!b)return;drill=DR[+b.dataset.dr]||null;if(!drill)return;
  const source=drill;
  const index=+b.dataset.dr;
  if(source.test!==longQ)drill={label:source.label,test:l=>!longQ(l)&&source.test(l)};
  pulseOrigin={index,label:source.label,top:document.documentElement.scrollTop,from:rFrom,to:rTo};
  clearFilters();location.hash='unplanned';setTimeout(()=>{if(view!=='unplanned')return;$('logHead').focus({preventScroll:true});$('logHead').scrollIntoView({block:'start'})},60)});
$('band').addEventListener('toggle',e=>{if(e.target.matches('.warnline'))warnOpen=e.target.open},true);
$('band').addEventListener('toggle',e=>{
  if(e.target.id==='logBreakdown')showBreakdown=e.target.open;
},true);
function band(){
  const b=$('band');
  const showAuth=authState!=='signed_in'||(!reviewQueue&&!allowedViews().length&&
    (boardReady&&logReady||accessStatus==='verify'||accessStatus==='error'));
  renderAuth(showAuth?{phase:authState,access:accessStatus,email:authEmail,auth,
    retry:authState==='adapter_error'?boot:session.retry,verify:session.verify,request:()=>db.requestAccess()}:null);
  if(showAuth){b.replaceChildren();return}
  if(reviewQueue&&view==='access'){renderAccess(b);return}
  if(reviewQueue&&view==='activity'){
    b.innerHTML='<div class="bhead"><b>Activity history</b><span>Jakarta time (WIB)</span></div>';
    return;
  }
  if(!allowedViews().length){
    b.innerHTML='<div class="bhead"><b>–</b><span>Checking access…</span></div>';
    return;
  }
  if(view!=='board'&&canLog){
    if(!logReady||leaveState==='loading'){b.innerHTML='<div class="bhead"><b>–</b><span>loading entries…</span></div>';return}
    b.innerHTML=view==='pulse'?pulseBand():logBand();return;
  }
  if(!boardReady){b.innerHTML='<div class="bhead"><b>–</b><span>loading tickets…</span></div>';return}
  const c=boardHealth(tickets.filter(t=>!isClosed(t)));const act=c.fresh.length+c.due.length+c.blocked.length;
  const need=c.due.length+c.blocked.length;
  b.replaceChildren();
  $('boardReport').innerHTML=`${holidayBar(true)}<div class="bhead"><b>${need||'All clear'}</b><span>${need?(need===1?'ticket needs attention':'tickets need attention'):`${plural(act,'ticket')} tracked`}</span></div>${healthBar(c)}
  <details class="how"><summary>Check-in rules</summary>Update Development and SIT tickets every two working days. Notes, stage moves and blocker changes count. Weekends and holidays are skipped. Blocked tickets count in any active stage.</details>`;
}

/* board */
// Per-account preferences on this device. Never use log attribution as a ticket assignment.
let reminderNames=[],reminders=null;
applyRoster(directory);
function clearReminders(){
  reminders?.alert?.close();
  reminders=null;
  $('checkIns').hidden=true;
  $('checkIns').open=false;
  $('checkInSummary').textContent=$('reminderNote').textContent='';
  $('reminderRows').replaceChildren();
  $('remindFor').value='';
  $('desktopAlerts').checked=false;
}
function reminderSession(user){
  const key='reminders.'+user.uid;
  const guess=linkedMember?byId(linkedMember)?.n:rosterMatch(user,reminderNames);
  const id=LS.get(key+'.person',person(guess).id);
  const saved=id==='off'?id:byId(id)?.n;
  return {key,person:reminderNames.includes(saved)||saved==='off'?saved:'',
    snooze:LS.get(key+'.snooze',''),desktop:LS.get(key+'.desktop',false)===true,opened:''};
}
function renderReminders(){
  const user=auth?.currentUser();
  if(!canEditBoard()||!user?.emailVerified){clearReminders();return}
  if(!reminders||reminders.key!=='reminders.'+user.uid){
    clearReminders();
    reminders=reminderSession(user);
  }
  const state=reminders,person=state.person,day=today();
  const active=reminderNames.includes(person);
  const paused=state.snooze===day;
  const due=active?tickets.filter(t=>{
    if(t.pic!==person||isClosed(t))return false;
    if(t.blocked)return !t.updatedOn||wdays(t.updatedOn)>=2;
    return health(t)==='due';
  }).sort((a,b)=>Number(!!b.blocked)-Number(!!a.blocked)||(a.updatedOn||'').localeCompare(b.updatedOn||'')):[];
  const urgent=due.filter(t=>t.blocked||!t.updatedOn||wdays(t.updatedOn)>=4);
  const notify=due.length>0&&isWork(day)&&!paused;
  const box=$('checkIns');
  box.hidden=view!=='board'&&!notify;
  box.classList.toggle('pending',notify);
  // Keep keyboard order consistent with the placement of routine settings.
  const anchor=notify?$('capacityPlan'):$('v-board');
  if(notify&&box.nextElementSibling!==anchor)anchor.before(box);
  if(!notify&&box.previousElementSibling!==anchor)anchor.after(box);
  const title=!active?(person==='off'?'Check-in reminders off':'Check-in reminders'):
    `${person} · ${plural(due.length,'check-in')} due`+(paused?' · snoozed':!isWork(day)?' · non-working day':'');
  $('checkInSummary').textContent=title;
  $('remindFor').value=person;
  $('snooze').hidden=!active||!isWork(day)||(!due.length&&!paused);
  $('snooze').textContent=paused?'Resume reminders':'Snooze today';
  $('desktopLabel').hidden=!active||!window.Notification||!window.isSecureContext;
  $('desktopAlerts').checked=state.desktop;
  $('reminderNote').textContent=active?
    'Check in every two working days on development, SIT and blocked tickets.':
    'Select your name to enable reminders.';
  $('reminderRows').innerHTML=due.map(t=>`<button type="button" data-ticket="${esc(t.id)}">
    <span><b>#${esc(t.no)}</b> ${esc(t.title)}</span>
    <small>${urgent.includes(t)?'Priority · ':''}${t.blocked?'Blocked · ':''}${esc(slabel(t.status))} · ${t.updatedOn?plural(wdays(t.updatedOn),'working day')+' since check-in':'No check-in'}</small>
  </button>`).join('');
  if(!notify){
    state.alert?.close();state.alert=null;
    if(state.opened)box.open=false;
    state.opened='';
    return;
  }
  if(state.opened!==day){box.open=true;state.opened=day}
  if(!state.desktop||window.Notification?.permission!=='granted'||state.sent===day||LS.get(state.key+'.sent','')===day)return;
  try{
    const alert=new Notification('Marvel Ops',{body:plural(due.length,'ticket')+' due for check-in'+(urgent.length?' · '+urgent.length+' priority':''),tag:'marvel-check-ins'});
    state.alert=alert;
    state.sent=day;
    LS.set(state.key+'.sent',day);
    alert.onclick=()=>{
      if(reminders===state&&canEditBoard()){
        window.focus();box.open=true;box.scrollIntoView({block:'center'});
      }
      alert.close();
    };
  }catch{setDesktop(false);toast('Desktop alerts unavailable. In-app reminders are still on.')}
}
$('reminderRows').addEventListener('click',e=>{
  const id=e.target.closest('[data-ticket]')?.dataset.ticket;
  if(canEditBoard()&&id&&tickets.some(t=>t.id===id&&t.pic===reminders?.person))openT(id);
});
$('remindFor').addEventListener('change',e=>{
  if(!reminders)return;
  reminders.alert?.close();reminders.alert=null;
  reminders.person=e.target.value;
  reminders.opened=reminders.snooze='';
  LS.set(reminders.key+'.person',person(reminders.person).id||reminders.person);
  LS.set(reminders.key+'.snooze','');
  if(!reminderNames.includes(reminders.person))setDesktop(false);
  renderReminders();
});
$('snooze').onclick=()=>{
  if(!reminders)return;
  reminders.snooze=reminders.snooze===today()?'':today();
  LS.set(reminders.key+'.snooze',reminders.snooze);
  renderReminders();
};
function setDesktop(on){
  reminders.desktop=on;
  LS.set(reminders.key+'.desktop',on);
  $('desktopAlerts').checked=on;
  if(!on){reminders.alert?.close();reminders.alert=null}
}
$('desktopAlerts').addEventListener('change',async e=>{
  const state=reminders;
  if(!state)return;
  if(!e.target.checked){setDesktop(false);return}
  let allowed=false;
  try{allowed=await Notification.requestPermission()==='granted'}catch{}
  if(state!==reminders||!e.target.checked)return;
  setDesktop(allowed);
  if(!allowed)toast('Desktop alerts are blocked. In-app reminders are still on.');
  renderReminders();
});
let reminderDay=today();
function checkNewDay(){
  if(reminderDay===today())return;
  reminderDay=today();
  if(canBoard)render();
}
setInterval(checkNewDay,60000);
document.addEventListener('visibilitychange',checkNewDay);

function mineName(){
  const user=auth.currentUser(),active=PEOPLE.filter(p=>p.active);
  const suggested=linkedMember||active.find(p=>p.n===rosterMatch(user,active.map(p=>p.n)))?.id;
  return active.find(p=>p.id===LS.get('workspace.'+user.uid,suggested))?.n;
}
const writes={db:()=>db,tickets:()=>tickets,today,canEditBoard,offerUndo,saveError};
const boardSession=createBoardSession({
  stages:archiveStages,normalize:ticketRow,readOnce:window.MarvelReads,
  publish:rows=>{canBoard=boardReady=true;tickets=rows;route()},
  failed:()=>{
    tickets=[];canBoard=false;boardReady=true;
    stopArchive();stopDelayed();resetSprint();
    accessStatus='error';window.MarvelDiagnostics?.record('listener');
    route();
  },
  readFailed:()=>toast('Could not load the full board. Try again.')
});
const boardController=createBoard({
 currentSession:boardSession.current,
 ...writes,since,wdays,ago,pname,mineName,openT,renderGrid,band,slabel,copyTickets,exportTickets,esc,av,LS,archiveStages,ticketRow,
 get pic(){return pic},set pic(value){pic=value},get devOnly(){return devOnly},set devOnly(value){devOnly=value},
 get canBoard(){return canBoard}, get view(){return view}, get workspace(){return workspace},
 get toolsUI(){return toolsUI},names:()=>PEOPLE.map(p=>p.n),
 limit:()=>ops?.stageLimit?.()??5,watchTickets:(...args)=>db.watchTickets(...args)
});
const {renderBoard,stopArchive,setSprintView,toggleTools,resetBoardFilters}=boardController;
const ticketEditor=createEditor({
 ...writes,current:()=>editT,choose:t=>{editT=t},owner:()=>pic,people:()=>PEOPLE,
 lookup:id=>{
   const active=tickets.find(t=>t.id===id);
   if(active)return active;
   const archived=boardController.lookup(id);
   return archived&&ticketRow(archived);
 },
 person,ticketChoices,fd,slabel,RM,toast,isPermissionDenied,
 bind:t=>{toolsUI?.bind('ticket');workspace?.setTicket(t);ops?.ticket(t)},
 capture:()=>toolsUI?.capture('ticket'),saveDraft:()=>toolsUI?.save('ticket'),
 retainOffline:()=>retainOffline('ticket')
});
editorRef.current=ticketEditor;
function openT(id,latest){ticketEditor.open(id,latest)}

/* column chart (stacked by type) */
function buckets(from,to,weekly){const out=[];const d=pd(from),e=pd(to);if(weekly)d.setDate(d.getDate()-(d.getDay()+6)%7);while(d<=e){const s=ymd(d);const n=new Date(d);n.setDate(n.getDate()+(weekly?7:1));const end=ymd(new Date(n-864e5));out.push({s,end,lab:weekly?pd(s).toLocaleDateString('en-GB',{day:'numeric',month:'short'}):pd(s).toLocaleDateString('en-GB',{weekday:'short',day:'numeric'}),wk:!weekly&&(d.getDay()===0||d.getDay()===6)});d.setTime(n)}return out}
// average pace for one column: hours per working day, times 5 for a week
function avgPace(L,from,to,weekly){const wd=workdaysFrom(from,to);return wd?sum(L)/wd*(weekly?5:1):0}
// what the whole team could work in one column; a holiday week has fewer days
const colCap=(b,weekly)=>capacity(b.s<rFrom?rFrom:b.s,weekly&&b.end>rTo?rTo:b.end).total;
// this week and this month are drawn to their end, so the holidays still ahead can be seen
const chartEnd=()=>rPreset==='week'?shift(rFrom,6):rPreset==='month'?shift(ymd(new Date(pd(rFrom).getFullYear(),pd(rFrom).getMonth()+1,1)),-1):rTo;
function colChart(L,from,to,weekly){
  const bs=buckets(from,weekly?to:chartEnd(),weekly),capM=Math.max(0,...bs.map(b=>colCap(b,weekly)));
  bs.forEach(b=>{b.E=L.filter(l=>l.date>=b.s&&l.date<=b.end);b.tot=sum(b.E)});
  const top=Math.max(...bs.map(b=>b.tot)),avg=avgPace(L,from,to,weekly);
  const need=Math.max(capM*1.08,top*1.08)/60,step=[.5,1,2,4,5,6,8,10,20,30,40,50,100,200,500].find(x=>need/x<=5)||1000,ymax=need*60;
  const grid=[];for(let v=0;v<=ymax/60+.001;v+=step)grid.push(v);
  const n=bs.length,every=Math.ceil(n/7);
  // one dashed line for each run of columns with the same team time
  const runs=[];bs.forEach((b,i)=>{const c=colCap(b,weekly),l=runs.at(-1);if(l&&l.c===c)l.n++;else runs.push({c,i,n:1})});
  const caps=runs.filter(r=>r.c).map(r=>`<div class="capc" style="left:${r.i/n*100}%;width:${r.n/n*100}%;bottom:${r.c/ymax*100}%"></div>`).join('');
  const lab=(b,i)=>n<=10?b.lab:weekly?(i%every?'':b.lab):pd(b.s).getDay()===1?pd(b.s).toLocaleDateString('en-GB',{day:'numeric',month:'short'}):'';
  return `<div class="cc">${grid.map(v=>`<div class="gl" style="bottom:${v*60/ymax*100}%"><span>${v}h</span></div>`).join('')}${avg?`<div class="avgl" style="bottom:${avg/ymax*100}%"></div>`:''}<div class="cols">${bs.map(b=>{const name=weekly?'Week of '+b.lab:fd(b.s),hs=holidaysIn(b.s,b.end),cp=colCap(b,weekly),off=!weekly&&hs.length,t=name+'\n'+H(cp)+' available\n'+(hs.length?(weekly?plural(hs.length,'public holiday'):'Public holiday: '+HOL[hs[0]])+'\n':'')+(b.E.length?plural(b.E.length,'request')+', '+H(b.tot)+(cp?' ('+pct(b.tot,cp)+' of the team’s '+(weekly?'week':'day')+')':'')+'\n'+typeTip(b.E):b.s>today()?'Still to come':'Nothing logged');
    if(off&&!b.E.length)return `<div class="c hol" role="img" aria-label="${esc(t.replace(/\n/g,', '))}" data-tip="${esc(t)}">${n<=10?'<em><span>Holiday</span></em>':''}</div>`;
    return `<button type="button" class="c${off?' hol':''}" tabindex="-1" ${b.E.length?`data-dr="${dr(name,l=>l.date>=b.s&&l.date<=b.end)}"`:'disabled'} aria-label="${esc(t.replace(/\n/g,', '))}" data-tip="${esc(t)}">${typeParts(b.E).filter(p=>p.m).map(p=>`<i style="height:calc(${p.m/ymax*100}% - 2px);background:var(${p.t.v})"></i>`).join('')}${b.tot&&(n<=7||b.tot===top)?`<span class="v" style="bottom:${b.tot/ymax*100}%">${H(b.tot)}</span>`:''}</button>`}).join('')}</div>${caps}<div class="capl" style="bottom:${capM/ymax*100}%"><span>before leave · full team ${weekly?'week':'day'} ${H(capM)} (${INTERNAL.length} people × ${weekly?40:8}h)${weekly&&bs.some(b=>holidaysIn(b.s,b.end).length)?', less in holiday weeks':''}</span></div></div>
  <div class="cx" aria-hidden="true">${bs.map((b,i)=>`<span class="${b.s<=today()&&today()<=b.end?'td':''}">${esc(lab(b,i))}</span>`).join('')}</div>`;
}

/* unplanned */
const TSVH=['Date','Ticket no.','Ticket link','Type','Description','Handled by','Minutes spent','Hours spent','Story points','Urgent','Request time','Requested by','Status','Delayed ticket no.','Delayed ticket link','Root cause / notes','App fix could remove it?'];
const cell=v=>String(v??'').replace(/[\t\r\n]+/g,' ');
$('copyLog').addEventListener('click',async()=>{
  const all=await completeLogs();
  if(!all)return;
  const L=[...all].sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  const rows=L.map(l=>{const d=pd(l.date);return[`${d.getMonth()+1}/${d.getDate()}/${d.getFullYear()}`,l.ticket,l.ticket?'#'+l.ticket:'',l.type,l.desc,l.originalLabel??l.by,l.minutes,(l.minutes/60).toFixed(1),l.sp??'',l.urgent?'TRUE':'FALSE',l.reqTime,l.reqBy,l.status,l.delayed,l.delayed?'#'+l.delayed:'',l.notes,l.appFix].map(cell).join('\t')});
  try{await navigator.clipboard.writeText([TSVH.join('\t'),...rows].join('\n'));toast(`Copied ${rows.length} rows. Paste into the Log tab.`)}catch{toast('Copy was blocked by the browser')}});
let sheetLoader;
function prepareWorkbook(){
  if(window.XLSX||!window.MarvelExporter?.buildTicketsWorkbook)return Promise.resolve();
  return sheetLoader??=new Promise(resolve=>{
    const script=document.createElement('script');
    script.onload=resolve;
    script.onerror=()=>{sheetLoader=null;resolve()};
    script.src='vendor/xlsx.full.min.js';
    document.head.append(script);
  });
}
$('exportLog').addEventListener('click',async()=>{
  if(!window.MarvelExporter){toast('Export helper failed to load');return}
  const session=dateSession,range=session?.window;
  const [all]=await Promise.all([completeLogs(),prepareWorkbook()]);
  if(!all||session!==dateSession||range!==dateSession?.window||!canLog)return;
  const L=filteredLogs(all);
  const res=window.MarvelExporter.exportUnplannedExcel({
    filtered:L,all,from:rFrom,to:rTo,isFiltered:L.length!==all.length,
    rmBase:RM,types:TYPES,reportLabel,internalPeople:[...new Set([...capacity(rFrom,rTo).people.map(p=>p.name),...L.map(l=>l.by)])],longQ,capacity:leaveState==='ready'?capacity(rFrom,rTo):null
  });
  if(!res.exported){toast('Nothing to export for this filter');return}
  toast(`Exported ${res.rowCount} rows to <i>${esc(res.filename)}</i>${res.format==='csv'?' (CSV fallback)':''}`);
});
async function completeBoard(){
  if(!canBoard)return null;
  const rows=await boardSession.complete();
  return canBoard?rows:null;
}
async function exportTickets(){
  if(!window.MarvelExporter){toast('Export helper failed to load');return}
  const {blockedOnly,dueOnly,stageFilter}=boardController.filters();
  const owner=pic,development=devOnly,onlyBlocked=blockedOnly,onlyDue=dueOnly,onlyStage=stageFilter;
  const session=boardSession.current();
  const [board]=await Promise.all([completeBoard(),prepareWorkbook()]);
  if(!board||view!=='board'||session!==boardSession.current()||!canBoard)return;
  const list=board.filter(t=>!owner||t.pic===owner);
  const rank={blocked:0,due:1,fresh:2,wait:3,done:4};
  const stages=STAGES.filter(s=>!development||s.kind==='dev');
  const active=[];
  for(const s of stages){
    const cs=list.filter(t=>!isClosed(t)&&t.status===s.k&&(!onlyStage||onlyStage===t.status)&&(!onlyBlocked||t.blocked)&&(!onlyDue||health(t)==='due')).sort((a,b)=>rank[health(a)]-rank[health(b)]||((since(b.updatedOn)??99)-(since(a.updatedOn)??99)));
    active.push(...cs);
  }
  const archived=list.filter(isClosed);
  const healthLabels=Object.fromEntries(Object.entries(HEALTH).map(([k,v])=>[k,v.l]));
  const res=window.MarvelExporter.exportTicketsExcel({
    active,archived,todayStr:today(),rmBase:RM,
    stageLabel:slabel,healthOf:health,healthLabels,teamOf:n=>person(n).team||''
  });
  if(!res.exported){toast('Nothing to export for this filter');return}
  toast(`Exported ${res.rowCount} tickets to <i>${esc(res.filename)}</i>${res.format==='csv'?' (CSV fallback)':''}`);
}
async function copyTickets(){
  const board=await completeBoard();
  if(!board||view!=='board')return;
  const rows=board.map(t=>['#'+t.no,t.title,t.pic,t.team||person(t.pic).team||'',slabel(t.status),t.blocked?'TRUE':'FALSE',t.kendala,t.update,t.updatedOn||'',HEALTH[health(t)]?.l||'Closed'].map(cell).join('\t'));
  try{await navigator.clipboard.writeText([['Ticket #','Title','PIC','Team','Stage','Blocked?','Kendala','Latest Update','Last check-in','Health'].join('\t'),...rows].join('\n'));toast(`Copied ${rows.length} tickets`)}catch{toast('Copy was blocked by the browser')}}

/* pulse */
const heatLv=(v,mx)=>Math.min(4,Math.max(1,Math.ceil(v/mx*4)));
const heat=lv=>`background:var(--h${lv});color:var(--hi${lv})`;
const ramp=w=>`<div class="ramp">Fewer ${w} <i class="z"></i>${[1,2,3,4].map(i=>`<i style="background:var(--h${i})"></i>`).join('')} More</div>`;
function peopleHeat(L,wd){
  const available=new Map(capacity(rFrom,rTo).people.map(p=>[p.name,p.available]));
  const names=[...new Set([...available.keys(),...L.map(l=>l.by).filter(Boolean)])];
  if(!names.length)return '<p>No members in this period.</p>';
  const rows=names.map(p=>{const E=L.filter(l=>l.by===p);return{p,E,m:sum(E),parts:typeParts(E)}}).sort((a,b)=>b.m-a.m),mx=Math.max(1,...rows.flatMap(r=>r.parts.map(x=>x.m))),tot=sum(L);
  return `<p class="lead"><b>${esc(reportLabel(rows[0].p))}</b> handled the most: ${H(rows[0].m)}, or ${pct(rows[0].m,tot)} of the total.</p>
  <table class="hp"><thead><tr><th></th>${TYPES.map(t=>`<th scope="col" title="${t.n}" aria-label="${t.n}"><i class="dot" style="background:var(${t.v})"></i><span class="fullType">${t.s}</span><span class="compactType">${({'Patching':'Patch','Prod case':'Prod','Regulatory':'Reg.'})[t.s]||t.s}</span></th>`).join('')}<th class="tot">Total</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row">${r.E.length?`<button type="button" class="lk" data-dr="${dr('Handled by '+r.p,l=>l.by===r.p)}">${esc(reportLabel(r.p))}</button>`:esc(reportLabel(r.p))}</th>${r.parts.map(({t,m})=>{const n=r.E.filter(l=>l.type===t.n).length,nm=r.p+', '+t.n.toLowerCase();return m?`<td><button type="button" style="${heat(heatLv(m,mx))}" data-dr="${dr(nm,l=>l.by===r.p&&l.type===t.n)}" aria-label="${esc(nm)}, ${H(m)}" data-tip="${esc(nm+'\n'+plural(n,'request')+', '+H(m))}">${H(m)}</button></td>`:'<td class="z"></td>'}).join('')}<td class="tot">${H(r.m)}${available.get(r.p)?`<small>${pct(r.m,available.get(r.p))} of ${H(available.get(r.p))}</small>`:''}</td></tr>`).join('')}</tbody></table>${ramp('hours')}
  <p class="unote">Percentages use each person’s available hours.</p>`}
const reqKey=l=>(l.reqBy||'').trim().toLowerCase();
// the same job logged twice often differs only by a policy or ticket number
const jobKey=l=>{const k=String(l.desc||'').toLowerCase().replace(/\S*\d\S*/g,' ').replace(/[^\p{L}]+/gu,' ').trim();return k.length>3?k:String(l.desc||'').toLowerCase().trim()};
function groupBy(L,key){const g=new Map();L.forEach(l=>{const k=key(l);if(!g.has(k))g.set(k,{k,E:[]});g.get(k).E.push(l)});return[...g.values()].map(r=>({...r,m:sum(r.E)})).sort((a,b)=>b.m-a.m||b.E.length-a.E.length)}
const commonest=a=>{const c={};a.forEach(x=>c[x]=(c[x]||0)+1);return Object.keys(c).sort((x,y)=>c[y]-c[x])[0]};
function requesterTable(L){
  const G=groupBy(L,reqKey).map(r=>({...r,n:r.k?commonest(r.E.map(l=>l.reqBy.trim())):'No name given'})),top=G.slice(0,8),rest=G.slice(8),max=G[0].m||1;
  const tr=(name,E,m,d)=>`<tr><td><button type="button" class="lk" data-dr="${d}">${esc(name)}</button></td><td data-tip="${esc(name+'\n'+typeTip(E))}">${bars(E,max)}</td><td class="n">${H(m)}</td><td class="n sub">${E.length}</td></tr>`;
  const ks=new Set(rest.map(r=>r.k)),RE=rest.flatMap(r=>r.E);
  return `<table class="tb"><thead><tr><th style="width:30%">Requester</th><th style="width:42%"></th><th class="n">Hours</th><th class="n">Requests</th></tr></thead><tbody>${top.map(r=>tr(r.n,r.E,r.m,dr(r.k?'Requested by '+r.n:'No requester name',l=>reqKey(l)===r.k))).join('')}${rest.length?`<tr><td><button type="button" class="lk" data-dr="${dr(plural(rest.length,'other requester'),l=>ks.has(reqKey(l)))}">${plural(rest.length,'other')}</button></td><td></td><td class="n">${H(sum(RE))}</td><td class="n sub">${RE.length}</td></tr>`:''}</tbody></table>`}
const FIXES=['Yes','Maybe','No'];
const fixAnswer=E=>{const a=FIXES.find(a=>E.some(l=>l.appFix===a)),n=E.filter(l=>l.appFix===a).length;return a?n<E.length?`${a} (${n} of ${E.length})`:a:''};
// a job whose only answers are No isn't a candidate
const fixJobs=L=>groupBy(L,jobKey).filter(r=>(r.E.length>1||r.E[0].appFix==='Yes')&&!fixAnswer(r.E).startsWith('No')).slice(0,7).map(r=>({...r,n:r.E.length>1?commonest(r.E.map(l=>String(l.desc).replace(/\s*\S*\d\S*/g,' ').replace(/\s+/g,' ').trim()||l.desc)):r.E[0].desc,fix:fixAnswer(r.E)}));
function fixTable(L){
  const J=fixJobs(L),yes=L.filter(l=>l.appFix==='Yes'),none=L.filter(l=>!l.appFix);
  return `<p class="lead">${yes.length?`<b>${H(sum(yes))}</b> is marked as work an app fix could remove.`:'No request is marked as work an app fix could remove.'}${none.length?` ${none.length} of ${plural(L.length,'request')} <span style="white-space:nowrap"><button type="button" class="lk" data-dr="${dr('App fix not answered',l=>!l.appFix)}">have no answer yet</button>.</span>`:''}</p>
  ${J.length?`<table class="tb"><thead><tr><th>Job</th><th class="n">Times</th><th class="n">Hours</th><th class="n">App fix?</th></tr></thead><tbody>${J.map(r=>`<tr><td><button type="button" class="lk" data-dr="${dr(r.n,l=>jobKey(l)===r.k)}">${esc(r.n)}</button></td><td class="n sub">${r.E.length}</td><td class="n">${H(r.m)}</td><td class="n sub">${r.fix||'Not answered'}</td></tr>`).join('')}</tbody></table><p class="note unote">Jobs logged more than once, or marked Yes, by hours. Jobs marked No are left out. Numbers in the description are ignored when matching.</p>`:'<div class="nodata">No repeated job to fix in this period.</div>'}`}
function arrivals(L){
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],full=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const slot=l=>{const h=parseInt(l.reqTime,10);return h<8?0:h>17?11:h-7},dow=l=>(pd(l.date).getDay()+6)%7;
  const E=L.filter(l=>l.reqTime&&l.date);
  if(!E.length)return '<div class="nodata">Add request times when logging to see this.</div>';
  const slots=['Before 8',...Array.from({length:10},(_,i)=>pad(i+8)),'After 18'],long=s=>s===0?'before 08:00':s===11?'from 18:00':`${pad(s+7)}:00–${pad(s+7)}:59`;
  const g={};let mx=3;E.forEach(l=>{const k=dow(l)+'|'+slot(l);(g[k]=g[k]||[]).push(l);mx=Math.max(mx,g[k].length)});
  const byH=slots.map((_,s)=>E.filter(l=>slot(l)===s).length),work=byH.slice(1,11),pk=work.indexOf(Math.max(...work)),out=E.filter(l=>dow(l)>4||[0,11].includes(slot(l))).length;
  const rows=days.map((_,i)=>i).filter(i=>i<5||E.some(l=>dow(l)===i));
  return `<p class="lead">${work[pk]?`Most came between <b>${pad(pk+8)}:00 and ${pad(pk+9)}:00</b> (${work[pk]} of ${E.length}). `:''}${out||'None'} came outside working hours (08:00–18:00, Monday to Friday).${E.length<L.length?` ${L.length-E.length} had no time.`:''}</p>
  <table class="ar"><thead><tr><th></th>${slots.map((s,i)=>`<th scope="col">${i===0?'&lt;8':i===11?'18+':s}</th>`).join('')}</tr></thead><tbody>${rows.map(d=>`<tr><th scope="row">${days[d]}</th>${slots.map((_,s)=>{const c=g[d+'|'+s];if(!c)return '<td class="z"></td>';const lv=heatLv(c.length,mx),nm=full[d]+' '+long(s);return `<td><button type="button" style="${heat(lv)}" data-dr="${dr(nm,l=>!!l.reqTime&&dow(l)===d&&slot(l)===s)}" aria-label="${nm}, ${plural(c.length,'request')}" data-tip="${esc(nm+'\n'+plural(c.length,'request')+', '+H(sum(c)))}">${c.length}</button></td>`}).join('')}</tr>`).join('')}</tbody></table>${ramp('requests')}`}
function stopDelayed(){
  delayed?.stop?.();
  delayed=null;
}
function delayedTable(L){
  const G=groupBy(L.filter(l=>l.delayed),l=>l.delayed);
  const numbers=G.slice(0,8).map(r=>r.k).filter(no=>!tickets.some(t=>t.no===no||t.id===no));
  const key=JSON.stringify(numbers);
  if(delayed?.key!==key){
    stopDelayed();
    if(canBoard&&numbers.length){
      const state=delayed={key,rows:[]};
      state.stop=db.watchTicketNumbers(numbers,rows=>{
        if(delayed!==state)return;
        state.rows=rows;
        render();
      },()=>{if(delayed===state){state.rows=[];render()}});
    }
  }
  const linked=tickets.concat(delayed?.rows.map(ticketRow)||[]);
  if(!G.length)return '<div class="nodata">No entry names a delayed ticket. Fill in “Sprint ticket it delayed” when logging.</div>';
  return `<table class="tb"><thead><tr><th>Sprint ticket</th><th class="n">Interruptions</th><th class="n">Hours</th></tr></thead><tbody>${G.slice(0,8).map(r=>{const t=linked.find(x=>x.no===r.k||x.id===r.k);return `<tr><td><button type="button" class="lk" data-dr="${dr('Delayed #'+r.k,l=>l.delayed===r.k)}">#${esc(r.k)}${t?' '+esc(t.title):''}</button>${t?`<div class="unote">${esc(slabel(t.status))}, ${esc(pname(t.pic))}</div>`:''}</td><td class="n sub">${r.E.length}</td><td class="n">${H(r.m)}</td></tr>`}).join('')}</tbody></table>${G.length>8?`<p class="unote">${G.length-8} more tickets, ${H(sum(G.slice(8).flatMap(r=>r.E)))}.</p>`:''}`}
$('copyManagement').addEventListener('click',async()=>{
  if(view!=='pulse'||!canBoard||!canLog)return;
  const from=rFrom,to=rTo;
  const board=await completeBoard();
  if(!board||view!=='pulse'||!canLog||!logReady||from!==rFrom||to!==rTo)return;
  const text=window.MarvelReports.managementSummary(board,periodFacts(),from,to,
    {boardHealth,ARCH,today,plural,H,leaveState,pct,typeParts,sum});
  try{await navigator.clipboard.writeText(text);toast('Management summary copied')}
  catch{toast('Copy was blocked by the browser')}
});
$('copySum').addEventListener('click',async()=>{
  const f=periodFacts(),{L,min,cap}=f,ln=(t,a)=>a.length?['',t,...a.map(x=>'- '+x)]:[];
  const txt=[`Unplanned work, ${dspan(rFrom,rTo)}`,`${H(min)} from ${plural(L.length,'request')}, ${leaveState!=='ready'?'leave unavailable.':cap?`${pct(min,cap)} of team time (${H(cap)}).`:'0h available.'}`,...(paceFacts(f)?['Pace: '+paceText(paceFacts(f))+'.']:[]),compareText(f),
    ...ln('By kind',typeParts(L).filter(p=>p.m).map(p=>`${p.t.n}: ${H(p.m)} (${pct(p.m,min)})`)),
    ...ln('By person',groupBy(L,l=>reportLabel(l.by)).map(r=>`${r.k}: ${H(r.m)}`)),
    ...ln('Top requesters',groupBy(L,reqKey).slice(0,5).map(r=>`${r.k?commonest(r.E.map(l=>l.reqBy.trim())):'No name given'}: ${H(r.m)}, ${plural(r.E.length,'request')}`)),
    ...ln('Fix first',fixJobs(L).slice(0,5).map(r=>`${r.n}: ${r.E.length}×, ${H(r.m)}, app fix: ${r.fix||'not answered'}`)),
    ...(f.long.length?['',`Not counted: ${plural(f.long.length,'item')} over 8h (${H(sum(f.long))}).`]:[])].filter((x,i)=>x||i>3).join('\n');
  try{await navigator.clipboard.writeText(txt);toast('Summary copied')}catch{toast('Copy was blocked by the browser')}});
function dotMap(){
  const act=tickets.filter(t=>!isClosed(t));
  const ppl=PEOPLE.filter(p=>act.some(t=>t.pic===p.n));
  if(!ppl.length)return '<div class="nodata">No tickets on the board.</div>';
  return `<div class="dm" style="grid-template-columns:minmax(90px,130px) repeat(${STAGES.length},minmax(64px,1fr))"><span></span>${STAGES.map(s=>`<span class="h ${s.kind==='wait'?'wait':''}">${esc(s.l||s.k)}</span>`).join('')}
  ${ppl.map(p=>`<span class="rl" style="display:flex;gap:6px;align-items:center">${av(p.n)}${esc(p.s||p.n)}</span>${STAGES.map(s=>{const ts=act.filter(t=>t.pic===p.n&&t.status===s.k);return `<span class="cell ${s.kind==='wait'?'wait':''}">${ts.map(t=>{const h=health(t);return `<button class="tk ${h}" style="background:${HEALTH[h].c}" data-id="${esc(t.id)}" aria-label="${esc('#'+t.no+' '+HEALTH[h].l)}" data-tip="${esc('#'+t.no+' '+t.title+'\n'+HEALTH[h].l+' · '+hText(t,h))}"></button>`}).join('')}</span>`}).join('')}`).join('')}</div>
  <div class="leg">${['fresh','due','wait','blocked'].map(k=>`<span><i class="dot ${k}" style="background:${HEALTH[k].c}"></i>${HEALTH[k].l}</span>`).join('')}<span class="muted">Hatched columns = waiting on someone else. Tap a dot to open the ticket.</span></div>`}
// Reviewers load a snapshot on demand. A session change invalidates pending pages.
let sprint=null,monthly=false;
function resetSprint(){
  sprint=null;
  $('sprintReport').hidden=true;
  monthly=false;
  $('sprintData').replaceChildren();
  $('sprintStatus').textContent='';
}
function canReport(){return reviewQueue!==null&&canBoard&&canLog&&grants?.pulse}
$('loadSprint').addEventListener('click',async()=>{
  if(!canReport()||sprint?.loading)return;
  const previous=sprint?.checkpoint;
  const state=sprint={loading:true,checkpoint:previous};
  const current=()=>sprint===state&&canReport();
  renderSprint();
  try{
    const next=await SprintReport.refresh(previous,(...args)=>db.activityPage(...args),norm,current);
    if(!current())return;
    state.checkpoint=next;
    state.changes=Array.from(next.moves.values());
    state.time=new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  }catch{
    if(!current())return;
    state.error=true;
  }
  state.loading=false;
  if(view==='pulse')render();
});
$('trendWeek').onclick=()=>{monthly=false;renderSprint()};
$('trendMonth').onclick=()=>{monthly=true;renderSprint()};

function renderSprint(){
  if(!canReport()){resetSprint();return}
  $('sprintReport').hidden=false;
  const ready=sprint?.time;
  $('loadSprint').disabled=!!sprint?.loading;
  $('loadSprint').textContent=ready?'Refresh history':sprint?.error?'Retry':'Load report';
  $('trendPeriod').hidden=!ready;
  $('trendWeek').setAttribute('aria-pressed',!monthly);
  $('trendMonth').setAttribute('aria-pressed',monthly);
  const output=$('sprintData'),status=$('sprintStatus');
  output.replaceChildren();
  if(!ready){
    status.textContent=sprint?.error?'Could not load ticket history. Try again.':sprint?.loading?'Reading activity history…':
      'Delivery trends, cycle time and delays.';
    return;
  }
  const elapsed=(start,end)=>workdaysFrom(start,shift(end,-1));
  const byId=sprint.checkpoint.byId;
  const {deliveries,stages}=SprintReport.analyze(sprint.changes,byId,rFrom,rTo,elapsed);
  const series=SprintReport.series(deliveries,rFrom,rTo,monthly);
  const peak=series.reduce((n,b)=>Math.max(n,b.count),1);
  const people=new Map();
  for(const row of deliveries){
    if(!people.has(row.person))people.set(row.person,[]);
    people.get(row.person).push(row);
  }
  function average(rows){
    const measured=rows.filter(r=>r.cycle!==null);
    return measured.length?(measured.reduce((n,r)=>n+r.cycle,0)/measured.length).toFixed(1)+'d':'—';
  }
  const measured=deliveries.filter(d=>d.cycle!==null).length;
  const {cap,min}=periodFacts(),remaining=cap-min;
  const metric=(label,value,detail)=>`<div><span class="muted">${label}</span><strong>${value}</strong><small>${detail}</small></div>`;
  const slow=stages.filter(s=>s.slow.size>=2);
  status.textContent=`${rFrom} – ${rTo} · History loaded at ${sprint.time}. Refresh after ticket changes.`;
  output.innerHTML=`<div class="sprintMetrics">
    ${metric('Delivered',deliveries.length,'First recorded completion')}
    ${metric('Average cycle',average(deliveries),measured+' of '+deliveries.length+' measured')}
    ${metric('Recurring delays',slow.length,'Stages with 2+ slow tickets')}
    ${metric(remaining<0?'Over capacity':'Left for sprint',leaveState==='ready'?H(Math.abs(remaining)):'—',H(min)+' unplanned') }
    </div>
    <div class="pg">
      <section><h3>Delivery trend</h3><p class="unote">${monthly?'Calendar month':'Week starting Monday'} · Selected dates only</p>
        <div class="trendRows">${series.slice().reverse().map(b=>`<div><span>${b.key}</span><span class="bars trk"><i style="width:${100*b.count/peak}%;background:var(--good)"></i></span><b>${b.count}</b></div>`).join('')}</div>
      </section>
      <section><h3>By developer</h3><p class="unote">Assigned at completion</p>
        ${people.size?`<table class="tb"><thead><tr><th>Developer</th><th class="n">Delivered</th><th class="n">Avg cycle</th></tr></thead><tbody>
        ${[...people].sort((a,b)=>b[1].length-a[1].length).map(([name,rows])=>`<tr><td>${esc(name)}</td><td class="n">${rows.length}</td><td class="n">${average(rows)}</td></tr>`).join('')}</tbody></table>`:'No recorded completions in this period.'}
      </section>
    </div>
    ${deliveries.length?`<details class="unote" style="margin-bottom:24px">
      <summary>View ${plural(deliveries.length,'delivered ticket')}</summary>
      <div style="overflow:auto"><table class="tb"><thead><tr><th>Ticket</th><th>Developer</th><th>Delivered</th><th class="n">Cycle</th></tr></thead><tbody>
      ${deliveries.slice().reverse().map(d=>{
        const t=byId.get(d.id);
        return `<tr><td><a href="${RM+encodeURIComponent(t.no||d.id)}" target="_blank" rel="noopener noreferrer">#${esc(t.no||d.id)}</a> ${esc(t.title)}</td>
          <td>${esc(d.person)}</td><td>${esc(d.date)}</td><td class="n">${d.cycle===null?'Unknown start':d.cycle+'d'}</td></tr>`;
      }).join('')}</tbody></table></div>
    </details>`:''}
    <h3>Time in stage</h3>
    <p class="unote">Visits ending in this period. A slow ticket spent at least 3 working days in one visit.</p>
    ${stages.length?`<table class="tb"><thead><tr><th>Stage</th><th class="n">Visits</th><th class="n">Average</th><th class="n">Slow tickets</th></tr></thead><tbody>
    ${stages.map(s=>`<tr><td>${esc(s.name)}</td><td class="n">${s.count}</td><td class="n">${(s.total/s.count).toFixed(1)}d</td><td class="n" style="${s.slow.size>=2?'color:var(--warn-ink);font-weight:600':''}">${s.slow.size}</td></tr>`).join('')}</tbody></table>`:'No recorded stage exits with known start dates.'}
    <details class="unote"><summary>How these figures are calculated</summary>
      Each ticket counts once when it first moves to Complete or Closed. Deleted tickets and tickets created already complete are excluded.
      Cycle time starts at the first known On Development entry. Missing starts are excluded from averages.
      Durations count weekdays before the exit date, excluding public holidays. Same-day changes take zero days.
      History before Activity was enabled may be missing. Remaining sprint capacity is available team time minus counted unplanned hours. Actual sprint effort is not logged.
    </details>`;
}

function renderPulse(){
  renderSprint();
  if(!canLog){$('pgrid').innerHTML='';return}
  const L=counted(inRange(rFrom,rTo));
  if(!L.length){stopDelayed();$('pgrid').innerHTML=logReady?'<div class="empty" style="grid-column:1/-1">Nothing counted in this period. Choose a longer one above.</div>':'';return}
  const weekly=(pd(rTo)-pd(rFrom))/864e5>35,u=weekly?'week':'day';
  const bs=buckets(rFrom,rTo,weekly).map(b=>({...b,m:sum(L.filter(l=>l.date>=b.s&&l.date<=b.end))})),pk=bs.reduce((a,b)=>b.m>a.m?b:a);
  const peak=`Busiest: <b>${weekly?'week of '+esc(pk.lab):esc(fd(pk.s))}</b>, ${H(pk.m)}${colCap(pk,weekly)?`, or ${pct(pk.m,colCap(pk,weekly))} of the team’s ${H(colCap(pk,weekly))} that ${u}`:''}.`;
  $('pgrid').innerHTML=`<section class="panel w8"><h2>Hours by ${u}</h2><p class="muted">Select a bar to open the matching work log.</p><p class="lead">${peak}</p>${colChart(L,rFrom,rTo,weekly)}<div class="leg">${TYPES.map(t=>`<span><i class="dot" style="background:var(${t.v})"></i>${t.n}</span>`).join('')}${avgPace(L,rFrom,rTo,weekly)?`<span><i class="ln"></i>Average pace ${H(avgPace(L,rFrom,rTo,weekly))} a ${weekly?'5-day week':'working day'}</span>`:''}${!weekly&&holidaysIn(rFrom,chartEnd()).length?'<span><i class="hsw"></i>Public holiday</span>':''}</div></section>
  <section class="panel w4"><h2>Hours by person</h2>${peopleHeat(L,workdaysFrom(rFrom,rTo))}</section>
  <section class="panel"><h2>Hours by requester</h2>${requesterTable(L)}</section>
  <section class="panel"><h2>Recurring requests</h2>${fixTable(L)}</section>
  <section class="panel"><h2>Request times</h2>${arrivals(L)}</section>
  <section class="panel"><h2>Delayed sprint tickets</h2>${delayedTable(L)}</section>`;
  $('pgrid').querySelector('.cc button.c:not(:disabled)')?.setAttribute('tabindex','0');
}
$('pgrid').addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||!e.target.matches('.cc button.c')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const c=[...document.querySelectorAll('.cc button.c:not(:disabled)')],i=c.indexOf(e.target),n=c[e.key==='Home'?0:e.key==='End'?c.length-1:Math.max(0,Math.min(c.length-1,i+(e.key==='ArrowLeft'?-1:1)))];e.preventDefault();e.target.tabIndex=-1;n.tabIndex=0;n.focus()});
$('pgrid').addEventListener('click',e=>{const d=e.target.closest('.tk');if(d)openT(d.dataset.id)});

/* Reviewer history. Keep the cursor and results scoped to this sign-in. */
let activity=null;
const activityTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'medium'});
const fieldNames={no:'Ticket number',pic:'Assigned to',by:'Handled by',desc:'Description',reqBy:'Requested by',
  reqTime:'Request time',longOk:'Hours confirmed',appFix:'App fix',sp:'Story points',kendala:'Blocker',
  update:'Update note',statusSince:'Stage since',updatedOn:'Last check-in',createdOn:'Created on'};
function activityValue(v){
  if(v===undefined)return '<i class="muted">Absent</i>';
  if(v===null||v==='')return '<i class="muted">Empty</i>';
  if(typeof v==='boolean')return v?'Yes':'No';
  return esc(typeof v==='object'?JSON.stringify(v):v);
}
function activityItem(e,latest){
  const before=e.before||{},after=e.after||{},item=e.after||e.before;
  const action=e.undoOf?'Undone':e.restoredFrom?'Restored':!e.before?'Added':!e.after?'Deleted':'Edited';
  const title=e.kind==='tickets'?`Ticket #${item.no||e.recordId} · ${item.title||''}`:`Unplanned work · ${item.date||''} · ${item.desc||e.recordId}`;
  const recovery=action!=='Deleted'?'':latest?
    `<details class="restorePreview"><summary>Preview restoration</summary>
      <p>Restores the original ID and values below. If the record changed, the restore will stop.</p>
      <dl>${Object.entries(before).filter(([k])=>!['ts','updatedAt','revision'].includes(k)).map(([k,v])=>
        `<dt>${esc(Object.hasOwn(fieldNames,k)?fieldNames[k]:k)}</dt><dd>${activityValue(v)}</dd>`).join('')}</dl>
      <button type="button" class="btn pri" data-restore="${esc(e.id)}">Restore ${e.kind==='tickets'?'ticket':'work log'}</button></details>`:
    '<span class="muted">A newer version exists in Activity.</span>';
  const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>
    k!=='memberId'&&k!=='revision'&&k!=='updatedAt'&&k!=='ts'&&JSON.stringify(before[k])!==JSON.stringify(after[k]));
  const fields=keys.map(k=>`<div class="field"><b>${esc(Object.hasOwn(fieldNames,k)?fieldNames[k]:k)}</b><span>${activityValue(before[k])}</span><span>${activityValue(after[k])}</span></div>`).join('');
  const html=`<details data-event="${esc(e.id)}"><summary><strong class="${action.toLowerCase()}">${action}</strong> ${esc(title)}
    <span>${esc(e.email)} · ${activityTime.format(e.at.toDate())} WIB</span></summary>
    <div class="fields">${fields?`<div class="field muted"><b>Field</b><b>Before</b><b>After</b></div>${fields}`:'<p>Saved without changing any visible fields.</p>'}
    <div class="bar"><span class="muted">Record ID · ${esc(e.recordId)}</span>${recovery}</div></div></details>`;
  return {html,action,kind:e.kind,id:e.id,title,search:[e.email,e.recordId,title,JSON.stringify(before),JSON.stringify(after)].join(' ').toLowerCase()};
}
function showActivity(){
  if(!activity||!reviewQueue)return;
  const query=$('activityFind').value.trim().toLowerCase(),kind=$('activityKind').value,action=$('activityAction').value;
  const rows=activity.rows.filter(r=>(!kind||kind===r.kind)&&(!action||action===r.action)&&r.search.includes(query));
  $('activityCount').textContent=activity.error?'Could not load activity. Try again.':activity.loading?'Loading activity…':
    activity.rows.length?`${rows.length} of ${activity.rows.length} loaded changes`:'No changes recorded yet.';
  const expanded=new Set([...$('activityRows').querySelectorAll('[data-event][open]')].map(el=>el.dataset.event));
  $('activityRows').innerHTML=rows.map(r=>r.html).join('');
  for(const item of $('activityRows').children)item.open=expanded.has(item.dataset.event);
  if(activity.cursor&&!activity.loading&&!activity.error)$('activityCount').textContent+=' · Filtering loaded events only. Load older activity to search further.';
  $('activityMore').hidden=!activity.cursor;
  $('activityMore').disabled=$('activityRefresh').disabled=activity.loading||activity.restoring;
  for(const button of $('activityRows').querySelectorAll('[data-restore]'))button.disabled=activity.loading||activity.restoring;
}
async function loadActivity(older=false){
  if(!reviewQueue||activity?.loading||activity?.restoring)return;
  const state=activity=older?activity:{rows:[],cursor:null,seen:new Set(),restoring:false};
  state.loading=true;state.error=false;showActivity();
  try{
    const page=await db.activityPage(state.cursor);
    if(activity!==state)return;
    // Determine the newest event before applying filters, including across pages.
    for(const event of page.events){
      const key=event.kind+'/'+event.recordId;
      state.rows.push(activityItem(event,!state.seen.has(key)));
      state.seen.add(key);
    }
    state.cursor=page.cursor;
  }catch{state.error=true}
  finally{state.loading=false;if(activity===state)showActivity()}
}
$('activityRows').addEventListener('click',async e=>{
  const button=e.target.closest('[data-restore]'),state=activity;
  if(!button||!reviewQueue||!state||state.loading||state.restoring)return;
  const row=state.rows.find(r=>r.id===button.dataset.restore);
  if(!row||!button.closest('.restorePreview')?.open||!confirm(`Restore ${row.title}?\n\nThis brings back the original ID and all values shown here.`))return;
  state.restoring=true;
  button.disabled=$('activityRefresh').disabled=$('activityMore').disabled=true;
  button.textContent='Restoring…';
  try{
    await db.restoreActivity(row.id);
    if(activity!==state)return;
    toast(row.kind==='tickets'?'Ticket restored':'Work log restored to its original date');
  }catch(err){
    if(activity!==state)return;
    if(err?.code!=='restore-conflict'){
      state.restoring=false;showActivity();
      toast('Could not restore. Refresh Activity and try again.');return;
    }
    toast('This deletion is no longer current. Nothing was overwritten.');
  }
  state.restoring=false;
  loadActivity();
});
$('activityMore').onclick=()=>loadActivity(true);
$('activityRefresh').onclick=()=>loadActivity();
for(const id of ['activityFind','activityKind','activityAction'])$(id).oninput=showActivity;

/* data */
function teardownSubs(){
  ops?.reset();
  toolsUI?.reset();
  plannerUI?.reset();
  workspace?.reset();
  boardController.reset();
  $('ownerQuery').value='';showBreakdown=false;
  $('boardMessage').textContent='';
  toggleTools('Filters',false);toggleTools('More',false);
  stopArchive();stopDelayed();
  $('archivePanel').open=false;
  clearUndo();
  clearReminders();
  resetSprint();
  leave=[];leaveState='loading';
  leaveRequest=leaveResult=null;showLeaveResult();
  $('saveLeave').disabled=false;$('saveLeave').textContent='Apply';
  $('leaveForm').reset();$('capacityPlan').open=false;
  $('capacityRows').replaceChildren();$('leaveList').replaceChildren();
  $('capacityTitle').textContent=$('capacityNote').textContent='';
  activity=null;
  $('activityRows').replaceChildren();
  $('activityCount').textContent='';
  $('activityFind').value=$('activityKind').value=$('activityAction').value='';
  unsubs.forEach(u=>{try{u()}catch{}});
  unsubs=[];
  $('shortcutDialog').close();
  $('memberDialog').close();memberEdit=null;teamState='ready';linkedMember=null;
  $('memberForm').reset();$('memberHistory').textContent='';
  editLog=editT=null;
  applyRoster({version:0,entries:{}});
  ticketEditor.reset();
  $('findTicket').value='';
  $('logOptions').setAttribute('aria-expanded','false');
  $('matchCount').textContent='';
  grants=null;resetComposer();openForm(!!splitLog?.matches);
  $('archiveSearch').value='';
  $('archiveCount').textContent='';
  renderEntries(null);
  for(const id of ['ticketRead','boardReport','mobilePerson','closedList','closedSum','reqList','pgrid'])$(id).replaceChildren();
  tip.hidden=true;drill=null;pulseOrigin=null;DR=[];
  tickets=[];logs=[];syncDuplicate();canBoard=null;canLog=null;boardReady=false;logReady=false;
}

function permissionSummary(p){
  return p?'Board '+p.board+' · Work log '+p.unplanned+' · Pulse '+(p.pulse?'view':'none'):'No access';
}
function accessRow(r){
  const current=accessFor(r),p=current||presets['Board viewer'];
  const preset=Object.keys(presets).find(k=>Object.keys(p).every(t=>presets[k][t]===p[t]));
  const select=(key,name,choices,value)=>`<label>${name}
    <select class="in" name="${key}" aria-label="${name} for ${esc(r.email)}">
      ${choices.map(([v,label])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(label)}</option>`).join('')}
    </select></label>`;
  const levels=[['none','None'],['view','View'],['edit','Edit']];
  return `<div class="access-row" data-uid="${esc(r.uid)}" data-team="${r.team}">
    <strong>${esc(r.email)}<small>${current?'Active':esc(r.status)} · ${esc(permissionSummary(current))}</small></strong>
    ${select('memberId','Default member',[['','Unlinked'],...PEOPLE.filter(m=>m.active||m.id===r.memberId).map(m=>[m.id,m.n+(m.active?'':' (inactive)')])],r.memberId||'')}
    ${select('preset','Preset',[['','Custom'],...Object.keys(presets).map(k=>[k,k])],preset||'')}
    ${select('board','Sprint board',levels,p.board)}
    ${select('unplanned','Unplanned work',levels,p.unplanned)}
    ${select('pulse','Pulse',levels.slice(0,2),p.pulse?'view':'none')}
    <span role="alert" class="reviewError"></span>
    <button class="btn pri" data-action="approve">${current?'Save':'Approve'}</button>
    ${r.status==='denied'?'':`<button class="btn danger" data-action="deny">${current?'Revoke':'Deny'}</button>`}
  </div>`;
}
$('band').addEventListener('change',e=>{
  const row=e.target.closest('.access-row');
  if(!row)return;
  const {preset,board,unplanned,pulse}=Object.fromEntries([...row.querySelectorAll('select')].map(s=>[s.name,s]));
  if(e.target.name==='memberId')return;
  if(e.target===preset){
    const p=presets[preset.value];
    if(p){board.value=p.board;unplanned.value=p.unplanned;pulse.value=p.pulse?'view':'none'}
  }else{
    preset.value='';
    if(unplanned.value==='none')pulse.value='none';
  }
  pulse.disabled=unplanned.value==='none';
});
function renderAccess(b){
  if(reviewQueue){
    const pending=reviewQueue.filter(r=>r.status==='pending').length;
    // Ticket and log snapshots must not reset the reviewer's unsaved selections.
    const rows=new Map([...b.querySelectorAll('.access-row')].map(row=>[row.dataset.uid,row]));
    b.innerHTML=`${memberPanel()}<div class="bhead"><b>Manage access</b><span role="status">${pending} pending</span></div>
      <p>Default member suggests who handled the work. Edit includes deletion.</p>
      ${reviewQueue.map((r,i)=>(i===0||i===pending?`<h3 class="accessGroup">${i<pending?'Awaiting review':'Reviewed accounts'}</h3>`:'')+accessRow(r)).join('')||'<p class="muted">New requests will appear here.</p>'}`;
    b.querySelectorAll('.access-row').forEach((row,i)=>{
      const previous=rows.get(row.dataset.uid);
      if(previous?.record===reviewQueue[i]){
        const old=previous.querySelector('[name=memberId]'),fresh=row.querySelector('[name=memberId]');
        if([...fresh.options].some(o=>o.value===old.value))fresh.value=old.value;
        old.replaceWith(fresh);
        row.replaceWith(previous);
      }
      else{
        row.record=reviewQueue[i];
        row.querySelector('[name=pulse]').disabled=row.querySelector('[name=unplanned]').value==='none';
      }
    });
    return;
  }
}

const session=createSession({
  reset(){teardownSubs();reviewQueue=null},
  record:kind=>window.MarvelDiagnostics?.record(kind),
  change(state){
    const updatingQueue=reviewQueue!==null&&state.queue!==null;
    authState=state.phase;
    authEmail=state.email;
    accessStatus=state.access;
    grants=state.grants;
    linkedMember=state.memberId;
    reviewQueue=state.queue;
    if(grants){
      if(!updatingQueue)subscribeCollections();
      if(reviewQueue)route();
    }else{
      if(accessStatus)boardReady=logReady=true;
      render();
    }
  }
});

$('band').addEventListener('click',async e=>{
  const btn=e.target.closest('button[data-action]');
  if(!btn)return;
  const action=btn.dataset.action;
  const row=btn.closest('.access-row');
  const buttons=(row||btn.parentElement).querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  try{
    if(row){
      const value=name=>row.querySelector(`[name=${name}]`).value;
      const permissions={board:value('board'),unplanned:value('unplanned'),pulse:value('pulse')==='view'};
      if(action==='approve'&&permissions.board==='none'&&permissions.unplanned==='none'){
        toast('Choose at least one tab or revoke access.');return;
      }
      const record=row.record;
      if(!reviewQueue?.includes(record))return;
      const summary=action==='deny'?'No access':permissionSummary(permissions);
      const member=action==='deny'?'Unlinked':row.querySelector('[name=memberId]').selectedOptions[0].textContent;
      const before=PEOPLE.find(p=>p.id===record.memberId)?.n||record.memberId||'Unlinked';
      row.querySelector('.reviewError').textContent='';
      if(!confirm([btn.textContent+' for '+record.email+'?',
        'Current · '+permissionSummary(accessFor(record))+' · '+before,
        'Proposed · '+summary+' · '+member,
        'Edit permission includes deletion.'].join('\n')))return;
      await db.reviewAccess(row.dataset.uid,action==='deny'?null:permissions,row.dataset.team==='true',action==='deny'?null:value('memberId')||null);
      toast('Access updated');
    }
  }catch{
    if(row)row.querySelector('.reviewError').textContent='Change failed. Check the current permissions and retry.';
    else toast('Could not complete this action. Please try again.');
  }finally{buttons.forEach(b=>b.disabled=false)}
});

function subscribeCollections(){
  teamState='loading';
  unsubs.push(db.watchMembers(data=>{
    const first=teamState==='loading';
    applyRoster(data);
    teamState='ready';
    if(first)subscribeWork();else route();
  },()=>{
    for(const stop of unsubs)stop();
    teamState='unavailable';accessStatus='error';window.MarvelDiagnostics?.record('listener');
    canBoard=canLog=false;boardReady=logReady=true;
    route();
  }));
}
// Keep the selected period and its comparison live. All time deliberately
// leaves both listeners unbounded so legacy rows remain available.

function resetDates(){
  const old=dateSession;
  dateSession=null;firstLog='';
  old?.window?.stop.forEach(fn=>fn());
  $('moreHistory').hidden=true;
  $('moreHistory').disabled=false;
}
function beginDates(){
  const session=dateSession={window:null,older:new Map(),cursor:null,done:false};
  unsubs.push(resetDates);
  unsubs.push(db.watchFirstLog(date=>{
    if(session!==dateSession)return;
    firstLog=date;session.ready=true;
    applyPreset();
    syncDates();
    route();
  },()=>{
    if(session!==dateSession)return;
    resetDates();canLog=false;logReady=true;accessStatus='error';window.MarvelDiagnostics?.record('listener');route();
  }));
}
function syncDates(){
  const session=dateSession;
  if(!session?.ready||session.failed)return;
  const previous=prevRange();
  const start=previous&&previous[0]<rFrom?previous[0]:rFrom;
  const bounds=rPreset==='all'?null:[start,rTo];
  const key=bounds?[start,rFrom,rTo,chartEnd()].join('/'):'all';
  if(session.window?.key===key)return;
  session.window?.stop.forEach(fn=>fn());
  // The history cursor belongs to this period's exclusive lower boundary.
  session.older.clear();session.cursor=null;session.done=false;
  $('moreHistory').disabled=false;
  const current=session.window={key,start,stop:[]};
  const live=()=>dateSession===session&&session.window===current&&!session.failed;
  logReady=false;logs=[];leave=[];leaveState='loading';closeMatches();
  const failed=()=>{
    if(!live())return;
    session.failed=true;current.stop.forEach(fn=>fn());
    session.older.clear();logs=[];leave=[];canLog=false;logReady=true;
    accessStatus='error';window.MarvelDiagnostics?.record('listener');route();
  };
  current.stop.push(db.collection('leave',bounds?[rFrom,chartEnd()]:null).onSnapshot(s=>{
    if(!live())return;
    leave=s.docs.map(d=>d.data()).sort((a,b)=>a.date.localeCompare(b.date));
    leaveState='ready';route();
  },()=>{
    if(!live())return;
    leave=[];leaveState='unavailable';route();
  }));
  current.stop.push(db.collection('unplanned',bounds).onSnapshot(s=>{
    if(!live())return;
    canLog=true;logReady=true;
    logs=s.docs.map(d=>resolveWork({id:d.id,...d.data()},'by'));
    syncDuplicate();showMatches();route();
  },failed));
}
function suggestionRows(){
  if(!dateSession?.older.size||rPreset==='all'||dateSession.failed)return logs;
  const rows=new Map(dateSession.older);
  // Live dates supersede cached suggestions, including deletions.
  for(const [id,l] of rows)if(l.date>=dateSession.window.start&&l.date<=rTo)rows.delete(id);
  for(const row of logs)rows.set(row.id,row);
  return [...rows.values()];
}
$('moreHistory').onclick=async()=>{
  const session=dateSession,button=$('moreHistory');
  const range=session?.window;
  if(!canEditLog()||!range||range.key==='all'||session.done||button.disabled)return;
  button.disabled=true;
  try{
    const page=await db.historyPage(session.cursor,range.start);
    if(session!==dateSession||range!==session.window||!canEditLog())return;
    for(const row of page.rows){
      const {id,by,memberId,desc,reqBy,type,date,reqTime,ts}=row;
      session.older.set(id,resolveWork({id,by,memberId,desc,reqBy,type,date,reqTime,ts},'by'));
    }
    session.cursor=page.cursor;session.done=!page.cursor;
    syncDuplicate();renderLog();description.focus();showMatches();
  }catch{if(session===dateSession&&range===session.window)toast('Could not load older suggestions. Try again.')}
  finally{if(session===dateSession&&range===session.window)button.disabled=false}
};
async function completeLogs(){
  const session=dateSession,range=session?.window;
  if(!session||!canLog||!logReady)return null;
  try{
    if(range.key==='all')return logs.slice();
    const rows=await window.MarvelReads(range,()=>db.exportLogs());
    if(session!==dateSession||range!==session.window||!canLog)return null;
    return rows.map(row=>resolveWork(row,'by'));
  }catch{if(session===dateSession)toast('Could not load the full log. Try again.');return null}
}

function subscribeWork(){
  if(MODE!=='internal'&&grants.board!=='none'){
    unsubs.push(boardSession.subscribe(db));
  }else{
    canBoard=false;boardReady=true;
  }

  if(MODE!=='board'&&grants.unplanned!=='none'){
    beginDates();
  }else{
    canLog=false;logReady=true;
  }
  route();
}

$('signOutBtn').addEventListener('click',()=>{
  if(auth)auth.signOut().catch(()=>{});
});

async function boot(){
  {const rg=LS.get('range',null);if(rg&&typeof rg==='object'){rPreset=rg.p||'week';rFrom=rg.f||'';rTo=rg.t||''}}
  devOnly=LS.get('devOnly',false);
  resetComposer();openForm(!!splitLog?.matches);
  authState='loading';
  render();
  try{
    const adapter=initializeFirebase(window,CFG.firebaseConfig);
    if(!adapter){authState='unconfigured';render();return}
    auth=adapter.auth;
    db=adapter.db;
    session.connect(adapter);
  }catch{
    authState='adapter_error';window.MarvelDiagnostics?.record('access');
    render();
  }
}
// Use the same permission checks, routes and save buttons as pointer input.
const shortcutDialog=$('shortcutDialog'),keyToggle=$('singleKeys');
const keyTabs=[...document.querySelectorAll('nav a[data-v]')];
const searchByView={board:'findTicket',unplanned:'l_q',activity:'activityFind'};
keyToggle.checked=LS.get('singleKeys',true)!==false;
keyToggle.onchange=()=>LS.set('singleKeys',keyToggle.checked);
function showShortcuts(){
  if(authState!=='signed_in'||shortcutDialog.open||$('tdlg').open)return;
  const ok=allowedViews(),list=$('keyList');
  list.replaceChildren();
  function row(label,...keys){
    const line=document.createElement('div'),name=document.createElement('span');
    name.textContent=label;
    line.append(name);
    for(const key of keys){
      const cap=document.createElement('kbd');
      cap.textContent=key;
      line.append(cap);
    }
    list.append(line);
  }
  if(!$('globalButton').hidden)row('Search tickets and logs',/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl','K');
  if(canEditBoard())row('New sprint ticket','N');
  if(canEditLog())row('Focus Log work','L');
  if(ok.some(v=>searchByView[v]))row('Search the current view','/');
  if(canEditBoard()||canEditLog())row('Save entry or ticket',/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl','Enter');
  row('Close dialog or collapse form','Esc');
  if(ok.includes('unplanned')){
    row('Previous period','Alt','←');
    row('Next period','Alt','→');
  }
  row('Show shortcuts','?');
  keyTabs.forEach((link,i)=>{
    if(ok.includes(link.dataset.v))row(link.getAttribute('aria-label')||link.textContent.trim(),String(i+1));
  });
  shortcutDialog.showModal();
}
$('shortcutButton').onclick=showShortcuts;
$('closeKeys').onclick=()=>shortcutDialog.close();
// Older browsers target the dialog for both backdrop and padding clicks.
if(!('closedBy' in shortcutDialog)){
  const outside=e=>{
    const r=shortcutDialog.getBoundingClientRect();
    return e.target===shortcutDialog&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom);
  };
  let startedOutside=false;
  shortcutDialog.addEventListener('pointerdown',e=>{startedOutside=outside(e)});
  shortcutDialog.addEventListener('click',e=>{
    if(startedOutside&&outside(e))shortcutDialog.close();
    startedOutside=false;
  });
}

function useShortcut(e){
  if($('opsDialog').open)return;
  if(e.defaultPrevented||e.isComposing||e.keyCode===229||authState!=='signed_in'||shortcutDialog.open||$('memberDialog').open)return;
  const ticket=$('tdlg').open,field=e.target;
  function run(action){
    e.preventDefault();
    if(!e.repeat)action();
  }
  if($('globalSearch').open||$('bulkDialog').open)return;
  if(!ticket&&!$('globalButton').hidden&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'){
    run(()=>$('globalButton').click());
    return;
  }
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey){
    if(ticket&&canEditBoard())run(()=>$('tSave').click());
    else if(!ticket&&view==='unplanned'&&canEditLog()&&$('logf').contains(field)&&$('logf').classList.contains('open')){
      run(()=>{closeMatches();$('logBtn').click()});
    }
    return;
  }
  if(ticket||e.ctrlKey||e.metaKey)return;
  if(e.key==='Escape'&&!e.altKey&&!e.shiftKey){
    if(!editor.hidden)run(cancelDates);
    else if(field.matches?.('input[type=search]')&&!field.value)run(()=>field.blur());
    return;
  }
  if(field.isContentEditable||field.closest?.('input,textarea,select,[role="textbox"],[role="combobox"]'))return;
  if(e.altKey){
    if(!e.shiftKey&&!$('rangeBar').hidden&&editor.hidden&&['ArrowLeft','ArrowRight'].includes(e.key)){
      run(()=>$(e.key==='ArrowLeft'?'prevPeriod':'nextPeriod').click());
    }
    return;
  }
  if(!keyToggle.checked)return;
  if(e.key==='?'){run(showShortcuts);return}
  if(e.shiftKey||!editor.hidden)return;
  const key=e.key.toLowerCase();
  if(key==='n'&&canEditBoard())run(()=>openT(null));
  else if(key==='l'&&canEditLog())run(()=>{
    function focusLog(){
      if(view!=='unplanned'||!canEditLog())return;
      openForm(true);
      description.focus();
    }
    if(view==='unplanned')focusLog();
    else{
      window.addEventListener('hashchange',focusLog,{once:true});
      location.hash='unplanned';
    }
  });
  else if(key==='/'&&searchByView[view]&&allowedViews().includes(view)){
    run(()=>{if(view==='board')setSprintView('board');const search=$(searchByView[view]);search.focus();search.select()});
  }else if(/^[1-5]$/.test(key)){
    const link=keyTabs[Number(key)-1];
    if(!link.hidden&&allowedViews().includes(link.dataset.v))run(()=>{
      link.focus();
      location.hash=link.dataset.v;
    });
  }
}
const plannerUI=mountPlanner({
  renderRows,esc,today,shift,isWork,H,capacity,holidayNote,longQ,ticketRow,
  state:()=>({board:canBoard,edit:canEditBoard(),canLog,logReady,tickets,db})
});
const composer=createComposer({
 get editLog(){return editLog},set editLog(value){editLog=value},get view(){return view},
 uid:()=>auth?.currentUser()?.uid,db:()=>db,tools:()=>toolsUI,
 defaultOwner:()=>logDefault(auth?.currentUser()),moreHistory:()=>!!dateSession&&!dateSession.done&&rPreset!=='all',
 suggestionRows,person,canEditLog,longQ,handlerChoices,DAY,H,pad,fd,today,toast,esc,digits,offerUndo,saveError,retainOffline,LS
});
const {description,closeMatches,showMatches,syncDuplicate,resetComposer,splitLog,openForm,getMin,editEntry,leaveEdit}=composer;
const logList=createLogList({
  state:()=>({ready:canLog&&logReady,editable:canEditLog(),view,logs,editing:editLog?.id,scope:dateSession}),
  range:()=>({from:rFrom,to:rTo,drill,excluded:longQ}),clearDrill:()=>{drill=null},
  composer,db:()=>db,offerUndo,saveError,suggestionRows,today,hours:H,dateLabel:fd,color:tc,link:RM
});
const {renderLog,clearFilters,filteredLogs}=logList;
const workOptions={
  $,esc,LS,today,openT,openForm,getMin,offerUndo,person,ARCH,toast,
  state:()=>({uid:auth?.currentUser()?.uid,project:CFG.firebaseConfig?.projectId,db,
    view,board:canBoard,log:canEditLog(),ticket:canEditBoard(),editLog,editT,tickets,people:PEOPLE}),
  restored:kind=>{
    if(kind==='log'){
      composer.restored();
    }else $('kWrap').hidden=!$('t_blocked').checked;
  },
  discard:kind=>{
    if(kind==='ticket'){const t=editT;$('tdlg').close();openT(t?.id,t)}
    else if(editLog)leaveEdit(editLog.id);
    else resetComposer();
  }
};
const bulkUI=window.MarvelProductivity?.(workOptions);
const drafts=createDrafts(workOptions);
const timer=createTimer({...workOptions,drafts,render:renderTimer});
const toolsUI={
 quick:id=>bulkUI?.quick(id),save:drafts.save,clear:drafts.clear,capture:drafts.capture,
 bind(kind){drafts.bind(kind);if(kind==='log')timer.drawClock()},
 drawClock:timer.drawClock,
 sync(){bulkUI?.sync();drafts.sync();timer.sync()},
 reset(){bulkUI?.reset();drafts.reset();timer.reset()}
};
const workspace=window.MarvelWorkspace?.({
  state:()=>({db,view,canBoard,canLog,logReady,reviewer:!!reviewQueue,people:PEOPLE,tickets,
    stages:[...SK,...ARCH],user:auth?.currentUser(),linkedMember,editT,logs,windowKey:dateSession?.window?.key}),
  $,esc,LS,rosterMatch,health,wdays,today,shift,isWork,fd,stage,slabel,isClosed,openT,activityTime,
  resolveWork,ticketRow,completeBoard,completeLogs,H,sum,longQ,
  showOwner:name=>{
    resetBoardFilters();pic=name;setSprintView('board');
    renderBoard();
    $('findTicket').focus({preventScroll:true});
    $('picBar').scrollIntoView({block:'start'});
  }
});
const ops=window.MarvelOperations?.({
  $,esc,LS,openT,shift,today,wdays,H,capacity,isWork,longQ,resolveWork,completeBoard,offerUndo,toast,
  state:()=>({db,auth,user:auth?.currentUser(),board:!!canBoard,log:!!canLog,logReady,
    edit:canEditBoard(),logEdit:canEditLog(),pulse:!!grants?.pulse,reviewer:!!reviewQueue,
    tickets,logs,editT,people:PEOPLE,from:rFrom,to:rTo,rm:RM,ticketRow,
    me:canBoard&&auth?.currentUser()?(linkedMember||PEOPLE.find(p=>p.n===mineName())?.id):null}),
  norm,workdaysFrom,prepareWorkbook,selectedLogs:filteredLogs,
  onLimitChange:renderBoard,
  filters:boardController.filters,
  apply:v=>{
    if(!canBoard)return;
    boardController.apply(v);
    setSprintView('board');location.hash='board';renderBoard();
  }
});
document.addEventListener('keydown',useShortcut);
boot();
}
