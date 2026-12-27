// Pure calculations shared by the workspace and synthetic regression tests.
(function(root){
  'use strict';
  const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function groups(rows,by){
    const map=new Map();
    for(const row of rows){
      const k=by(row);
      if(!map.has(k))map.set(k,[]);
      map.get(k).push(row);
    }
    return [...map.entries()];
  }
  function cycle(rows,from,to){
    const seen=new Set(),stack=[to];
    const edges=new Map(groups(rows.filter(x=>x.kind==='dependency'),r=>r.ticket));
    while(stack.length){
      const id=stack.pop();
      if(id===from)return true;
      if(seen.has(id))continue;
      seen.add(id);
      for(const edge of edges.get(id)||[])stack.push(edge.target);
    }
    return false;
  }
  function nextDue(due,days,today,shift){
    const late=Math.floor((Date.parse(today)-Date.parse(due))/86400000);
    return shift(due,days*Math.max(1,Math.floor(late/days)+1));
  }
  const delivered=t=>['Complete','Closed'].includes(t?.status);
  function risk(active,work,today,age,limit,all=active){
    const board=new Map(all.map(t=>[t.id,t]));
    const byTicket=new Map(groups(work,r=>r.ticket));
    return active.map(t=>{
      const reasons=[];
      if(t.blocked)reasons.push(t.kendala||'Blocked');
      const days=t.statusSince?age(t.statusSince):null;
      if(days>=limit)reasons.push(days+' working days in '+t.status);
      if(!t.updatedOn||age(t.updatedOn)>=2)reasons.push('Review last update');
      for(const row of byTicket.get(t.id)||[]){
        if(row.kind==='task'&&!row.done&&row.due&&row.due<=today)reasons.push('Due '+row.due+' · '+row.body);
        if(row.kind==='dependency'&&!delivered(board.get(row.target)))reasons.push('Waiting on #'+row.target);
      }
      return {t,reasons,days};
    }).filter(r=>r.reasons.length).sort((a,b)=>Number(b.t.blocked)-Number(a.t.blocked)||b.reasons.length-a.reasons.length||(b.days||0)-(a.days||0));
  }
  function sprint({items,board,days,elapsed,available,logs}){
    const map=new Map(board.map(t=>[t.id,t]));
    const rows=items.map(i=>({...i,t:map.get(i.ticket)}));
    const sum=(a,k)=>a.reduce((n,x)=>n+(Number(x[k])||0),0);
    const done=rows.filter(x=>delivered(x.t));
    const total=sum(rows,'estimate'),finished=sum(done,'estimate');
    const used=sum(logs,'minutes');
    const owners=available.people.map(p=>{
      const tasks=rows.filter(x=>x.t?.pic===p.name);
      const planned=sum(tasks,'estimate');
      const interrupted=sum(logs.filter(l=>l.by===p.name),'minutes');
      return {...p,planned,interrupted,margin:p.available-planned-interrupted};
    }).sort((a,b)=>a.margin-b.margin);
    return {rows,done,total,finished,used,owners,actual:sum(rows,'actual'),
      measured:rows.filter(i=>i.actual!=null).length,
      forecast:elapsed>0&&days>0?Math.min(total,Math.round(finished*days/elapsed)):null,
      unknown:rows.filter(i=>!i.t).length};
  }
  function incidents(logs){
    return groups(logs.filter(x=>x.type==='Production case'&&key(x.desc)),x=>key(x.desc))
      .filter(([,list])=>list.length>1).map(([,list])=>({label:list[0].desc,count:list.length,
        minutes:list.reduce((n,l)=>n+Number(l.minutes),0)})).sort((a,b)=>b.minutes-a.minutes);
  }
  const api={key,groups,cycle,nextDue,delivered,risk,sprint,incidents};
  if(typeof module!=='undefined')module.exports=api;
  else root.OpsCore=api;
})(globalThis);
