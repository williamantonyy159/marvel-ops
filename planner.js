'use strict';
const SprintPlanner=(()=>{
  const validDay=value=>/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&
    new Date(value).toISOString().slice(0,10)===value;
  function dates(start,end){
    if(!validDay(start)||!validDay(end)||start>end)return [];
    const span=(Date.parse(end)-Date.parse(start))/86400000+1;
    if(span>366)return [];
    return Array.from({length:span},(_,i)=>new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10));
  }
  function metrics(rows,days,isWork,today){
    const estimate=rows.reduce((n,r)=>n+r.estimate,0);
    const reported=rows.filter(r=>r.actual!=null);
    const actual=reported.reduce((n,r)=>n+r.actual,0);
    const difference=reported.reduce((n,r)=>n+r.actual-r.estimate,0);
    const count=days.filter(isWork).length;
    let work=0,unknown=0;
    const done=rows.filter(r=>{
      if(!['Complete','Closed'].includes(r.status))return false;
      if(!validDay(r.statusSince)||r.statusSince>today){unknown++;return false}
      return true;
    });
    const series=days.map(day=>{
      if(isWork(day))work++;
      const delivered=done.reduce((n,r)=>n+(r.statusSince<=day?r.estimate:0),0);
      return {day,ideal:count?estimate*(count-work)/count:null,remaining:day<=today?estimate-delivered:null};
    });
    return {estimate,actual,difference,reported:reported.length,unknown,series,count};
  }
  function forecast({available,days,history,logs,excluded,reserve,committed}){
    const counted=logs.filter(l=>!excluded(l));
    const rate=history&&counted.length?counted.reduce((n,l)=>n+Number(l.minutes||0),0)/history:null;
    const interruptions=reserve??(rate===null?null:rate*days);
    const budget=interruptions===null?null:Math.max(0,available-interruptions);
    return {rate,interruptions,budget,margin:budget===null?null:budget-committed};
  }
  function mount({$,esc,state,today,shift,isWork,H,capacity,holidayNote,longQ,ticketRow}){
    const panel=$('planner'),form=$('planForm'),select=$('planSelect'),rowsBox=$('planRows');
    const status=$('planStatus'),save=$('planSave'),newButton=$('planNew'),refresh=$('planReload');
    const opt=(value,text)=>`<option value="${esc(value)}">${esc(text)}</option>`;
    const hours=m=>m==null?'—':H(m);
    const signed=m=>(m>0?'+':'')+H(m);
    const stat=(title,value,detail)=>`<div><span class="muted">${esc(title)}</span><strong>${esc(value)}</strong><small>${esc(detail)}</small></div>`;
    let session=null,forecastTimer;
    const current=s=>session===s&&state().board;
    const readers=()=>state().canLog&&state().logReady;
    function reset(){
      clearTimeout(forecastTimer);
      session=null;panel.open=false;panel.hidden=true;
      select.replaceChildren();form.reset();form.hidden=true;
      for(const id of ['planRows','planProgress','planSummary','planChart','planCapacity','planStatus','planPick'])$(id).replaceChildren();
      $('planReserve').value='';
    }
    function sync(){
      const {board,edit}=state();
      if(!board){if(session)reset();panel.hidden=true;return}
      panel.hidden=false;
      if(!session)return;
      if(session.edit!==edit){reset();panel.hidden=false;return}
      if(!readers()){
        session.inputs=null;session.request=null;
        $('planCapacity').replaceChildren();
        $('planForecast').hidden=true;
      }else if(session.plan&&!session.loading&&panel.open){
        if(!session.request)requestForecast();
        else if(session.inputs)renderCapacity();
      }
    }
    function controls(busy){
      session.loading=busy;
      select.disabled=busy;refresh.disabled=busy;
      newButton.hidden=!session.edit;newButton.disabled=busy;
      save.hidden=!session.edit;save.disabled=busy;
      $('planFields').disabled=busy||!session.edit;
      $('planAddBar').hidden=!session.edit;
    }
    const changeOK=()=>!session?.dirty||confirm('Discard unsaved sprint changes?');
    async function load(id,create=false){
      if(!state().board)return;
      const {db,edit}=state();
      const s=session={edit,dirty:false,rows:[],previous:[]};
      clearTimeout(forecastTimer);
      form.hidden=true;controls(true);status.textContent='Loading sprints…';
      try{
        s.plans=await db.listSprints();
        if(!current(s))return;
        const day=today();
        const found=s.plans.find(p=>p.id===id)||s.plans.find(p=>p.start<=day&&p.end>=day)||
          s.plans.filter(p=>p.start>day).at(-1)||s.plans[0];
        s.plan=create||!found?{id:'',version:0,name:'',goal:'',start:day,end:shift(day,13)}:found;
        const plan=s.plan;
        select.innerHTML=s.plans.map(p=>opt(p.id,p.name+' · '+p.start)).join('')+(!plan.id?opt('',edit?'New sprint':'No sprints'):'');
        select.value=plan.id;
        if(!plan.id&&!edit){status.textContent='No sprints planned yet.';return}
        if(plan.id){
          s.previous=await db.readSprint(plan);
          if(!current(s))return;
          const active=new Map(state().tickets.map(t=>[t.id,t]));
          // Archived commitments may no longer be in the live board window.
          const missing=s.previous.filter(row=>!active.has(row.ticket));
          for(let i=0;i<missing.length;i+=10){
            const extra=await Promise.all(missing.slice(i,i+10).map(r=>db.ticketById(r.ticket)));
            if(!current(s))return;
            for(const t of extra)if(t)active.set(t.id,ticketRow(t));
          }
          s.rows=s.previous.map(r=>({...r,info:active.get(r.ticket)}));
        }
        $('planName').value=plan.name;$('planGoal').value=plan.goal;
        $('planStart').value=plan.start;$('planEnd').value=plan.end;
        $('planReserve').value='';
        form.hidden=false;
        status.textContent=plan.id?'Loaded. Refresh to include later board changes.':'Select tickets and enter their estimated hours.';
        drawRows();requestForecast();
      }catch(err){
        if(current(s))status.textContent=err.code==='edit-conflict'?'Sprint changed. Refresh to load it.':'Cannot load sprint plans. Check your connection and board access, then refresh.';
      }finally{if(current(s))controls(false)}
    }
    function drawRows(){
      const s=session,ids=new Set(s.rows.map(r=>r.ticket));
      const available=state().tickets.filter(t=>!ids.has(t.id)&&/^\d{1,32}$/.test(t.id));
      $('planPick').innerHTML=opt('','Choose an active ticket')+available.map(t=>opt(t.id,'#'+t.no+' · '+t.title)).join('');
      $('planAdd').disabled=!available.length;
      rowsBox.innerHTML=s.rows.map((r,i)=>{
        const label='#'+esc(r.ticket);
        const input=(field,name)=>`<input type="number" class="in" step="0.01" min="${field==='estimate'?'0.01':'0'}" max="8760"
          data-hours="${field}" aria-label="${name} hours for ${label}" ${field==='estimate'?'required':''}
          value="${r[field]==null?'':Math.round(r[field]/60*100)/100}">`;
        return `<tr data-row="${i}"><td><b>${label}</b> ${esc(r.info?.title||'Ticket unavailable')}
          <small>${esc([r.info?.pic,r.info?.status].filter(Boolean).join(' · '))}</small></td>
          <td>${input('estimate','Estimated')}</td><td>${input('actual','Actual')}</td><td class="n" data-variance></td>
          <td>${s.edit?`<button type="button" class="lk" data-remove="${i}" aria-label="Remove ${label}">Remove</button>`:''}</td></tr>`;
      }).join('');
      $('scopeEmpty').hidden=!!s.rows.length;
      calculate();
    }
    function totals(){
      return session.rows.map(r=>({...r,estimate:r.estimate||0,status:r.info?.status,statusSince:r.info?.statusSince}));
    }
    function calculate(){
      const s=session;
      s.days=dates($('planStart').value,$('planEnd').value);
      const m=s.metrics=metrics(totals(),s.days,isWork,today());
      for(const tr of rowsBox.children){
        const row=s.rows[+tr.dataset.row];
        tr.querySelector('[data-variance]').textContent=row.actual==null||!row.estimate?'—':signed(row.actual-row.estimate);
      }
      $('planSummary').innerHTML=stat('Committed',hours(m.estimate),s.rows.length+' tickets')+
        stat('Actual',m.reported?hours(m.actual):'—',m.reported+' of '+s.rows.length+' reported')+
        stat('Actual − estimate',m.reported?signed(m.difference):'—','Reported tickets only')+
        stat('Working days',m.count,'Excludes holidays');
      const groups=new Map();
      let finished=0;
      for(const row of s.rows){
        const name=row.info?.pic||'Unassigned';
        groups.set(name,(groups.get(name)||0)+(row.estimate||0));
        if(['Complete','Closed'].includes(row.info?.status))finished++;
      }
      const progress=$('planProgress');
      progress.innerHTML=s.rows.length?`<h3>Delivery · ${finished} of ${s.rows.length} complete or closed</h3>
        <progress aria-label="Tickets delivered" max="${s.rows.length}" value="${finished}"></progress>
        <h3>Estimated hours by owner</h3>${[...groups].sort((a,b)=>b[1]-a[1]).map(([owner,total])=>
          `<div class="planOwner"><span>${esc(owner)}</span><progress aria-label="${esc(owner)} share of estimates" max="${m.estimate||1}" value="${total}"></progress><b>${hours(total)}</b></div>`).join('')}`:'';
      drawChart(m);renderCapacity();
    }
    function drawChart(m){
      const box=$('planChart');
      if(!m.series.length){box.textContent='Select a valid sprint of up to 366 days.';return}
      if(!m.estimate){box.textContent='Add estimates to see the burndown.';return}
      const points=[{day:'Start',remaining:m.series[0].day<=today()?m.estimate:null,ideal:m.count?m.estimate:null},...m.series];
      const x=i=>64+564*i/(points.length-1), y=v=>18+159*(1-v/m.estimate);
      const plot=key=>points.map((p,i)=>p[key]==null?'':x(i)+','+y(p[key])).join(' ');
      const remaining=points.filter(p=>p.remaining!=null);
      const last=remaining.at(-1);
      const guides=[1,.5,0].map(f=>`<path d="M64 ${y(f*m.estimate)} H628" stroke="var(--line)"/>
        <text x="58" y="${y(f*m.estimate)+4}" text-anchor="end">${hours(f*m.estimate)}</text>`).join('');
      box.innerHTML=`<div class="planKey"><b>Remaining estimate</b> · Dashed line shows ideal pace</div>
        <svg viewBox="0 0 650 208" role="img" aria-label="Burndown of estimated hours remaining. Daily values follow.">
        ${guides}<polyline fill="none" stroke="var(--mute)" stroke-dasharray="6 5" stroke-width="2" points="${plot('ideal')}"/>
        <polyline fill="none" stroke="var(--h3)" stroke-width="3" points="${plot('remaining')}"/>
        ${last?`<circle cx="${x(remaining.length-1)}" cy="${y(last.remaining)}" r="4" fill="var(--h3)"/>`:''}
        <text x="64" y="201">${m.series[0].day}</text><text x="628" y="201" text-anchor="end">${m.series.at(-1).day}</text></svg>
        <p class="muted">${last?hours(last.remaining)+' remaining on '+last.day+'.':'Sprint has not started.'}
        Current scope, reconstructed using the current Complete or Closed stage date. Reopened and undated tickets stay open.
        ${m.unknown?m.unknown+' completion dates unavailable.':''}</p>
        <details><summary>Daily values</summary><div class="planDaily"><table class="tb"><thead><tr><th>Date</th><th>Ideal</th><th>Remaining</th></tr></thead>
        <tbody>${points.map(p=>`<tr><td>${p.day}</td><td>${hours(p.ideal)}</td><td>${hours(p.remaining)}</td></tr>`).join('')}</tbody></table></div></details>`;
    }
    function requestForecast(){
      clearTimeout(forecastTimer);
      const s=session,box=$('planCapacity');
      s.inputs=null;s.request=null;
      $('planForecast').hidden=!readers();
      if(!readers()||!s.days?.length){box.replaceChildren();return}
      const from=s.days[0],to=s.days.at(-1),anchor=from<today()?from:today();
      const first=shift(anchor,-28),last=shift(anchor,-1);
      const request=s.request={first,last};
      box.textContent='Loading leave and recent unplanned work…';
      forecastTimer=setTimeout(async()=>{
        if(!current(s)||!readers()||s.request!==request)return;
        try{
          const inputs=await state().db.planningInputs(from,to,first,last);
          if(!current(s)||!readers()||s.request!==request)return;
          s.inputs=inputs;
          renderCapacity();
        }catch{
          if(current(s)&&s.request===request)box.textContent='Capacity unavailable. Check access and refresh.';
        }
      },250);
    }
    function renderCapacity(){
      const s=session,box=$('planCapacity');
      if(!s.inputs||!readers()||!s.days.length)return;
      if(!$('planReserve').validity.valid){box.textContent='Use a nonnegative number with up to two decimal places.';return}
      const from=s.days[0],to=s.days.at(-1),{first,last}=s.request;
      const team=capacity(from,to,s.inputs.leave);
      const internal=new Set(team.people.map(p=>p.name));
      const committed=s.rows.reduce((n,r)=>n+(internal.has(r.info?.pic)?r.estimate||0:0),0);
      const reserve=$('planReserve').value;
      const f=forecast({available:team.total,days:s.metrics.count,committed,
        history:dates(first,last).filter(isWork).length,logs:s.inputs.logs,excluded:longQ,
        reserve:reserve!==''?Math.round(+reserve*60):null});
      box.innerHTML=`<div class="sprintMetrics">${stat('Available',H(team.total),H(team.leave)+' leave deducted')}
        ${stat('Unplanned reserve',hours(f.interruptions),reserve!==''?'Scenario':f.rate==null?'No history':H(f.rate)+' per working day')}
        ${stat('Sprint capacity',hours(f.budget),'After reserve')}
        ${stat(f.margin<0?'Over capacity':'Headroom',f.margin==null?'—':hours(Math.abs(f.margin)),H(committed)+' internal commitments')}</div>
        ${f.budget>0?`<label>Internal commitments · ${Math.round(100*committed/f.budget)}% of capacity
          <progress max="${Math.max(f.budget,committed)}" value="${committed}" class="${committed>f.budget?'over':''}"></progress></label>`:''}
        <p class="muted">Full sprint · Internal team only. ${H(s.metrics.estimate-committed)} outside the internal roster excluded.
          Baseline uses counted unplanned work from ${first} through ${last}.
          ${f.rate===null?'Enter a reserve to model interruptions without history.':''}
          ${esc(holidayNote(from,to))}</p>`;
    }
    function dirty(){
      session.dirty=true;
      status.textContent='Unsaved changes';
    }
    panel.ontoggle=()=>{
      if(!panel.open||!state().board)return;
      if(!session)load();
      else if(!session.loading&&session.plan&&!session.request&&session.days)requestForecast();
    };
    newButton.onclick=()=>{if(state().edit&&changeOK())load(null,true)};
    refresh.onclick=()=>{if(changeOK())load(session?.plan?.id)};
    select.onchange=()=>{
      if(changeOK())load(select.value);
      else select.value=session.plan.id;
    };
    $('planReserve').oninput=renderCapacity;
    $('planReserve').onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
    $('planAdd').onclick=()=>{
      if(!session?.edit||session.loading)return;
      const t=state().tickets.find(t=>t.id===$('planPick').value);
      if(!t){
        status.textContent='Choose a current ticket. Refresh to load recent board changes.';
        return;
      }
      if(session.rows.some(r=>r.ticket===t.id))return;
      session.rows.push({ticket:t.id,estimate:null,actual:null,info:t});
      dirty();drawRows();rowsBox.lastElementChild.querySelector('input').focus();
    };
    rowsBox.onclick=e=>{
      const button=e.target.closest('[data-remove]');
      if(!button||!session?.edit||session.loading)return;
      const index=+button.dataset.remove;
      if(session.rows[index].actual!=null&&!confirm('Remove this ticket and its recorded hours from this sprint?'))return;
      session.rows.splice(index,1);dirty();drawRows();
    };
    $('planFields').oninput=e=>{
      if(!session?.edit||session.loading||e.target===$('planPick'))return;
      const input=e.target;
      dirty();
      if(input.dataset.hours){
        const row=session.rows[+input.closest('tr').dataset.row];
        row[input.dataset.hours]=input.value===''||!input.validity.valid?null:Math.round(+input.value*60);
        calculate();
      }else if(input.id==='planStart'||input.id==='planEnd'){
        session.inputs=null;
        calculate();requestForecast();
      }
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      const s=session;
      if(!s?.edit||!state().edit||s.loading)return;
      const plan={...s.plan,name:$('planName').value.trim(),goal:$('planGoal').value.trim(),
        start:$('planStart').value,end:$('planEnd').value};
      if(!plan.name||!dates(plan.start,plan.end).length){status.textContent='Enter a sprint name and valid dates spanning at most 366 days.';return}
      if(!s.rows.length||s.rows.some(r=>!r.estimate)){status.textContent='Add at least one ticket and estimate every ticket.';return}
      const items=s.rows.map(({ticket,estimate,actual})=>({ticket,estimate,actual}));
      controls(true);status.textContent='Saving sprint…';
      try{
        const saved=await state().db.saveSprint(plan,items,s.previous);
        if(!current(s))return;
        s.plan=saved;s.previous=items;s.dirty=false;
        if(!plan.id)select.value='';
        const option=select.selectedOptions[0];
        option.value=saved.id;option.textContent=plan.name+' · '+plan.start;
        status.textContent='Sprint saved. Refresh to include later board changes.';
      }catch(error){
        if(current(s))status.textContent=error.code==='edit-conflict'?
          'Another editor saved this sprint. Copy your changes before refreshing.':'Could not save. Your edits are still here. Check your connection and access.';
      }finally{if(current(s))controls(false)}
    };
    window.addEventListener('beforeunload',e=>{if(session?.dirty){e.preventDefault();e.returnValue=true}});
    return {sync,reset};
  }
  return {dates,metrics,forecast,mount};
})();
if(typeof module!=='undefined')module.exports=SprintPlanner;
else window.SprintPlanner=SprintPlanner;
