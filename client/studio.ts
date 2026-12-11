import { DEMO, api, brand, busyForm, bytes, confirmDialog, copyLink, dateText, dialog, esc, icon, initials, mediaPath, message, notify, smallImage } from './ui.ts'
import type { Detail, Project, Studio, Workspace } from './ui.ts'
import { clearTasks, queueHTML } from './uploads.ts'
import { isDark, toggleTheme } from './theme.ts'
import { draftLine, shortLine, versionLine } from './versions.ts'

// Breadcrumb trail in the top bar. Views deeper than a top-level tab replace it with their own trail.
export function setCrumbs(trail:[string,string][],from?:Element){
  // Views render before they are attached, so find the bar through the view's own shell.
  const el=from?.closest('.studio')?.querySelector('.breadcrumb')||from?.querySelector('.breadcrumb')||document.querySelector('.breadcrumb');if(!el)return
  el.innerHTML=trail.map(([label,href],i)=>i===trail.length-1?'<b aria-current="page">'+esc(label)+'</b>':'<a href="'+esc(href)+'">'+esc(label)+'</a>'+icon('chevron',13)).join('')
}
const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s')

export function shell(root:HTMLElement,s:Studio,tab:string){
  const names:Record<string,string>={overview:'Overview',calendar:'Calendar',projects:'Projects',galleries:'Galleries',pipeline:'Pipeline',crm:'Clients',analytics:'Analytics',settings:'Settings'}
  const w=s.workspace
  const link=(dest:string,name:string,i:string)=>'<a href="#'+dest+'" class="nav-item '+(tab===dest?'active':'')+'" '+(tab===dest?'aria-current="page"':'')+'>'+icon(i)+'<span>'+name+'</span></a>'
  const avatar=w.logo?'<img src="'+esc(w.logo)+'" alt="">':esc(initials(w.name))
  root.innerHTML='<a class="skip-link" href="#studio-main">Skip to content</a><div class="studio"><aside class="sidebar" id="workspace-nav"><a class="brand-link" href="#overview">'+brand()+'</a><div class="workspace-name"><span class="avatar">'+avatar+'</span><div><b>'+esc(w.name)+'</b><button type="button" class="storage-line" data-storage aria-label="View storage usage" aria-describedby="storage-line-text" aria-haspopup="dialog"><small id="storage-line-text">'+bytes(s.used)+(s.limit?' of '+bytes(s.limit):'')+' stored</small></button></div></div><p class="nav-group">Studio</p><nav aria-label="Workspace navigation">'+link('overview','Overview','grid')+link('calendar','Calendar','calendar')+link('projects','Projects','folder')+link('galleries','Galleries','layers')+link('pipeline','Pipeline','columns')+link('crm','Clients','users').replace('href="#crm"','href="#crm/clients"')+link('analytics','Analytics','chart')+'</nav><div class="sidebar-end"><button type="button" class="nav-item theme-toggle" role="switch" aria-checked="'+isDark()+'" data-theme-toggle>'+icon('moon')+'<span>Dark mode</span><i class="mini-switch" aria-hidden="true"></i></button>'+link('settings','Settings','settings')+'<button data-logout class="nav-item">'+icon('exit')+'Sign out</button></div></aside><button class="nav-scrim" type="button" tabindex="-1" aria-label="Close navigation"></button><div class="studio-pane"><header class="topbar"><a class="mobile-wordmark" href="#overview" aria-label="Rosette studio overview">'+brand()+'</a><button class="icon mobile-nav" aria-label="Open navigation" aria-controls="workspace-nav" aria-expanded="false">'+icon('menu')+'</button><nav class="breadcrumb" aria-label="Breadcrumb"></nav>'+(DEMO?'<span class="demo-tag" title="Click around freely. Gallery edits last for this visit and reset when you leave.">Sample studio</span><a class="primary demo-cta" href="/waitlist" target="_top">Join the waiting list</a>':'')+'<a class="account-link" href="#settings" aria-label="Open settings"><span class="top-avatar">'+avatar+'</span></a></header><main id="studio-main" tabindex="-1"></main></div></div>'+(DEMO?'<p class="demo-note" role="note">Demo workspace · Changes aren’t saved.</p>':'')+(DEMO?'<aside class="demo-bar" aria-label="Sample studio"><span><b>Sample studio</b> Click around freely. Edits last for this visit.</span><a class="primary" href="/waitlist" target="_top">Join the waiting list</a></aside>':'')
  setCrumbs(tab==='overview'?[['Overview','#overview']]:[['Overview','#overview'],[names[tab]||'Project','#'+tab]],root)
  const studio=root.querySelector('.studio')!,main=root.querySelector<HTMLElement>('#studio-main')!
  // The skip link moves focus to the page's content. Its #studio-main isn't a page, so it must not reach the router.
  root.querySelector('.skip-link')!.addEventListener('click',e=>{e.preventDefault();main.setAttribute('tabindex','-1');main.focus()})
  // Inside the homepage's window the page around it already says this is a sample, so its own banner steps aside.
  if(DEMO&&window.top!==window)document.documentElement.classList.add('demo-framed')
  const menu=root.querySelector<HTMLButtonElement>('.mobile-nav')!
  function setMenu(open:boolean){
    studio.classList.toggle('menu-open',open)
    menu.setAttribute('aria-expanded',String(open))
    menu.setAttribute('aria-label',open?'Close navigation':'Open navigation')
    menu.innerHTML=icon(open?'close':'menu')
    // The page behind the drawer is out of reach while it is open; the menu button stays usable to close it.
    main.toggleAttribute('inert',open)
    if(open)root.querySelector<HTMLElement>('.sidebar nav a.active')?.focus()
    else menu.focus()
  }
  menu.onclick=()=>setMenu(!studio.classList.contains('menu-open'))
  root.querySelector('.nav-scrim')!.addEventListener('click',()=>setMenu(false))
  root.addEventListener('keydown',event=>{if(event.key==='Escape'&&studio.classList.contains('menu-open'))setMenu(false)})
  root.querySelector('.sidebar nav')!.addEventListener('click',()=>{if(studio.classList.contains('menu-open'))setMenu(false)})
  root.querySelector('[data-storage]')!.addEventListener('click',()=>{void import('./storage.ts').then(m=>m.storagePanel())})
  root.querySelector('[data-theme-toggle]')!.addEventListener('click',toggleTheme)
  root.querySelector('[data-logout]')!.addEventListener('click',async()=>{try{await api('auth/signout','POST',{});clearTasks();(DEMO?window.top||window:window).location.assign(DEMO?'/':'/#signin')}catch{notify('Could not sign out. Try again.')}})
  return main
}

export interface ProjectFormOptions {heading?:string;button?:string;note?:string;prefill?:Partial<Project>;submit?:(payload:Record<string,unknown>)=>Promise<string>}
type ClientOption={id:string,name:string}
// Edits a project, creates one, or (with opts.submit) hands the validated fields to another action such as CRM booking.
export function projectForm(p:Project|Detail|null,onSave:(id:string)=>void,opts:ProjectFormOptions={}){
  const v:Partial<Project>=p||opts.prefill||{}
  const listId='clients-'+Math.random().toString(36).slice(2)
  const d=dialog(opts.heading||(p?'Edit project':'Create a project'),(opts.note?'<p class="dialog-note">'+esc(opts.note)+'</p>':'')+'<form class="form"><label>Project title<input name="title" data-error="Add a project title." maxlength="160" required autofocus placeholder="e.g. Pacific Coast Run" value="'+esc(v.title)+'"></label><label>Client '+(opts.submit?'<small>This booking stays with its client</small>':'<small>Pick an existing client to link the project to them in Clients</small>')+'<input name="client" data-error="Add the client’s name." maxlength="160" required placeholder="Client or company" autocomplete="off" '+(opts.submit?'readonly':'list="'+listId+'"')+' value="'+esc(v.client)+'"></label><datalist id="'+listId+'"></datalist><small class="client-match" aria-live="polite"></small><label>Project date<input name="date" type="date" value="'+esc(v.date)+'"></label><label>Cover image <small>Optional. Without one, the project uses a frame from its footage.</small><input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>'+(p?.cover?'<label class="check-line"><input type="checkbox" name="remove">Remove current cover</label>':'')+'<div class="form-error" role="alert"></div><div class="dialog-actions">'+(p&&!opts.submit?'<button type="button" class="plain danger push-left" data-delete>'+icon('trash',15)+'Delete project</button>':'')+'<button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary">'+esc(opts.button||(p?'Save changes':'Create project'))+'</button></div></form>')
  const form=d.querySelector('form')!,clientInput=form.querySelector<HTMLInputElement>('[name=client]')!,matchNote=form.querySelector<HTMLElement>('.client-match')!
  let clients:ClientOption[]=[]
  const match=()=>clients.find(c=>c.name.trim().toLowerCase()===clientInput.value.trim().toLowerCase())
  const showMatch=()=>{const m=match();matchNote.textContent=m?'Linked to '+m.name+' in Clients':clientInput.value.trim()&&clients.length?'New name. Not linked to a client yet.':''}
  if(!opts.submit)api<{clients:ClientOption[]}>('crm/clients').then(r=>{clients=r.clients;form.querySelector('datalist')!.innerHTML=clients.map(c=>'<option value="'+esc(c.name)+'"></option>').join('');showMatch()}).catch(()=>{})
  clientInput.addEventListener('input',showMatch)
  form.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
  // The delete confirm opens on top of the form, so cancelling keeps anything typed.
  form.querySelector('[data-delete]')?.addEventListener('click',async()=>{
    const files=(p as Detail).files?.length??p!.count,job=(p as Detail).job
    const body='This permanently deletes the project and '+(files===1?'its 1 file':files?'all '+plural(files,'file')+' in it':'its folders')+'.'+(p!.published?' Its live gallery link will stop working for your client.':'')+(job?' The job “'+esc(job.title)+'” stays booked and its revenue still counts; you can start a new project for it from the job.':'')+' This can’t be undone.'
    if(!await confirmDialog('Delete “'+p!.title+'”?',body,'Delete project',true))return
    try{await api('projects/'+p!.id,'DELETE',{});d.classList.add('instant');d.close();notify('Project deleted');location.hash='projects'}catch(e){notify(message(e))}
  })
  busyForm(form,async()=>{const data=new FormData(form),file=data.get('image') as File
    const cover=file?.size?await smallImage(file):data.get('remove')?'':p?.cover||''
    const m=match(),unchanged=p&&clientInput.value.trim()===p.client.trim()
    const payload:Record<string,unknown>={title:data.get('title'),client:data.get('client'),date:data.get('date'),cover}
    if(!opts.submit&&clients.length)payload.clientId=m?.id??(unchanged?p?.clientId||null:null)
    // Closing without the fade: these saves navigate, and the old dialog shouldn't linger over the new page.
    if(opts.submit){const id=await opts.submit(payload);d.classList.add('instant');d.close();onSave(id);return}
    const res=await api('projects'+(p?'/'+p.id:''),p?'PATCH':'POST',payload)
    d.classList.add('instant');d.close();onSave(p?.id||res.id)
  })
  return d
}

// Project art: the uploaded cover, else a poster frame from the project's own footage, else initials.
const art=(p:Project)=>p.cover?'<img src="'+esc(p.cover)+'" alt="">':p.posterId?'<img src="'+mediaPath(p.posterId,'poster')+'" alt="">':'<span class="project-monogram">'+esc(initials(p.title))+'</span>'
function card(p:Project){
  return '<a href="#project/'+esc(p.id)+'/files" class="project-card"><div class="project-art '+(p.cover||p.posterId?'':'pattern')+'">'+art(p)+'<span class="status '+(p.closed?'closed':p.published?(p.pending?'pending':'live'):'')+'">'+(p.closed?'Closed':p.published?(p.pending?'Live · changes in draft':'Live'):'Private draft')+'</span></div><div class="project-meta"><h3>'+esc(p.title)+'</h3><p>'+esc(p.client)+'</p><div><span>'+icon('file',14)+plural(p.count,'file')+'</span><span>'+dateText(p.date)+'</span></div></div></a>'
}
// Galleries are managed as deliveries: link, downloads and a way straight back into the builder.
function galleryRow(p:Project){
  const url=location.origin+'/g/'+p.token
  return '<li class="gallery-row"><a class="gallery-thumb '+(p.cover||p.posterId?'':'pattern')+'" href="#project/'+esc(p.id)+'/gallery" aria-hidden="true" tabindex="-1">'+art(p)+'</a><div class="gallery-info"><a href="#project/'+esc(p.id)+'/gallery"><b>'+esc(p.title)+'</b></a><small>'+esc(p.client)+(p.published?' · Downloads '+(p.downloads?'on':'off'):'')+'</small><small class="version-line">'+esc(p.published?versionLine(p.summary):draftLine(p.summary,p.available))+'</small>'+(p.closed?'<span class="status closed">Closed · the client link has expired</span>':p.published?'<span class="status '+(p.pending?'pending':'live')+'">'+(p.pending?'Live · unpublished changes':'Live · up to date')+'</span>':'')+'</div><div class="gallery-actions">'+(p.published?'<button class="secondary small" data-copy="'+esc(url)+'">'+icon('link',14)+'Copy link</button><a class="secondary small" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">'+icon('external',14)+'Open live gallery</a><a class="'+(p.pending?'secondary small':'plain')+'" href="#project/'+esc(p.id)+'/gallery'+(p.pending?'/changes':'')+'">'+(p.pending?'Review changes':'Edit gallery')+'</a>':(p.count?'<a class="primary small" href="#project/'+esc(p.id)+'/gallery">Build gallery</a>':'<a class="secondary small" href="#project/'+esc(p.id)+'/files">'+icon('upload',14)+'Upload files</a>'))+'</div></li>'
}

type Due={id:string,action:string,due:string,client:string,clientName:string,opportunity:string,opportunityTitle:string}
// Projects and Galleries keep the shared list renderer; the Overview has its own layout below.
export function dashboard(root:HTMLElement,s:Studio,tab:string){
  if(tab==='overview'){overview(root,s);return}
  const galleries=tab==='galleries'
  // A gallery whose link has expired is Closed, not Live: the client can no longer open it.
  const live=s.projects.filter(p=>p.published&&!p.closed),closedOnes=s.projects.filter(p=>p.closed),drafts=s.projects.filter(p=>!p.published&&p.count>0),empty=s.projects.filter(p=>!p.published&&!p.count)
  const list=galleries?[...live,...drafts,...closedOnes,...empty]:s.projects
  root.innerHTML='<div class="headrow"><div><h1>'+(galleries?'Client galleries':'Projects')+'</h1><p>'+(galleries?'Galleries your clients can open, and the ones still in draft.':'Organize footage and deliverables by project.')+'</p></div>'+(!galleries?'<button class="primary" data-create>'+icon('plus')+'New project</button>':'')+'</div>'+
    '<div id="upload-queue">'+queueHTML()+'</div>'+
    (s.pending?'<p class="notice">'+icon('upload')+' '+plural(s.pending,'unfinished upload')+'. Open the project and reselect the same file to resume.</p>':'')+
    (list.length>3?'<div class="filter-row"><div class="searchbox">'+icon('search')+'<input type="search" placeholder="Search project or client…" aria-label="Search project or client"></div></div>':'')+
    '<div id="project-list"></div>'
  const output=root.querySelector<HTMLElement>('#project-list')!
  function render(term=''){
    if(!list.length){
      output.innerHTML='<div class="empty-project"><div class="empty-art">'+icon(galleries?'layers':'folder',37)+'</div><h2>'+(galleries?'No galleries yet':'Your first project starts here')+'</h2><p>'+(galleries?'Upload files to a project, then build its gallery. Drafts and live galleries both show up here.':'Create a project to upload photos or footage, organize edits, and deliver a client gallery.')+'</p>'+(galleries?'<a href="#projects" class="secondary">Open projects</a>':'<button class="primary" data-create>'+icon('plus',16)+'Create your first project</button>')+'</div>'
      return
    }
    const hit=(p:Project)=>(p.title+' '+p.client).toLowerCase().includes(term.toLowerCase())
    if(galleries){
      const groups:[string,Project[]][]=[['Live',live.filter(hit)],['Drafts',drafts.filter(hit)],['Closed',closedOnes.filter(hit)],['Needs files',empty.filter(hit)]]
      output.innerHTML=groups.every(g=>!g[1].length)?'<p class="quiet">No matching galleries.</p>':groups.filter(g=>g[1].length).map(([name,ps])=>'<div class="section-title"><h2>'+name+'</h2><span class="subtle">'+ps.length+'</span></div><ul class="gallery-list">'+ps.map(galleryRow).join('')+'</ul>').join('')
      return
    }
    const matches=list.filter(hit)
    output.innerHTML=matches.length?'<div class="project-grid">'+matches.map(card).join('')+'</div>':'<p class="quiet">No matching projects.</p>'
  }
  render();root.querySelector('input[type=search]')?.addEventListener('input',e=>render((e.target as HTMLInputElement).value))
  wireList(root)
}
function wireList(root:HTMLElement){
  root.addEventListener('click',async e=>{
    const t=e.target as Element
    if(t.closest('[data-create]'))projectForm(null,id=>{notify('Project created. Upload your photos or footage to get started.');location.hash='project/'+id+'/files'})
    const copy=t.closest<HTMLButtonElement>('[data-copy]')
    if(copy)void copyLink(copy.dataset.copy!)
  })
}

// ---------- Studio overview ----------
// The entrance plays when you arrive on the Overview, not when it re-renders in place (e.g. after an upload finishes).
let overviewPlayed=false
if(typeof window!=='undefined')window.addEventListener('hashchange',()=>{if(location.hash&&location.hash!=='#overview')overviewPlayed=false})
const todayKey=()=>{const n=new Date();return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0')}
function overview(root:HTMLElement,s:Studio){
  const all=s.projects.length,live=s.projects.filter(p=>p.published&&!p.closed)
  // Galleries waiting on the creator: drafts with footage, plus live galleries holding unpublished changes.
  const waiting=[...s.projects.filter(p=>!p.published&&p.count>0),...live.filter(p=>p.pending)]
  const animate=!overviewPlayed;overviewPlayed=true
  const title='Studio overview'
  const rise=title.split(' ').map((w,i)=>'<span class="ov-word"><span style="--w:'+i+'">'+esc(w)+'</span></span>').join(' ')
  const date=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})
  const summary=all?[plural(all,'project'),(live.length===1?'1 live gallery':live.length+' live galleries')].join(' · '):'Let’s set up your first project'
  const land=(i:number)=>' ov-land" style="--i:'+i
  root.innerHTML='<div class="ov'+(animate?' ov-animate':'')+'">'+
    '<header class="ov-head"><div><h1 aria-label="'+title+'">'+rise+'</h1><p class="ov-sub">'+esc(date)+' · '+esc(summary)+'</p></div><button class="primary" data-create>'+icon('plus',16)+'New project</button></header>'+
    '<div id="upload-queue">'+queueHTML()+'</div>'+
    (s.pending?'<p class="notice">'+icon('upload')+' '+plural(s.pending,'unfinished upload')+'. Open the project and reselect the same file to resume.</p>':'')+
    (all?
      '<div class="ov-priority">'+
        '<section class="ov-pane'+land(0)+'" aria-labelledby="ov-today"><header class="ov-pane-head"><h2 id="ov-today">Needs you today</h2><span class="ov-count" data-due-count aria-label="Follow-ups due"></span><a class="textlink" href="#crm">All follow-ups</a></header><div data-today aria-busy="true"><ul class="ov-rows" aria-hidden="true"><li class="ov-skel"></li><li class="ov-skel"></li></ul></div></section>'+
        '<section class="ov-pane'+land(1)+'" aria-labelledby="ov-drafts"><header class="ov-pane-head"><h2 id="ov-drafts">Galleries to finish</h2><span class="ov-count">'+(waiting.length||'')+'</span><a class="textlink" href="#galleries">All galleries</a></header>'+
          (waiting.length?'<ul class="ov-rows">'+waiting.slice(0,4).map(p=>'<li><a class="ov-thumb'+(p.cover||p.posterId?'':' pattern')+'" href="#project/'+esc(p.id)+'/gallery" aria-hidden="true" tabindex="-1">'+art(p)+'</a><a class="ov-row-main" href="#project/'+esc(p.id)+'/gallery"><span class="ov-state'+(p.published?' live':'')+'">'+(p.published?'Live · unpublished changes':'Draft')+'</span><b>'+esc(p.title)+'</b><small>'+esc(p.client)+'</small><small class="ov-change">'+esc(p.published?shortLine(p.summary):draftLine(p.summary,p.available))+'</small></a><a class="secondary small" href="#project/'+esc(p.id)+'/gallery'+(p.published?'/changes':'')+'">'+(p.published?'Review changes':'Build gallery')+'</a></li>').join('')+'</ul>'
            :'<div class="ov-calm ov-line">'+icon('check',16)+'<p>Nothing waiting. '+(live.length?(live.length===1?'1 gallery is':live.length+' galleries are')+' live.':'Upload files to a project to start its gallery.')+'</p></div>')+
        '</section>'+
      '</div>'+
      '<section class="ov-recent'+land(2)+'" aria-labelledby="ov-recent"><div class="section-title"><h2 id="ov-recent">Recent projects</h2>'+(all>6?'<a class="textlink" href="#projects">View all</a>':'')+'</div>'+
        (all>3?'<div class="filter-row"><div class="searchbox">'+icon('search')+'<input type="search" placeholder="Search project or client…" aria-label="Search project or client"></div></div>':'')+
        '<div id="project-list"></div></section>'+
      '<section class="ov-metrics'+land(3)+'" aria-labelledby="ov-metrics-title"><header class="ov-metrics-head"><h2 id="ov-metrics-title">Your numbers</h2><span class="subtle">Last 30 days</span><button type="button" class="ov-add" data-add-metric popovertarget="ov-metric-menu" aria-expanded="false" aria-label="Choose overview metrics">'+icon('plus',16)+'<span>Add metric</span></button><div class="ov-menu" id="ov-metric-menu" popover data-metric-menu></div></header>'+
        '<div class="ov-strip" data-tiles data-n="4" aria-busy="true"><div class="ov-kpi ov-kpi-skel"></div><div class="ov-kpi ov-kpi-skel"></div><div class="ov-kpi ov-kpi-skel"></div><div class="ov-kpi ov-kpi-skel"></div></div>'+
        '<div class="ov-calm ov-line ov-metrics-empty" data-metrics-empty hidden>'+icon('grid',16)+'<p>No metrics on your overview. <button type="button" class="textlink">Choose what to show</button></p></div>'+
        '<div class="ov-metric" aria-label="Booked revenue" data-metric hidden></div></section>'
    :'<div class="first-project'+land(0)+'"><div class="empty-project"><div class="empty-art">'+icon('folder',37)+'</div><h2>Your first project starts here</h2><p>Create a project to upload photos or footage, organize edits, and deliver a client gallery.</p><button class="primary" data-create>'+icon('plus',16)+'Create your first project</button></div></div>')+
  '</div>'
  const output=root.querySelector<HTMLElement>('#project-list')
  const render=(term='')=>{
    if(!output)return
    const matches=s.projects.filter(p=>(p.title+' '+p.client).toLowerCase().includes(term.toLowerCase()))
    output.innerHTML=matches.length?'<div class="project-grid overview-grid">'+(term?matches:matches.slice(0,6)).map(card).join('')+'</div>':'<p class="quiet">No matching projects.</p>'
  }
  render();root.querySelector('input[type=search]')?.addEventListener('input',e=>render((e.target as HTMLInputElement).value))
  wireList(root)
  if(all)void loadToday(root)
  const metric=root.querySelector<HTMLElement>('[data-metric]')
  const metrics=root.querySelector<HTMLElement>('.ov-metrics')
  if(metric&&metrics)void import('./overview-metrics.ts').then(m=>m.mountOverviewMetrics(metrics)).catch(()=>{})
}
async function loadToday(root:HTMLElement){
  const box=root.querySelector<HTMLElement>('[data-today]'),count=root.querySelector<HTMLElement>('[data-due-count]')
  try{
    const {followups}=await api<{followups:Due[]}>('crm/overview')
    const t=todayKey(),due=followups.filter(f=>f.due<=t),next=followups.find(f=>f.due>t)
    if(!box)return
    if(count)count.textContent=due.length?String(due.length):''
    box.innerHTML=due.length?'<ul class="ov-rows">'+due.slice(0,5).map(f=>'<li><span class="due '+(f.due<t?'overdue':'today')+'">'+icon('calendar',14)+(f.due<t?'Overdue':'Today')+'</span><a class="ov-row-main" href="'+(f.opportunity?'#crm/job/'+esc(f.opportunity):'#crm/client/'+esc(f.client))+'"><b>'+esc(f.action)+'</b><small>'+esc(f.clientName)+(f.opportunityTitle?' · '+esc(f.opportunityTitle):'')+'</small></a>'+icon('chevron',16)+'</li>').join('')+'</ul>'
      :'<div class="ov-calm ov-line">'+icon('check',16)+'<p>You’re caught up. No replies due today.'+(next?' Next: <a class="textlink" href="'+(next.opportunity?'#crm/job/'+esc(next.opportunity):'#crm/client/'+esc(next.client))+'">'+esc(next.action)+'</a> for '+esc(next.clientName)+'.':'')+'</p></div>'
  }catch{if(box)box.innerHTML='<p class="quiet small-quiet">Couldn’t load follow-ups. <a class="textlink" href="#crm">Open Clients</a></p>'}
  finally{box?.removeAttribute('aria-busy')}
}

// Settings sections share one header and tab row; Brand is the default.
function settingsHead(tab:'brand'|'account'){
  return '<div class="headrow"><div><h1>Settings</h1><p>'+(tab==='brand'?'Choose the identity clients see when they open a gallery.':'Your sign-in, storage and session.')+'</p></div></div><nav class="tabs" aria-label="Settings sections">'+[['brand','Brand','image','#settings'],['account','Account','user','#settings/account']].map(([id,l,i,h])=>'<a href="'+h+'" class="'+(tab===id?'active':'')+'" '+(tab===id?'aria-current="page"':'')+'>'+icon(i,17)+l+'</a>').join('')+'</nav>'
}
export function accountSettings(root:HTMLElement,s:Studio){
  const w=s.workspace,share=s.limit?Math.min(100,s.used/s.limit*100):0
  root.innerHTML=settingsHead('account')+'<div class="account-grid">'+
    '<section class="settings-card"><h2>Sign-in</h2><dl class="account-facts"><div><dt>Email</dt><dd>'+esc(w.email)+'</dd></div></dl><p class="subtle">To change your password, we’ll email you a secure link.</p><div class="settings-actions"><button type="button" class="secondary" data-reset>'+icon('mail',16)+'Email me a reset link</button></div></section>'+
    '<section class="settings-card"><h2>Storage</h2><p class="storage-figure"><b>'+bytes(s.used)+'</b>'+(s.limit?' of '+bytes(s.limit)+' used':' used')+'</p>'+(s.limit?'<div class="storage-meter" role="meter" aria-label="Storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+share.toFixed(0)+'"><i style="width:'+share.toFixed(1)+'%"></i></div>':'')+'<p class="subtle">The files you upload, across all your projects. Viewing previews Rosette makes don’t count. Deleting a project frees its space.</p></section>'+
    '<section class="settings-card"><h2>Session</h2><p class="subtle">Sign out of Rosette on this device.</p><div class="settings-actions"><button type="button" class="secondary" data-signout>'+icon('exit',16)+'Sign out</button></div></section>'+
  '</div>'
  root.querySelector<HTMLButtonElement>('[data-reset]')!.addEventListener('click',async e=>{
    const b=e.currentTarget as HTMLButtonElement;b.disabled=true
    try{await api('auth/forgot','POST',{email:w.email});notify('Reset link sent to '+w.email)}catch(err){notify(message(err))}finally{b.disabled=false}
  })
  root.querySelector('[data-signout]')!.addEventListener('click',()=>root.closest('.studio')?.querySelector<HTMLButtonElement>('[data-logout]')?.click())
  setCrumbs([['Overview','#overview'],['Settings','#settings'],['Account','']],root)
}

const PRESETS=['#c8324a','#9a5b13','#26785a','#2468c9','#5b4bc4','#2b2019']
// Branding typed but not saved survives a trip away, so "Go back" really brings it back.
let unsavedBrand:{name:string,accent:string}|null=null
export function settings(root:HTMLElement,w:Workspace,refresh:()=>void,projects:Project[]=[]){
  // Preview with the creator's own work: a live gallery first, else any project with a picture. Its medium (photos or
  // film) sets the words and actions, as the client gallery would. A new studio picks a Photo or Film sample instead.
  const pictured=(p:Project)=>!!(p.cover||p.posterId)
  const own=projects.find(p=>p.published&&pictured(p))||projects.find(pictured)
  const counts=own?(own.summary.live||own.summary.draft):null
  const ownMedium:'photo'|'film'=counts&&counts.videos>counts.photos?'film':'photo'
  const SAMPLES={photo:{src:'/sample/photo-coast.jpg',title:'Big Sur portraits'},film:{src:'/sample/film.jpg',title:'Pacific Coast Run'}}
  root.innerHTML=settingsHead('brand')+'<div class="settings-grid"><form class="form settings-card"><h2>Studio identity</h2><label>Business name<input name="name" value="'+esc(w.name)+'" required maxlength="100"></label><label>Studio logo <small>JPEG, PNG or WebP. Shown at the top of every gallery.</small><input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>'+(w.logo?'<label class="check-line"><input name="remove" type="checkbox">Remove studio logo</label>':'')+
    '<fieldset class="accent-field"><legend>Accent color</legend><div class="accent-row"><input type="color" name="accent" value="'+esc(w.accent)+'" aria-label="Pick accent color"><input name="hex" value="'+esc(w.accent)+'" maxlength="7" pattern="#[0-9a-fA-F]{6}" data-error-format="Use a six-digit hex color, like #c8324a." aria-label="Accent color hex code" spellcheck="false"></div><div class="swatches" role="group" aria-label="Suggested colors">'+PRESETS.map(c=>'<button type="button" class="swatch" data-swatch="'+c+'" style="--swatch:'+c+'" aria-label="Use '+c+'" aria-pressed="false"></button>').join('')+'</div><small>Buttons and highlights in your galleries use this color.</small></fieldset><div class="form-error" role="alert"></div><div class="settings-actions"><button class="primary" type="submit">Save branding</button><span class="subtle" data-dirty aria-live="polite"></span></div><p class="subtle save-explain">Saving updates every gallery right away, including links your clients already have (they see it next time the page loads), and your inquiry form. You don’t need to republish. Until you save, changes show only in this preview.</p></form>'+
    // Honest labels: this is a branding sample built from one picture, not the gallery itself. The real thing is a link away.
    '<div class="preview-wrap"><div class="preview-wrap-head"><span class="subtle">'+(own?(own.published?'Branding sample using “'+esc(own.title)+'”':'Branding sample using your draft “'+esc(own.title)+'”'):'Branding sample')+'</span>'+(own&&own.published?'<a class="textlink" href="/g/'+esc(own.token)+'" target="_blank" rel="noopener">'+icon('external',13)+'Open live gallery</a>':'')+(own?'':'<div class="view-switch" role="group" aria-label="Sample type"><button type="button" data-sample="photo" aria-pressed="true">Photo</button><button type="button" data-sample="film" aria-pressed="false">Film</button></div>')+'</div><div class="brand-preview" data-medium="'+ownMedium+'"></div><small class="subtle">A sample to judge your name, logo and color'+(own?', using a picture from this project':' on sample work')+'. The message and buttons are placeholders, not your gallery’s content. '+(own&&own.published?'Open live gallery to see exactly what clients receive.':'Clients see your saved branding.')+'</small></div></div>'
  const f=root.querySelector('form')!,prev=root.querySelector<HTMLElement>('.brand-preview')!
  let medium:'photo'|'film'=ownMedium,logo=w.logo
  // Same presentation as the client gallery: cover, the bar with logo, title and studio, the welcome line, the main action.
  const draw=()=>{
    const hero=own?(own.cover||mediaPath(own.posterId,'poster')):SAMPLES[medium].src,title=own?own.title:SAMPLES[medium].title
    const name=String(new FormData(f).get('name')||'')
    prev.innerHTML='<div class="bp-cover"><img src="'+esc(hero)+'" alt=""></div><div class="bp-bar">'+(logo?'<img class="bp-logo" src="'+esc(logo)+'" alt="">':'<span class="bp-logo bp-initials">'+esc(initials(name||w.name))+'</span>')+'<div><b>'+esc(title)+'</b><small data-bp-name>'+esc(name)+'</small></div></div>'+
      '<p class="bp-welcome">'+(medium==='film'?'Thank you for a great shoot. Your film is ready to watch and download.':'Thank you for a great shoot. Your photos are ready to view and download.')+'</p><div class="bp-actions"><span class="bp-btn">'+icon(medium==='film'?'play':'download',13)+(medium==='film'?'Watch the film':'Download all photos')+'</span><span class="bp-ghost">'+icon('heart',13)+'Love it</span></div>'
  }
  draw()
  root.querySelectorAll<HTMLButtonElement>('[data-sample]').forEach(b=>b.addEventListener('click',()=>{medium=b.dataset.sample as 'photo'|'film';root.querySelectorAll('[data-sample]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw()}))
  f.querySelector<HTMLInputElement>('[name=image]')!.addEventListener('change',e=>{const file=(e.target as HTMLInputElement).files?.[0];logo=file?URL.createObjectURL(file):w.logo;draw()})
  f.querySelector<HTMLInputElement>('[name=remove]')?.addEventListener('change',e=>{logo=(e.target as HTMLInputElement).checked?'':w.logo;draw()})
  const color=f.querySelector<HTMLInputElement>('[name=accent]')!,hex=f.querySelector<HTMLInputElement>('[name=hex]')!,dirtyNote=f.querySelector<HTMLElement>('[data-dirty]')!
  let dirty=false
  const markDirty=()=>{dirty=true;dirtyNote.textContent='Unsaved changes'}
  if(unsavedBrand){f.querySelector<HTMLInputElement>('[name=name]')!.value=unsavedBrand.name;color.value=hex.value=unsavedBrand.accent;unsavedBrand=null;markDirty()}
  const paint=()=>{const nm=prev.querySelector('[data-bp-name]');if(nm)nm.textContent=String(new FormData(f).get('name'));const ini=prev.querySelector('.bp-initials');if(ini)ini.textContent=initials(String(new FormData(f).get('name'))||w.name);prev.style.setProperty('--accent',color.value);f.querySelectorAll<HTMLButtonElement>('[data-swatch]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.swatch===color.value.toLowerCase())))}
  color.addEventListener('input',()=>{hex.value=color.value;paint()})
  hex.addEventListener('input',()=>{if(/^#[0-9a-f]{6}$/i.test(hex.value)){color.value=hex.value.toLowerCase();paint()}})
  f.querySelectorAll<HTMLButtonElement>('[data-swatch]').forEach(b=>b.addEventListener('click',()=>{color.value=hex.value=b.dataset.swatch!;paint();markDirty()}))
  paint();f.addEventListener('input',e=>{markDirty();if((e.target as HTMLElement).getAttribute('name')==='name')paint()})
  // Leaving with unsaved branding offers a way back instead of silently dropping it.
  const leave=()=>{window.removeEventListener('hashchange',leave);if(!dirty||location.hash==='#settings')return;unsavedBrand={name:String(new FormData(f).get('name')),accent:color.value};notify('Brand settings weren’t saved',{label:'Go back',run:()=>{location.hash='settings'}})}
  window.addEventListener('hashchange',leave)
  busyForm(f,async()=>{const b=new FormData(f),file=b.get('image') as File;await api('workspace','PATCH',{name:b.get('name'),accent:color.value,logo:file.size?await smallImage(file):b.get('remove')?'':w.logo});dirty=false;unsavedBrand=null;window.removeEventListener('hashchange',leave);notify('Workspace branding saved');refresh()})
}

// Where the project stands on the way to delivery: upload, build, publish — plus the next move.
// Publishing makes the gallery live; it isn't called "delivered", since the client may not know yet.
export function steps(p:Detail,tab='',pending=!!(p.published&&p.live&&JSON.stringify(p.live)!==JSON.stringify(p.draft))){
  const items=p.draft.sections.reduce((n,s)=>n+s.items.length,0),uploaded=p.files.some(f=>f.state!=='uploading')
  const st=[{label:'Upload files',done:uploaded,href:'#project/'+p.id+'/files',tab:'files'},{label:'Build the gallery',done:items>0,href:'#project/'+p.id+'/gallery',tab:'gallery'},{label:'Publish to your client',done:p.published&&!pending,href:'#project/'+p.id+'/gallery',tab:'gallery'}]
  // Once a gallery has gone live, the three-step guide becomes one status line with the next useful action.
  if(p.published){
    const live='<a class="textlink" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">Open live gallery</a>'
    return '<p class="steps-line"><span class="status '+(p.expired?'':pending?'pending':'live')+'">'+(p.expired?'Closed':pending?'Live · unpublished changes':'Live · up to date')+'</span>'+(p.expired?'':live)+(pending&&tab!=='gallery'?'<a class="textlink" href="#project/'+esc(p.id)+'/gallery/changes">Review changes</a>':'')+'</p>'
  }
  const current=st.findIndex(s=>!s.done)
  const next=p.expired?'<p class="steps-note">The client link closed on '+esc(p.expires?new Date(p.expires+'T12:00:00').toLocaleDateString(undefined,{month:'long',day:'numeric'}):'its closing date')+'. Set a later date in the gallery builder to reopen it.</p>'
    :current<0?'<p class="steps-note">'+icon('check',15)+'Live for your client. <a class="textlink" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">Open the live gallery</a></p>'
    :pending&&current===2?'<p class="steps-note next">Live, with unpublished changes. <a class="textlink" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">Open live gallery</a></p>'
    :current>0&&st[current].tab!==tab?'<p class="steps-note next">Next: <a class="textlink" href="'+st[current].href+'">'+st[current].label.toLowerCase()+' '+icon('arrow',13)+'</a></p>':''
  const shown=current<0?2:current
  return '<ol class="steps" aria-label="Delivery progress">'+st.map((s,i)=>'<li class="'+(s.done?'done':i===current?'current':'')+'"><a href="'+s.href+'" '+(i===current?'aria-current="step"':'')+'><span class="step-dot">'+(s.done?icon('check',13):String(i+1))+'</span><span class="step-label">'+s.label+'</span></a></li>').join('')+'</ol>'+
    '<p class="steps-mobile">Step '+(shown+1)+' of 3 · '+(current<0?'Live':st[shown].label)+'</p>'+next
}
export function projectHeader(root:HTMLElement,p:Detail,tab:string,refresh:()=>void){
  const client=p.clientId?'<a href="#crm/client/'+esc(p.clientId)+'">'+esc(p.client)+'</a>':esc(p.client)
  const job=p.job?' · <a href="#crm/job/'+esc(p.job.id)+'">'+(p.job.stage==='booked'?'Booked: ':'Job: ')+esc(p.job.title)+'</a>':''
  root.innerHTML='<div class="headrow project-head"><div><h1>'+esc(p.title)+'</h1><p class="project-sub">'+client+(p.date?' · '+dateText(p.date):'')+job+'</p></div><button class="secondary" data-edit aria-label="Edit project">'+icon('edit',16)+'<span>Edit project</span></button></div><div class="steps-wrap">'+steps(p,tab)+'</div><nav class="tabs" aria-label="Project sections"><a class="'+(tab==='files'?'active':'')+'" '+(tab==='files'?'aria-current="page"':'')+' href="#project/'+p.id+'/files">'+icon('folder',17)+'Project files</a><a class="'+(tab==='gallery'?'active':'')+'" '+(tab==='gallery'?'aria-current="page"':'')+' href="#project/'+p.id+'/gallery">'+icon('layers',17)+'Gallery builder</a></nav><div id="project-body"></div>'
  setCrumbs([['Projects','#projects'],[p.title,'#project/'+p.id+'/files'],[tab==='gallery'?'Gallery builder':'Project files','']],root)
  root.querySelector('[data-edit]')!.addEventListener('click',()=>projectForm(p,refresh))
  return root.querySelector<HTMLElement>('#project-body')!
}
