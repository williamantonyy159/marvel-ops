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
