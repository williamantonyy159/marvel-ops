import { createHash, createCipheriv, createDecipheriv, publicEncrypt, privateDecrypt, randomBytes } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'

export const project = 'marvel-ops-4d6c2'
export const root = 'projects/' + project + '/databases/(default)/documents'
export const groups = ['tickets','unplanned','teamAccess','accessRequests','leave','leaveVersions','activity','members','sprints','sprintItems','boardNotes','boardFiles','boardEditors','boardPreferences','audit']
export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export function check(ok, message) {
  if (!ok) throw new Error(message)
}
export async function request(url, options = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(90000), redirect: 'error', ...options })
  check(res.ok, 'Request failed at ' + new URL(url).hostname + ' (HTTP ' + res.status + ')')
  return res
}
export function reader(token) {
  return async (method, data) => {
    check(['runQuery','listCollectionIds','runAggregationQuery'].includes(method),'Unexpected operation')
    return (await request('https://firestore.googleapis.com/v1/' + root + ':' + method, {
      method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(data)
    })).json()
  }
}

export function validate(snapshot) {
  const {version, database, readTime, documents, counts} = snapshot
  check(version === 1 && database === root && Number.isFinite(Date.parse(readTime)), 'Invalid snapshot header')
  const actual = Object.fromEntries(groups.map(g=>[g,0]))
  const paths = new Set()
  for (const {path, fields} of documents) {
    const parts = path.split('/')
    const audit = parts.length === 4 && ['tickets','unplanned'].includes(parts[0]) && parts[2]==='audit' && parts[3]==='head'
    check((audit || (parts.length===2 && groups.slice(0,-1).includes(parts[0]))) &&
      parts[1] && fields && !paths.has(path), 'Unexpected document path or duplicate')
    paths.add(path)
    actual[audit?'audit':parts[0]]++
  }
  check(groups.every(g=>actual[g]===counts[g] || (['members','sprints','sprintItems','boardNotes','boardFiles','boardEditors','boardPreferences'].includes(g) && !(g in counts) && actual[g]===0)), 'Manifest count mismatch')
  for (const {path, fields} of documents) {
    if (path.startsWith('sprintItems/')) check(paths.has('sprints/'+fields.sprint?.stringValue),'Missing sprint')
    if (path.endsWith('/audit/head')) check(paths.has('activity/'+fields.eventId?.stringValue),'Missing audit target')
  }
  return snapshot
}

export async function snapshot(read) {
  // Pin all reads, including the orphaned audit heads, to the same server time.
  const [sample] = await read('runQuery',{structuredQuery:{from:[{collectionId:'tickets'}],limit:1}})
  const readTime = sample.readTime
  check(Number.isFinite(Date.parse(readTime)), 'Missing server read time')
  const ids = await read('listCollectionIds',{readTime,pageSize:100})
  check(!ids.nextPageToken && ids.collectionIds?.every(id=>groups.slice(0,-1).includes(id)), 'Review root collection inventory')
  const counts = {}
  const queries = {}
  for (const group of groups) {
    const query = queries[group] = {from:[{collectionId:group,allDescendants:group==='audit'}]}
    const result = await read('runAggregationQuery',{readTime,structuredAggregationQuery:{
      structuredQuery:query,aggregations:[{alias:'n',count:{upTo:'10001'}}]
    }})
    counts[group] = Number(result.find(row=>row.result)?.result.aggregateFields.n.integerValue)
  }
  const total = Object.values(counts).reduce((a,b)=>a+b,0)
  check(total<=10000 && counts.tickets && counts.unplanned && counts.teamAccess,'Review snapshot size or empty core collections')
  const documents = []
  for (const group of groups) {
    const limit=group==='boardFiles'?20:250
    let cursor
    do {
      const query = {...queries[group],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit}
      if (cursor) query.startAt={values:[{referenceValue:cursor}],before:false}
      const rows = await read('runQuery',{readTime,structuredQuery:query})
      const docs = rows.filter(row=>row.document).map(row=>row.document)
      for (const doc of docs) {
        check(doc.name.startsWith(root+'/'),'Unexpected Firestore database')
        documents.push({path:doc.name.slice(root.length+1),fields:doc.fields??{}})
      }
      check(documents.length<=total,'Unexpected query result size')
      cursor = docs.length===limit ? docs.at(-1).name : null
    } while (cursor)
  }
  return validate({version:1,database:root,readTime,counts,documents})
}

const magic = Buffer.from('MOPS1')
export function seal(data, publicKey) {
  const key = randomBytes(32)
  const iv = randomBytes(12)
  const wrapped = publicEncrypt({key:publicKey,oaepHash:'sha256'},key)
  check(wrapped.length===384,'Expected RSA-3072 recipient')
  const header = Buffer.concat([magic,wrapped,iv])
  const cipher = createCipheriv('aes-256-gcm',key,iv).setAAD(header)
  const raw = Buffer.from(JSON.stringify(validate(data)))
  check(raw.length<=256*1024*1024,'Archive exceeds restore limit')
  const body = cipher.update(gzipSync(raw))
  return Buffer.concat([header,body,cipher.final(),cipher.getAuthTag()])
}
export function open(bytes, privateKey) {
  check(bytes.subarray(0,5).equals(magic),'Invalid archive')
  const key = privateDecrypt({key:privateKey,oaepHash:'sha256'},bytes.subarray(5,389))
  const cipher = createDecipheriv('aes-256-gcm',key,bytes.subarray(389,401))
    .setAAD(bytes.subarray(0,401)).setAuthTag(bytes.subarray(-16))
  const raw = Buffer.concat([cipher.update(bytes.subarray(401,-16)),cipher.final()])
  return validate(JSON.parse(gunzipSync(raw,{maxOutputLength:256*1024*1024})))
}
