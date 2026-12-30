const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const {readFileSync} = require('node:fs');
const test = require('node:test');

test('Concurrent reads share one request, isolated by session and cleared on failure',async()=>{
  const w = {};
  new Function('window',readFileSync('reads.js','utf8'))(w);
  let calls=0;
  const scope={}, load=()=>++calls;
  const first=w.MarvelReads(scope,load);
  assert.equal(w.MarvelReads(scope,load),first);
  assert.equal(await w.MarvelReads({},load),2);
  assert.equal(await first,1);
  assert.equal(await w.MarvelReads(scope,load),3);
  await assert.rejects(w.MarvelReads(scope,()=>Promise.reject(new Error('offline'))));
  assert.equal(await w.MarvelReads(scope,load),4);
});
test('Diagnostics discard raw content, remain bounded and return a copy',()=>{
  const {window:w}=new JSDOM('',{runScripts:'outside-only'});
  w.eval(readFileSync('diagnostics.js','utf8'));
  const api=w.MarvelDiagnostics;
  for(let i=0;i<55;i++)api.record('render',120);
  api.record('secret');
  w.dispatchEvent(new w.ErrorEvent('error',{message:'secret'}));
  w.dispatchEvent(new w.Event('unhandledrejection'));
  const rows=api.snapshot();
  assert.equal(rows.length,50);
  assert.equal(rows.at(-2).kind,'script');
  assert.equal(rows.at(-1).kind,'promise');
  assert.ok(!JSON.stringify(rows).includes('secret'));
  rows[0].kind='secret';
  assert.equal(api.snapshot()[0].kind,'render');
  w.close();
});

const C=require('../src/features/reports/metrics.mts');
test('Dependency cycles, stages, overdue checks and recurrence',()=>{
  const links=[{kind:'dependency',ticket:'1',target:'2'},{kind:'dependency',ticket:'2',target:'3'}];
  assert.ok(C.cycle(links,'3','1'));
  assert.ok(!C.cycle(links,'4','1'));
  assert.ok(C.cycle(links,'3','3'));
  const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
  assert.equal(C.nextDue('2026-12-25',7,'2027-01-01',shift),'2027-01-08');
  const t={id:'1',status:'SIT',statusSince:'2027-01-01',updatedOn:'2027-01-07'};
  const age=d=>d===t.statusSince?5:1;
  assert.equal(C.risk([t],links,'2027-01-07',age,5)[0].reasons.length,2);
  assert.equal(C.risk([t],links,'2027-01-07',age,6,[t,{id:'2',status:'Closed'}]).length,0);
});
test('Forecast distinguishes missing actuals, available capacity, interruptions and unknown tickets',()=>{
  const data={board:[{id:'1',pic:'A',status:'Complete'},{id:'2',pic:'B',status:'SIT'}],
    items:[{ticket:'1',estimate:100,actual:0},{ticket:'2',estimate:300,actual:null},{ticket:'3',estimate:100,actual:null}],
    days:10,elapsed:5,available:{people:[{name:'A',available:150},{name:'B',available:200}]},logs:[{by:'A',minutes:40}]};
  const result=C.sprint(data);
  assert.equal(result.unknown,1);
  assert.equal(result.measured,1);
  assert.equal(result.actual,0);
  assert.deepEqual(result.owners.map(x=>x.margin),[-100,10]);
  assert.equal(result.forecast,200);
  assert.equal(C.sprint({...data,elapsed:0}).forecast,null);
  assert.deepEqual(C.incidents(['Payment error','payment  ERROR!','Different'].map(desc=>({desc,type:'Production case',minutes:10}))),
    [{label:'Payment error',count:2,minutes:20}]);
});
test('Usage aggregates paged counters and never assumes missing rates or samples are free',async()=>{
  const {usage,estimate}=await import('./usage.mjs');
  const data=await usage('sample',new Date(),async url=>Response.json({
    nextPageToken:url.searchParams.has('pageToken')?undefined:'two',
    timeSeries:[{points:[{value:{int64Value:'25000'}}]}]
  }));
  assert.deepEqual(data.counts,{read:50000,write:50000,delete:50000});
  const rates={read:1,write:2,delete:1};
  assert.equal(estimate(data.counts,rates),2);
  assert.equal(estimate({...data.counts,read:null},rates),null);
  assert.equal(estimate(data.counts,{}),null);
});

test('Missing composite indexes preserve recent-first windows and detach fallback listeners',()=>{
  const {createFirebaseAdapter}=require('../src/infrastructure/firebase/firebaseDb.mts');
  let fail,receive,stopped=false;
  const ordered={limit(n){assert.equal(n,3);return this},onSnapshot(opts,cb,err){fail=err;return ()=>{}}};
  const q={where(field,op,id){assert.deepEqual([field,op,id],['mention','==','Rani']);return this},
    orderBy(field,dir){assert.deepEqual([field,dir],['at','desc']);return ordered},
    onSnapshot(opts,cb){receive=cb;return ()=>{stopped=true}}};
  const {db}=createFirebaseAdapter({initializeApp:()=>({}),auth:()=>({}),firestore:()=>({collection:()=>q})},{});
  let result;
  const stop=db.watchBoardWork('inbox','Rani',(rows,more)=>{result={ids:rows.map(r=>r.id),more}},assert.fail,2);
  fail({code:'failed-precondition'});
  receive({metadata:{},docs:[1,4,2].map(n=>({id:String(n),data:()=>({at:{toMillis:()=>n}})}))});
  assert.deepEqual(result,{ids:['4','2'],more:true});
  stop();assert.ok(stopped);
});

test('Commitment comparisons retain removed tickets, missing records and zero-hour actuals',()=>{
  const plan={baseline:{estimates:{1:90,2:180,4:30}}};
  const rows=[{ticket:'1',estimate:120,actual:0},{ticket:'3',estimate:60,actual:null}];
  const result=C.comparison(plan,rows,[{id:'1',status:'SIT'},{id:'2',status:'Closed'}]);
  assert.deepEqual(result.scope,{added:['3'],removed:['2','4'],changed:[{id:'1',from:90,to:120}],
    original:3,finished:1,missing:1,minutes:300});
  assert.equal(result.matched,120);
  assert.equal(result.actual,0);
  assert.equal(result.reported,1);
  assert.equal(C.comparison({},rows,[]).scope,undefined);
  assert.equal(C.comparison({baseline:{estimates:{1:-1}}},rows,[]).scope,undefined);
});
test('Confidence flags blockers and insufficient scope, with the dependency owner named',()=>{
  const m={total:100,finished:50,owners:[]};
  assert.equal(C.confidence(m,10,5,0),'On pace');
  assert.equal(C.confidence(m,10,6,0),'Behind pace');
  assert.match(C.confidence(m,10,5,1),/blockers/);
  assert.match(C.confidence({...m,unknown:1},10,5,0),/Unknown/);
  assert.match(C.confidence({...m,owners:[{margin:-1}]},10,4,0),/capacity/);
  const edges=['2','3','4'].map(target=>({kind:'dependency',ticket:'1',target}));
  const owners=C.escalations([{id:'1',pic:'A',blocked:true}],edges,[{id:'2',pic:'B'},{id:'3',status:'Complete'}]);
  assert.deepEqual(owners.map(x=>x.owner),['A','B','Unassigned']);
});
test('Monthly trends cross year and leap day, omit absent cycles and include measured zero',()=>{
  const periods=C.monthWindow('2024-02');
  assert.equal(periods[0].start,'2023-09-01');
  assert.equal(periods[5].end,'2024-02-29');
  const rows=C.trends(periods,[0,null,3].map(cycle=>({date:'2024-02-29',cycle})),[{date:'2024-01-31',minutes:90}]);
  assert.equal(rows[4].cycle,null);
  assert.equal(rows[4].minutes,90);
  assert.deepEqual(rows[5],{month:'2024-02',delivered:3,samples:2,cycle:1.5,requests:0,minutes:0});
});
