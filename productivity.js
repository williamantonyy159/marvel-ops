'use strict';
window.MarvelProductivity=function({$,esc,LS,today,openT,openForm,getMin,offerUndo,person,ARCH,toast,state,restored,discard}){
  const forms={log:$('logf'),ticket:$('tform')};
  const bound={};
  let activePrefix='';
  // Also expire drafts for records that are never reopened.
  function expireDrafts(){
    try{
      for(const key of Object.keys(localStorage)){
        if(key.startsWith('mops.work.')&&key.includes('.draft.'))read(key);
      }
    }catch{} // Storage can be blocked by the browser.
  }
  const ttl=24*60*60*1000;
  const prefix=()=>{
    const {uid,project}=state();
    return uid?'mops.work.'+encodeURIComponent(project)+'.'+encodeURIComponent(uid)+'.':'';
  };
  const record=kind=>kind==='ticket'?state().editT:state().editLog;
  const draftKey=(kind,item)=>prefix()+'draft.'+kind+'.'+(item?'id.'+item.id:'new');
  function read(key){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(data?.expires&&data.expires<=Date.now()){localStorage.removeItem(key);return null}
      return data;
    }catch{return null}
  }
  function write(key,value){
    try{
      if(value===null)localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(value));
      return true;
    }catch{return false}
  }
  function hints(){
    const {ticket,log,editLog}=state();
    $('resumeTicket').hidden=!ticket||!read(draftKey('ticket',null));
    $('resumeLog').hidden=!log||!!editLog||bound.log?.dirty||!read(draftKey('log',null));
  }
  const fields={
    log:['l_desc','l_minc','l_ticket','l_req','l_time','l_urg','l_date','l_delayed','l_sp','l_fix','l_notes'],
    ticket:['t_title','t_status','t_update','t_blocked','t_kendala']
  };
  const radios={log:['l_by','l_type','l_min','l_st'],ticket:['t_pic']};
  function values(kind){
    const data={};
    for(const id of fields[kind])data[id]=$(id).type==='checkbox'?$(id).checked:$(id).value;
    if(kind==='ticket'&&!record(kind))data.t_no=$('t_no').value;
    for(const name of radios[kind]){
      const value=forms[kind].querySelector('input[name='+name+']:checked')?.value;
      data[name]=name==='t_pic'||name==='l_by'?person(value).id||value:value;
    }
    return data;
  }
  function valid(kind){
    const item=record(kind);
    return !!prefix()&&state()[kind]&&bound[kind]?.key===draftKey(kind,item);
  }
  function notice(kind,message,action){
    const box=$(kind+'Draft');
    box.hidden=false;
    box.innerHTML='<span role="status">'+esc(message)+'</span>'+
      (action?'<button type="button" class="lk" data-recover>'+action+'</button>':'')+
      '<button type="button" class="lk" data-discard>Discard draft</button>';
  }
  function bind(kind){
    const box=$(kind+'Draft');
    box.hidden=true;box.replaceChildren();
    delete bound[kind];
    if(!prefix()||!state()[kind])return;
    if(kind==='log')drawClock();
    const item=record(kind);
    const current=bound[kind]={key:draftKey(kind,item),revision:item?.revision??null};
    const data=read(current.key);
    if(data?.values){
      current.pending=data;
      const stale=data.revision!==current.revision;
      notice(kind,stale?'Record changed since this draft. Review it before editing.':
        'Unsaved draft on this device · '+new Date(data.at).toLocaleString(),stale?'View draft':'Restore');
    }
    hints();
  }
  function save(kind){
    if(!valid(kind))return false;
    const current=bound[kind];
    const now=Date.now();
    const data={at:now,expires:now+ttl,revision:current.revision,values:values(kind)};
    current.pending=null;
    current.dirty=true;
    current.data=data;
    const ok=write(current.key,data);
    if(current.ok!==ok)notice(kind,ok?'Draft saved on this device for 24 hours.':'Browser storage unavailable. Keep this form open.');
    current.ok=ok;
    hints();
    return ok;
  }
  function clear(kind){
    if(!valid(kind))return;
    const current=bound[kind];
    write(current.key,null);
    current.dirty=false;current.pending=null;current.ok=undefined;
    $(kind+'Draft').hidden=true;
    hints();
  }
  function capture(kind){
    const current=bound[kind],data=current?.data||current?.pending;
    return {finish(){
      if(!current)return true;
      if(current.data===data||current.pending===data){
        const stored=read(current.key);
        if(!stored||stored.at===data?.at)write(current.key,null);
      }
      if(current!==bound[kind]||!valid(kind))return false;
      if(current.data&&current.data!==data){
        notice(kind,'Earlier changes saved. Newer edits remain in this draft.');
        return false;
      }
      $(kind+'Draft').hidden=true;
      current.dirty=false;current.pending=null;
      hints();
      return true;
    }};
  }
  function recover(kind){
    const current=bound[kind];
    if(!valid(kind)||!current.pending)return;
    const data=current.pending;
    if(data.expires<=Date.now()){bind(kind);return}
    if(data.revision!==current.revision){
      const box=$(kind+'Draft');
      let copy=box.querySelector('textarea');
      if(!copy){
        copy=document.createElement('textarea');
        copy.className='in';copy.readOnly=true;copy.rows=6;
        copy.setAttribute('aria-label','Previous draft for copying');
        copy.value=Object.entries(data.values).map(([k,v])=>k.replace(/^[lt]_/,'')+' · '+v).join('\n');
        box.append(copy);
      }
      copy.focus();return;
    }
    for(const id of fields[kind]){
      const field=$(id);
      if(field.type==='checkbox')field.checked=!!data.values[id];
      else field.value=data.values[id]??'';
    }
    if(kind==='ticket'&&!record(kind))$('t_no').value=data.values.t_no||'';
    for(const name of radios[kind]){
      for(const input of forms[kind].querySelectorAll('input[name='+name+']')){
        const value=name==='t_pic'||name==='l_by'?person(input.value).id||input.value:input.value;
        input.checked=value===data.values[name];
      }
    }
    restored(kind);save(kind);
  }
  for(const [kind,form] of Object.entries(forms)){
    for(const event of ['input','change'])form.addEventListener(event,e=>{
      if(e.target.id==='rememberBy'||e.target.closest('.localDraft'))return;
      save(kind);
    });
    $(kind+'Draft').onclick=e=>{
      if(e.target.hasAttribute('data-recover'))recover(kind);
      if(e.target.hasAttribute('data-discard')&&valid(kind)&&confirm('Discard this local draft?')){
        const dirty=bound[kind].dirty;
        clear(kind);
        if(dirty)discard(kind);
      }
    };
  }
  $('resumeTicket').onclick=()=>{if(state().ticket){openT(null);recover('ticket')}};
  $('resumeLog').onclick=()=>{if(state().log&&!state().editLog){openForm(true);recover('log');$('l_desc').focus()}};

  // A stopwatch records elapsed time only. It never creates a work entry itself.
  let clock=null,tick=null;
  const elapsed=()=>clock.ms+(clock.start==null?0:Math.max(0,Date.now()-clock.start));
  function drawClock(){
    if(!clock)return;
    const seconds=Math.floor(elapsed()/1000),running=clock.start!=null;
    $('elapsed').textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
      .map(n=>String(n).padStart(2,'0')).join(':');
    $('clockToggle').textContent=running?'Pause':clock.ms?'Resume':'Start';
    const active=running||clock.ms>0;
    const inline=state().view==='unplanned'&&($('logf').classList.contains('open')||active||!$('resumeLog').hidden);
    $('timerDock').hidden=!state().log||inline;
    $('dockElapsed').textContent=active?$('elapsed').textContent:'';
    $('dockToggle').textContent=active?$('clockToggle').textContent:'Start timer';
    $('dockToggle').title=$('dockToggle').textContent;
    $('dockReview').hidden=!active;
    $('clockReset').hidden=!running&&!clock.ms;
    $('clockUse').hidden=running||!clock.ms;
    $('clockUse').textContent='Use '+Math.ceil(clock.ms/60000)+' min';
    $('clockUse').disabled=!!state().editLog||$('logBtn').disabled;
    $('clockNotice').textContent=clock.failed?'Timer is only available until reload.':
      state().editLog&&clock.ms?'Finish editing to use this time in a new entry.':'';
  }
  function setClock(value,persist=true){
    clearInterval(tick);
    clock=value||{ms:0,start:null};
    if(persist)clock.failed=!write(prefix()+'timer',value);
    drawClock();
    if(clock.start!=null)tick=setInterval(drawClock,1000);
  }
  $('clockToggle').onclick=()=>{
    if(!state().log||!clock)return;
    setClock(clock.start==null?{ms:clock.ms,start:Date.now()}:{ms:elapsed(),start:null});
  };
  $('dockToggle').onclick=()=>$('clockToggle').click();
  $('dockReview').onclick=()=>{
    if(!state().log||!clock)return;
    if(clock.start!=null)$('clockToggle').click();
    const uid=state().uid;
    function review(){
      if(!state().log||uid!==state().uid||state().view!=='unplanned')return;
      openForm(true);
      $('workClock').scrollIntoView({block:'center'});
      ($('clockUse').disabled?$('clockToggle'):$('clockUse')).focus();
    }
    if(state().view==='unplanned')review();
    else{
      window.addEventListener('hashchange',review,{once:true});
      location.hash='unplanned';
    }
  };
  $('clockReset').onclick=()=>{
    if(state().log&&confirm('Reset the timer without logging this time?'))setClock(null);
  };
  $('clockUse').onclick=()=>{
    if(!valid('log')||!clock?.ms||clock.start!=null||state().editLog||$('logBtn').disabled)return;
    if(bound.log.pending){openForm(true);$('clockNotice').textContent='Restore or discard the previous draft first.';return}
    if(getMin()&&!confirm('Replace the minutes in the current draft with the timer duration?'))return;
    openForm(true);
    $('l_minc').value=Math.ceil(clock.ms/60000);
    $('l_minc').dispatchEvent(new Event('input',{bubbles:true}));
    if(bound.log.ok)setClock(null);
    $('l_minc').focus();
  };
  window.addEventListener('storage',e=>{
    if(state().log&&e.key===prefix()+'timer')setClock(read(e.key),false);
  });

  const bulk=$('bulkDialog'),list=$('bulkList'),apply=$('bulkApply');
  let session=null;
  function selected(){
    return [...list.querySelectorAll('input:checked')].map(el=>session.rows[+el.value]);
  }
  function updateSelection(){
    if(!session||session.saving)return;
    const count=selected().length;
    $('bulkCount').textContent=count+' of '+session.rows.length;
    $('bulkAll').checked=count>0&&count===session.rows.length;
    $('bulkAll').indeterminate=count>0&&count<session.rows.length;
    const action=session.single&&$('blockAction').value;
    $('reasonField').hidden=action!=='block';
    apply.disabled=!count||action==='block'&&!$('blockReason').value.trim()||!(action||($('bulkStage').value||$('bulkOwner').value||$('bulkNote').value.trim()));
    $('bulkResult').textContent='Blocker changes, stage moves and notes count as check-ins. Reassignment alone keeps the check-in date.';
  }
  function closeBulk(){
    session=null;bulk.close();
    list.replaceChildren();$('bulkForm').reset();$('bulkResult').textContent='';
    $('bulkOwner').replaceChildren();$('bulkStage').replaceChildren();
  }
  $('bulkOpen').onclick=()=>openChanges();
  function openChanges(id){
    const {ticket,tickets,people}=state();
    if(!ticket||session?.saving)return;
    const byId=new Map(tickets.map(t=>[t.id,t]));
    const rows=id?[byId.get(id)].filter(Boolean):[...$('ticketGrid').querySelectorAll('.card')].map(c=>byId.get(c.dataset.id)).filter(Boolean);
    if(!rows.length){toast('No visible tickets to edit');return}
    session={rows,single:!!id};
    $('quickBlock').hidden=!id;
    $('bulkTitle').textContent=id?'Quick edit #'+rows[0].no:'Bulk edit tickets';
    $('bulkAll').parentElement.hidden=!!id;
    list.hidden=!!id;
    for(const field of $('bulkForm').elements)field.disabled=false;
    $('bulkForm').reset();
    $('bulkOwner').innerHTML='<option value="">Keep owner</option>'+people.filter(p=>p.active)
      .map(p=>`<option value="${esc(p.id)}">${esc(p.n)}</option>`).join('');
    $('bulkStage').innerHTML='<option value="">Keep stage</option>'+$('t_status').innerHTML;
    $('bulkStage').value='';
    list.innerHTML=rows.map((t,i)=>`<label><input type="checkbox" value="${i}">
      <span><b>#${esc(t.no)}</b> ${esc(t.title)}<small>${esc(t.pic)} · ${esc(t.status)}</small></span></label>`).join('');
    if(id){
      list.querySelector('input').checked=true;
      $('blockReason').value=rows[0].kendala||'';
      $('blockAction').options[0].textContent=rows[0].blocked?'Blocked · keep current':'Not blocked · keep current';
    }
    updateSelection();
    bulk.showModal();
  };
  $('bulkClose').onclick=closeBulk;
  $('dismissBulk').onclick=()=>{$('bulkReport').hidden=true};
  bulk.oncancel=e=>{if(session?.saving)e.preventDefault()};
  bulk.onclose=()=>{if(!bulk.open&&session)closeBulk()};
  $('bulkAll').onchange=e=>{
    list.querySelectorAll('input').forEach(i=>i.checked=e.target.checked);
    updateSelection();
  };
  $('bulkForm').oninput=e=>{if(e.target!==$('bulkAll'))updateSelection()};
  $('bulkForm').onchange=updateSelection;
  $('bulkForm').onsubmit=async e=>{
    e.preventDefault();
    if(!state().ticket||!session||session.saving||apply.disabled)return;
    const current=session, {db,people}=state();
    const owner=people.find(p=>p.active&&p.id===$('bulkOwner').value);
    const stage=$('bulkStage').value,note=$('bulkNote').value.trim();
    const result=$('bulkResult');
    if($('bulkOwner').value&&!owner){result.textContent='Owner unavailable. Reopen Bulk edit.';return}
    const blocker=current.single&&$('blockAction').value;
    const reason=$('blockReason').value.trim();
    if(blocker==='block'&&!reason)return;
    const jobs=[];
    for(const t of selected()){
      const patch={};
      if(owner&&owner.n!==t.pic)Object.assign(patch,{pic:owner.n,memberId:owner.id,team:owner.team});
      if(stage&&stage!==t.status)Object.assign(patch,{status:stage,statusSince:today(),closed:ARCH.includes(stage)});
      if(note){
        patch.update=[t.update,note].filter(Boolean).join('\n');
        if(patch.update.length>10000){result.textContent='Update too long for #'+t.no+'. Shorten the note.';return}
      }
      if(blocker==='block'&&(!t.blocked||reason!==t.kendala))Object.assign(patch,{blocked:true,kendala:reason});
      if(blocker==='clear'&&t.blocked)Object.assign(patch,{blocked:false,kendala:''});
      if(patch.status||note||'blocked' in patch)patch.updatedOn=today();
      if(Object.keys(patch).length)jobs.push({t,patch});
    }
    if(!jobs.length){result.textContent='Selected tickets already match these settings.';return}
    const summary=[blocker==='block'&&'Block: '+reason,blocker==='clear'&&'Clear blocker',owner&&'Assign to '+owner.n,stage&&'Move to '+stage,note&&'Append “'+note+'”'].filter(Boolean);
    if(!confirm([current.single?'Update #'+current.rows[0].no+'?':'Update '+jobs.length+' tickets?',...summary,jobs.map(j=>'#'+j.t.no).join(', ')].join('\n')))return;
    $('bulkReport').hidden=true;
    current.saving=true;
    for(const field of $('bulkForm').elements)field.disabled=true;
    result.textContent='Saving…';
    const failed=[],changes=[];
    let next=0;
    async function worker(){
      while(current===session&&state().ticket&&next<jobs.length){
        const {t,patch}=jobs[next++];
        try{
          const change=await db.doc('tickets/'+t.id).update(patch,t.revision??null);
          changes.push({t,change});
          if(current===session)offerUndo(change,'Updated #'+t.no);
        }catch(err){
          failed.push('#'+t.no+(err.code==='edit-conflict'?' changed since selection':' could not be saved'));
        }
        if(current===session)result.textContent='Processed '+(changes.length+failed.length)+' of '+jobs.length;
      }
    }
    await Promise.all(Array.from({length:Math.min(4,jobs.length)},worker));
    if(session!==current)return;
    current.saving=false;
    if(!failed.length){
      closeBulk();
      toast(changes.length===1?'Updated #'+changes[0].t.no:'Updated '+changes.length+' tickets');
      return;
    }
    closeBulk();
    const report=$('bulkReport');
    report.hidden=false;
    report.querySelector('span').textContent='Updated '+changes.length+' of '+jobs.length+'. '+failed.join('. ')+(current.single?'. Reopen Quick edit to review the latest version.':'. Reopen Bulk edit to review the latest versions.');
    report.scrollIntoView({block:'nearest'});
  };

  function density(compact){
    $('ticketGrid').classList.toggle('compact',compact);
    $('compactBoard').setAttribute('aria-pressed',String(compact));
  }
  $('compactBoard').onclick=()=>{
    if(!state().board)return;
    const compact=!$('ticketGrid').classList.contains('compact');
    LS.set('compact.'+state().uid,compact);
    density(compact);
  };
  function sync(){
    const {uid,board,log,ticket}=state();
    $('boardTools').hidden=!board;
    $('bulkOpen').hidden=!ticket;
    $('workClock').hidden=!log;
    $('timerDock').hidden=true;
    if(!uid)return;
    if(activePrefix!==prefix()){activePrefix=prefix();expireDrafts()}
    if(board)density(LS.get('compact.'+uid,false));
    if(log){
      if(!valid('log'))bind('log');
      if(!clock)setClock(read(prefix()+'timer'),false);
      else drawClock();
    }else{
      clearInterval(tick);clock=null;
      delete bound.log;
    }
    if(!ticket){
      $('bulkReport').hidden=true;
      delete bound.ticket;
      if(session)closeBulk();
    }
    hints();
  }
  function reset(){
    activePrefix='';
    $('bulkReport').hidden=true;
    $('bulkReport').querySelector('span').textContent='';
    clearInterval(tick);clock=null;
    if(session)closeBulk();
    for(const kind of Object.keys(forms)){
      delete bound[kind];
      $(kind+'Draft').hidden=true;
      $(kind+'Draft').replaceChildren();
    }
    $('boardTools').hidden=$('timerDock').hidden=$('workClock').hidden=true;
    $('dockElapsed').textContent='';
    density(false);
  }
  return {quick:openChanges,sync,reset,save,bind,capture,clear,drawClock};
};
