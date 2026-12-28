import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {root,project,groups,validate,snapshot,seal,open,digest} from './snapshot.mjs'
import {cleanup,verifyFolder,upload} from './drive.mjs'

const readTime='2026-12-26T14:00:00Z'
function fake({short=false}={}) {
  return async (method,q)=>{
    if(!q.readTime){assert.equal(q.structuredQuery.limit,1);return [{readTime}]}
    assert.equal(q.readTime,readTime)
    if(method==='listCollectionIds')return {collectionIds:groups.slice(0,-1)}
    const query=q.structuredQuery??q.structuredAggregationQuery.structuredQuery
    const group=query.from[0].collectionId
    const n={tickets:251,unplanned:1,teamAccess:1,activity:1,audit:1}[group]??0
    if(method==='runAggregationQuery')return [{result:{aggregateFields:{n:{integerValue:String(n)}}}}]
    if(group==='audit')assert.equal(query.from[0].allDescendants,true)
    const start=query.startAt?250:0
    const rows=[]
    for(let i=start;i<Math.min(n,start+query.limit);i++){
      if(short && i===250)break
      const audit=group==='audit'
      rows.push({document:{name:root+'/'+(audit?'tickets/deleted/audit/head':group+'/'+i),
        fields:audit?{eventId:{stringValue:'0'}}:{value:{integerValue:'9223372036854775807'}}}})
    }
    return rows
  }
}
test('single read time, pagination, orphan head, empty and legacy collections, encryption',async()=>{
  const data=await snapshot(fake())
  assert.equal(data.documents.length,255)
  const legacy=structuredClone(data)
  delete legacy.counts.sprints
  delete legacy.counts.sprintItems
  delete legacy.counts.members
  for(const group of ["boardNotes","boardFiles","boardEditors","boardPreferences"])delete legacy.counts[group]
  validate(legacy)
  data.documents.push({path:'members/directory',fields:{version:{integerValue:'1'}}})
  assert.throws(()=>validate(data),/count mismatch/)
  data.counts.members=1
  data.documents.push({path:'sprintItems/plan_1',fields:{sprint:{stringValue:'plan'}}})
  data.counts.sprintItems=1
  assert.throws(()=>validate(data),/Missing sprint/)
  data.documents.push({path:'sprints/plan',fields:{version:{integerValue:'1'}}})
  data.counts.sprints=1
  const key=generateKeyPairSync('rsa',{modulusLength:3072})
  const bytes=seal(data,key.publicKey)
  assert.deepEqual(open(bytes,key.privateKey),data)
  bytes[405]^=1
  assert.throws(()=>open(bytes,key.privateKey))
  await assert.rejects(snapshot(fake({short:true})),/count mismatch/)
})
test('reject shared folders and unexpected account',async()=>{
  const api=async path=>path==='about'?{user:{permissionId:'u'}}:{ownedByMe:true,shared:true}
  await assert.rejects(verifyFolder(api,{owner:'other'}),/owner/)
  await assert.rejects(verifyFolder(api,{owner:'u',parent:'p'}),/private/)
})
test('only trash old owned matching archives across pages',async()=>{
  const hash='a'.repeat(64)
  const valid={id:'old',name:'marvel-ops-1700000000000-'+hash+'.mops',appProperties:{project},
    ownedByMe:true,shared:false,createdTime:readTime,sha256Checksum:hash}
  const actions=[]
  const api=async (path,q,data,method)=>{
    if(method){actions.push([path,data,method]);return}
    if(q.pageToken)return {files:[valid,{...valid,id:'anchor',createdTime:'2026-12-27T02:00:00Z'}]}
    return {nextPageToken:'2',files:[{shared:true},{name:'other'},{ownedByMe:false},{appProperties:{}},
      {createdTime:'2027-01-01'},{sha256Checksum:'bad'}].map(x=>({...valid,...x}))}
  }
  const now=Date.parse(readTime)+191*86400000
  assert.equal(await cleanup(async()=>({files:[valid]}),'folder',now),0)
  assert.equal(await cleanup(api,'folder',now),1)
  assert.deepEqual(actions,[['files/old',{trashed:true},'PATCH']])
})
test('Drive resumable upload, independent download, mismatch stops before retention',async t=>{
  const bytes=Buffer.from('sample')
  const api=async (path,q)=>q.alt?bytes:{ownedByMe:true,shared:false,parents:['f']}
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(options.method==='POST'){
      assert.ok(JSON.parse(options.body).name.includes(digest(bytes)))
      return new Response(null,{headers:{location:'https://www.googleapis.com/upload/session'}})
    }
    assert.deepEqual(options.body,bytes)
    return Response.json({id:'file'})
  })
  await upload('token',api,{folder:'f'},bytes,Date.now())
  await assert.rejects(upload('token',async()=>Buffer.from('corrupt'),{folder:'f'},bytes,Date.now()),/verification/)
})
