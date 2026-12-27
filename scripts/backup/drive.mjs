import {check, digest, request, project} from './snapshot.mjs'
const base = 'https://www.googleapis.com/drive/v3/'
export const scope = 'https://www.googleapis.com/auth/drive.file'
export async function oauth(params) {
  return (await request('https://oauth2.googleapis.com/token',{
    method:'POST',body:new URLSearchParams(params)
  })).json()
}
export function drive(access) {
  return async (endpoint,params={},data,method=data?'POST':'GET') => {
    const response = await request(base+endpoint+'?'+new URLSearchParams(params),{
      method, headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
      body: data ? JSON.stringify(data) : undefined
    })
    return params.alt==='media' ? Buffer.from(await response.arrayBuffer()) : response.json()
  }
}
export async function verifyFolder(api, config) {
  const about = await api('about',{fields:'user(permissionId),storageQuota'})
  check(about.user.permissionId===config.owner && config.owner, 'Unexpected Drive owner')
  for (const [id,name,parent] of [[config.parent,'Marvel Ops',null],[config.folder,'Backups',config.parent]]) {
    check(/^[\w-]+$/.test(id),'Bad folder ID')
    const f = await api('files/'+id,{fields:'name,parents,trashed,shared,ownedByMe,mimeType'})
    check(f.ownedByMe && f.shared===false && !f.trashed && f.name===name &&
      f.mimeType==='application/vnd.google-apps.folder' && (!parent || f.parents?.includes(parent)),
      'Expected private backup folders')
  }
  return about.storageQuota
}
export function expired(file, now) {
  return file.ownedByMe && !file.shared && file.appProperties?.project===project &&
    /^marvel-ops-\d{13}-[a-f0-9]{64}\.mops$/.test(file.name) &&
    file.name.endsWith('-'+file.sha256Checksum+'.mops') &&
    Date.parse(file.createdTime)<now-190*86400000
}
export async function cleanup(api,folder,now) {
  let pageToken
  const old = []
  do {
    const page = await api('files',{q:"'"+folder+"' in parents and trashed=false",
      fields:'nextPageToken,incompleteSearch,files(id,name,ownedByMe,shared,createdTime,appProperties,sha256Checksum)',
      ...(pageToken ? {pageToken} : {})})
    check(!page.incompleteSearch,'Incomplete Drive listing')
    for (const f of page.files??[]) if(expired(f,now)) old.push(f)
    pageToken = page.nextPageToken
  } while(pageToken)
  // Keep the closest earlier snapshot across gaps in the daily schedule.
  old.sort((a,b)=>Date.parse(b.createdTime)-Date.parse(a.createdTime))
  old.shift()
  for(const {id} of old) await api('files/'+id,{}, {trashed:true},'PATCH')
  return old.length
}
export async function upload(access,api,config,bytes,now) {
  const hash=digest(bytes)
  const meta={name:'marvel-ops-'+now+'-'+hash+'.mops',parents:[config.folder],appProperties:{project}}
  const start = await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id',{
    method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json',
      'X-Upload-Content-Type':'application/octet-stream'},body:JSON.stringify(meta)
  })
  const url=new URL(start.headers.get('location'))
  check(url.origin==='https://www.googleapis.com','Unexpected upload location')
  const {id}=await (await request(url,{method:'PUT',body:bytes,headers:{'Content-Type':'application/octet-stream'}})).json()
  check(id && digest(await api('files/'+id,{alt:'media'}))===hash,'Upload verification failed')
  const f=await api('files/'+id,{fields:'shared,ownedByMe,parents,trashed'})
  check(f.ownedByMe && f.shared===false && !f.trashed && f.parents.includes(config.folder),'Check uploaded file access')
}
