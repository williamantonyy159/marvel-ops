// Only ever writes to the local emulator, in a fresh named database.
import {readFileSync} from 'node:fs'
import {createPublicKey,randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {check,digest,open,request} from './snapshot.mjs'

export async function drill(data,port=8184) {
  check(port===8181||port===8184,'Invalid local emulator port')
  const db='projects/demo-marvel-dr/databases/drill-'+randomUUID()+'/documents'
  const post=async (method,body)=>(await request('http://127.0.0.1:'+port+'/v1/'+db+':'+method,{
    method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},
    body:JSON.stringify(body)
  })).json()
  for(let i=0;i<data.documents.length;i+=20) {
    const chunk=data.documents.slice(i,i+20)
    const docs=chunk.map(row=>({name:db+'/'+row.path,fields:row.fields}))
    await post('commit',{writes:docs.map(update=>({update,currentDocument:{exists:false}}))})
    const rows=await post('batchGet',{documents:docs.map(d=>d.name)})
    const found=new Map(rows.map(r=>[r.found.name,r.found.fields??{}]))
    check(docs.every(d=>isDeepStrictEqual(d.fields,found.get(d.name))),'Restore mismatch')
  }
}

if (import.meta.main) {
  try {
    const key=readFileSync(process.argv[2])
    const data=open(readFileSync(process.argv[3]),key)
    await drill(data)
    console.log('Verified all',data.documents.length,'documents from',data.readTime)
    console.log('BACKUP_VERIFIED_KEY='+digest(createPublicKey(key).export({type:'spki',format:'pem'})))
  } catch {console.error('Restore failed. Check archive, key and isolated local emulator.');process.exitCode=1}
}
