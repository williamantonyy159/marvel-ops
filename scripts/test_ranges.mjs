// Synthetic, isolated Firestore emulator benchmark. Never points to production.
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import FirebaseDb from '../firebaseDb.js';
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
    await batch.commit();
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
