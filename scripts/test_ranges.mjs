// Synthetic, isolated Firestore emulator benchmark. Never points to production.
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import * as FirebaseDb from '../src/infrastructure/firebase/firebaseDb.mts';
const env=await initializeTestEnvironment({projectId:'demo-marvel-ranges',firestore:{host:'127.0.0.1',port:8181}});
try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx=>{
    const store=ctx.firestore(),batch=store.batch();
    const api=FirebaseDb.createFirebaseAdapter({apps:[],initializeApp:()=>({}),auth:()=>({}),firestore:()=>store},{}).db;
    for(let i=0;i<247;i++){
      const date=new Date(Date.UTC(2026,11,31-Math.floor(i/2))).toISOString().slice(0,10);
      batch.set(store.doc('unplanned/l'+i),{date,minutes:i+1,desc:'Example '+i});
      if(i%36===0)batch.set(store.doc('leave/d'+i),{date,person:'Rani',minutes:240});
    }
    for(const [id,kind,at] of [['a','tickets',1],['b','unplanned',2],['c','tickets',3],['d','tickets',3]]){
      batch.set(store.doc('activity/'+id),{kind,at});
    }
    const archive=['Review','Complete','Closed','IT - Complete','IT - Review'];
    for(let i=0;i<65;i++){
      const status=i<60?archive[i%5]:i===60?'IT - SIT':'On Development';
      batch.set(store.doc('tickets/'+i),{status,no:String(i)});
    }
    await batch.commit();
    const snapshot=watch=>new Promise((resolve,reject)=>{
      const stop=watch(rows=>{stop();resolve(rows)},reject);
    });
    const readBoard=(closed,limit)=>snapshot((ok,fail)=>api.watchTickets(archive,closed,limit,ok,fail));
    const active=await readBoard(false,null);
    const archived=await readBoard(true,null);
    assert.equal(active.length,5);
    assert.equal(archived.length,60);
    assert.equal((await readBoard(true,26)).length,26);
    assert.deepEqual((await readBoard(true,51)).slice(0,26),archived.slice(0,26));
    assert.equal((await api.allTickets()).length,65);
    assert.equal((await api.ticketById('0')).status,'Review');
    assert.equal(await api.ticketById('missing'),null);
    const delayed=await snapshot((ok,fail)=>api.watchTicketNumbers(['0','1'],ok,fail));
    assert.equal(delayed.length,2);
    console.log('PASS: 5 active of 65 tickets, bounded archive, legacy stages, delayed ticket lookups and full export');
    const first=await api.activityPage(null,2,'tickets');
    assert.ok(first.cursor);
    const last=await api.activityPage(first.cursor,2,'tickets');
    assert.equal(last.cursor,null);
    assert.deepEqual([...first.events,...last.events].map(e=>e.id),['d','c','a']);
    assert.equal((await api.activityPage()).events.length,4);
    await store.doc('activity/e').set({kind:'tickets',at:4});
    const delta=await api.activityPage(null,200,'tickets',3);
    assert.deepEqual(delta.events.map(e=>e.id),['e','d','c']);
    assert.deepEqual((await api.activityPage(null,200,null,3)).events.map(e=>e.id),['e','d','c']);
    console.log('PASS: incremental Activity query and tied timestamps');
    const read=(name,range)=>new Promise((ok,fail)=>{
      const stop=api.collection(name,range).onSnapshot(s=>{stop();ok(s.docs.map(d=>({id:d.id,...d.data()})))},fail);
    });
    async function measure(bounds){
      const start=performance.now();
      const data=await Promise.all(['unplanned','leave'].map(k=>read(k,bounds)));
      console.log(bounds?.join(' to ')||'Full',data.flat().length,'documents',Math.round(performance.now()-start),'ms');
      return data;
    }
    const full=await measure();
    if(!api.historyPage)return;
    for(const range of [['2026-12-21','2026-12-27'],['2026-11-30','2026-12-01'],['2027-01-01','2027-01-31'],['2026-12-25','2026-12-25'],['2026-01-01','2026-12-31']]){
      const result=await measure(range);
      const sort=rows=>rows.sort((a,b)=>a.id.localeCompare(b.id));
      full.forEach((rows,i)=>assert.deepEqual(sort(result[i]),sort(rows.filter(x=>x.date>=range[0]&&x.date<=range[1]))));
    }
    const older=[];
    let previous;
    do{
      const page=await api.historyPage(previous,'2026-12-21');
      older.push(...page.rows.map(x=>x.id));previous=page.cursor;
    }while(previous);
    assert.deepEqual(older.sort(),full[0].filter(x=>x.date<'2026-12-21').map(x=>x.id).sort());
    const ids=[];let cursor;
    do{
      const page=await api.historyPage(cursor);
      ids.push(...page.rows.map(x=>x.id));cursor=page.cursor;
    }while(cursor);
    assert.deepEqual(ids.sort(),full[0].map(x=>x.id).sort());
    assert.deepEqual((await api.exportLogs()).map(x=>x.id).sort(),ids);
    console.log('PASS: inclusive ranges, holidays, empty month, complete paging and export');
  });
}finally{await env.cleanup()}
