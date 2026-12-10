import type { Availability, Summary } from './versions.ts'
export interface Asset {id:string;name:string;bytes:number;mime:string;folder:string;state:string;width:number;height:number;originalWidth?:number;originalHeight?:number;duration:number;poster:boolean;preview:boolean}
export interface Draft {message:string;featured:string;sections:{name:string;items:string[]}[];coverFile?:string;coverFocus?:{x:number,y:number}}
export interface Project {closed:boolean;id:string;title:string;client:string;clientId?:string;date:string;cover:string;posterId:string;published:boolean;pending:boolean;summary:Summary;available:Availability;publishedAt:number|null;items:number;liveItems:number;token:string;downloads:boolean;updated:number;count:number}
export interface Note {id:string;reaction:string;label:string;message:string;name:string;created:number}
export interface Detail extends Project {files:Asset[];folders:string[];draft:Draft;live:Draft|null;revision:number;job:{id:string,title:string,stage:string}|null;clientEmail:string;hearts:string[];notes:Note[];expires:string;expiresAt:number;reminded:number;expired:boolean;reminderEmail:string;reminderTo:string;recipients:{name:string,email:string}[];emails:EmailStatus[];closed:boolean}
// The latest emails Rosette sent (or is still trying to send) about this gallery.
export interface EmailStatus {kind:string;to:string;status:'queued'|'retrying'|'sent'|'failed'|'skipped';attempts:number;at:number;error:string}
export interface Workspace {id:string;email:string;name:string;logo:string;accent:string}
export interface Studio {workspace:Workspace;projects:Project[];used:number;limit:number;pending:number}
export interface Gallery extends Draft {title:string;date:string;cover:string;workspace:Workspace;downloads:boolean;files:Asset[];expires?:string;hearts?:string[];published?:boolean;pending?:boolean;liveCount?:number}
const entities:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
export const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>entities[c])
const strokes:Record<string,string>={
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  folder:'<path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',
  drive:'<rect x="3" y="14" width="18" height="6" rx="2"/><path d="m3 15 3-10h12l3 10m-5 2h2"/>',
  settings:'<path d="m9 3-.5 3-2 .9L4 6l-2 3 2.3 2v2L2 15l2 3 2.5-.9 2 .9.5 3h5l.5-3 2-.9 2.5.9 2-3-2.3-2v-2L21 9l-2-3-2.5.9-2-.9-.5-3z"/><circle cx="11.5" cy="12" r="3"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',down:'<path d="m6 9 6 6 6-6"/>',up:'<path d="m6 15 6-6 6 6"/>',
  search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',plus:'<path d="M12 5v14M5 12h14"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/>',download:'<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  link:'<path d="m10 14 4-4m-5-1 3-3a5 5 0 0 1 7 7l-3 3m-1-1-3 3a5 5 0 0 1-7-7l3-3"/>',
  play:'<path d="m8 4 12 8-12 8z"/>',left:'<path d="m15 5-7 7 7 7"/>',right:'<path d="m9 5 7 7-7 7"/>',move:'<path d="M5 9 2 12l3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',pause:'<path d="M8 5v14M16 5v14"/>',trash:'<path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',more:'<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',grip:'<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',external:'<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',check:'<path d="m4 12 5 5L20 6"/>',
  file:'<path d="M5 3h9l5 5v13H5zM14 3v6h5"/>',exit:'<path d="M9 4H4v16h5m-2-8h14m-5-5 5 5-5 5"/>',
  menu:'<path d="M3 5h18M3 12h18M3 19h18"/>',edit:'<path d="m4 16 11-11 4 4L8 20l-5 1z"/>',
  layers:'<path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  phone:'<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  note:'<path d="M5 3h10l4 4v14H5zM9 9h6M9 13h6M9 17h4"/>',
  chat:'<path d="M4 5h16v11H9l-5 4z"/>',
  heart:'<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>',
  columns:'<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',chart:'<path d="M3 20h18M6 16v-5m5 5V6m5 10v-7m4 7v-3"/>',moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  flag:'<path d="M5 21V4h11l-2 4 2 4H5"/>',
  arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
  shield:'<path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6Z"/><path d="m8 12 3 3 5-6"/>',lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
}
export const icon=(name:string,n=18)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(strokes[name]||'')+'</svg>'
// The Rosette wordmark: typeset name plus the flower mark, drawn in SVG so it stays crisp on cream and on espresso.
export const ROSETTE_MARK='<svg class="rosette-mark" viewBox="-50 -50 100 100" aria-hidden="true" focusable="false"><g fill="var(--rose)"><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(0)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(45)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(90)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(135)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(180)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(225)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(270)"/><ellipse cx="0" cy="-29" rx="12.5" ry="19" transform="rotate(315)"/></g><g fill="var(--rose)" stroke="var(--mark-line)" stroke-width="3.6"><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(22.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(67.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(112.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(157.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(202.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(247.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(292.5)"/><ellipse cx="0" cy="-15" rx="9" ry="13" transform="rotate(337.5)"/></g><rect x="-7.5" y="-7.5" width="15" height="15" transform="rotate(45)" fill="var(--cream)" stroke="var(--mark-line)" stroke-width="3.6"/></svg>'
export const brand=()=>'<span class="folio-wordmark" role="img" aria-label="Rosette"><span aria-hidden="true">rosette</span>'+ROSETTE_MARK+'</span>'
export function bytes(n:number){if(!n)return '0 B';const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));return (n/1024**i).toLocaleString(undefined,{maximumFractionDigits:i?1:0})+' '+['B','KB','MB','GB','TB'][i]}
export const dateText=(v:string)=>v?new Date(v+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):''
export const timeText=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
// The sample studio (/demo) and its client pages read a recorded snapshot instead of the API: see demo.ts.
export const DEMO=typeof location!=='undefined'&&/^\/(demo|[gi]\/sample[\w-]*)\/?$/.test(location.pathname)
export const demoMedia:Record<string,Record<string,string>>={}
export const mediaPath=(id:string,kind:string,token='')=>DEMO&&demoMedia[id]?demoMedia[id][kind]||demoMedia[id].poster:'/api/media/'+encodeURIComponent(id)+'/'+kind+(token?'?gallery='+encodeURIComponent(token):'')
// Toast with an optional single action (e.g. Undo). Actions stay up longer so there is time to use them.
export function notify(s:string,action?:{label:string,run:()=>void}){let el=document.getElementById('toast');if(!el){el=document.createElement('div');el.id='toast';el.role='status';document.body.append(el)}
  el.textContent=s;el.hidden=false
  // One-shot: the action works once, then disappears with the toast.
  if(action){const b=document.createElement('button');b.type='button';b.textContent=action.label;let used=false;b.onclick=()=>{if(used)return;used=true;b.remove();el!.hidden=true;action.run()};el.append(b)}
  const ms=action?8000:4300
  const start=()=>{clearTimeout(Number(el!.dataset.timer));el!.dataset.timer=String(window.setTimeout(()=>{el!.hidden=true;el!.querySelector('button')?.remove()},ms))}
  // Hovering or focusing the toast holds it open so its action can be reached.
  const hold=()=>clearTimeout(Number(el!.dataset.timer))
  if(!el.dataset.wired){el.dataset.wired='1';el.addEventListener('mouseenter',()=>hold());el.addEventListener('focusin',()=>hold());el.addEventListener('mouseleave',()=>(el as any)._start?.());el.addEventListener('focusout',()=>(el as any)._start?.())}
  ;(el as any)._start=start
  start()}
// One copy behaviour everywhere: clipboard first; if that's blocked, show the link selected and ready to copy.
export async function copyLink(url:string,done='Gallery link copied'){
  try{await navigator.clipboard.writeText(url);notify(done)}
  catch{const d=dialog('Copy this link','<label class="live-link">Client link<input readonly value="'+esc(url)+'"></label><p class="dialog-note">Press '+(/Mac/.test(navigator.platform)?'⌘':'Ctrl')+'+C to copy it.</p>');const i=d.querySelector('input')!;i.focus();i.select()}
}
export class ApiError extends Error {status:number;constructor(status:number,msg:string){super(msg);this.status=status}}
export async function api<T=any>(path:string,method='GET',payload?:unknown):Promise<T>{
  if(DEMO){const {demoApi}=await import('./demo.ts');return demoApi(path,method,payload)}
  // No connection, or an answer that isn't Rosette's JSON (a proxy's error page): say so in words, never "Failed to fetch".
  let res:Response
  try{res=await fetch('/api/'+path,{method,cache:'no-store',credentials:'same-origin',headers:payload===undefined?{}:{'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)})}
  catch{throw new ApiError(0,'Couldn’t reach Rosette. Check your connection and try again.')}
  let data:any
  try{data=await res.json()}catch{throw new ApiError(res.status,res.ok?'Rosette sent an answer it couldn’t read. Try again.':'Rosette isn’t answering right now. Try again in a minute.')}
  if(!res.ok)throw new ApiError(res.status,data.error||'Request failed.')
  return data
}
export const message=(e:unknown)=>e instanceof Error?e.message:'Something went wrong. Please try again.'
export function errorBox(s:string){return '<div class="error" role="alert">'+esc(s)+'</div>'}
export const initials=(s:string)=>s.trim().split(/\s+/).map(x=>x.replace(/[^\p{L}\p{N}]/gu,'')).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()
// Inline field errors: the message sits under the field and is tied to it for screen readers.
export function fieldError(input:HTMLElement,msg:string){
  clearFieldError(input)
  const id='err-'+crypto.randomUUID(),note=document.createElement('small')
  note.className='field-error';note.id=id;note.textContent=msg
  const kept=input.getAttribute('aria-describedby')||'';if(kept)input.dataset.describedby=kept
  input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',(id+' '+kept).trim())
  ;(input.closest('label,.accent-row')||input).after(note)
  input.addEventListener('input',()=>clearFieldError(input),{once:true});input.focus()
}
export function clearFieldError(input:HTMLElement){
  const ids=(input.getAttribute('aria-describedby')||'').split(' ').filter(Boolean)
  ids.filter(x=>x.startsWith('err-')).forEach(x=>document.getElementById(x)?.remove())
  input.removeAttribute('aria-invalid')
  const rest=ids.filter(x=>!x.startsWith('err-')).join(' ')||input.dataset.describedby||''
  if(rest)input.setAttribute('aria-describedby',rest);else input.removeAttribute('aria-describedby')
}
function validate(form:HTMLFormElement){
  let first:HTMLElement|null=null
  form.querySelectorAll<HTMLInputElement>('input,select,textarea').forEach(el=>{
    clearFieldError(el)
    if(el.willValidate&&!el.checkValidity()){
      const host=el.closest('label')?.cloneNode(true) as HTMLElement|undefined
      host?.querySelectorAll('input,select,textarea,small,a,button,.field-error').forEach(n=>n.remove())
      const label=(host?.textContent||'').trim()||'this field'
      const name=label.replace(/[?:.]+$/,'').toLowerCase()
      const v=el.validity
      const msg=v.valueMissing?(el.dataset.error||'Enter '+(el.type==='email'||el.type==='password'?'your ':'')+name+'.'):v.tooShort?'Use at least '+el.minLength+' characters'+(el.type==='password'?' for your password.':'.'):(v.typeMismatch||v.patternMismatch)?(el.dataset.errorFormat||el.dataset.error||(el.type==='email'?'Check the email address, e.g. you@studio.com.':el.validationMessage)):(el.dataset.error||el.validationMessage)
      fieldError(el,msg);first??=el
    }
  })
  ;(first as HTMLElement|null)?.focus();return !first
}
// Views that hold unsaved work register here; the router runs (and waits for) them before showing the next view, so a
// pending save lands first and the next view loads with it. Each runs once, then is dropped with its listeners.
const leaving=new Set<()=>Promise<void>|void>()
export function onLeave(fn:()=>Promise<void>|void){leaving.add(fn)}
export async function leaveView(timeout=5000){
  const fns=[...leaving];leaving.clear()
  if(fns.length)await Promise.race([Promise.allSettled(fns.map(f=>f())),new Promise(r=>setTimeout(r,timeout))])
}
export function confirmDialog(title:string,body:string,yes:string,danger=false,no='Cancel'){
  return new Promise<boolean>(resolve=>{
    const d=dialog(title,'<p class="dialog-note">'+body+'</p><div class="dialog-actions"><button class="secondary" data-no>'+esc(no)+'</button><button class="'+(danger?'danger-btn':'primary')+'" data-yes>'+esc(yes)+'</button></div>')
    let answer=false
    d.querySelector('[data-no]')!.addEventListener('click',()=>d.close())
    d.querySelector('[data-yes]')!.addEventListener('click',()=>{answer=true;d.close()})
    d.addEventListener('close',()=>resolve(answer),{once:true})
  })
}
export function busyForm(form:HTMLFormElement,job:()=>Promise<void>){
  form.noValidate=true
  form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector<HTMLButtonElement>('[type=submit]')!;if(btn.disabled)return;if(!validate(form))return;btn.disabled=true;const label=btn.innerHTML;if(btn.dataset.busy)btn.textContent=btn.dataset.busy;const err=form.querySelector<HTMLElement>('.form-error')!;err.textContent=''
    try{await job()}catch(e){err.textContent=message(e)}finally{btn.disabled=false;if(btn.isConnected&&btn.dataset.busy)btn.innerHTML=label}})
}
export async function smallImage(file?:File|null){
  if(!file)return ''
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG, or WebP image.')
  const bmp=await createImageBitmap(file),scale=Math.min(1,1200/Math.max(bmp.width,bmp.height))
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale))
  canvas.getContext('2d')!.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close()
  let data=canvas.toDataURL('image/webp',0.84)
  if(data.length>840000)data=canvas.toDataURL('image/webp',0.62)
  if(data.length>840000)throw Error('Choose a smaller image.')
  return data
}
export function dialog(title:string,html:string){
  const d=document.createElement('dialog');d.className='modal';d.innerHTML='<div class="dialoghead"><h2>'+esc(title)+'</h2><button class="icon" aria-label="Close dialog" data-close>'+icon('close')+'</button></div>'+html
  const heading=d.querySelector('h2')!
  heading.id='dialog-'+crypto.randomUUID()
  d.setAttribute('aria-labelledby',heading.id)
  document.body.append(d)
  const opener=document.activeElement as HTMLElement|null
  d.addEventListener('close',async()=>{
    const transitions=d.getAnimations()
    await Promise.allSettled(transitions.map(animation=>animation.finished))
    d.remove()
    // If nothing else took focus (the opener was re-rendered away), land on the page content, never on <body>.
    const lost=!document.activeElement||document.activeElement===document.body
    if(lost)(opener?.isConnected?opener:document.querySelector<HTMLElement>('#studio-main h1,#studio-main'))?.focus({preventScroll:true})
  },{once:true})
  d.querySelector('[data-close]')?.addEventListener('click',()=>d.close());d.showModal();return d
}
