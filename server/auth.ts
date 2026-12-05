import { randomUUID, randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cloud, dataDir, query, transaction, required } from './db.ts'
import { digest, fail, json, opaque, str } from './util.ts'
import { requireInvited } from './beta.ts'
const scrypt=promisify(derive)
// New workspaces start their galleries in Rosette rose until the creator picks their own colour.
const defaultAccent='#c8324a'
const ttl=7*86400000
const origin=()=>new URL(process.env.APP_ORIGIN||'http://localhost:3000').origin
function cookie(id:string,age:number) {
  return 'fp_session='+id+'; HttpOnly; SameSite=Lax; Path=/; Max-Age='+age+(origin().startsWith('https:')?'; Secure':'')
}
function sessionId(req:Request){return /(?:^|;\s*)fp_session=([\w-]+)/.exec(req.headers.get('cookie')||'')?.[1]||''}
export async function user(req:Request){
  const id=sessionId(req)
  if(!id)fail(401,'Sign in to open your workspace.')
  const [w]=await query('SELECT w.id,w.email,w.name,w.logo,w.accent FROM workspaces w JOIN sessions s ON s.owner=w.id WHERE s.id=? AND s.expires>?',[digest(id),Date.now()])
  if(!w)fail(401,'Your session ended. Please sign in.')
  requireInvited(w.email) // a tester removed from the beta list loses access on their next request
  return w
}
async function session(owner:string){
  const id=opaque()
  await query('INSERT INTO sessions(id,owner,expires) VALUES(?,?,?)',[digest(id),owner,Date.now()+ttl])
  return json({ok:true},200,{'Set-Cookie':cookie(id,ttl/1000)})
}
async function hash(password:string,salt=randomBytes(16).toString('hex')){
  const out=await scrypt(password,salt,64) as Buffer
  return salt+'.'+out.toString('hex')
}
const passwordValue=(v:unknown)=>{if(typeof v!=='string'||v.length<10||v.length>128)fail(400,'Use a password of 10–128 characters.');return v}
async function supa(path:string,data:unknown,token?:string,method='POST'){
  const headers:Record<string,string>={apikey:required('SUPABASE_PUBLISHABLE_KEY'),'Content-Type':'application/json'}
  if(token)headers.Authorization='Bearer '+token
  const response=await fetch(required('SUPABASE_URL').replace(/\/$/,'')+'/auth/v1/'+path,{method,headers,body:JSON.stringify(data),cache:'no-store'})
  if(!response.ok)fail(response.status===429?429:400,response.status===429?'Too many requests. Try again later.':'The credentials or email link could not be verified.')
  return response.json()
}
async function bind(id:string,email:string,name:unknown){
  requireInvited(email)
  await query('INSERT INTO workspaces(id,email,name,accent) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING',[id,email,str(name||'My studio',100,'business name'),defaultAccent])
}
async function limit(key:string){
  const now=Date.now()
  const [count]=await query('INSERT INTO attempts(id,n,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET n=CASE WHEN attempts.expires<? THEN 1 ELSE attempts.n+1 END, expires=CASE WHEN attempts.expires<? THEN ? ELSE attempts.expires END RETURNING n',[digest(key),now+600000,now,now,now+600000])
  if(count.n>25)fail(429,'Too many attempts. Try again in ten minutes.')
}
export async function auth(req:Request,action:string,b:Record<string,any>){
  if(action==='signout'){
    await query('DELETE FROM sessions WHERE id=?',[digest(sessionId(req))])
    return json({ok:true},200,{'Set-Cookie':cookie('',0)})
  }
  if(action==='confirm'){
    if(!cloud)fail(400,'Email confirmation is handled by the hosted account service.')
    const auth=await supa('verify',{type:'email',token_hash:str(b.token,512,'confirmation link')})
    await bind(auth.user.id,auth.user.email,auth.user.user_metadata?.business)
    return session(auth.user.id)
  }
  if(action==='reset'){
    const password=passwordValue(b.password),token=str(b.token,512,'reset link')
    if(cloud){
      const result=await supa('verify',{type:'recovery',token_hash:token})
      await supa('user',{password},result.access_token,'PUT')
      await query('DELETE FROM sessions WHERE owner=?',[result.user.id])
    }else{
      const passwordHash=await hash(password)
      await transaction(async q=>{
        const [row]=await q('DELETE FROM resets WHERE id=? AND expires>? RETURNING owner',[digest(token),Date.now()])
        if(!row)fail(400,'This password reset link has expired or has already been used.')
        await q('UPDATE workspaces SET password=? WHERE id=?',[passwordHash,row.owner])
        await q('DELETE FROM sessions WHERE owner=?',[row.owner])
        await q('DELETE FROM resets WHERE owner=?',[row.owner])
      })
    }
    return json({ok:true},200,{'Set-Cookie':cookie('',0)})
  }
  const email=str(b.email,254,'email').toLowerCase()
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Enter a valid email address.')
  await limit(action+':'+email)
  if(action==='forgot'){
    if(cloud){await supa('recover',{email})}
    else{
      const [u]=await query('SELECT id FROM workspaces WHERE email=?',[email])
      if(u){
        const token=opaque()
        await query('INSERT INTO resets(id,owner,expires) VALUES(?,?,?)',[digest(token),u.id,Date.now()+1800000])
        const dir=join(dataDir,'mail');await mkdir(dir,{recursive:true,mode:0o700})
        await writeFile(join(dir,randomUUID()+'.txt'),'To: '+email+'\nReset your Rosette password\n'+origin()+'/?reset='+token,{mode:0o600})
      }
    }
    return json({message:'If that email has an account, a reset link is on its way.'})
  }
  if(action!=='signup'&&action!=='signin')fail(404,'Page unavailable.')
  requireInvited(email)
  const password=action==='signup'?passwordValue(b.password):str(b.password,128,'password',true)
  // Preserve significant spaces when authenticating existing passwords.
  const secret=action==='signin'?b.password:password
  if(cloud){
    const signup=action==='signup'
    const result=await supa(signup?'signup':'token?grant_type=password',signup?{email,password:secret,data:{business:str(b.name,100,'business name')}}:{email,password:secret})
    if(!result.access_token)return json({message:'Check your email to confirm your account and open your studio.'})
    await bind(result.user.id,result.user.email,result.user.user_metadata?.business)
    return session(result.user.id)
  }
  if(action==='signup'){
    const name=str(b.name,100,'business name'),id=randomUUID()
    const rows=await query('INSERT INTO workspaces(id,email,password,name,accent) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id',[id,email,await hash(secret),name,defaultAccent])
    if(!rows.length)fail(409,'Unable to create this account. Try signing in or resetting your password.')
    return session(id)
  }
  const [u]=await query('SELECT id,password FROM workspaces WHERE email=?',[email])
  const expected=u?.password||('0'.repeat(32)+'.'+'0'.repeat(128))
  const computed=await hash(secret,expected.split('.')[0])
  if(!u||!timingSafeEqual(Buffer.from(computed),Buffer.from(expected)))fail(401,'Check your email and password.')
  return session(u.id)
}
