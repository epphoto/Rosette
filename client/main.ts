import { api, ApiError, brand, errorBox, leaveView, message, notify } from './ui.ts'
import type { Detail,Studio } from './ui.ts'
import { homeView } from './home.ts'
import { applyTheme } from './theme.ts'
import { authView } from './auth-view.ts'
import { waitlistView } from './waitlist.ts'
import { galleryView } from './gallery.ts'
import { accountSettings, dashboard, projectHeader, settings, shell } from './studio.ts'
import { fileView } from './files.ts'
import { crmView } from './crm.ts'
import { builder } from './builder.ts'
import { cancelTask,queueHTML,setUploadCallback,taskClick } from './uploads.ts'
import { resetMotion,transitionIn } from './motion.ts'
export function mount(host:HTMLElement){
  let generation=0,timer=0,activeProject='',fileTab=false
  let shownView='',shownHash=''
  const refresh=()=>{void route()}
  async function route(){
    const seq=++generation
    // Let the view being left finish its pending save first (the builder's autosave), so the next view sees it.
    await leaveView();if(seq!==generation)return
    clearTimeout(timer);activeProject='';fileTab=false;resetMotion()
    const params=new URLSearchParams(location.search),hash=location.hash.slice(1),bits=hash.split('/')
    const token=/^\/g\/([\w-]+)\/?$/.exec(location.pathname)?.[1]
    const root=document.createElement('div')
    const show=()=>{
      if(seq!==generation)return
      const view=location.pathname+location.search+'#'+hash+':'+(root.querySelector('.studio')?'studio':'public')
      const changed=!!shownView&&view!==shownView
      if(changed)root.classList.add('arriving')
      shownView=view
      applyTheme(!!root.querySelector('.studio'))
      host.replaceChildren(root)
      // A new view opens at the top; a refresh of the same view keeps the reader's place.
      if(changed){window.scrollTo(0,0);if(!document.querySelector('dialog[open]'))root.querySelector<HTMLElement>('#studio-main')?.focus({preventScroll:true})}
      // Only the content moves between views; the sidebar and top bar stay put.
      // Switching tabs inside a project or Clients only moves that section's body, not its header.
      const sameProject=/^project\/[^/]+/.exec(hash)?.[0],wasProject=/^project\/[^/]+/.exec(shownHash)?.[0]
      const inner=sameProject&&sameProject===wasProject?'#project-body':hash.startsWith('crm')&&shownHash.startsWith('crm')&&!/^crm\/(job|client)/.test(hash)?'.crm-body':'#studio-main'
      shownHash=hash
      if(changed&&!root.querySelector('.client-gallery'))void transitionIn(root.querySelector<HTMLElement>(inner)||root.querySelector<HTMLElement>('#studio-main')||root)
    }
    if(!host.firstElementChild)host.innerHTML='<div class="wait">'+brand()+'<p role="status">Loading…</p></div>'
    try{
      // The waiting list stands alone: no session check, no links into the rest of Rosette.
      if(/^\/waitlist\/?$/.test(location.pathname)){waitlistView(root);show();return}
      // A studio's public inquiry form: no session check, only that studio's identity and the form.
      const form=/^\/i\/([\w-]+)\/?$/.exec(location.pathname)?.[1]
      if(form){const {inquiryPage}=await import('./inquire.ts');await inquiryPage(root,form);show();return}
      if(token||params.has('preview')){
        await galleryView(root,token||'',params.get('preview')||'');show();document.title=(root.querySelector('h1')?.textContent||'Client gallery')+' · Gallery';return
      }
      if(['signup','signin','forgot'].includes(hash)||params.has('reset')||params.has('confirm')){authView(root,refresh);show();return}
      let studio:Studio
      try{studio=await api('projects')}catch(e){if(e instanceof ApiError&&e.status===401){
        if(!hash){homeView(root);document.title='Rosette — Film and photo delivery for creative studios'}
        else{authView(root,refresh,'signin')}
        show();return
      }throw e}
      if(seq!==generation)return
      // Old Clients › Pipeline links open the Pipeline tab; a job's page sits under Pipeline in the sidebar.
      if(bits[0]==='crm'&&bits[1]==='pipeline'){location.replace('#pipeline');return}
      const tab=bits[0]||'overview',content=shell(root,studio,tab==='project'?'projects':tab==='crm'&&bits[1]==='job'?'pipeline':tab)
      if(tab==='project'&&bits[1]){
        const p=await api<Detail>('projects/'+encodeURIComponent(bits[1]));if(seq!==generation)return
        activeProject=p.id
        const view=bits[2]==='gallery'?'gallery':'files',space=projectHeader(content,p,view,refresh)
        if(view==='files'){
          fileTab=true;fileView(space,p,refresh)
          if(p.files.some(f=>f.state==='processing'))timer=window.setTimeout(()=>{if(!document.querySelector('dialog')&&!document.querySelector('.file-search input:focus'))refresh();else timer=window.setTimeout(refresh,10000)},7000)
        }else builder(space,p,bits[3]==='changes')
        document.title=p.title+' · Rosette'
      }else if(tab==='pipeline'){await crmView(content,['pipeline'],refresh);if(seq!==generation)return;document.title='Pipeline · Rosette'
      }else if(tab==='crm'){await crmView(content,bits.slice(1),refresh);if(seq!==generation)return;document.title=bits[1]==='job'?'Pipeline · Rosette':'Clients · Rosette'
      }else if(tab==='settings'){if(bits[1]==='account'){accountSettings(content,studio);document.title='Account · Rosette'}else{settings(content,studio.workspace,refresh,studio.projects);document.title='Settings · Rosette'}
      }else if(tab==='calendar'){const {calendarView}=await import('./calendar.ts');await calendarView(content,bits[1]);if(seq!==generation)return;document.title='Calendar · Rosette'
      }else if(tab==='analytics'){const {analyticsView}=await import('./analytics.ts');await analyticsView(content,bits[1]);if(seq!==generation)return;document.title='Analytics · Rosette'}
      else{dashboard(content,studio,['projects','galleries'].includes(tab)?tab:'overview');document.title='Studio workspace · Rosette'}
      show()
    }catch(e){
      root.innerHTML='<div class="wait error-page">'+(token?'':brand())+'<h1>'+(token?'Gallery unavailable':'Unable to open this view')+'</h1>'+errorBox(message(e))+'<button class="secondary" data-reload>Try again</button>'+(token?'':'<a href="/#signin">Go to sign in</a>')+'</div>';root.querySelector('[data-reload]')!.addEventListener('click',refresh);show()
    }
  }
  const progress=()=>{const q=host.querySelector('#upload-queue');if(q)q.innerHTML=queueHTML(activeProject||undefined)}
  const task=(e:Event)=>{const el=(e.target as Element).closest<HTMLElement>('[data-task]');if(el)taskClick(el.dataset.task!);const c=(e.target as Element).closest<HTMLElement>('[data-task-cancel]');if(c)void cancelTask(c.dataset.taskCancel!).then(ok=>notify(ok?'Upload cancelled':'Couldn’t remove the incomplete upload. Cancel it from its folder.'))}
  setUploadCallback(project=>{if((activeProject===project&&fileTab)||(!activeProject&&!location.pathname.startsWith('/g/')&&!document.querySelector('dialog')))refresh()})
  document.addEventListener('fp-upload',progress);host.addEventListener('click',task);window.addEventListener('hashchange',refresh);refresh()
  return ()=>{++generation;clearTimeout(timer);document.removeEventListener('fp-upload',progress);host.removeEventListener('click',task);window.removeEventListener('hashchange',refresh);setUploadCallback(()=>{})}
}
