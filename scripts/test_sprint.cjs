const assert = require('node:assert/strict');
const {transition,analyze,series} = require('../src/features/reports/history.mts');
const change=(id,before,after,date,since,person='William')=>({id,before,after,date,since,person});
const ids=new Set(['a','b','c','d','e']);
const rows=[
  change('a',null,'On Development','2027-01-01'),
  change('a','On Development','SIT','2027-01-04','2027-01-01'),
  change('a','SIT','Review','2027-01-07','2027-01-04'),
  change('a','Review','Complete','2027-01-08','2027-01-07'),
  change('a','Complete','Closed','2027-01-09','2027-01-08'),
  change('a','Closed','SIT','2027-01-10','2027-01-09'),
  change('a','SIT','Complete','2027-01-14','2027-01-10'),
  change('b','SIT','Closed','2027-01-15','2027-01-12','Rani'),
  change('c',null,'Complete','2027-01-16'),
  change('d','On Development','Closed','2027-01-16','2027-01-16'),
  change('removed','SIT','Closed','2027-01-17','2027-01-12'),
  change('e','SIT','Closed','2027-02-01','2027-01-30')
];
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const result=analyze(rows,ids,'2027-01-04','2027-01-16',days);
assert.deepEqual(result.deliveries.map(d=>[d.id,d.cycle,d.person]),[['a',7,'William'],['b',null,'Rani'],['d',0,'William']]);
assert.equal(result.stages[0].name,'SIT');
assert.equal(result.stages[0].count,3);
assert.equal(result.stages[0].slow.size,2);
assert.equal(analyze(rows,ids,'2027-01-14','2027-01-14',days).deliveries.length,0);
assert.deepEqual(series(result.deliveries,'2027-01-04','2027-01-24',false).map(b=>b.count),[1,2,0]);
assert.deepEqual(series(result.deliveries,'2026-12-29','2027-02-10',true).map(b=>b.count),[0,3,0]);
const event={kind:'tickets',recordId:'a',before:{status:'SIT'},after:{status:'Complete'},at:{toDate:()=>new Date('2027-01-01T18:00:00Z')}};
assert.equal(transition(event,s=>s).date,'2027-01-02');
for(const patch of [{kind:'unplanned'},{restoredFrom:'x'},{after:null},{after:{status:'SIT'}}]){
  assert.equal(transition({...event,...patch},s=>s),null);
}
console.log('PASS: cycles, attribution, repeats, missing dates, exclusions and trend boundaries');

async function testRefresh(){
  const {refresh}=require('../src/features/reports/history.mts');
  const start={status:'On Development',statusSince:'2027-01-01',no:'5'};
  const end={...start,status:'Complete',statusSince:'2027-01-08',pic:'Rani'};
  const events=[];
  const add=(id,at,before,after,extra={})=>events.unshift({
    kind:'tickets',recordId:'5',id,at,before,after,...extra
  });
  const readTimes=[];
  const read=async(cursor,size,kind,since)=>{
    readTimes.push(since);
    const matching=events.filter(e=>e.at>=since&&e.kind===kind);
    const offset=cursor||0;
    return {events:matching.slice(offset,offset+1),cursor:offset+1<matching.length?offset+1:null};
  };
  const load=(prev,reader=read,current=()=>true)=>refresh(prev,reader,s=>s,current);
  const report=state=>analyze([...state.moves.values()],state.byId,'2027-01-01','2027-01-31',()=>5);
  add('a',1,null,start);
  add('b',2,start,end);
  let checkpoint=await load();
  assert.equal(report(checkpoint).deliveries.length,1);
  assert.deepEqual(readTimes.splice(0),[null,null]);
  add('c',2,end,{...end,title:'New title'});
  checkpoint=await load(checkpoint);
  assert.deepEqual(readTimes.splice(0),[2,2]);
  assert.equal(checkpoint.byId.get('5').title,'New title');
  assert.deepEqual(checkpoint,await load());
  add('d',3,end,null);
  await assert.rejects(load(checkpoint,(...args)=>{
    if(args[0])throw new Error('page failed');
    return read(...args);
  }),/page failed/);
  assert.equal(checkpoint.since,2);
  assert.equal(report(checkpoint).deliveries.length,1);
  checkpoint=await load(checkpoint);
  assert.equal(report(checkpoint).deliveries.length,0);
  add('e',4,null,end,{restoredFrom:'d'});
  checkpoint=await load(checkpoint);
  assert.equal(report(checkpoint).deliveries.length,1);
  assert.deepEqual(checkpoint,await load());
  add('f',5,end,start);
  checkpoint=await load(checkpoint);
  add('g',6,start,end,{undoOf:'f'});
  checkpoint=await load(checkpoint);
  assert.ok(!checkpoint.moves.has('f'));
  assert.deepEqual(checkpoint,await load());
  assert.deepEqual(await load(checkpoint),checkpoint);
  assert.equal(await load(checkpoint,read,()=>false),null);
  console.log('PASS: incremental history matches fresh history across ties, failure, delete, restore, undo and cancellation');
}
testRefresh().catch(err=>{console.error(err);process.exitCode=1});

{
  const {dates,metrics,forecast}=require('../src/features/sprint-board/planning.mts');
  assert.deepEqual(dates('2027-02-29','2027-03-01'),[]);
  assert.equal(dates('2028-01-01','2028-12-31').length,366);
  assert.deepEqual(dates('2027-01-02','2027-01-01'),[]);
  const days=dates('2027-01-08','2027-01-12');
  const m=metrics([
    {estimate:60,actual:90,status:'Complete',statusSince:'2027-01-08'},
    {estimate:120,actual:null,status:'SIT'},
    {estimate:30,actual:0,status:'Closed',statusSince:'2027-01-11'},
    {estimate:90,actual:null,status:'Closed'}
  ],days,d=>!['2027-01-09','2027-01-10','2027-01-12'].includes(d),'2027-01-11');
  assert.deepEqual(m.series.map(p=>p.remaining),[240,240,240,210,null]);
  assert.deepEqual(m.series.map(p=>p.ideal),[150,150,150,0,0]);
  assert.deepEqual([m.actual,m.estimate,m.reported,m.difference,m.unknown],[90,300,2,0,1]);
  const inputs={available:2400,days:5,committed:2300,history:20,
    logs:[{minutes:480},{minutes:520}],excluded:l=>l.minutes>480};
  assert.deepEqual(forecast(inputs),{rate:24,interruptions:120,budget:2280,margin:-20});
  assert.equal(forecast({...inputs,logs:[]}).budget,null);
  assert.equal(forecast({...inputs,reserve:0}).budget,2400);
  assert.equal(forecast({...inputs,reserve:3000}).budget,0);
  console.log('PASS: sprint calendar, scope, burndown, missing actuals and capacity scenarios');
}
