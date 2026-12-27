import {readFile,writeFile,mkdir} from 'node:fs/promises';
const path='.performance/history.json';
let history=[];
try {history=JSON.parse(await readFile(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
const measurements=await readFile(process.argv[2],'utf8');
const rows=[];
for(const line of measurements.split('\n')){
  const m=/^PASS (1440|390) px.*?(\[.*\])$/.exec(line);
  if(!m)continue;
  const stats=JSON.parse(m[2]);
  const boot=stats.find(x=>x.kind==='boot')?.ms;
  const paint=stats.filter(x=>x.kind==='paint').at(-1)?.ms;
  if(!Number.isFinite(boot))throw Error('Missing boot sample');
  rows.push({width:Number(m[1]),boot,paint});
}
if(rows.length!==2)throw Error('Expected desktop and mobile samples');
console.log('### Synthetic browser performance\\n'.replace('\\n','\n'));
console.log('| Width | Load | Last paint sample | Previous median load |\\n|---|---|---|---|'.replace('\\n','\n'));
for(const row of rows){
  const values=history.filter(h=>h.width===row.width&&Number.isFinite(h.boot)).map(h=>h.boot).sort((a,b)=>a-b);
  const median=values.length?values[Math.floor(values.length/2)]:null;
  console.log('| '+row.width+' px | '+row.boot+' ms | '+(row.paint==null?'—':row.paint+' ms')+' | '+(median==null?'—':median+' ms')+' |');
  if(values.length>=5&&row.boot>Math.max(2000,median*2))console.log('::warning::Review browser startup at '+row.width+' px.');
}
await mkdir('.performance',{recursive:true});
await writeFile(path,JSON.stringify([...history,...rows].slice(-56)));
