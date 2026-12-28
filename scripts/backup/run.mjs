import {appendFile} from 'node:fs/promises'
import {audit} from './integrity.mjs'
import {check, digest, reader, snapshot, seal} from './snapshot.mjs'
import {drive, oauth, verifyFolder, upload, cleanup} from './drive.mjs'

async function main() {
  const config=JSON.parse(process.env.DRIVE_CONFIG)
  const {client_id,client_secret,refresh_token,publicKey}=config
  if(process.env.SCHEDULED==='true') check(process.env.ACTIVATED===digest(publicKey),'Restore drill required')
  check(process.env.READ_TOKEN && refresh_token && client_id && client_secret,'Setup incomplete')
  const {access_token}=await oauth({grant_type:'refresh_token',client_id,client_secret,refresh_token})
  check(access_token,'OAuth failed')
  const api=drive(access_token)
  const quota=await verifyFolder(api,config)
  const data=await snapshot(reader(process.env.READ_TOKEN))
  const findings=audit(data)
  console.log('Reconciliation counts',JSON.stringify(findings))
  if(Object.values(findings).some(Boolean)) console.log('::warning::Review reconciliation counts. Missing links may refer to external or deleted tickets.')
  const bytes=seal(data,publicKey)
  check(bytes.length<=20000000 && Number(quota.limit)-Number(quota.usage)>bytes.length*2,'Review Drive capacity')
  const now=Date.parse(data.readTime)
  await upload(access_token,api,config,bytes,now)
  console.log('Verified encrypted archive in private Drive.')
  if(process.env.GITHUB_STEP_SUMMARY){
    const rows=Object.entries(findings).map(([name,n])=>'| '+name+' | '+n+' |')
    const summary=['## Reconciliation',data.readTime,'','| Check | Findings |','| --- | ---: |',...rows,'',
      'Counts are advisory. External or deleted ticket references may be intentional.','']
    await appendFile(process.env.GITHUB_STEP_SUMMARY,summary.join('\n'))
  }
  if(process.env.SCHEDULED==='true') {
    await cleanup(api,config.folder,now)
    console.log('Retention check complete.')
  }
}
main().catch(e=>{
  // Never log OAuth responses, document content or upload session URLs.
  const safe = ['Review Drive capacity','Expected private backup folders','Unexpected Drive owner',
    'Review snapshot size or empty core collections','Review root collection inventory','Manifest count mismatch',
    'Missing audit target','Missing sprint','Restore drill required','Upload verification failed']
  console.error(safe.includes(e.message) || /^Request failed at [a-z.]+ \(HTTP \d+\)$/.test(e.message)
    ? e.message : 'Backup failed. Check configuration, OAuth, read permissions and Drive access.')
  process.exitCode=1
})
