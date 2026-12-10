import { auth, user } from './auth.ts'
import { cloud, query } from './db.ts'
import { body, fail, HttpError, json, raster, str, unticket } from './util.ts'
import { editorial, fileAction, gallery, initFile, media, owned, ownerFile, projects, serve, storageUsage } from './catalog.ts'
import { formPage, submitForm } from './inquiry-form.ts'
import { localPut } from './storage.ts'
import { crm } from './crm.ts'
import { joinWaitlist } from './waitlist.ts'
import { galleryAction } from './replies.ts'
// Writes must come from Rosette's own pages. With APP_ORIGIN set, that exact origin; without it
// (e.g. a Vercel deployment on several domains), the host the browser addressed this request to.
function sameOrigin(req:Request){
  let origin:URL;try{origin=new URL(req.headers.get('origin')!)}catch{return false}
  if(process.env.APP_ORIGIN)return origin.origin===new URL(process.env.APP_ORIGIN).origin
  const host=(req.headers.get('x-forwarded-host')||req.headers.get('host')||new URL(req.url).host).split(',')[0].trim()
  return origin.host===host
}
// The public origin this request was made on (APP_ORIGIN when set), for links in emails.
function siteOrigin(req:Request){
  if(process.env.APP_ORIGIN)return new URL(process.env.APP_ORIGIN).origin
  const u=new URL(req.url),host=(req.headers.get('x-forwarded-host')||req.headers.get('host')||u.host).split(',')[0].trim()
  const proto=(req.headers.get('x-forwarded-proto')||u.protocol.replace(':','')).split(',')[0].trim()
  return proto+'://'+host
}
// The visitor's address as the hosting proxy reports it (Vercel sets both headers), for rate limits only.
const clientIp=(req:Request)=>(req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')||'').split(',')[0].trim()
export async function handle(req:Request):Promise<Response>{
  try{
    const url=new URL(req.url),path=url.pathname.replace(/^\/api\//,'').split('/'),[route,id,action]=path
    const method=req.method
    // Pre-launch (WAITLIST_ONLY=1, see proxy.ts): joining the list is the only thing the API does.
    if(process.env.WAITLIST_ONLY==='1'&&!(route==='waitlist'&&!id&&method==='POST'))fail(404,'Not found.')
    if(method!=='GET'&&req.headers.has('origin')&&!sameOrigin(req))fail(403,'Request origin is not allowed.')
    if(route==='local-part'&&method==='PUT'&&!cloud){
      const t=unticket(id);if(t.use!=='part')fail(403,'Invalid upload.')
      const [a]=await query("SELECT * FROM assets WHERE id=? AND state='uploading'",[t.id]);if(!a)fail(404,'Upload unavailable.')
      return localPut(a,t.n,req).catch(errorResponse)
    }
    if(route==='media'&&method==='GET')return await media(req,id,action)
    if(route==='serve'&&method==='GET')return await serve(req,id)
    if(route==='gallery'&&action)return await galleryAction(req,id,action,clientIp(req))
    if(route==='gallery'&&method==='GET')return await gallery(id,undefined,url.searchParams.get('v')||'')
    if(route==='waitlist'&&!id&&method==='POST')return await joinWaitlist(await body(req),siteOrigin(req),clientIp(req))
    if(route==='form'&&id&&!action&&method==='GET')return await formPage(id)
    if(route==='form'&&id&&!action&&method==='POST')return await submitForm(id,await body(req),clientIp(req))
    if(route==='auth'&&method==='POST')return await auth(req,id,await body(req))
    if(route==='storage'&&!id&&method==='GET')return await storageUsage(req)
    if(route==='projects'&&!action&&['GET','PATCH','POST','DELETE'].includes(method))return await projects(req,method==='GET'?{}:await body(req),id)
    const w=await user(req)
    if(route==='crm')return await crm(req,path.slice(1),w)
    if(route==='workspace'&&method==='PATCH'){
      const b=await body(req),accent=str(b.accent,7,'accent color')
      if(!/^#[0-9a-f]{6}$/i.test(accent))fail(400,'Choose a six-digit accent color.')
      await query('UPDATE workspaces SET name=?,logo=?,accent=? WHERE id=?',[str(b.name,100,'business name'),raster(b.logo),accent,w.id])
      return json({ok:true})
    }
    if(route==='projects'&&id&&action){
      const p=await owned(id,w.id)
      if(action==='preview'&&method==='GET')return await gallery('',p)
      if(method==='POST'){const b=await body(req);return action==='upload'?await initFile(p,b):await editorial(p,action,b)}
    }
    if(route==='files'&&method==='POST')return await fileAction(await ownerFile(id,w.id),action,await body(req))
    fail(404,'Page unavailable.')
  }catch(e){return errorResponse(e)}
}
function errorResponse(e:unknown){
  if(e instanceof HttpError)return json({error:e.message},e.status)
  console.error('Rosette request failed:',e instanceof Error?e.name:'Unexpected error')
  return json({error:'Could not complete this request. Try again or check the server configuration.'},500)
}
