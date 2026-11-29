export interface Asset {id:string;name:string;bytes:number;mime:string;folder:string;state:string;width:number;height:number;duration:number;poster:boolean;preview:boolean}
export interface Draft {message:string;featured:string;sections:{name:string;items:string[]}[]}
export interface Project {id:string;title:string;client:string;date:string;cover:string;published:boolean;updated:number;count:number}
export interface Detail extends Project {files:Asset[];folders:string[];draft:Draft;token:string;downloads:boolean;revision:number}
export interface Workspace {id:string;email:string;name:string;logo:string;accent:string}
export interface Studio {workspace:Workspace;projects:Project[];used:number;pending:number}
export interface Gallery extends Draft {title:string;date:string;cover:string;workspace:Workspace;downloads:boolean;files:Asset[]}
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
  play:'<path d="m8 4 12 8-12 8z"/>',close:'<path d="m5 5 14 14m0-14L5 19"/>',check:'<path d="m4 12 5 5L20 6"/>',
  file:'<path d="M5 3h9l5 5v13H5zM14 3v6h5"/>',exit:'<path d="M9 4H4v16h5m-2-8h14m-5-5 5 5-5 5"/>',
  menu:'<path d="M3 5h18M3 12h18M3 19h18"/>',edit:'<path d="m4 16 11-11 4 4L8 20l-5 1z"/>',
  layers:'<path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  shield:'<path d="m12 2 8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6Z"/><path d="m8 12 3 3 5-6"/>',lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
}
export const icon=(name:string,n=18)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(strokes[name]||'')+'</svg>'
export const mark=()=>'<img class="mark" src="/icon.svg" width="34" height="34" alt="">'
export const brand=()=>'<span class="brand">'+mark()+'Frameport</span>'
export function bytes(n:number){if(!n)return '0 B';const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));return (n/1024**i).toLocaleString(undefined,{maximumFractionDigits:i?1:0})+' '+['B','KB','MB','GB','TB'][i]}
export const dateText=(v:string)=>v?new Date(v+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):''
export const timeText=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
export const mediaPath=(id:string,kind:string,token='')=>'/api/media/'+encodeURIComponent(id)+'/'+kind+(token?'?gallery='+encodeURIComponent(token):'')
export function notify(s:string){let el=document.getElementById('toast');if(!el){el=document.createElement('div');el.id='toast';el.role='status';document.body.append(el)}el.textContent=s;el.hidden=false;clearTimeout(Number(el.dataset.timer));el.dataset.timer=String(window.setTimeout(()=>{el!.hidden=true},4300))}
export class ApiError extends Error {status:number;constructor(status:number,msg:string){super(msg);this.status=status}}
export async function api<T=any>(path:string,method='GET',payload?:unknown):Promise<T>{
  const res=await fetch('/api/'+path,{method,cache:'no-store',credentials:'same-origin',headers:payload===undefined?{}:{'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)})
  const data=await res.json()
  if(!res.ok)throw new ApiError(res.status,data.error||'Request failed.')
  return data
}
export const message=(e:unknown)=>e instanceof Error?e.message:'Something went wrong. Please try again.'
export function errorBox(s:string){return '<div class="error" role="alert">'+esc(s)+'</div>'}
export const initials=(s:string)=>s.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()
export function busyForm(form:HTMLFormElement,job:()=>Promise<void>){
  form.addEventListener('submit',async e=>{e.preventDefault();const btn=form.querySelector<HTMLButtonElement>('[type=submit]')!;if(btn.disabled)return;btn.disabled=true;const err=form.querySelector<HTMLElement>('.form-error')!;err.textContent=''
    try{await job()}catch(e){err.textContent=message(e)}finally{btn.disabled=false}})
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
  d.addEventListener('close',async()=>{
    const transitions=d.getAnimations()
    await Promise.allSettled(transitions.map(animation=>animation.finished))
    d.remove()
  },{once:true})
  d.querySelector('[data-close]')?.addEventListener('click',()=>d.close());d.showModal();return d
}
