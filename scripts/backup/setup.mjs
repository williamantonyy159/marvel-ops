// Run locally, outside the checkout. No private key or OAuth token goes to stdout.
import {createServer} from 'node:http'
import {randomBytes,generateKeyPairSync,createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {drive,scope,oauth,verifyFolder} from './drive.mjs'
import {check} from './snapshot.mjs'

async function main() {
  const {client_id,client_secret}=JSON.parse(readFileSync(process.argv[2])).installed
  check(client_id && client_secret,'Desktop OAuth client required')
  const state=randomBytes(24).toString('hex')
  const verifier=randomBytes(32).toString('base64url')
  const server=createServer()
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const redirect_uri='http://127.0.0.1:'+server.address().port+'/'
  const auth=new URLSearchParams({client_id,redirect_uri,scope,state,access_type:'offline',
    prompt:'select_account consent',response_type:'code',code_challenge_method:'S256',
    code_challenge:createHash('sha256').update(verifier).digest('base64url')})
  console.log('Open this link on this computer. Select the approved Drive owner account.\nhttps://accounts.google.com/o/oauth2/v2/auth?'+auth)
  const code=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Timeout')),300000)
    server.on('request',(req,res)=>{
      const params=new URL(req.url,redirect_uri).searchParams
      if(params.get('state')!==state){res.writeHead(400).end();return}
      clearTimeout(timeout)
      res.end('Return to the terminal to finish setup.')
      server.close()
      if(params.get('code'))resolve(params.get('code'))
      else reject(Error('Consent declined'))
    })
  })
  const grant=await oauth({client_id,client_secret,redirect_uri,code,code_verifier:verifier,grant_type:'authorization_code'})
  check(grant.refresh_token && !grant.refresh_token_expires_in && grant.scope===scope,'Check production OAuth settings')
  const api=drive(grant.access_token)
  const about=await api('about',{fields:'user(emailAddress,permissionId)'})
  check(about.user.emailAddress && about.user.emailAddress.toLowerCase()===process.argv[3]?.toLowerCase(),'Wrong account')
  const dir=join(homedir(),'.marvel-backup-'+Date.now())
  mkdirSync(dir,{mode:0o700})
  const pair=generateKeyPairSync('rsa',{modulusLength:3072,privateKeyEncoding:{type:'pkcs8',format:'pem'},
    publicKeyEncoding:{type:'spki',format:'pem'}})
  const save=(name,data)=>writeFileSync(join(dir,name),data,{flag:'wx',mode:0o600})
  save('recovery.pem',pair.privateKey)
  const folder=async(name,parent)=>(await api('files',{fields:'id'},{
    name,mimeType:'application/vnd.google-apps.folder',parents:[parent]})).id
  const parent=await folder('Marvel Ops','root')
  const config={client_id,client_secret,refresh_token:grant.refresh_token,owner:about.user.permissionId,
    parent,folder:await folder('Backups',parent),publicKey:pair.publicKey}
  await verifyFolder(api,config)
  save('drive-secret.json',JSON.stringify(config))
  console.log('Saved private files in',dir,'\nKeep recovery.pem offline. Only drive-secret.json goes into the GitHub environment secret.')
}
main().catch(()=>{console.error('Setup failed. Check the desktop client, account, OAuth publishing status and folder access.');process.exit(1)})
