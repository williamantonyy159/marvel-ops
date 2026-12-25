const assert = require('node:assert/strict');
const {transition,analyze,series} = require('../sprint.js');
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
