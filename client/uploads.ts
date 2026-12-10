import { api, bytes, esc, icon, message } from './ui.ts'
type Task={key:string;project:string;folder:string;file:File;loaded:number;status:string;error:string;paused:boolean;xhr?:XMLHttpRequest;asset?:string;cancelled?:boolean;starting?:Promise<{id:string,done:boolean}>}
export const tasks:Task[]=[]
let running=0
export let onComplete=(_project:string)=>{}
export function setUploadCallback(cb:(project:string)=>void){onComplete=cb}
function paint(){if(typeof document!=='undefined')document.dispatchEvent(new Event('fp-upload'))}
async function fingerprint(t:Task){
  const file=t.file,chunkSize=8*1024*1024
  // Hash each block with bounded memory, then hash the manifest. A resumed
  // transfer can never splice saved parts onto a different same-size file.
  const hashes:Uint8Array[]=[new TextEncoder().encode(file.name+'|'+file.size+'|')]
  for(let start=0;start<file.size;start+=chunkSize){
    if(t.paused)throw Error('Upload paused.')
    const block=await file.slice(start,start+chunkSize).arrayBuffer()
    hashes.push(new Uint8Array(await crypto.subtle.digest('SHA-256',block)))
    t.loaded=Math.min(file.size,start+chunkSize);paint()
  }
  const manifest=new Uint8Array(hashes.reduce((n,b)=>n+b.length,0))
  let offset=0
  for(const part of hashes){manifest.set(part,offset);offset+=part.length}
  const result=await crypto.subtle.digest('SHA-256',manifest)
  return Array.from(new Uint8Array(result)).map(b=>b.toString(16).padStart(2,'0')).join('')
}
function put(url:string,chunk:Blob,t:Task,completed:number){
  return new Promise<void>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();t.xhr=xhr
    xhr.open('PUT',url);xhr.upload.onprogress=e=>{t.loaded=completed+e.loaded;paint()}
    xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(Error('Storage declined this part. Retry to reconnect.'))
    xhr.onerror=()=>reject(Error('Connection interrupted. Completed parts are saved.'))
    xhr.onabort=()=>reject(Error('Upload paused.'))
    xhr.send(chunk)
  })
}
async function run(t:Task){
  running++;t.status='Checking file';t.paused=false;paint()
  try{
    const file=t.file
    const identity=await fingerprint(t)
    if(t.paused)throw Error('Upload paused.')
    t.status='Uploading';t.loaded=0;paint()
    // Kept on the task so a Cancel pressed while the server is still reserving space can wait for the upload's id.
    t.starting=api('projects/'+t.project+'/upload','POST',{name:file.name,mime:file.type,bytes:file.size,folder:t.folder,fingerprint:identity})
    const init=await t.starting as any
    t.asset=init.id
    if(t.cancelled)throw Error('Upload cancelled.')
    const done=new Set<number>(init.parts),count=Math.ceil(file.size/init.partSize)
    let committed=0
    for(const n of done)committed+=Math.min(init.partSize,file.size-(n-1)*init.partSize)
    t.loaded=committed;paint()
    if(!init.done){
      for(let n=1;n<=count;n++){
        if(t.paused)throw Error('Upload paused.')
        if(done.has(n))continue
        const chunk=file.slice((n-1)*init.partSize,n*init.partSize)
        const {url}=await api('files/'+init.id+'/part','POST',{number:n})
        if(t.paused)throw Error('Upload paused.')
        await put(url,chunk,t,committed);committed+=chunk.size
      }
      await api('files/'+init.id+'/finish','POST',{})
    }
    t.loaded=file.size;t.status='Complete';onComplete(t.project)
    // The file now shows in its folder, so the finished row only lingers briefly.
    setTimeout(()=>{const i=tasks.indexOf(t);if(i>=0&&t.status==='Complete'){tasks.splice(i,1);paint()}},2500).unref?.()
  }catch(e){if(t.cancelled)return;t.status=t.paused?'Paused':'Failed';t.error=message(e)}
  finally{t.xhr=undefined;running--;paint();pump()}
}
function pump(){const next=tasks.find(t=>t.status==='Queued');if(next&&running<2){void run(next);pump()}}
// After a folder is renamed, transfers that haven't finished follow it (a resumed upload looks its file up by folder).
export function renameQueued(project:string,from:string,to:string){for(const t of tasks)if(t.project===project&&t.folder===from&&t.status!=='Complete')t.folder=to}
export function enqueue(project:string,folder:string,files:File[]){
  for(const file of files){
    const existing=tasks.find(t=>t.project===project&&t.folder===folder&&t.file.name===file.name&&t.file.size===file.size&&t.file.lastModified===file.lastModified)
    if(existing){if(['Failed','Paused'].includes(existing.status))existing.status='Queued';continue}
    tasks.push({key:crypto.randomUUID(),project,folder,file,loaded:0,status:'Queued',error:'',paused:false})
  }
  paint();pump()
}
export function queueHTML(project?:string){
  // Outside a project, only show transfers that still need attention.
  // A finished upload already shows in the file list, so the queue only shows transfers in progress.
  const list=tasks.filter(t=>(!project||t.project===project)&&t.status!=='Complete')
  if(!list.length)return ''
  return '<div class="upload-queue">'+list.map(t=>'<div class="upload-row"><div class="upload-name"><b>'+esc(t.file.name)+'</b><small>'+esc(t.status==='Failed'?t.error:t.status)+' · '+bytes(t.loaded)+' / '+bytes(t.file.size)+'</small><progress max="'+t.file.size+'" value="'+t.loaded+'"></progress></div>'+
    (['Failed','Paused','Checking file','Uploading','Queued'].includes(t.status)?'<button class="plain" data-task="'+t.key+'">'+(['Failed','Paused'].includes(t.status)?'Resume':'Pause')+'</button><button class="plain danger" data-task-cancel="'+t.key+'" aria-label="Cancel upload of '+esc(t.file.name)+'">Cancel</button>':icon('check'))+'</div>').join('')+'</div>'
}
export function taskClick(key:string){
  const t=tasks.find(x=>x.key===key);if(!t)return
  if(['Failed','Paused'].includes(t.status)){t.status='Queued';t.error='';pump()}
  else{t.paused=true;t.xhr?.abort();if(t.status==='Queued')t.status='Paused'}
  paint()
}
// Cancel for good: stop the transfer, drop it from the queue and delete the server's incomplete upload (its saved parts
// and the storage it reserved). Resolves false if the server couldn't delete it; the file then still shows as
// incomplete in its folder, where it can be cancelled again.
// If Cancel comes while the server is still reserving space, it waits for that answer and then deletes the reservation,
// so "Upload cancelled" is only said once the space is free. A file the server already had complete is left alone.
export async function cancelTask(key:string){
  const t=tasks.find(x=>x.key===key);if(!t)return true
  t.cancelled=true;t.paused=true;t.xhr?.abort()
  t.status='Cancelling';t.error='';paint()
  const drop=()=>{const i=tasks.indexOf(t);if(i>=0)tasks.splice(i,1);paint()}
  let id=t.asset
  if(!id&&t.starting){const init=await t.starting.catch(()=>null);if(init&&!init.done)id=init.id}
  if(!id){drop();return true}
  try{await api('files/'+id+'/delete','POST',{});drop();onComplete(t.project);return true}
  catch{drop();return false}
}
// The file list's own Cancel (an incomplete upload with no transfer running, or one that is): stop any transfer of it.
export function forgetAsset(asset:string){const t=tasks.find(x=>x.asset===asset);if(t){t.cancelled=true;t.paused=true;t.xhr?.abort();tasks.splice(tasks.indexOf(t),1);paint()}}
export function clearTasks(){for(const t of tasks){t.paused=true;t.xhr?.abort();if(t.status==='Queued')t.status='Paused'}tasks.length=0}
