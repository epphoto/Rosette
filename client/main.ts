import { api, ApiError, brand, errorBox, message } from './ui.ts'
import type { Detail,Studio } from './ui.ts'
import { homeView } from './home.ts'
import { authView } from './auth-view.ts'
import { galleryView } from './gallery.ts'
import { dashboard, projectHeader, settings, shell } from './studio.ts'
import { fileView } from './files.ts'
import { builder } from './builder.ts'
import { queueHTML,setUploadCallback,taskClick } from './uploads.ts'
export function mount(host:HTMLElement){
  let generation=0,timer=0,activeProject='',fileTab=false
  let shownView=''
  const refresh=()=>{void route()}
  async function route(){
    const seq=++generation
    clearTimeout(timer);activeProject='';fileTab=false
    const params=new URLSearchParams(location.search),hash=location.hash.slice(1),bits=hash.split('/')
    const token=/^\/g\/([\w-]+)\/?$/.exec(location.pathname)?.[1]
    const root=document.createElement('div')
    const show=()=>{
      if(seq!==generation)return
      const view=location.pathname+location.search+'#'+hash+':'+(root.querySelector('.studio')?'studio':'public')
      if(shownView && view!==shownView)root.classList.add('arriving')
      shownView=view
      host.replaceChildren(root)
    }
    if(!host.firstElementChild)host.innerHTML='<div class="wait">'+brand()+'<p role="status">Opening workspace…</p></div>'
    try{
      if(token||params.has('preview')){
        await galleryView(root,token||'',params.get('preview')||'');show();document.title=(root.querySelector('h1')?.textContent||'Client gallery')+' · Gallery';return
      }
      if(['signup','signin','forgot'].includes(hash)||params.has('reset')||params.has('confirm')){authView(root,refresh);show();document.title='Creator workspace · Folio';return}
      let studio:Studio
      try{studio=await api('projects')}catch(e){if(e instanceof ApiError&&e.status===401){
        if(!hash){homeView(root);document.title='Folio — Film delivery for creative studios'}
        else{authView(root,refresh);document.title='Creator workspace · Folio'}
        show();return
      }throw e}
      if(seq!==generation)return
      const tab=bits[0]||'overview',content=shell(root,studio,tab==='project'?'projects':tab)
      if(tab==='project'&&bits[1]){
        const p=await api<Detail>('projects/'+encodeURIComponent(bits[1]));if(seq!==generation)return
        activeProject=p.id
        const view=bits[2]==='gallery'?'gallery':'files',space=projectHeader(content,p,view,refresh)
        if(view==='files'){
          fileTab=true;fileView(space,p,refresh)
          if(p.files.some(f=>f.state==='processing'))timer=window.setTimeout(()=>{if(!document.querySelector('dialog')&&!document.querySelector('.file-search input:focus'))refresh();else timer=window.setTimeout(refresh,10000)},7000)
        }else builder(space,p)
        document.title=p.title+' · Folio'
      }else if(tab==='settings'){settings(content,studio.workspace,refresh);document.title='Brand settings · Folio'}
      else{dashboard(content,studio,['projects','galleries'].includes(tab)?tab:'overview');document.title='Studio workspace · Folio'}
      show()
    }catch(e){
      root.innerHTML='<div class="wait error-page">'+(token?'':brand())+'<h1>'+(token?'Gallery unavailable':'Unable to open this view')+'</h1>'+errorBox(message(e))+'<button class="secondary" data-reload>Try again</button>'+(token?'':'<a href="/#signin">Go to sign in</a>')+'</div>';root.querySelector('[data-reload]')!.addEventListener('click',refresh);show()
    }
  }
  const progress=()=>{const q=host.querySelector('#upload-queue');if(q)q.innerHTML=queueHTML(activeProject||undefined)}
  const task=(e:Event)=>{const el=(e.target as Element).closest<HTMLElement>('[data-task]');if(el)taskClick(el.dataset.task!)}
  setUploadCallback(project=>{if((activeProject===project&&fileTab)||(!activeProject&&!location.pathname.startsWith('/g/')&&!document.querySelector('dialog')))refresh()})
  document.addEventListener('fp-upload',progress);host.addEventListener('click',task);window.addEventListener('hashchange',refresh);refresh()
  return ()=>{++generation;clearTimeout(timer);document.removeEventListener('fp-upload',progress);host.removeEventListener('click',task);window.removeEventListener('hashchange',refresh);setUploadCallback(()=>{})}
}
