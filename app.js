{
const CFG=window.MARVEL_OPS_CONFIG||{};
const MODE=CFG.mode||'auto';
const SEEDS=[{n:'Pengky',team:'Internal',c:'#2f5bd3'},{n:'William',team:'Internal',c:'#6a4bd8'},{n:'Rani',team:'Internal',c:'#d6127e'},{n:'Slamet Yulianto',team:'Outsource',c:'#0b8a8a'},{n:'Zulkifli Machmur',team:'Outsource',c:'#a8680a',s:'Zulkifli'}];
let PEOPLE=roster({entries:{}});
let INTERNAL=PEOPLE.filter(p=>p.team==='Internal').map(p=>p.n);
// kind: dev = developer is working (needs check-ins); wait = waiting on someone else; done = nothing left for dev
const STAGES=[
 {k:'Dev Queue',kind:'wait',sub:'waiting to start'},
 {k:'On Development',kind:'dev',sub:'dev working'},
 {k:'SIT',kind:'dev',sub:'dev working'},
 {k:'UAT Queue',kind:'wait',sub:'waiting on user'},
 {k:'UAT',kind:'wait',sub:'waiting on user'},
 {k:'Sign Off',kind:'wait',sub:'waiting on user'},
 {k:'Deploy Request',kind:'wait',sub:'waiting on approver'},
 {k:'Deploy Approval',kind:'wait',sub:'waiting on approver'}];
const ARCH=['Review','Complete','Closed'];
const SK=STAGES.map(s=>s.k);
const LEGACY={'IT - Dev. Queue':'Dev Queue','IT - Grooming':'Dev Queue','Grooming':'Dev Queue','IT - On Development':'On Development','IT - SIT':'SIT','IT - UAT/Data Check Queue':'UAT Queue','IT - UAT/Data Check':'UAT','IT - Sign Off':'Sign Off','IT - Deploy Request':'Deploy Request','IT - Deployment':'Deploy Request','IT - Deploy Approval':'Deploy Approval','IT - Review':'Review','IT - Complete':'Complete'};
const norm=s=>LEGACY[s]||s;
const archiveStages=[...ARCH,...Object.keys(LEGACY).filter(k=>ARCH.includes(norm(k)))];
const ticketRow=t=>resolveWork({...t,status:norm(t.status)},'pic');
const stage=k=>STAGES.find(s=>s.k===k);
const slabel=k=>stage(k)?.l||k;
const TYPES=[{n:'Data patching',v:'--t1',s:'Patching'},{n:'Production case',v:'--t2',s:'Prod case'},{n:'Regulatory task',v:'--t3',s:'Regulatory'},{n:'Other',v:'--t4',s:'Other'}];
const tc=n=>`var(${(TYPES.find(t=>t.n===n)||TYPES[3]).v})`;
const HEALTH={fresh:{l:'Fresh',c:'var(--good)',ink:'#fff'},due:{l:'Check-in due',c:'var(--warn)',ink:'#111'},wait:{l:'Waiting on others',c:'var(--wait)',ink:'#fff'},blocked:{l:'Blocked',c:'var(--bad)',ink:'#fff'},done:{l:'Archived',c:'transparent',ink:'var(--ink)'}};
const MINS=[[15,'15m'],[30,'30m'],[60,'1h'],[120,'2h'],[240,'4h'],[480,'1 day']];
const QUP=['SIT: On Progress','UAT: fixing findings','Waiting for user feedback','Waiting sign off','Deploy request submitted'];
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
function health(t){if(isClosed(t))return 'done';const s=stage(t.status);if(t.blocked)return 'blocked';if(!s||s.kind==='wait')return 'wait';const w=wdays(t.updatedOn);return w===null||w>=2?'due':'fresh'}
function hText(t,h){if(h==='fresh')return `Fresh · ${ago(t.updatedOn)}`;if(h==='due')return t.updatedOn?`Due · last ${ago(t.updatedOn)}`:'Due · no check-in';if(h==='wait'){const d=since(t.statusSince||t.updatedOn);return d===null?'':`in ${slabel(t.status)} ${d}d`}if(h==='blocked')return 'Blocked';return 'Nothing left for dev'}
let db=null,auth=null,tickets=[],logs=[],canBoard=null,canLog=null,boardReady=false,logReady=false;
let authState='loading',authError='',authInfo='',authEmail='',unsubs=[];
let accessStatus='',reviewQueue=null,stopAccess=null,stopQueue=null;
const presets={
  'Board viewer':{board:'view',unplanned:'none',pulse:false},
  'PM':{board:'view',unplanned:'view',pulse:true},
  'Outsource':{board:'edit',unplanned:'view',pulse:true},
  'Internal':{board:'edit',unplanned:'edit',pulse:true}
};
function accessFor(r){
  if(r.status==='approved')return r.permissions;
  if(r.status==='editor')return {...presets['Board viewer'],board:'edit'};
  if(r.status==='viewer')return presets['Board viewer'];
  return null;
}
let grants=null;
const canEditBoard=()=>canBoard===true&&grants?.board==='edit';
const canEditLog=()=>canLog===true&&grants?.unplanned==='edit';
let drill=null,DR=[],warnOpen=false;
let view='board',pic='',editLog=null,editT=null,devOnly=false,shown=25;
let rPreset='week',rFrom='',rTo='';
let archive=null,delayed=null,boardSession=null;
let dateSession=null,firstLog='',archiveLimit=25,archiveFilter='';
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
      const conflict=err.code==='undo-conflict'||window.FirebaseDb.isPermissionDenied(err);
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
$('typeChips').innerHTML=TYPES.map((t,i)=>`<input type="radio" name="l_type" id="l_type_${i}" value="${t.n}"><label class="chip np tchip" style="--tc:var(${t.v})" for="l_type_${i}">${t.n}</label>`).join('');
$('l_fty').innerHTML+=TYPES.map(t=>`<option>${t.n}</option>`).join('');
$('minChips').innerHTML=MINS.map(([m,l])=>`<input type="radio" name="l_min" id="l_min_${m}" value="${m}"><label class="chip np" for="l_min_${m}">${l}</label>`).join('');
$('stChips').innerHTML=['Done','In progress'].map((s,i)=>`<input type="radio" name="l_st" id="l_st_${i}" value="${s}"${i?'':' checked'}><label class="chip np" for="l_st_${i}">${s}</label>`).join('');
$('t_status').innerHTML=[...STAGES.map(s=>`<option value="${esc(s.k)}">${esc(s.l||s.k)}</option>`),`<optgroup label="Archive">${ARCH.map(a=>`<option value="${a}">${a}</option>`).join('')}</optgroup>`].join('');
$('qup').innerHTML=QUP.map(q=>`<button type="button">${esc(q)}</button>`).join('');
$('qup').addEventListener('click',e=>{if(e.target.tagName==='BUTTON'){$('t_update').value=e.target.textContent;toolsUI?.save('ticket')}});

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
// Match only descriptions already available to this viewer.
const description=$('l_desc'),options=$('descOptions'),duplicate=$('duplicateLog');
const normalizeWords=s=>String(s||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const loggedAt=l=>Number(l.ts)||Date.parse(l.date+'T'+(l.reqTime||'00:00'))||0;
let activeOption=-1;
function descriptionMatches(value){
  const terms=normalizeWords(value),query=terms.join(' ');
  if(terms.join('').length<2)return [];
  const matches=new Map();
  for(const l of suggestionRows()){
    const words=normalizeWords(l.desc),key=words.join(' ');
    if(key===query||!terms.every(t=>words.some(w=>w.startsWith(t))))continue;
    const time=loggedAt(l),match=matches.get(key);
    if(match){
      match.count++;
      if(time>match.time){match.time=time;match.text=l.desc}
    }else{
      const rank=key.startsWith(query)?2:key.includes(' '+query)?1:0;
      matches.set(key,{text:l.desc,rank,count:1,time});
    }
  }
  return [...matches.values()].sort((a,b)=>b.rank-a.rank||b.count-a.count||b.time-a.time).slice(0,5);
}
function closeMatches(){
  activeOption=-1;
  options.hidden=true;
  options.replaceChildren();
  description.setAttribute('aria-expanded','false');
  description.removeAttribute('aria-activedescendant');
}
function showMatches(){
  closeMatches();
  if(!canEditLog()||document.activeElement!==description)return;
  for(const item of descriptionMatches(description.value)){
    const option=document.createElement('div');
    option.id='descChoice'+options.childElementCount;
    option.setAttribute('role','option');
    option.setAttribute('aria-selected','false');
    option.textContent=item.text;
    options.append(option);
  }
  options.hidden=!options.childElementCount;
  description.setAttribute('aria-expanded',!options.hidden);
}
function logEstimate(){
  const key=normalizeWords(description.value).join(' ');
  const matches=key&&!editLog&&canEditLog()?suggestionRows().filter(l=>
    normalizeWords(l.desc).join(' ')===key&&l.minutes>0&&!longQ(l)&&TYPES.some(t=>t.n===l.type)):[];
  const counts=new Map();
  for(const l of matches)counts.set(l.type,(counts.get(l.type)||0)+1);
  const type=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const durations=matches.filter(l=>l.type===type).map(l=>Number(l.minutes)).sort((a,b)=>a-b);
  if(!durations.length)return;
  const mid=Math.floor(durations.length/2);
  return {type,minutes:Math.round((durations[mid]+durations[Math.floor((durations.length-1)/2)])/2),count:durations.length};
}
function suggestEstimate(){
  const hint=logEstimate(),button=$('useEstimate');
  button.hidden=!hint;
  button.textContent=hint?'Use '+hint.type+' · '+hint.minutes+' min (from '+hint.count+' similar entries)':'';
}
description.addEventListener('change',suggestEstimate);
description.addEventListener('input',()=>{$('useEstimate').hidden=true});
$('useEstimate').onclick=()=>{
  const hint=logEstimate();if(!hint)return;
  $('l_type_'+TYPES.findIndex(t=>t.n===hint.type)).checked=true;
  $('l_minc').value=hint.minutes;
  $('l_minc').dispatchEvent(new Event('input',{bubbles:true}));
  $('useEstimate').hidden=true;
};
function acceptMatch(option){
  if(!option||!canEditLog())return;
  description.value=option.textContent;suggestEstimate();
  draftChanged=hasEntryDetails=true;
  toolsUI?.save('log');
  closeMatches();
  description.focus();
  description.setAttribute('aria-invalid','false');
  $('e_desc').hidden=true;
}
description.addEventListener('input',e=>{if(!e.isComposing)showMatches()});
description.addEventListener('compositionend',showMatches);
description.addEventListener('blur',closeMatches);
options.addEventListener('mousedown',e=>e.preventDefault());
options.addEventListener('click',e=>acceptMatch(e.target.closest('[role=option]')));
description.addEventListener('keydown',e=>{
  if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
  const arrow=e.key==='ArrowDown'||e.key==='ArrowUp';
  if(arrow&&options.hidden)showMatches();
  if(options.hidden)return;
  if(e.key==='Escape'){e.preventDefault();closeMatches();return}
  if(e.key==='Enter'&&activeOption>=0){
    e.preventDefault();acceptMatch(options.children[activeOption]);return;
  }
  if(!arrow)return;
  e.preventDefault();
  const items=options.children,n=items.length;
  if(activeOption>=0)items[activeOption].setAttribute('aria-selected','false');
  activeOption=e.key==='ArrowDown'?(activeOption+1)%n:activeOption<=0?n-1:activeOption-1;
  const option=items[activeOption];
  option.setAttribute('aria-selected','true');
  description.setAttribute('aria-activedescendant',option.id);
  option.scrollIntoView({block:'nearest'});
});
function previousLog(){
  const by=document.querySelector('input[name=l_by]:checked')?.value;
  if(!by||editLog||!canEditLog())return null;
  let previous=null;
  for(const l of suggestionRows()){
    if(l.by===by&&l.desc&&(!previous||loggedAt(l)>loggedAt(previous)))previous=l;
  }
  return previous;
}
function syncDuplicate(){
  const previous=previousLog();
  $('moreHistory').hidden=!canEditLog()||!dateSession||dateSession.done||rPreset==='all';
  duplicate.hidden=!previous;
  const templates=$('recentTemplates'),rows=$('templateRows');
  templates.hidden=!previous;
  if(!previous){templates.open=false;rows.replaceChildren()}
  else if(templates.open)renderTemplates();
  duplicate.title=previous?'Reuse '+previous.by+'’s last entry: '+previous.desc:'';
}
$('byChips').addEventListener('change',syncDuplicate);
function renderTemplates(){
  const selected=previousLog(),rows=$('templateRows');
  rows.replaceChildren();
  if(!selected)return;
  const seen=new Set();
  const recent=suggestionRows().filter(l=>l.by===selected.by&&l.desc).sort((a,b)=>loggedAt(b)-loggedAt(a));
  for(const l of recent){
    const key=JSON.stringify([l.desc.trim().toLowerCase(),l.type,l.reqBy]);
    if(seen.has(key))continue;
    seen.add(key);
    const b=document.createElement('button');
    b.type='button';b.className='workRow';
    b.textContent=[l.desc,l.reqBy,l.type].filter(Boolean).join(' · ');
    b.onclick=()=>reuseLog(l);
    rows.append(b);
    if(seen.size===5)break;
  }
}
$('recentTemplates').ontoggle=()=>{if($('recentTemplates').open)renderTemplates()};
duplicate.addEventListener('click',()=>reuseLog(previousLog()));
function reuseLog(previous,copyRow=false){
  if(!canEditLog()||!previous||(!copyRow&&previousLog()?.by!==previous.by))return;
  if(copyRow&&editLog){toast('Finish editing before duplicating a log.');return}
  if($('logDraft').querySelector('[data-recover]')&&!$('logDraft').hidden){
    toast('Restore or discard your saved draft first.');return;
  }
  if(!previous||$('logBtn').disabled)return;
  if(hasEntryDetails&&!confirm('Replace the current draft with “'+previous.desc+'”?'))return;
  resetComposer();
  const handler=$('l_by_'+person(previous.by).id);
  if(handler)handler.checked=true;
  else document.querySelectorAll('input[name=l_by]').forEach(r=>r.checked=false);
  description.value=previous.desc;
  openForm(true);
  if(copyRow){$('l_minc').value=previous.minutes||'';minRead()}
  else suggestEstimate();
  $('l_req').value=previous.reqBy||'';
  const type=TYPES.findIndex(t=>t.n===previous.type);
  if(type>=0)$('l_type_'+type).checked=true;
  draftChanged=hasEntryDetails=true;
  toolsUI?.save('log');
  syncDuplicate();
  description.focus();
  $('recentTemplates').open=false;
  description.select();
}
function resetComposer(entry=null){
  $('useEstimate').hidden=true;
  $('logConflict').hidden=true;
  closeMatches();
  draftChanged=hasEntryDetails=false;
  const by=entry?entry.by:logDefault(auth?.currentUser());
  $('rememberByLabel').hidden=!!entry;
  $('logf').reset();
  handlerChoices(entry);
  if(by&&$('l_by_'+(person(by).id||by)))$('l_by_'+(person(by).id||by)).checked=true;
  $('l_date').value=today();
  const n=new Date();$('l_time').value=pad(n.getHours())+':'+pad(n.getMinutes());
  editLog=null;$('logf').classList.remove('editing');$('cTitle').textContent='Log work';$('cSub').textContent='';
  $('logBtn').textContent='Save entry';$('cancelEdit').hidden=true;$('delLog').hidden=true;minRead();formErr([]);markEditing();
  syncDuplicate();
  if(!entry)toolsUI?.bind('log');
}
function markEditing(){document.querySelectorAll('.log tr.e').forEach(r=>r.classList.toggle('now',r.dataset.id===editLog?.id))}
let draftChanged=false,hasEntryDetails=false;
const splitLog=window.matchMedia?.('(min-width:1001px)');
splitLog?.addEventListener?.('change',()=>{
  if(!editLog&&!draftChanged&&!$('logf').contains(document.activeElement))openForm(splitLog.matches);
});
$('logf').addEventListener('input',e=>{
  draftChanged=true;
  if(e.target.name!=='l_by')hasEntryDetails=true;
});
function placeClock(){
  const clock=$('workClock');
  const inside=$('logf').classList.contains('open')||($('clockReset').hidden&&$('resumeLog').hidden);
  if(inside&&clock.parentElement!==$('logf'))$('cSub').after(clock);
  if(!inside&&clock.parentElement===$('logf'))$('unplBody').before(clock);
}
new MutationObserver(placeClock).observe($('workClock'),{attributes:true,attributeFilter:['hidden'],subtree:true});
function openForm(on){
  $('logf').classList.toggle('open',on);
  placeClock();
  toolsUI?.drawClock();
  $('openLog').setAttribute('aria-expanded',on);
  $('openLog').hidden=on||!canEditLog();
  $('openLog').textContent=editLog?'Resume edit':draftChanged?'Resume draft':'Log work';
}
function foldComposer(){
  openForm(false);
  $('openLog').focus();
}
$('foldLog').addEventListener('click',foldComposer);
$('logf').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented){e.preventDefault();foldComposer()}
});
function formErr(miss){for(const k of['desc','by','type','min'])$('e_'+k).hidden=!miss.includes(k);$('l_desc').setAttribute('aria-invalid',miss.includes('desc'));$('l_minc').setAttribute('aria-invalid',miss.includes('min'))}
$('openLog').addEventListener('click',()=>{if(!canEditLog())return;openForm(true);$('l_desc').focus()});
function getMin(){const c=parseInt($('l_minc').value,10);if(c>0)return c;const r=document.querySelector('input[name=l_min]:checked');return r?+r.value:0}
function minRead(){const m=getMin();$('minRead').textContent=m?`= ${H(m)}${m>DAY?' · more than one working day':''}`:''}
$('l_minc').addEventListener('input',()=>{if($('l_minc').value)document.querySelectorAll('input[name=l_min]').forEach(r=>r.checked=false);minRead()});
$('minChips').addEventListener('change',()=>{$('l_minc').value='';minRead()});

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
$('retrySync').onclick=()=>{if(auth?.currentUser())startSession(auth.currentUser())};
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
    for(const id of ['logList','logMore','logSum','pgrid','sprintData','reqList'])$(id).replaceChildren();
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
  shown=25;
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
  clearFilters();shown=25;location.hash='unplanned';setTimeout(()=>{if(view!=='unplanned')return;$('logHead').focus({preventScroll:true});$('logHead').scrollIntoView({block:'start'})},60)});
$('band').addEventListener('toggle',e=>{if(e.target.matches('.warnline'))warnOpen=e.target.open},true);
$('band').addEventListener('toggle',e=>{
  if(e.target.id==='logBreakdown')showBreakdown=e.target.open;
},true);
function band(){
  const b=$('band');
  if(reviewQueue&&view==='access'){renderAccess(b);return}
  if(reviewQueue&&view==='activity'){
    b.innerHTML='<div class="bhead"><b>Activity history</b><span>Jakarta time (WIB)</span></div>';
    return;
  }
  if(authState==='adapter_error'){
    b.innerHTML='<div class="bhead" role="alert"><b>Could not load sign-in</b><span>Check your connection and try again.</span></div><button class="btn pri" id="retryLoad">Try again</button>';
    $('retryLoad').onclick=boot;
    return;
  }
  if(authState==='unconfigured'){
    b.innerHTML=`<div class="bhead"><b>Setup needed</b><span>Copy <code>config.example.js</code> to <code>config.js</code> and paste your Firebase Web App config. See <code>SETUP.md</code> for setup steps.</span></div>`;
    return;
  }
  if(authState==='loading'){
    b.innerHTML='<div class="bhead"><b>–</b><span>Connecting…</span></div>';
    return;
  }
  if(authState==='signed_out'){
    b.innerHTML=`<div class="bhead"><b>Sign in</b><span>Sign in to open Marvel ops or request access.</span></div>${authError?`<p class="bsub" style="color:var(--bad)">${esc(authError)}</p>`:''}${authInfo?`<p class="bsub" style="color:var(--good)">${esc(authInfo)}</p>`:''}<div class="authacts"><button type="button" class="btn pri" id="googleSignInBtn">Sign in with Google</button></div><details style="margin-top:14px"><summary class="muted" style="cursor:pointer;font-size:14px">Or sign in with email and password</summary><form id="authForm" class="authform"><div><label class="lab" for="auth_email">Email</label><input class="in" id="auth_email" type="email" autocomplete="email" required value="${esc(authEmail)}" placeholder="name@example.com"></div><div><label class="lab" for="auth_pass">Password</label><input class="in" id="auth_pass" type="password" autocomplete="current-password" required placeholder="Password"></div><div class="authacts" style="margin:0"><button type="submit" class="btn" id="authSubmitBtn">Sign in</button><button type="button" class="btn ghost" id="authResetBtn">Reset password</button><button type="submit" class="btn" id="authCreateBtn">Create account</button></div></form></details>`;
    return;
  }
  const ok=allowedViews();
  const done=(MODE==='board'&&boardReady)||(MODE==='internal'&&logReady)||(MODE==='auto'&&boardReady&&logReady);
  if(!ok.length){
    if(done||accessStatus==='verify'||accessStatus==='error'||reviewQueue){
      renderAccess(b);
    }else{
      b.innerHTML='<div class="bhead"><b>–</b><span>Checking access…</span></div>';
    }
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

let matchIndex=-1,findOrigin=null;
function findOnBoard(action='search',previous){
  const q=$('findTicket').value.trim().toLowerCase().replace(/^#/,'');
  if(action==='search'){
    if(q&&findOrigin===null)findOrigin=$('ticketGrid').scrollLeft;
    if(!q&&findOrigin!==null){
      $('ticketGrid').scrollLeft=findOrigin;
      findOrigin=null;
    }
  }
  const cards=[...$('ticketGrid').querySelectorAll('.card')];
  const attention=action==='attention'||(action==='refresh'&&!q&&previous);
  const matches=cards.filter(c=>attention?['due','blocked'].includes(c.dataset.health):
    q&&[c.querySelector('.no'),c.querySelector('.tt')].some(x=>x.textContent.toLowerCase().includes(q)));
  const retained=matches.findIndex(c=>c.dataset.id===previous);
  matchIndex=!matches.length?-1:action==='refresh'?Math.max(0,retained):action==='search'?0:(matchIndex+1)%matches.length;
  const current=matches[matchIndex];
  for(const c of cards)c.classList.toggle('found',c===current);
  $('matchCount').textContent=current?`${matchIndex+1} of ${matches.length}`:q||action==='attention'?'No matches in view':'';
  $('nextMatch').disabled=!q||!matches.length;
  $('nextMatch').hidden=!q;
  $('searchOutside').hidden=!q||!!matches.length||!workspace;
  if(q&&!current&&(pic||stageFilter||blockedOnly||dueOnly||devOnly))$('matchCount').textContent='No matches with current filters';
  if(current&&action!=='refresh'){
    const board=$('ticketGrid'),r=current.getBoundingClientRect(),frame=board.getBoundingClientRect();
    if(r.left<frame.left||r.right>frame.right)board.scrollLeft+=r.left-frame.left-10;
    if(action!=='search')current.scrollIntoView({block:'nearest',inline:'nearest'});
  }
}
$('findTicket').addEventListener('input',()=>findOnBoard());
$('findTicket').addEventListener('keydown',e=>{
  if(e.key==='Enter')$('ticketGrid').querySelector('.found')?.click();
});
$('nextMatch').addEventListener('click',()=>findOnBoard('next'));
$('nextAttention').addEventListener('click',()=>{
  if($('findTicket').value)matchIndex=-1;
  $('findTicket').value='';
  findOrigin=null;findOnBoard('attention');
});
$('ticketGrid').addEventListener('keydown',e=>{
  if(e.target.matches('.card')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}
});
// Reveal results only after a filter change. Live snapshots must not move the board.
const lanes=$('ticketGrid');
function updateLaneNav(){
  const frame=lanes.getBoundingClientRect();
  const overflow=!lanes.classList.contains('priority')&&frame.width>0&&lanes.scrollWidth>lanes.clientWidth+1;
  $('laneNav').hidden=!overflow;
  if(!overflow)return;
  let before=0,after=0;
  for(const col of lanes.children){
    const box=col.getBoundingClientRect(),n=Number(col.dataset.count);
    if(box.left<frame.left-1)before+=n;
    else if(box.right>frame.right+1)after+=n;
  }
  for(const [id,count,end,side] of [
    ['lanePrev',before,lanes.scrollLeft<1,'left'],
    ['laneNext',after,lanes.scrollLeft+lanes.clientWidth>=lanes.scrollWidth-1,'right']
  ]){
    const btn=$(id);
    btn.disabled=end;
    btn.querySelector('span').textContent=count;
    btn.title=count+' tickets off screen to the '+side;
    btn.setAttribute('aria-label','Scroll '+side+' · '+btn.title);
  }
}
function moveLanes(direction){
  const first=lanes.firstElementChild;
  if(!first?.nextElementSibling)return;
  const step=first.nextElementSibling.offsetLeft-first.offsetLeft;
  lanes.scrollLeft+=direction*step*Math.max(1,Math.floor(lanes.clientWidth/step)-1);
}
$('lanePrev').onclick=()=>moveLanes(-1);
$('laneNext').onclick=()=>moveLanes(1);
lanes.addEventListener('scroll',updateLaneNav);
if(window.ResizeObserver)new ResizeObserver(updateLaneNav).observe(lanes);
let previousScope='';
function positionLanes(scope,filtered,left){
  if(lanes.classList.contains('priority')){previousScope='';updateLaneNav();return}
  if(scope!==previousScope&&lanes.clientWidth){
    const match=filtered&&(lanes.querySelector('.found')||lanes.querySelector('.card'));
    const col=match&&match.closest('.col');
    left=col?col.offsetLeft-lanes.firstElementChild.offsetLeft:0;
    previousScope=scope;
  }
  lanes.scrollLeft=left;
  updateLaneNav();
}
let blockedOnly=false,dueOnly=false,stageFilter='',layout=null,boardLeft=0,boardMarkup=null;
const phoneBoard=window.matchMedia?.('(max-width:700px)');
phoneBoard?.addEventListener?.('change',()=>{if(canBoard&&view==='board'&&!layout)renderBoard()});
function setSprintView(mode,refresh=true){
  if(!$('boardPane').hidden)boardLeft=$('ticketGrid').scrollLeft;
  for(const button of $('sprintViews').children)button.setAttribute('aria-pressed',button.dataset.mode===mode);
  $('boardPane').hidden=mode!=='board';
  $('reportsPane').hidden=!['today','insights'].includes(mode);
  $('insightMenu').hidden=$('boardReport').hidden=mode==='today';
  $('reportsPane').classList.toggle('personal',mode==='today');
  $('planPane').hidden=mode!=='plan';
  if(mode==='plan')$('planner').open=true;
  if(refresh&&canBoard&&view==='board')workspace?.renderPanel();
  if(mode==='board')$('ticketGrid').scrollLeft=boardLeft;
}
$('sprintViews').onclick=e=>{if(e.target.dataset.mode)setSprintView(e.target.dataset.mode)};
function toggleTools(which,on){
  const button=$('show'+which);
  button.setAttribute('aria-expanded',on);
  $(button.getAttribute('aria-controls')).hidden=!on;
}
for(const name of ['Filters','More'])$('show'+name).onclick=()=>{
  toggleTools(name,$('show'+name).getAttribute('aria-expanded')!=='true');
  toggleTools(name==='Filters'?'More':'Filters',false);
};
function resetBoardFilters(){
  pic=stageFilter=$('ownerQuery').value='';
  devOnly=blockedOnly=dueOnly=false;
  LS.set('devOnly',false);
}
function mineName(){
  const user=auth.currentUser(),active=PEOPLE.filter(p=>p.active);
  const suggested=linkedMember||active.find(p=>p.n===rosterMatch(user,active.map(p=>p.n)))?.id;
  return active.find(p=>p.id===LS.get('workspace.'+user.uid,suggested))?.n;
}
$('myTickets').onclick=()=>{
  const mine=mineName();
  if(!mine){
    if(!workspace){toggleTools('Filters',true);$('mobilePerson').focus();return}
    setSprintView('insights');
    if($('myChoice').hidden||$('insightPanel').hidden)$('insightMenu').querySelector('[data-insight=mine]').click();
    $('myPerson').focus();
    return;
  }
  pic=pic===mine?'':mine;
  $('ownerQuery').value='';
  renderBoard();
};
$('myPerson').addEventListener('change',()=>{if(canBoard)renderBoard()});
$('blockedOnly').onclick=()=>{blockedOnly=!blockedOnly;dueOnly=false;renderBoard()};
$('dueOnly').onclick=()=>{dueOnly=!dueOnly;blockedOnly=false;renderBoard()};
$('clearBoard').onclick=()=>{resetBoardFilters();renderBoard();$('showFilters').focus()};
$('devOnly').onclick=()=>{
  devOnly=!devOnly;
  if(devOnly)stageFilter='';
  LS.set('devOnly',devOnly);
  renderBoard();
};
$('stageFilter').onchange=e=>{
  stageFilter=e.target.value;
  if(stageFilter){devOnly=false;LS.set('devOnly',false)}
  renderBoard();
};
$('layoutSwitch').onclick=()=>{layout=$('ticketGrid').classList.contains('priority')?'board':'list';renderBoard()};
$('newT').onclick=()=>{if(canEditBoard())openT(null)};
$('copyT').onclick=copyTickets;
$('exportT').onclick=exportTickets;
$('searchOutside').onclick=()=>{
  $('globalButton').click();
  $('globalQuery').value=$('findTicket').value;
  $('globalQuery').focus();
};
function ownerOptions(){
  const q=$('ownerQuery').value.trim().toLowerCase();
  const names=new Set([...PEOPLE.map(p=>p.n),...tickets.map(t=>t.pic).filter(Boolean)]);
  const options='<option value="">Everyone</option>'+[...names].filter(n=>n===pic||n.toLowerCase().includes(q))
    .map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
  const select=$('mobilePerson');
  if(select.innerHTML!==options)select.innerHTML=options;
  select.value=pic;
}
$('ownerQuery').oninput=ownerOptions;
$('mobilePerson').onchange=e=>{pic=e.target.value;renderBoard()};
function renderBoard(){
  if(!canBoard)return;
  const grid=$('ticketGrid'),focused=grid.contains(document.activeElement)?document.activeElement:null;
  const prior=focused?.matches('.moveTicket,.quickTicket')?focused.parentElement.querySelector('.card'):focused?.closest('.card');
  const left=grid.scrollLeft;
  const found=grid.querySelector('.found')?.dataset.id;
  const list=layout?layout==='list':!!phoneBoard?.matches;
  const active=tickets.filter(t=>!isClosed(t));
  const healthByTicket=new Map(active.map(t=>[t,health(t)]));
  const mine=mineName();
  $('newT').hidden=!canEditBoard();
  $('planTab').hidden=!plannerUI;
  $('todayTab').hidden=!workspace;
  $('activeCount').textContent=active.length+' active';
  $('myTickets').setAttribute('aria-pressed',!!mine&&pic===mine);
  $('myTickets').textContent=mine?'Mine '+active.filter(t=>t.pic===mine).length:'Mine';
  $('blockedOnly').setAttribute('aria-pressed',blockedOnly);
  $('blockedOnly').textContent='Blocked '+active.filter(t=>t.blocked).length;
  $('dueOnly').setAttribute('aria-pressed',dueOnly);
  $('dueCount').textContent=active.filter(t=>healthByTicket.get(t)==='due').length;
  $('devOnly').setAttribute('aria-pressed',devOnly);
  $('layoutSwitch').textContent=list?'Show board':'Show list';
  $('compactBoard').hidden=list||!toolsUI;
  ownerOptions();
  const owners=active.filter(t=>(!pic||t.pic===pic)&&(!blockedOnly||t.blocked)&&(!dueOnly||healthByTicket.get(t)==='due'));
  const options='<option value="">All stages</option>'+STAGES.map(s=>
    `<option value="${esc(s.k)}">${esc(slabel(s.k))} (${owners.filter(t=>t.status===s.k).length})</option>`).join('');
  if($('stageFilter').innerHTML!==options)$('stageFilter').innerHTML=options;
  $('stageFilter').value=stageFilter;
  const filters=[pic,blockedOnly&&'Blocked',dueOnly&&'Check-in due',stageFilter,devOnly&&'Dev stages'].filter(Boolean);
  const stages=STAGES.filter(s=>(!stageFilter||s.k===stageFilter)&&(!devOnly||s.kind==='dev'));
  const rank={blocked:0,due:1,fresh:2,wait:3};
  const rows=owners.filter(t=>stages.some(s=>s.k===t.status)).map(t=>({t,h:healthByTicket.get(t)}))
    .sort((a,b)=>rank[a.h]-rank[b.h]||((since(b.t.updatedOn)??99)-(since(a.t.updatedOn)??99)));
  $('filterSummary').hidden=!filters.length;
  $('filterSummary').firstElementChild.textContent=filters.join(' · ')+' · '+rows.length+' shown';
  const message=$('boardMessage');
  message.textContent=rows.length?'':!active.length?'No active tickets yet.':'No tickets match these filters.';
  grid.classList.toggle('priority',list);
  const limit=ops?.stageLimit?.()??5;
  const html=!rows.length?'':list?rows.map(({t,h})=>card(t,h,true,limit)).join(''):stages.map(s=>{
    const cs=rows.filter(({t})=>t.status===s.k);
    return `<section class="col k-${s.kind}" data-s="${esc(s.k)}" data-count="${cs.length}"><header><h3>${esc(slabel(s.k))}<b>${cs.length}</b></h3><small>${esc(s.sub)}</small></header><div class="cards">${cs.length?cs.map(({t,h})=>card(t,h,false,limit)).join(''):`<div class="empty">${filters.length?'No matches':canEditBoard()?'Drop a card here':'No tickets'}</div>`}</div></section>`;
  }).join('');
  // Match highlights and drag classes belong to the browser's current view.
  // Compare generated markup so unrelated snapshots leave DOM and focus intact.
  if(boardMarkup!==html){
    grid.innerHTML=html;
    boardMarkup=html;
  }
  findOnBoard('refresh',found);
  positionLanes(JSON.stringify(filters),filters.length>0,left);
  if(prior&&!prior.isConnected){
    const next=[...grid.querySelectorAll('.card')].find(c=>c.dataset.id===prior.dataset.id);
    const target=focused.matches('.quickTicket')?next?.parentElement.querySelector('.quickTicket'):
      focused.matches('.moveTicket')?next?.parentElement.querySelector('.moveTicket'):next;
    (target||next||grid).focus({preventScroll:true});
    if(!next||next.dataset.stage!==prior.dataset.stage)
      message.textContent=next?'Ticket moved to '+next.dataset.stage:'Ticket left this view. '+message.textContent;
  }
  renderArchive();
  workspace?.renderPanel();
}
function stopArchive(){
  archive?.stop?.();
  archive=null;
  $('closedList').replaceChildren();
  $('archiveCount').textContent='';
  $('closedSum').textContent='Archive: Review, Complete, Closed';
}
$('archivePanel').addEventListener('toggle',()=>renderArchive());
function renderArchive(){
  if(!$('archivePanel').open||!canBoard||view!=='board'){
    archiveLimit=25;
    stopArchive();
    return;
  }
  if(archiveFilter!==pic){archiveFilter=pic;archiveLimit=25}

  const q=$('archiveSearch').value.trim().replace(/^#/,'').toLowerCase();
  // A global text search or resolved roster name can match outside the visible window.
  const limit=q||pic?null:archiveLimit+1;
  if(!archive||limit!==archive.limit){
    const focusNext=archive?.focusNext;
    stopArchive();
    const state=archive={limit,focusNext};
    $('archiveCount').textContent='Loading archive…';
    state.stop=db.watchTickets(archiveStages,true,limit,rows=>{
      if(archive!==state)return;
      state.rows=rows;
      renderArchive();
      if(state.focusNext!=null){
        ($('closedList').children[state.focusNext]||$('archiveSearch')).focus();
        state.focusNext=null;
      }
    },()=>{
      if(archive!==state)return;
      state.rows=null;
      $('closedSum').textContent='Archive: Review, Complete, Closed';
      $('archiveCount').textContent='Archive unavailable.';
      $('closedList').innerHTML='<button class="btn" type="button" id="retryArchive">Retry</button>';
    });
    return;
  }
  if(!archive.rows)return;
  const archived=archive.rows.map(ticketRow).filter(t=>!pic||t.pic===pic);
  const partial=limit!==null&&archive.rows.length===limit;
  const cl=q?archived.filter(t=>String(t.no).includes(q)||(t.title||'').toLowerCase().includes(q)):archived;
  $('archiveCount').textContent=q?cl.length===1?'1 match':cl.length+' matches':'';
  $('closedSum').textContent=`Archive: Review, Complete, Closed (${partial?archiveLimit+'+':archived.length})`;
  $('closedList').innerHTML=cl.slice(0,archiveLimit).map(t=>`<button type="button" class="crow" data-id="${esc(t.id)}">${av(t.pic)}<b>#${esc(t.no)}</b><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.title)}</span><span class="tag">${esc(t.status)}</span></button>`).join('')||(q?'':'<p class="muted">Nothing archived. Set a ticket\'s stage to Review, Complete or Closed to move it here.</p>');
  if(cl.length>archiveLimit)$('closedList').insertAdjacentHTML('beforeend','<button class="btn" type="button" id="moreClosed">Show more tickets</button>');
}
function card(t,h,list,limit){
  const age=since(t.statusSince),editable=canEditBoard();
  const waiting=age!==null&&stage(t.status)?.kind==='wait'&&t.status!=='Dev Queue';
  const days=waiting?wdays(t.statusSince):null;
  const aging=waiting&&days>=limit;
  const warning=h==='blocked'?'Blocked':h==='due'?'Check-in due':'';
  const reason=t.blocked?t.kendala:h==='due'?(t.updatedOn?'Last check-in '+ago(t.updatedOn):'No check-in yet'):'';
  const body=`<article class="card" role="button" tabindex="0" data-health="${h}" data-stage="${esc(t.status)}" draggable="${editable&&!list}" data-id="${esc(t.id)}" data-tip="${esc(t.update||'No update text yet')}">
    <div class="no">#${esc(t.no)}${list?' · '+esc(slabel(t.status)):''}${warning?`<strong>${warning}</strong>`:''}</div>
    <div class="tt">${esc(t.title)}</div>
    ${reason?`<div class="kd">${esc(reason)}</div>`:''}
    <div class="ft"><span>${esc(pname(t.pic)||'Unassigned')}</span>${aging?`<span class="aging" title="Stage threshold: ${limit} working days">Waiting ${days} workdays</span>`:`<span>${age===null?'Stage age unknown':age+'d in stage'}</span>`}</div>
  </article>`;
  const quick=editable&&toolsUI?`<button class="quickTicket" aria-label="Quick edit ticket ${esc(t.no)}" aria-haspopup="dialog" title="Change owner, stage or blocker" data-id="${esc(t.id)}">•••</button>`:'';
  if(!list)return quick?`<div class="quickRow">${body}${quick}</div>`:body;
  return `<div class="priorityRow">${body}${quick}${editable?`<button class="lk moveTicket" data-id="${esc(t.id)}" aria-label="Move ticket ${esc(t.no)}">Move</button>`:''}</div>`;
}
$('ticketGrid').addEventListener('click',e=>{
  const c=e.target.closest('[data-id]');
  if(!c)return;
  if(c.matches('.quickTicket')){toolsUI?.quick(c.dataset.id);return}
  openT(c.dataset.id);
  if(c.matches('.moveTicket')&&canEditBoard())$('t_status').focus();
});
$('archiveSearch').addEventListener('input',()=>{
  archiveLimit=25;
  renderArchive();
});
$('closedList').addEventListener('click',e=>{
  if(e.target.id==='retryArchive'){stopArchive();renderArchive();return}
  if(e.target.id==='moreClosed'){
    const next=archiveLimit;
    archiveLimit+=25;
    if(archive.limit!==null)archive.focusNext=next;
    renderArchive();
    if(archive?.limit===null)$('closedList').children[next]?.focus();
    return;
  }
  const row=e.target.closest('.crow');
  if(row)openT(row.dataset.id);
});
let dragId=null,dragRevision=null;
$('ticketGrid').addEventListener('dragstart',e=>{if(!canEditBoard())return;const c=e.target.closest('.card');if(!c)return;tip.hidden=true;dragId=c.dataset.id;dragRevision=tickets.find(t=>t.id===dragId)?.revision??null;c.classList.add('drag');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragId)});
$('ticketGrid').addEventListener('dragend',e=>{e.target.closest?.('.card')?.classList.remove('drag');document.querySelectorAll('.col.over').forEach(c=>c.classList.remove('over'))});
$('ticketGrid').addEventListener('dragover',e=>{const c=e.target.closest('.col');if(!c||!dragId)return;e.preventDefault();document.querySelectorAll('.col.over').forEach(x=>x!==c&&x.classList.remove('over'));c.classList.add('over')});
$('ticketGrid').addEventListener('drop',async e=>{if(!canEditBoard())return;const c=e.target.closest('.col');if(!c||!dragId)return;e.preventDefault();c.classList.remove('over');const t=tickets.find(x=>x.id===dragId);const s=c.dataset.s;dragId=null;if(!t||(t.revision??null)!==dragRevision){saveError({code:'edit-conflict'});return}if(t.status===s)return;
  const prev={status:t.status,updatedOn:t.updatedOn,statusSince:t.statusSince};
  Object.assign(t,{status:s,updatedOn:today(),statusSince:today()});renderBoard();band();
  try{const change=await db.doc('tickets/'+t.id).update({status:s,closed:ARCH.includes(s),updatedOn:today(),statusSince:today()},dragRevision);offerUndo(change,`#${t.no} moved to ${slabel(s)}`)}catch(err){Object.assign(t,prev);renderBoard();band();saveError(err)}});

const ticketTemplates={
  dev:['Develop ','Goal: \nAcceptance criteria: \nNext step: '],
  incident:['Incident · ','Impact: \nFirst observed: \nMitigation: \nNext update: '],
  bug:['Fix ','Steps to reproduce: \nExpected: \nActual: ']
};
$('ticketTemplate').onchange=()=>{
  const select=$('ticketTemplate'),pair=ticketTemplates[select.value];
  if(editT||!canEditBoard()||!pair)return;
  if(($('t_title').value||$('t_update').value)&&!confirm('Replace the title and check-in with this template?')){select.value='';return}
  [$('t_title').value,$('t_update').value]=pair;
  $('t_title').dispatchEvent(new Event('input',{bubbles:true}));$('t_title').focus();
};
function openT(id,latest){
  tip.hidden=true;
  const archived=archive?.rows?.find(x=>x.id===id);
  const t=latest||tickets.find(x=>x.id===id)||(archived?ticketRow(archived):null);
  if(id&&!t)return;
  editT=t;
  $('ticketConflict').hidden=true;
  $('tform').reset();
  $('templateLabel').hidden=!!t||!canEditBoard();
  $('tHead').textContent=t?'#'+t.no:'New ticket';
  $('tLink').hidden=!t;if(t)$('tLink').href=RM+encodeURIComponent(t.no);
  $('t_no').value=t?.no||'';$('t_no').readOnly=!!t;
  $('t_title').value=t?.title||'';$('t_status').value=t?.status||STAGES[0].k;
  ticketChoices(t);
  const pi=PEOPLE.findIndex(p=>p.n===(t?.pic||pic));if(pi>=0&&$('t_pic_'+pi))$('t_pic_'+pi).checked=true;
  $('t_update').value=t?.update||'';$('t_blocked').checked=!!t?.blocked;$('t_kendala').value=t?.kendala||'';
  $('kWrap').hidden=!$('t_blocked').checked;
  $('tMeta').textContent=t?(t.updatedOn?`Last check-in ${fd(t.updatedOn)}. Saving counts as today's check-in.`:'No check-in yet. Saving counts as today\'s check-in.'):'';
  const editable=canEditBoard();
  for(const field of $('tform').querySelectorAll('input,select,textarea'))field.disabled=!editable;
  $('qup').hidden=$('tSave').hidden=!editable;
  $('tCancel').textContent=editable?'Cancel':'Close';
  $('ticketFields').hidden=!editable;
  $('ticketRead').hidden=editable;
  $('ticketRead').replaceChildren();
  if(!editable&&t){
    $('tMeta').textContent='View only';
    const fields=[['Title',t.title],['Stage',slabel(t.status)],['Owner',t.pic||'Unassigned'],
      ['Last check-in',t.updatedOn?fd(t.updatedOn):'No check-in yet'],['Latest update',t.update||'—']];
    if(t.blocked)fields.push(['Blocked',t.kendala||'No reason provided']);
    for(const [name,value] of fields){
      const label=document.createElement('strong'),text=document.createElement('div');
      label.textContent=name;
      text.textContent=value;
      $('ticketRead').append(label,text);
    }
  }
  $('tDel').hidden=!editable||!t;$('tSave').textContent=t?'Save check-in':'Add ticket';
  toolsUI?.bind("ticket");
  workspace?.setTicket(t);
  ops?.ticket(t);
  $('tdlg').showModal();
}
$('t_blocked').addEventListener('change',()=>{$('kWrap').hidden=!$('t_blocked').checked});
$('closeTicketPanel').onclick=()=>$('tdlg').close();
$('tCancel').addEventListener('click',()=>$('tdlg').close());
$('tSave').addEventListener('click',async()=>{
  if(!canEditBoard())return;
  const no=digits($('t_no').value);const title=$('t_title').value.trim();const p=document.querySelector('input[name=t_pic]:checked')?.value;
  if(!no||!title||!p){$('tMeta').textContent='Enter a ticket number, title and PIC.';return}
  const status=$('t_status').value;
  const d={no,title,pic:p,team:person(p).team||'',status,blocked:$('t_blocked').checked,kendala:$('t_blocked').checked?$('t_kendala').value.trim():'',update:$('t_update').value.trim(),closed:ARCH.includes(status),updatedOn:today()};
  if(editT?.pic===p){delete d.pic;delete d.team}
  else d.memberId=person(p).id;
  if(!editT||editT.status!==status)d.statusSince=today();
  if(retainOffline('ticket'))return;
  const savedDraft=toolsUI?.capture('ticket');
  const btn=$('tSave');btn.disabled=true;
  try{
    let change;
    if(editT){change=await db.doc('tickets/'+editT.id).update(d,editT.revision??null)}
    else{if(tickets.some(x=>x.id===no)){toast(`#${esc(no)} is already on the board`);return}await db.doc('tickets/'+no).set({...d,createdOn:today()})}
    if(savedDraft&&!savedDraft.finish())return;
    $('tdlg').close();
    if(change)offerUndo(change,`#${no} checked in`);else toast(`#${esc(no)} checked in · <i>fresh</i>`);
  }catch(err){
    if(!editT&&err.code==='edit-conflict')$('tMeta').textContent='Ticket number already exists. Check the board and archive.';
    else if(!editT&&window.FirebaseDb.isPermissionDenied(err))toast('Check your access. For a deleted ticket number, ask the reviewer to restore it from Activity.');
    else saveError(err,editT?'ticket':null);
  }finally{btn.disabled=false}
});
$('tDel').addEventListener('click',async()=>{if(!canEditBoard()||!editT)return;const b=$('tDel');if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Tap again to delete';setTimeout(()=>{b.dataset.armed='';b.textContent='Delete'},3000);return}
  try{const draft=toolsUI?.capture('ticket'),id=editT.id,change=await db.doc('tickets/'+id).delete(editT.revision??null);if(draft&&!draft.finish())return;$('tdlg').close();offerUndo(change,'Ticket #'+id+' deleted')}catch(err){saveError(err,'ticket')}});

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
$('logOptions').addEventListener('click',()=>{
  const button=$('logOptions');
  button.setAttribute('aria-expanded',button.getAttribute('aria-expanded')!=='true');
});
function renderLog(){
  if(!canLog||!logReady)return;
  for(const button of $('band').querySelectorAll('[data-kind]')){
    button.setAttribute('aria-pressed',button.dataset.kind===$('l_fty').value);
  }
  const reqs=[...new Set(suggestionRows().map(l=>(l.reqBy||'').trim()).filter(Boolean))].sort();
  $('reqList').innerHTML=reqs.map(r=>`<option value="${esc(r)}">`).join('');
  const L=filteredLogs().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.ts||0)-(a.ts||0));
  const dayTot={};L.forEach(l=>dayTot[l.date]=(dayTot[l.date]||0)+(longQ(l)?0:(+l.minutes||0)));
  const groups={};L.slice(0,shown).forEach(l=>(groups[l.date]=groups[l.date]||[]).push(l));
  const nc=L.filter(longQ).length,any=drill||$('l_q').value.trim()||$('l_fby').value||$('l_fty').value||$('l_fst').value;
  $('logSum').textContent=any||nc?`${L.length} ${L.length===1?'entry':'entries'} · ${H(sum(counted(L)))}${nc?` · ${nc} excluded`:''}`:'';
  $('clearF').hidden=!any;
  const filters=['l_fty','l_fby','l_fst'].filter(id=>$(id).value).length;
  $('logOptions').textContent=filters?`Filters (${filters}) & export`:'Filters & export';
  $('drillBox').innerHTML=drill?`<button type="button" class="drill" id="dropDrill" aria-label="Remove filter ${esc(drill.label)}" style="margin-bottom:10px"><span>From Pulse: ${esc(drill.label)}</span><b aria-hidden="true">×</b></button> <a class="lk" href="#pulse">Back to Pulse</a>`:'';
  $('logMore').innerHTML=L.length>shown?`<span>Showing ${shown} of ${L.length}</span><button class="btn" type="button" id="moreBtn">Show 25 more</button>`:(L.length>25?`<span>All ${L.length} entries shown</span><button class="btn ghost" type="button" id="lessBtn">Show fewer</button>`:'');
  const row=l=>`<tr class="e${longQ(l)?' nc':''}" data-id="${esc(l.id)}"><td class="rq">${canEditLog()?`<button type="button" class="d" aria-label="Edit ${esc(l.desc)}">${esc(l.desc)}</button> <button class="lk copyLog" type="button" aria-label="Duplicate ${esc(l.desc)}">Duplicate</button>`:`<strong>${esc(l.desc)}</strong>`}<div class="m"><span><i class="dot" style="background:${tc(l.type)};margin-right:6px"></i>${esc(l.type)}</span>${l.ticket?`<a href="${RM}${encodeURIComponent(l.ticket)}" target="_blank" rel="noopener">#${esc(l.ticket)}</a>`:''}${l.urgent?'<span class="tag red">Urgent</span>':''}${l.status&&l.status!=='Done'?`<span class="tag or">${esc(l.status)}</span>`:''}${l.delayed?`<span>delayed #${esc(l.delayed)}</span>`:''}${longQ(l)?'<span class="tag or">Not counted: over 8h</span>':''}</div></td><td class="by">${esc(l.originalLabel??l.by)}</td><td class="fr">${esc(l.reqBy||'')}</td><td class="tm">${esc(l.reqTime||'')}</td><td class="h">${H(+l.minutes||0)}</td></tr>`;
  $('logList').innerHTML=L.length?`<table class="log"><thead><tr><th>Request</th><th class="by">Handled by</th><th class="fr">Requested by</th><th class="tm">Time</th><th class="h">Hours</th></tr></thead>${Object.keys(groups).map(d=>`<tbody><tr class="dayr"><th colspan="5" scope="rowgroup">${d===today()?'Today':esc(fd(d))}<span>${H(dayTot[d])}</span></th></tr>${groups[d].map(row).join('')}</tbody>`).join('')}</table>`:`<div class="empty">${any?'No entries match these filters in this period.':'Nothing logged in this period.'}</div>`;
  markEditing();
}
function clearFilters(){for(const i of['l_q','l_fby','l_fty','l_fst'])$(i).value=''}
$('clearF').addEventListener('click',()=>{clearFilters();drill=null;shown=25;renderLog();$('l_q').focus()});
$('drillBox').addEventListener('click',e=>{if(e.target.closest('#dropDrill')){drill=null;shown=25;renderLog();$('l_q').focus()}});
for(const i of['l_fty','l_fst'])$(i).addEventListener('change',()=>{shown=25;renderLog()});
$('l_q').addEventListener('input',()=>{shown=25;renderLog()});$('l_fby').addEventListener('change',()=>{shown=25;renderLog()});
$('logMore').addEventListener('click',e=>{if(e.target.id==='moreBtn'){shown+=25;renderLog()}if(e.target.id==='lessBtn'){shown=25;renderLog();$('logList').scrollIntoView({block:'start'})}});
$('logList').addEventListener('click',e=>{if(e.target.closest('a'))return;const en=e.target.closest('.e');if(!en)return;const l=logs.find(x=>x.id===en.dataset.id);if(l){if(e.target.closest('.copyLog'))reuseLog(l,true);else editEntry(l)}});
$('band').addEventListener('click',async e=>{if(!canEditLog())return;const k=e.target.closest('[data-ok]');if(k){try{const change=await db.doc('unplanned/'+k.dataset.ok).update({longOk:true},logs.find(l=>l.id===k.dataset.ok)?.revision??null);offerUndo(change,'Entry included in totals')}catch(err){saveError(err)}return}const b=e.target.closest('.wl');if(!b)return;const l=logs.find(x=>x.id===b.dataset.log);if(!l)return;if(view!=='unplanned')location.hash='unplanned';setTimeout(()=>editEntry(l),60)});
function editEntry(l){
  if(!canEditLog()||$('logBtn').disabled)return;
  if(editLog?.id===l.id){openForm(true);$('l_desc').focus();return}
  if(draftChanged&&!confirm('Leave this form and edit the selected entry? Only drafts saved on this device can be recovered.'))return;
  resetComposer(l);editLog=l;syncDuplicate();
  const ti=TYPES.findIndex(t=>t.n===l.type);if(ti>=0)$('l_type_'+ti).checked=true;
  $('l_desc').value=l.desc||'';
  if($('l_min_'+l.minutes))$('l_min_'+l.minutes).checked=true;else $('l_minc').value=l.minutes||'';
  $('l_ticket').value=l.ticket||'';$('l_req').value=l.reqBy||'';$('l_time').value=l.reqTime||'';$('l_urg').checked=!!l.urgent;
  $(l.status==='In progress'?'l_st_1':'l_st_0').checked=true;
  $('l_date').value=l.date||today();$('l_delayed').value=l.delayed||'';$('l_sp').value=l.sp??'';$('l_fix').value=l.appFix||'';$('l_notes').value=l.notes||'';
  $('more').open=!!(l.delayed||l.notes||l.sp||l.appFix);
  openForm(true);markEditing();$('logf').classList.add('editing');$('cTitle').textContent='Editing entry';$('cSub').textContent=`Logged ${fd(l.date)} by ${l.by}`;$('logBtn').textContent='Save changes';$('cancelEdit').hidden=false;$('delLog').hidden=false;minRead();
  toolsUI?.bind('log');
  $('logf').scrollIntoView({block:'start'});$('l_desc').focus({preventScroll:true});
}
// after an edit, go back to the row it started from
function leaveEdit(id){
  resetComposer();
  openForm(!!splitLog?.matches);
  if(!id)($('openLog').hidden?$('l_desc'):$('openLog')).focus();
  setTimeout(()=>{const r=id&&document.querySelector(`.log tr[data-id="${CSS.escape(id)}"]`);if(r){r.scrollIntoView({block:'center'});r.querySelector('.d').focus({preventScroll:true})}},30)}
$('cancelEdit').addEventListener('click',()=>{toolsUI?.clear('log');leaveEdit(editLog?.id)});
$('delLog').addEventListener('click',async()=>{if(!canEditLog()||!editLog)return;const b=$('delLog');if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Tap again to delete';setTimeout(()=>{b.dataset.armed='';b.textContent='Delete'},3000);return}
  try{const draft=toolsUI?.capture('log'),{id,desc}=editLog,change=await db.doc('unplanned/'+id).delete(editLog.revision??null);if(draft&&!draft.finish())return;offerUndo(change,'Deleted · '+desc.slice(0,60));leaveEdit()}catch(err){saveError(err,'log')}});
$('logf').addEventListener('submit',async e=>{
  e.preventDefault();
  if(!canEditLog())return;
  const by=document.querySelector('input[name=l_by]:checked')?.value,type=document.querySelector('input[name=l_type]:checked')?.value,desc=$('l_desc').value.trim(),minutes=getMin();
  const miss=[!desc&&'desc',!by&&'by',!type&&'type',!minutes&&'min'].filter(Boolean);
  formErr(miss);
  if(miss.length){({desc:$('l_desc'),by:$('byChips').querySelector('input')||$('l_desc'),type:$('l_type_0'),min:$('l_minc')})[miss[0]].focus();return}
  if(!$('logf').checkValidity()){ $('more').open=true;$('logf').reportValidity();return }
  const sp=parseFloat($('l_sp').value);
  const d={date:$('l_date').value||today(),by,type,desc,minutes,ticket:digits($('l_ticket').value),reqBy:$('l_req').value.trim(),reqTime:$('l_time').value,urgent:$('l_urg').checked,status:document.querySelector('input[name=l_st]:checked')?.value||'Done',delayed:digits($('l_delayed').value),sp:isNaN(sp)?null:sp,appFix:$('l_fix').value,notes:$('l_notes').value.trim()};
  if(editLog?.by===by)delete d.by;else d.memberId=person(by).id;
  const rememberUid=!editLog&&$('rememberBy').checked?auth.currentUser()?.uid:null;
  if(retainOffline('log'))return;
  const savedDraft=toolsUI?.capture('log');
  const btn=$('logBtn');btn.disabled=true;
  try{
    if(editLog && editLog.minutes!==minutes)d.longOk=false;
    if(editLog){const id=editLog.id,change=await db.doc('unplanned/'+id).update(d,editLog.revision??null);if(savedDraft&&!savedDraft.finish())return;offerUndo(change,'Updated · '+desc.slice(0,48)+' · '+H(minutes));leaveEdit(id)}
    else{const id=Date.now().toString(36)+Math.random().toString(36).slice(2,6);await db.doc('unplanned/'+id).set({...d,ts:Date.now()});
      if(savedDraft&&!savedDraft.finish())return;
      if(rememberUid&&rememberUid===auth.currentUser()?.uid)LS.set('by.'+rememberUid,person(by).id);
      toast(`<i>+${H(minutes)}</i> logged for ${esc(by)}`);
      resetComposer();
      const expanded=$('logf').classList.contains('open');
      openForm(expanded);
      if(expanded&&view==='unplanned'&&canEditLog()){
        $('logf').scrollTop=0;
        $('l_desc').focus();
      }
    }
  }catch(err){saveError(err,editLog?'log':null)}finally{btn.disabled=false;toolsUI?.drawClock()}
});
const TSVH=['Date','Ticket no.','Ticket link','Type','Description','Handled by','Minutes spent','Hours spent','Story points','Urgent','Request time','Requested by','Status','Delayed ticket no.','Delayed ticket link','Root cause / notes','App fix could remove it?'];
const cell=v=>String(v??'').replace(/[\t\r\n]+/g,' ');
$('copyLog').addEventListener('click',async()=>{
  const all=await completeLogs();
  if(!all)return;
  const L=[...all].sort((a,b)=>(a.date||'').localeCompare(b.date||''));
  const rows=L.map(l=>{const d=pd(l.date);return[`${d.getMonth()+1}/${d.getDate()}/${d.getFullYear()}`,l.ticket,l.ticket?'#'+l.ticket:'',l.type,l.desc,l.originalLabel??l.by,l.minutes,(l.minutes/60).toFixed(1),l.sp??'',l.urgent?'TRUE':'FALSE',l.reqTime,l.reqBy,l.status,l.delayed,l.delayed?'#'+l.delayed:'',l.notes,l.appFix].map(cell).join('\t')});
  try{await navigator.clipboard.writeText([TSVH.join('\t'),...rows].join('\n'));toast(`Copied ${rows.length} rows. Paste into the Log tab.`)}catch{toast('Copy was blocked by the browser')}});
function filteredLogs(source=logs){
  const q=$('l_q').value.trim().toLowerCase(),fb=$('l_fby').value,ft=$('l_fty').value,fs=$('l_fst').value;
  const st={open:l=>l.status==='In progress',urgent:l=>l.urgent,long:longQ,nofix:l=>!l.appFix}[fs];
  return source.filter(l=>l.date>=rFrom&&l.date<=rTo&&(!drill||drill.test(l))&&(!fb||l.by===fb)&&(!ft||l.type===ft)&&(!st||st(l))&&(!q||[l.desc,l.ticket,l.reqBy,l.type,l.notes].join(' ').toLowerCase().includes(q)));
}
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
  const session=boardSession;
  if(!session||!canBoard)return null;
  try{
    const rows=await window.MarvelReads(session,()=>db.allTickets());
    return session===boardSession&&canBoard?rows.map(ticketRow):null;
  }catch{
    if(session===boardSession)toast('Could not load the full board. Try again.');
    return null;
  }
}
async function exportTickets(){
  if(!window.MarvelExporter){toast('Export helper failed to load');return}
  const owner=pic,development=devOnly,onlyBlocked=blockedOnly,onlyDue=dueOnly,onlyStage=stageFilter;
  const session=boardSession;
  const [board]=await Promise.all([completeBoard(),prepareWorkbook()]);
  if(!board||view!=='board'||session!==boardSession||!canBoard)return;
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
function isConfigured(){
  const fc=CFG.firebaseConfig||{};
  if(!fc.apiKey||fc.apiKey.startsWith('YOUR_'))return false;
  if(!fc.projectId||fc.projectId.startsWith('YOUR_'))return false;
  return Boolean(window.firebase);
}

function loadFreshAdapter(){
  // A cached adapter can predate the access-request API. Retry once per boot.
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const url=new URL($('firebaseAdapter').src);
    url.searchParams.set('retry',Date.now());
    script.src=url.href;
    const timer=setTimeout(reject,15000);
    script.onload=()=>{clearTimeout(timer);resolve()};
    script.onerror=()=>{clearTimeout(timer);reject()};
    document.head.append(script);
  });
}

function teardownSubs(){
  ops?.reset();
  toolsUI?.reset();
  plannerUI?.reset();
  workspace?.reset();
  boardSession=null;archiveLimit=25;archiveFilter='';pic='';
  previousScope='';blockedOnly=dueOnly=false;stageFilter='';layout=null;boardMarkup=null;
  setSprintView('board',false);boardLeft=0;$('ticketGrid').scrollLeft=0;
  $('stageFilter').replaceChildren();
  $('dueCount').textContent='';$('blockedOnly').textContent='Blocked';$('myTickets').textContent='Mine';
  $('ownerQuery').value='';showBreakdown=false;
  $('boardMessage').textContent=$('activeCount').textContent=$('filterSummary').firstElementChild.textContent='';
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
  $('tdlg').close();$('tform').reset();editT=null;dragId=null;
  $('findTicket').value='';
  $('logOptions').setAttribute('aria-expanded','false');
  $('matchCount').textContent='';matchIndex=-1;findOrigin=null;
  grants=null;resetComposer();openForm(!!splitLog?.matches);
  $('archiveSearch').value='';
  $('archiveCount').textContent='';
  for(const id of ['ticketGrid','ticketRead','boardReport','mobilePerson','closedList','closedSum','logList','logSum','drillBox','reqList','pgrid'])$(id).replaceChildren();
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
  const states={
    verify:['Verify your email','Send a verification link, open it in your inbox, then return here to continue.'],
    pending:['Request pending','You’ll get access here as soon as your request is approved.'],
    denied:['Access denied','Contact the reviewer if you need this decision reconsidered.'],
    error:['Could not check access','Check your connection and try again.'],
    approved:['No tabs available','Open the full app to use your approved tabs.'],
    viewer:['Board access only','Your role gives you access to the sprint board.'],
    editor:['Board access only','Your role gives you access to the sprint board.'],
    new:['Request access','The reviewer will choose which tabs you can use.']
  };
  const [title,description]=states[accessStatus]||states.error;
  b.innerHTML=`<div class="bhead" role="status"><b>${title}</b><span>${description}</span></div>
    <p class="muted" style="overflow-wrap:anywhere">Signed in as ${esc(authEmail)}</p>
    <div class="authacts">
      ${accessStatus==='new'?'<button class="btn pri" data-action="request">Request access</button>':''}
      ${accessStatus==='verify'?'<button class="btn pri" data-action="send">Send verification email</button><button class="btn" data-action="refresh">I’ve verified my email</button>':''}
      ${accessStatus==='error'?'<button class="btn" data-action="retry">Try again</button>':''}
    </div>`;
}

function startSession(user){
  stopAccess?.();stopQueue?.();teardownSubs();
  reviewQueue=null;accessStatus='';
  authState=user?'signed_in':'signed_out';
  authEmail=user?.email||'';
  authError='';authInfo='';
  if(!user){render();return}
  if(!user.emailVerified){accessStatus='verify';render();return}
  render();
  const fail=()=>{
    stopQueue?.();stopAccess?.();teardownSubs();reviewQueue=null;accessStatus='error';window.MarvelDiagnostics?.record('listener');render();
  };
  stopAccess=db.watchAccess(user,request=>{
    stopQueue?.();teardownSubs();reviewQueue=null;
    if(request){
      accessStatus=request.email===authEmail.toLowerCase()?request.status:'denied';
      grants=accessStatus==='denied'?null:accessFor(request);
      if(grants){linkedMember=request.memberId||null;subscribeCollections()}
      else{boardReady=logReady=true;render()}
      return;
    }
    // The reviewer has no request document. Only their Google login can list requests.
    accessStatus='new';
    stopQueue=db.watchQueue(records=>{
      const first=!reviewQueue;
      const previous=new Map((reviewQueue||[]).map(r=>[r.uid,r]));
      reviewQueue=records.map(r=>{
        const old=previous.get(r.uid);
        return old&&old.updatedAt?.isEqual?.(r.updatedAt)&&old.status===r.status?old:r;
      })
        .sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')||a.email.localeCompare(b.email));
      if(first){
        grants=presets.Internal;accessStatus='approved';
        subscribeCollections();
      }
      route();
    },err=>{
      if(!reviewQueue&&window.FirebaseDb.isPermissionDenied(err)){stopQueue?.();boardReady=logReady=true;render()}
      else fail();
    });
    render();
  },fail);
}

$('band').addEventListener('click',async e=>{
  const btn=e.target.closest('button[data-action]');
  if(!btn)return;
  const user=auth.currentUser();
  const action=btn.dataset.action;
  const row=btn.closest('.access-row');
  const buttons=(row||btn.parentElement).querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  try{
    if(action==='retry')startSession(user);
    if(action==='send'){
      await auth.sendVerification();
      toast('Verification email sent. Check your inbox.');
    }
    if(action==='refresh'){
      const refreshed=await auth.refreshVerification();
      if(user.uid!==auth.currentUser()?.uid)return;
      if(refreshed.emailVerified)startSession(refreshed);
      else toast('Open the verification link first, then try again.');
    }
    if(action==='request')await db.requestAccess();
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
    const session=boardSession={};
    unsubs.push(db.watchTickets(archiveStages,false,null,rows=>{
      if(session!==boardSession)return;
      canBoard=true;boardReady=true;
      tickets=rows.map(ticketRow);
      route();
    },()=>{
      if(session!==boardSession)return;
      boardSession=null;
      tickets=[];canBoard=false;boardReady=true;
      stopArchive();stopDelayed();resetSprint();
      accessStatus='error';window.MarvelDiagnostics?.record('listener');
      route();
    }));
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

$('band').addEventListener('submit',async e=>{
  if(e.target.id!=='authForm')return;
  e.preventDefault();
  const emailEl=$('auth_email'),passEl=$('auth_pass'),btn=e.submitter||$('authSubmitBtn');
  const create=btn.id==='authCreateBtn';
  authEmail=emailEl.value.trim();
  authError='';authInfo='';
  btn.disabled=true;btn.textContent=create?'Creating account…':'Signing in…';
  try{
    await auth.signIn(authEmail,passEl.value,create);
  }catch(err){
    authError=err?.message||'Sign-in failed.';
    render();
  }
});
$('band').addEventListener('click',async e=>{
  if(e.target.closest('#googleSignInBtn')){
    const btn=$('googleSignInBtn');
    authError='';authInfo='';
    btn.disabled=true;btn.textContent='Signing in…';
    try{
      await auth.signInWithGoogle();
    }catch(err){
      authError=err?.message||'Google sign-in failed.';
      render();
    }
    return;
  }
  if(!e.target.closest('#authResetBtn'))return;
  const emailEl=$('auth_email');
  if(!emailEl?.reportValidity())return;
  const button=$('authResetBtn');
  if(button.disabled)return;
  button.disabled=true;
  authEmail=emailEl.value.trim();
  authError='';authInfo='';
  try{
    await auth.sendPasswordReset(authEmail);
  }catch(err){
    if(err.code!=='auth/user-not-found')authError='Could not request a reset. Check the address or try again later.';
  }
  if(authState!=='signed_out')return;
  if(!authError)authInfo='If this address uses a password, check your inbox and spam folder for a reset link. For a Google account, use Sign in with Google.';
  render();
});
$('signOutBtn').addEventListener('click',()=>{
  if(auth)auth.signOut().catch(()=>{});
});

async function boot(){
  {const rg=LS.get('range',null);if(rg&&typeof rg==='object'){rPreset=rg.p||'week';rFrom=rg.f||'';rTo=rg.t||''}}
  devOnly=LS.get('devOnly',false);
  resetComposer();openForm(!!splitLog?.matches);
  if(!isConfigured()){
    authState='unconfigured';
    render();
    return;
  }
  authState='loading';
  render();
  const create=()=>window.FirebaseDb?.createFirebaseAdapter?.(window.firebase,CFG.firebaseConfig);
  try{
    let adapter=create();
    if(!adapter?.db?.restoreActivity||!adapter?.db?.setLeave||!adapter?.db?.watchTickets){
      await loadFreshAdapter();
      adapter=create();
    }
    if(!adapter?.db?.restoreActivity||!adapter?.db?.setLeave||!adapter?.db?.watchTickets)throw new Error('Incompatible Firebase adapter');
    auth=adapter.auth;
    db=adapter.db;
  }catch{
    authState='adapter_error';window.MarvelDiagnostics?.record('access');
    render();
    return;
  }
  auth.onAuthStateChanged(startSession);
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
const plannerUI=window.SprintPlanner?.mount({
  $,esc,today,shift,isWork,H,capacity,holidayNote,longQ,ticketRow,
  state:()=>({board:canBoard,edit:canEditBoard(),canLog,logReady,tickets,db})
});
const toolsUI=window.MarvelProductivity?.({
  $,esc,LS,today,openT,openForm,getMin,offerUndo,person,ARCH,toast,
  state:()=>({uid:auth?.currentUser()?.uid,project:CFG.firebaseConfig?.projectId,db,
    view,board:canBoard,log:canEditLog(),ticket:canEditBoard(),editLog,editT,tickets,people:PEOPLE}),
  restored:kind=>{
    if(kind==='log'){
      draftChanged=hasEntryDetails=true;
      minRead();syncDuplicate();formErr([]);openForm(true);
      $('more').open=true;
    }else $('kWrap').hidden=!$('t_blocked').checked;
  },
  discard:kind=>{
    if(kind==='ticket'){const t=editT;$('tdlg').close();openT(t?.id,t)}
    else if(editLog)leaveEdit(editLog.id);
    else resetComposer();
  }
});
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
  filters:()=>({pic,stageFilter,devOnly,blockedOnly,dueOnly}),
  apply:v=>{
    if(!canBoard)return;
    resetBoardFilters();pic=v.pic;stageFilter=v.stageFilter;devOnly=!!v.devOnly;blockedOnly=!!v.blockedOnly;dueOnly=!blockedOnly&&!!v.dueOnly;
    setSprintView('board');location.hash='board';renderBoard();
  }
});
document.addEventListener('keydown',useShortcut);
boot();
}
