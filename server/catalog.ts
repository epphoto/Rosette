import { randomUUID } from 'node:crypto'
import { sizeLabel, storageLimit } from './beta.ts'
import { cloud, query, transaction } from './db.ts'
import type { Row } from './db.ts'
type Query=Parameters<Parameters<typeof transaction>[0]>[0]
import { fail, json, opaque, raster, str, ticket, unticket } from './util.ts'
import * as storage from './storage.ts'
import { user } from './auth.ts'
import { closed, emailsFor, expiryFields, heartsFor, liveProject, notesFor, recipients, reminderSettingsChanged, visitorHearts, visitorId } from './replies.ts'
import { availability, kindOf, summarize, type FileLite } from '../client/versions.ts'
import type { Kind } from '../client/versions.ts'

// A new project starts with one general folder and the deliverables folder. Projects made before keep their own list.
export const defaultFolders=['New Folder','Final Deliverables']
// New galleries start with no sections: the builder proposes ones that fit the project's files (Photos, Films, or both)
// when it first opens with files to place. Older untouched drafts with the two film sections get the same treatment.
export const emptyDraft=()=>({message:'',featured:'',sections:[] as {name:string,items:string[]}[]})
export async function owned(id:string,owner:string){
  const [p]=await query('SELECT * FROM projects WHERE id=? AND owner=?',[id,owner])
  if(!p)fail(404,'Project unavailable.')
  return p
}
export const assetView=(a:Row)=>({id:a.id,name:a.filename,bytes:Number(a.bytes),mime:a.mime,folder:a.folder,state:a.state,width:a.width,height:a.height,originalWidth:Number(a.original_width||0),originalHeight:Number(a.original_height||0),duration:a.duration,poster:!!a.poster,preview:!!a.preview})
// kinds: what each of the project's files is (photo, video, other), so the summary can say "2 photos live".
// Counts beside Copy link come from the live version, the one the client link serves; draft counts from the draft.
export function projectView(p:Row,kinds:Map<string,Kind>=new Map(),files:FileLite[]=[]){
  const live=p.live?JSON.parse(p.live):null,draft=p.draft?JSON.parse(p.draft):{sections:[]}
  const summary=summarize(live,draft,id=>kinds.get(id)||'file')
  return {id:p.id,title:p.title,client:p.client,clientId:p.client_id||'',date:p.date,cover:p.cover,posterId:p.poster_id||'',published:!!p.live,closed:!!p.live&&closed(p),pending:summary.pending,summary,publishedAt:Number(p.published_at||0)||null,available:availability(files,new Set(draft.sections.flatMap((s:{items:string[]})=>s.items))),items:draft.sections.reduce((n:number,s:{items:string[]})=>n+s.items.length,0),liveItems:live?live.sections.reduce((n:number,s:{items:string[]})=>n+s.items.length,0):0,token:p.token||'',downloads:!!p.downloads,updated:Number(p.updated),count:Number(p.count||0)}
}
const kindMap=(files:Row[])=>new Map(files.map(a=>[String(a.id),kindOf(String(a.mime||''),String(a.filename||''))]))
export async function projectDetail(p:Row){
  const files=await query('SELECT * FROM assets WHERE project=? ORDER BY created,id',[p.id])
  // The linked CRM job and the best email for the client, so the studio can link back and prefill messages.
  const [job]=await query('SELECT id,title,stage FROM opportunities WHERE project=?',[p.id])
  const who=await recipients(p)
  // What the client has said back: the photos they loved and their notes. And when the link closes.
  const [hearts,notes,emails]=await Promise.all([heartsFor(p.id),notesFor(p.id),emailsFor(p.id)])
  // The reminder goes to the address typed in the builder, else the linked client's. Empty: no reminder can be sent.
  return {...projectView(p,kindMap(files),files.map(a=>({id:String(a.id),mime:String(a.mime||''),name:String(a.filename||''),state:String(a.state)}))),hearts,notes,reminderTo:p.reminder_email||who.email,recipients:who.choices,emails,expires:p.expires_day||'',expiresAt:p.expires_at==null?0:Number(p.expires_at),reminded:Number(p.reminded||0),expired:closed(p),reminderEmail:p.reminder_email||'',files:files.map(assetView),folders:JSON.parse(p.folders),draft:JSON.parse(p.draft),live:p.live?JSON.parse(p.live):null,token:p.token||'',downloads:!!p.downloads,revision:p.revision,job:job?{id:job.id,title:job.title,stage:job.stage}:null,clientEmail:who.email}
}
export function projectFields(b:Row){
  const date=str(b.date||'',10,'date',true)
  if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))fail(400,'Choose a valid date.')
  return [str(b.title,160,'project title'),str(b.client,160,'client name'),date,raster(b.cover)]
}
export async function projects(req:Request,b:Row,id?:string){
  const w=await user(req)
  if(!id&&req.method==='GET'){
    // A project with no uploaded cover falls back to a poster frame from its own footage (videos first).
    const ps=await query("SELECT p.id,p.title,p.client,p.client_id,p.date,p.cover,p.live,p.draft,p.token,p.downloads,p.updated,p.published_at,p.expires_at,COUNT(a.id) AS count,(SELECT f.id FROM assets f WHERE f.project=p.id AND f.state='ready' AND f.poster<>'' ORDER BY CASE WHEN f.mime LIKE 'video/%' THEN 0 ELSE 1 END,f.created LIMIT 1) AS poster_id FROM projects p LEFT JOIN assets a ON a.project=p.id AND a.state<>? WHERE p.owner=? GROUP BY p.id,p.title,p.client,p.client_id,p.date,p.cover,p.live,p.draft,p.token,p.downloads,p.updated,p.published_at,p.expires_at ORDER BY p.updated DESC",['uploading',w.id])
    const [stats]=await query("SELECT COALESCE(SUM(CASE WHEN a.state<>'uploading' THEN a.bytes ELSE 0 END),0) AS used,COUNT(CASE WHEN a.state='uploading' THEN 1 END) AS pending FROM assets a JOIN projects p ON a.project=p.id WHERE p.owner=?",[w.id])
    const assets=await query('SELECT a.id,a.project,a.mime,a.filename,a.state FROM assets a JOIN projects p ON p.id=a.project WHERE p.owner=?',[w.id])
    const kinds=kindMap(assets),byProject=new Map<string,FileLite[]>()
    for(const a of assets){const list=byProject.get(String(a.project))||[];list.push({id:String(a.id),mime:String(a.mime||''),name:String(a.filename||''),state:String(a.state)});byProject.set(String(a.project),list)}
    return json({workspace:w,projects:ps.map(p=>projectView(p,kinds,byProject.get(String(p.id))||[])),used:Number(stats.used),limit:storageLimit(),pending:Number(stats.pending)})
  }
  if(!id&&req.method==='POST'){
    const id=randomUUID()
    // Private by default: original downloads start off and the creator turns them on per gallery.
    await query('INSERT INTO projects(id,owner,title,client,date,cover,folders,draft,updated,downloads,client_id) VALUES(?,?,?,?,?,?,?,?,?,0,?)',[id,w.id,...projectFields(b),JSON.stringify(defaultFolders),JSON.stringify(emptyDraft()),Date.now(),await clientRef(b.clientId,w.id)])
    return json({id},201)
  }
  const p=await owned(id||'',w.id)
  if(req.method==='PATCH'){
    await query('UPDATE projects SET title=?,client=?,date=?,cover=?,updated=? WHERE id=? AND owner=?',[...projectFields(b),Date.now(),p.id,w.id])
    if('clientId' in b)await query('UPDATE projects SET client_id=? WHERE id=? AND owner=?',[await clientRef(b.clientId,w.id),p.id,w.id])
    return json({ok:true})
  }
  if(req.method==='GET')return json(await projectDetail(p))
  if(req.method==='DELETE'){
    // Permanent: removes the project, its files and stored media, and unlinks any CRM job.
    const files=await transaction(async q=>{
      const rows=await q('SELECT * FROM assets WHERE project=?',[p.id])
      // The booking is a sale, not storage: its job stays Booked, with its booked date and value, so revenue
      // doesn't change. Only the link to the deleted project goes; a new project can be started for it.
      await q("UPDATE opportunities SET project=NULL,updated=? WHERE project=? AND owner=?",[Date.now(),p.id,w.id])
      await q('DELETE FROM assets WHERE project=?',[p.id])
      await q('DELETE FROM projects WHERE id=? AND owner=?',[p.id,w.id])
      return rows
    })
    await purge(files)
    return json({ok:true})
  }
  fail(405,'Method unavailable.')
}
// A client id from the browser is only accepted when it belongs to this workspace.
async function clientRef(id:unknown,owner:string){
  if(typeof id!=='string'||!id)return null
  const [c]=await query('SELECT id FROM clients WHERE id=? AND owner=?',[id,owner])
  return c?c.id as string:null
}
// Deletes stored objects after their rows are gone. A storage failure isn't ignored: whatever couldn't be removed is
// written to storage_cleanup, and the worker keeps retrying it, so an outage doesn't leave billed files behind.
async function purge(files:Row[]){
  const keys=files.flatMap(a=>[a.object_key,a.preview,a.poster]).filter(Boolean)
  try{await storage.removeObjects(keys)}catch(e){await laterCleanup(keys.map(k=>({key:k,upload:''})),e)}
  for(const a of files)if(a.state==='uploading'&&a.upload_id)await storage.cleanup(a,true).catch(e=>laterCleanup([{key:a.object_key,upload:a.upload_id}],e))
}
const errorText=(e:unknown)=>(e instanceof Error?e.message:String(e)).slice(0,300)
async function laterCleanup(items:{key:string,upload:string}[],e:unknown){
  console.error('Storage delete failed; will retry:',errorText(e))
  const now=Date.now()
  for(const i of items)await query('INSERT INTO storage_cleanup(id,object_key,upload_id,attempts,next_at,last_error,created) VALUES(?,?,?,1,?,?,?)',[randomUUID(),i.key,i.upload,now+5*60000,errorText(e),now])
}
// Worker: retry failed deletions with growing gaps (5 minutes up to a day). Missing objects count as deleted.
export async function retryStorageCleanup(){
  const due=await query('SELECT * FROM storage_cleanup WHERE next_at<=? ORDER BY next_at LIMIT 200',[Date.now()])
  for(const r of due){
    try{
      if(r.upload_id)await storage.cleanup({object_key:r.object_key,upload_id:r.upload_id},true).catch(e=>{if(!/NoSuchUpload/i.test(errorText(e)))throw e})
      else await storage.removeObjects([r.object_key])
      await query('DELETE FROM storage_cleanup WHERE id=?',[r.id])
    }catch(e){
      const n=Number(r.attempts)+1
      await query('UPDATE storage_cleanup SET attempts=?,next_at=?,last_error=? WHERE id=?',[n,Date.now()+Math.min(1440,5*2**Math.min(n,9))*60000,errorText(e),r.id])
    }
  }
  return due.length
}
// Drops a removed file from the saved draft so the builder never points at missing media.
function withoutFile(draftJson:string,id:string){
  const d:Draft=JSON.parse(draftJson)
  const {coverFile,coverFocus,...rest}=d,keep=!!coverFile&&coverFile!==id
  // Same key order as validatedDraft, so the builder's draft-vs-live comparison stays exact.
  return JSON.stringify({...rest,featured:d.featured===id?'':d.featured,sections:d.sections.map(s=>({...s,items:s.items.filter(x=>x!==id)})),...(keep?{coverFile,...(coverFocus?{coverFocus}:{})}:{})})
}
export async function ownerFile(id:string,owner:string){
  const [a]=await query('SELECT a.* FROM assets a JOIN projects p ON p.id=a.project WHERE a.id=? AND p.owner=?',[id,owner])
  if(!a)fail(404,'File unavailable.')
  return a
}
// Storage usage for the sidebar's Storage panel, in one query. A plan counts the files a studio uploads (originals) and
// nothing else: the viewing previews and posters Rosette makes from them are Rosette's cost, so encoding a film can never
// push a studio past its limit after the upload was admitted. The upload check, this meter and the sidebar total all use
// that rule. "Stored" is finished originals; "reserved" is uploads still in progress, which the upload
// limit already counts, so "left" matches what the next upload will be allowed. Each file belongs to one project
// and galleries only reference files, so nothing is counted twice.
export async function storageUsage(req:Request){
  const w=await user(req)
  const rows=await query("SELECT p.id,p.title,p.client,COALESCE(SUM(CASE WHEN a.state<>'uploading' THEN a.bytes ELSE 0 END),0) AS stored,COALESCE(SUM(CASE WHEN a.state='uploading' THEN a.bytes ELSE 0 END),0) AS reserved,COUNT(CASE WHEN a.state<>'uploading' THEN 1 END) AS files FROM projects p LEFT JOIN assets a ON a.project=p.id WHERE p.owner=? GROUP BY p.id,p.title,p.client",[w.id])
  const projects=rows.map(r=>({id:r.id,title:r.title,client:r.client,bytes:Number(r.stored),files:Number(r.files)}))
  const used=projects.reduce((n,p)=>n+p.bytes,0),reserved=rows.reduce((n,r)=>n+Number(r.reserved),0),limit=storageLimit()
  return json({used,reserved,limit,left:limit?Math.max(0,limit-used-reserved):null,projects:projects.filter(p=>p.bytes>0).sort((a,b)=>b.bytes-a.bytes||a.title.localeCompare(b.title)),emptyProjects:projects.filter(p=>!p.bytes).length})
}
// Uploads that are still in progress count too. The check and the new file's row are written in one transaction that
// first locks the studio's workspace row, so uploads started at the same moment take turns: the second one sees the
// first one's reservation and can't push the studio past its limit. (Locally, SQLite transactions already run one at a time.)
export async function reserveWithinLimit(q:Query,owner:string,adding:number){
  const cap=storageLimit()
  if(!cap)return
  await q(cloud?'SELECT id FROM workspaces WHERE id=? FOR UPDATE':'SELECT id FROM workspaces WHERE id=?',[owner])
  const [u]=await q('SELECT COALESCE(SUM(a.bytes),0) AS used FROM assets a JOIN projects p ON a.project=p.id WHERE p.owner=?',[owner])
  const left=Math.max(0,cap-Number(u.used))
  if(adding>left)fail(409,'This file is '+sizeLabel(adding)+' and your studio has '+sizeLabel(left)+' of its '+sizeLabel(cap)+' left. Delete files you no longer need to make room.')
}
export async function initFile(p:Row,b:Row){
  const folder=str(b.folder,80,'folder'),fingerprint=str(b.fingerprint,256,'file fingerprint')
  if(!JSON.parse(p.folders).includes(folder))fail(400,'Choose a project folder.')
  if(!Number.isSafeInteger(b.bytes)||b.bytes<1||b.bytes>5*1024**4)fail(400,'Choose a nonempty file under 5 TiB.')
  if(!/^[0-9a-f]{64}$/.test(fingerprint))fail(400,'Invalid file fingerprint.')
  str(b.name,255,'filename')
  const name=b.name,mime=str(b.mime||'application/octet-stream',160,'file type')
  const lookup=()=>query('SELECT * FROM assets WHERE project=? AND folder=? AND fingerprint=?',[p.id,folder,fingerprint])
  let [a]=await lookup()
  if(!a){
    const id=randomUUID(),key=randomUUID(),upload=await storage.begin(key)
    try{
      const rows=await transaction(async q=>{await reserveWithinLimit(q,p.owner,b.bytes);return q("INSERT INTO assets(id,project,filename,bytes,mime,folder,object_key,upload_id,part_size,fingerprint,state,created) VALUES(?,?,?,?,?,?,?,?,?,?,'uploading',?) ON CONFLICT(project,folder,fingerprint) DO NOTHING RETURNING *",[id,p.id,name,b.bytes,mime,folder,key,upload,storage.partSize(b.bytes),fingerprint,Date.now()])})
      if(rows.length)a=rows[0]
      else {await storage.cleanup({object_key:key,upload_id:upload},true);[a]=await lookup()}
    }catch(e){await storage.cleanup({object_key:key,upload_id:upload},true).catch(()=>{});throw e}
  }
  if(a.bytes!=b.bytes||a.filename!==name)fail(409,'This upload identifier belongs to a different file.')
  let completed:number[]=[]
  if(a.state==='uploading'){
    try{completed=(await storage.parts(a)).filter(x=>x.Size===storage.partLength(a,x.PartNumber)).map(x=>x.PartNumber)}
    catch(e){
      if(!storage.missingUpload(e))throw e
      if(await storage.exists(a.object_key,Number(a.bytes))){
        await fileAction(a,'finish',{})
        return json({id:a.id,partSize:Number(a.part_size),done:true,parts:[]})
      }
      const replacement=await storage.begin(a.object_key)
      const changed=await query("UPDATE assets SET upload_id=? WHERE id=? AND upload_id=? AND state='uploading' RETURNING id",[replacement,a.id,a.upload_id])
      if(!changed.length){
        await storage.cleanup({...a,upload_id:replacement},true)
        fail(409,'The upload session changed. Resume again.')
      }
    }
  }
  return json({id:a.id,partSize:Number(a.part_size),done:a.state!=='uploading',parts:completed})
}
export async function fileAction(a:Row,action:string,b:Row){
  if(action==='part'){
    const n=b.number
    if(a.state!=='uploading'||!Number.isInteger(n)||n<1||n>Math.ceil(a.bytes/a.part_size))fail(400,'Invalid upload part.')
    return json({url:await storage.partUrl(a,n)})
  }
  if(action==='finish'){
    if(a.state==='uploading'){
      await storage.complete(a)
      const media=/^(video|image)\//.test(a.mime)||/\.(mp4|mov|mxf|mkv|webm|avi|m4v|mts|m2ts|jpe?g|png|webp|heic|avif)$/i.test(a.filename)
      await transaction(async q=>{
        await q("UPDATE assets SET state=? WHERE id=? AND state='uploading'",[media?'processing':'ready',a.id])
        await q('UPDATE projects SET updated=? WHERE id=?',[Date.now(),a.project])
      })
      await storage.cleanup(a,false).catch(()=>{})
    }
    return json({ok:true})
  }
  if(action==='retry'){
    await query("UPDATE assets SET state='processing',job='',lease=0 WHERE id=? AND state='failed'",[a.id])
    return json({ok:true})
  }
  if(action==='move'){
    const folder=str(b.folder,80,'folder'),[p]=await query('SELECT folders FROM projects WHERE id=?',[a.project])
    if(!JSON.parse(p.folders).includes(folder)||a.state==='uploading')fail(400,'Choose a folder for a completed upload.')
    const conflict=await query('SELECT id FROM assets WHERE project=? AND folder=? AND fingerprint=? AND id<>?',[a.project,folder,a.fingerprint,a.id])
    if(conflict.length)fail(409,'This folder already contains the same upload.')
    await query('UPDATE assets SET folder=? WHERE id=?',[folder,a.id]);return json({ok:true})
  }
  if(action==='rename'){
    const name=str(b.name,255,'file name')
    await query('UPDATE assets SET filename=? WHERE id=?',[name,a.id]);return json({ok:true})
  }
  if(action==='delete'){
    await transaction(async q=>{
      // The file leaves the draft and the live gallery together, so the client link and the counts beside it agree.
      const [p]=await q('SELECT draft,live FROM projects WHERE id=?',[a.project])
      await q('DELETE FROM assets WHERE id=?',[a.id])
      await q('UPDATE projects SET draft=?,live=?,revision=revision+1,updated=? WHERE id=?',[withoutFile(p.draft,a.id),p.live?withoutFile(p.live,a.id):null,Date.now(),a.project])
    })
    await purge([a])
    return json({ok:true})
  }
  fail(404,'Action unavailable.')
}
type Section={name:string,items:string[]}
// coverFile: a photo (or video frame) from the gallery that fills the client's banner. Left out when unset, so drafts
// saved before it existed still match their published version.
// coverFocus: where the banner is centred on that photo, as percentages (CSS object-position), set in the builder.
export type Draft={message:string,featured:string,sections:Section[],coverFile?:string,coverFocus?:{x:number,y:number}}
async function validatedDraft(project:string,b:Row):Promise<Draft>{
  if(!b||typeof b!=='object'||!Array.isArray(b.sections)||b.sections.length>60)fail(400,'Choose up to 60 sections.')
  const ids=new Set((await query("SELECT id FROM assets WHERE project=? AND state<>'uploading'",[project])).map(f=>f.id))
  const seen=new Set<string>()
  const sections=b.sections.map((s:Row)=>{
    const name=str(s?.name,80,'section name')
    if(!Array.isArray(s.items)||s.items.length>2000)fail(400,'Invalid section items.')
    const items=s.items.map((id:unknown)=>{if(typeof id!=='string'||!ids.has(id)||seen.has(id))fail(400,'Select each file once from this project.');seen.add(id);return id})
    return {name,items}
  })
  const featured=str(b.featured||'',80,'featured film',true)
  if(featured&&!seen.has(featured))fail(400,'Add the featured film to a section.')
  if(featured){
    const [a]=await query('SELECT mime,filename FROM assets WHERE id=? AND project=?',[featured,project])
    if(!a||!(/^video\//.test(a.mime)||/\.(mov|mp4|mxf|mkv|webm|avi|m4v|mts|m2ts)$/i.test(a.filename)))fail(400,'Choose a video for the featured film.')
  }
  const coverFile=str(b.coverFile||'',80,'cover photo',true)
  if(coverFile){
    if(!seen.has(coverFile))fail(400,'Add the cover photo to a section.')
    const [a]=await query("SELECT poster FROM assets WHERE id=? AND project=?",[coverFile,project])
    if(!a?.poster)fail(400,'Choose a photo or video with a preview for the cover.')
  }
  const pct=(v:unknown)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>100)fail(400,'Set the cover position between 0 and 100.');return Math.round((v as number)*10)/10}
  const coverFocus=coverFile&&b.coverFocus!=null?{x:pct(b.coverFocus.x),y:pct(b.coverFocus.y)}:null
  return {message:str(b.message||'',2000,'welcome message',true),featured,sections,...(coverFile?{coverFile,...(coverFocus?{coverFocus}:{})}:{})}
}
export async function editorial(p:Row,action:string,b:Row){
  if(action==='folder'){
    const name=str(b.name,80,'folder name'),folders=JSON.parse(p.folders)
    if(folders.length>=75||folders.includes(name))fail(409,'Choose a unique folder name.')
    folders.push(name)
    if(!(await query('UPDATE projects SET folders=? WHERE id=? AND folders=? RETURNING id',[JSON.stringify(folders),p.id,p.folders])).length)fail(409,'Folders changed. Reload and try again.')
  }else if(action==='folder-rename'){
    // Renames in place (same position in the list) and moves the folder's files with it, as one change.
    const name=str(b.name,80,'folder name'),to=str(String(b.to??'').trim(),80,'new folder name'),folders:string[]=JSON.parse(p.folders)
    if(!folders.includes(name))fail(404,'Folder unavailable.')
    if(to!==name){
      if(folders.includes(to))fail(409,'Another folder already has that name.')
      await transaction(async q=>{
        if(!(await q('UPDATE projects SET folders=? WHERE id=? AND folders=? RETURNING id',[JSON.stringify(folders.map(f=>f===name?to:f)),p.id,p.folders])).length)fail(409,'Folders changed. Reload and try again.')
        await q('UPDATE assets SET folder=? WHERE project=? AND folder=?',[to,p.id,name])
      })
    }
  }else if(action==='folder-delete'){
    const name=str(b.name,80,'folder name'),folders:string[]=JSON.parse(p.folders)
    if(!folders.includes(name))fail(404,'Folder unavailable.')
    if(folders.length<=1)fail(409,'A project needs at least one folder.')
    if((await query('SELECT id FROM assets WHERE project=? AND folder=? LIMIT 1',[p.id,name])).length)fail(409,'Move or delete the files in this folder first.')
    if(!(await query('UPDATE projects SET folders=? WHERE id=? AND folders=? RETURNING id',[JSON.stringify(folders.filter(f=>f!==name)),p.id,p.folders])).length)fail(409,'Folders changed. Reload and try again.')
  }else if(action==='expiry'){
    const e=expiryFields(b)
    // Changing only the reminder address keeps track of what was already sent, so nobody gets the same email twice.
    const reminded=e.day&&e.day===p.expires_day?Number(p.reminded):e.reminded
    await query('UPDATE projects SET expires_at=?,expires_day=?,reminder_email=?,reminded=? WHERE id=?',[e.at,e.day,e.email,reminded,p.id])
    await reminderSettingsChanged(p.id,e.day!==p.expires_day)
  }else if(action==='downloads'){
    if(typeof b.enabled!=='boolean')fail(400,'Set a download preference.')
    if(!b.enabled&&p.live){
      const stuck=await unreachable(p.id,JSON.parse(p.live),false)
      if(stuck.length)fail(409,unreachableMessage(stuck,false))
    }
    await query('UPDATE projects SET downloads=? WHERE id=?',[b.enabled?1:0,p.id])
  }else if(action==='draft'||action==='publish'){
    const draft=await validatedDraft(p.id,b.draft),value=JSON.stringify(draft)
    if(action==='publish'&&!draft.sections.some(s=>s.items.length))fail(400,'Select at least one gallery item.')
    if(action==='publish'){
      const stuck=await unreachable(p.id,draft,!!p.downloads)
      if(stuck.length)fail(400,unreachableMessage(stuck,true))
    }
    const publish=action==='publish'
    const changed=await query('UPDATE projects SET draft=?,revision=revision+1,updated=?'+(publish?',live=?,token=COALESCE(token,?),delivered_at=COALESCE(delivered_at,?),published_at=?':'')+' WHERE id=? AND revision=? RETURNING id',[value,Date.now(),...(publish?[value,opaque(),Date.now(),Date.now()]:[]),p.id,Number.isInteger(b.revision)?b.revision:-1])
    if(!changed.length)fail(409,'This gallery changed in another window. Reload before saving.')
    // The first publication is recorded on its own, so it still counts in analytics after the project is deleted.
    if(publish)await query('INSERT INTO deliveries(project,owner,delivered_at) SELECT id,owner,delivered_at FROM projects WHERE id=? AND delivered_at IS NOT NULL ON CONFLICT(project) DO NOTHING',[p.id])
  }else if(action==='unpublish'){
    await query('UPDATE projects SET live=NULL,token=NULL,revision=revision+1 WHERE id=?',[p.id])
  }else if(action==='rotate'){
    if(!(await query('UPDATE projects SET token=?,revision=revision+1 WHERE id=? AND live IS NOT NULL RETURNING id',[opaque(),p.id])).length)fail(409,'Publish the gallery first.')
  }else fail(404,'Action unavailable.')
  return json(await projectDetail((await query('SELECT * FROM projects WHERE id=?',[p.id]))[0]))
}
// Gallery items the client couldn't open with downloads off: no finished preview to view. A file whose preview is still
// being prepared counts too, because preparing can fail (a video that won't encode) and the client would be left with
// nothing; those are listed in `preparing` so the creator is told to wait rather than to remove them.
async function unreachable(project:string,d:Draft,downloads:boolean){
  if(downloads)return Object.assign([] as string[],{preparing:[] as string[]})
  const ids=new Set(d.sections.flatMap(s=>s.items))
  const rows=(await query("SELECT id,filename,mime,state,preview,poster FROM assets WHERE project=?",[project])).filter(a=>ids.has(a.id)&&!(a.state==='ready'&&(a.preview||a.poster)))
  return Object.assign(rows.map(a=>String(a.filename)),{preparing:rows.filter(a=>a.state==='processing'||a.state==='uploading').map(a=>String(a.filename))})
}
// The message for a blocked publish or downloads change, naming the files and what to do about each kind.
function unreachableMessage(stuck:string[]&{preparing:string[]},publishing:boolean){
  const prep=new Set(stuck.preparing),broken=stuck.filter(n=>!prep.has(n)),parts:string[]=[]
  if(stuck.preparing.length)parts.push(names(stuck.preparing)+(stuck.preparing.length===1?' is':' are')+' still being prepared for viewing. With downloads off, '+(stuck.preparing.length===1?'it':'they')+' must be ready first. Wait a moment and try again, or turn on downloads.')
  if(broken.length)parts.push(names(broken)+(broken.length===1?' has':' have')+' no preview to view. '+(publishing?'Turn on downloads or remove '+(broken.length===1?'it':'them')+' from the gallery.':'Remove '+(broken.length===1?'it':'them')+' from the gallery and publish before turning downloads off.'))
  return 'Your client couldn’t open everything. '+parts.join(' ')
}
const names=(list:string[])=>list.slice(0,3).map(n=>'“'+n+'”').join(', ')+(list.length>3?' and '+(list.length-3)+' more':'')
export async function gallery(token:string,preview?:Row,visitor=''){
  const p=preview||await liveProject(token)
  const draft:Draft=JSON.parse(preview?p.draft:p.live)
  const ids=new Set(draft.sections.flatMap(s=>s.items))
  const [w]=await query('SELECT name,logo,accent FROM workspaces WHERE id=?',[p.owner])
  const files=(await query("SELECT * FROM assets WHERE project=? AND state<>'uploading'",[p.id])).filter(a=>ids.has(a.id)).map(a=>{const {folder,...safe}=assetView(a);return safe})
  // The creator's preview says whether it shows the draft or the version the client link opens.
  const extra=preview?{published:!!p.live,pending:!!p.live&&p.live!==p.draft,liveCount:p.live?(JSON.parse(p.live) as Draft).sections.reduce((n,s)=>n+s.items.length,0):0}:{}
  return json({title:p.title,date:p.date,cover:p.cover,workspace:w,downloads:!!p.downloads,expires:p.expires_day||'',hearts:preview?await heartsFor(p.id):await visitorHearts(p.id,visitorId(visitor)),...draft,files,...extra})
}
async function permitted(req:Request,id:string,kind:string,audience:string){
  if(!['preview','poster','original'].includes(kind))fail(404,'File unavailable.')
  let a:Row
  if(audience){
    const [record]=await query("SELECT a.*,p.live,p.downloads,p.expires_at FROM assets a JOIN projects p ON p.id=a.project WHERE a.id=? AND p.token=? AND p.live IS NOT NULL AND a.state<>'uploading'",[id,audience])
    if(!record||!(JSON.parse(record.live) as Draft).sections.some(s=>s.items.includes(id)))fail(404,'File unavailable.')
    if(closed(record))fail(410,'This gallery has closed.')
    if(kind==='original'&&!record.downloads)fail(403,'Original downloads are disabled.')
    a=record
  }else a=await ownerFile(id,(await user(req)).id)
  if(a.state==='uploading'||(kind!=='original'&&(!a[kind]||a.state!=='ready')))fail(404,'Preview unavailable.')
  return a
}
export async function media(req:Request,id:string,kind:string){
  const audience=new URL(req.url).searchParams.get('gallery')||''
  await permitted(req,id,kind,audience)
  const t=ticket({use:'read',id,kind,audience})
  return new Response(null,{status:307,headers:{Location:'/api/serve/'+t,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
}
export async function serve(req:Request,t:string){
  const {use,id,kind,audience}=unticket(t)
  if(use!=='read')fail(403,'Invalid media link.')
  const a=await permitted(req,id,kind,audience)
  const original=kind==='original',key=original?a.object_key:a[kind]
  const source=await storage.readObject(key,req.headers.get('range'))
  const headers=new Headers({'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; sandbox",'Content-Type':original?'application/octet-stream':kind==='poster'||key.endsWith('.jpg')?'image/jpeg':'video/mp4',
    'Content-Disposition':original?"attachment; filename*=UTF-8''"+encodeURIComponent(a.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)):'inline'})
  for(const name of ['Content-Length','Content-Range']){const v=source.headers.get(name);if(v)headers.set(name,v)}
  return new Response(source.body,{status:source.status,headers})
}
