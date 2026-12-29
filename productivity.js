'use strict';
// Legacy board bulk edits and density. Drafts and timekeeping live in the Vite bundle.
window.MarvelProductivity=function({$,esc,LS,today,offerUndo,ARCH,toast,state}){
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
    const {uid,board,ticket}=state();
    $('boardTools').hidden=!board;
    $('bulkOpen').hidden=!ticket;
    if(uid&&board)density(LS.get('compact.'+uid,false));
    if(!ticket){
      $('bulkReport').hidden=true;
      if(session)closeBulk();
    }
  }
  function reset(){
    $('bulkReport').hidden=true;
    $('bulkReport').querySelector('span').textContent='';
    if(session)closeBulk();
    $('boardTools').hidden=true;
    density(false);
  }
  return {quick:openChanges,sync,reset};
};
