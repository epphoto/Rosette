import { api, brand, busyForm, bytes, dateText, dialog, esc, icon, initials, notify, smallImage } from './ui.ts'
import type { Detail, Project, Studio, Workspace } from './ui.ts'
import { clearTasks, queueHTML } from './uploads.ts'
export function shell(root:HTMLElement,s:Studio,tab:string){
  const names:Record<string,string>={overview:'Overview',projects:'Projects',galleries:'Galleries',settings:'Brand settings'}
  const w=s.workspace
  const link=(dest:string,name:string,i:string)=>'<a href="#'+dest+'" class="nav-item '+(tab===dest?'active':'')+'" '+(tab===dest?'aria-current="page"':'')+'>'+icon(i)+'<span>'+name+'</span></a>'
  const avatar=w.logo?'<img src="'+esc(w.logo)+'" alt="">':esc(initials(w.name))
  root.innerHTML='<div class="studio"><aside class="sidebar" id="workspace-nav"><a class="brand-link" href="#overview">'+brand()+'</a><div class="workspace-name"><span class="avatar">'+avatar+'</span><div><b>'+esc(w.name)+'</b><small>Creator workspace</small></div></div><nav aria-label="Workspace navigation">'+link('overview','Overview','grid')+link('projects','Projects','folder')+link('galleries','Galleries','layers')+link('settings','Brand settings','settings')+'</nav><div class="sidebar-end"><div class="storage-side">'+icon('drive')+'<div><b>'+bytes(s.used)+'</b><small>Storage used</small></div></div><button data-logout class="nav-item">'+icon('exit')+'Sign out</button></div></aside><button class="nav-scrim" type="button" tabindex="-1" aria-label="Close navigation"></button><div class="studio-pane"><header class="topbar"><a class="mobile-wordmark" href="#overview" aria-label="Folio studio overview">'+brand()+'</a><button class="icon mobile-nav" aria-label="Open navigation" aria-controls="workspace-nav" aria-expanded="false">'+icon('menu')+'</button><div class="breadcrumb">Workspace '+icon('chevron',13)+' <b>'+(names[tab]||'Project')+'</b></div><a class="account-link" href="#settings" aria-label="Open studio brand settings"><span>'+esc(w.name)+'</span><span class="top-avatar">'+avatar+'</span></a></header><main id="studio-main"></main></div></div>'
  const studio=root.querySelector('.studio')!
  const menu=root.querySelector<HTMLButtonElement>('.mobile-nav')!
  function setMenu(open:boolean){
    studio.classList.toggle('menu-open',open)
    menu.setAttribute('aria-expanded',String(open))
    menu.setAttribute('aria-label',open?'Close navigation':'Open navigation')
    if(open)root.querySelector<HTMLElement>('.sidebar nav a.active')?.focus()
    else menu.focus()
  }
  menu.onclick=()=>setMenu(!studio.classList.contains('menu-open'))
  root.querySelector('.nav-scrim')!.addEventListener('click',()=>setMenu(false))
  root.addEventListener('keydown',event=>{if(event.key==='Escape'&&studio.classList.contains('menu-open'))setMenu(false)})
  root.querySelector('.sidebar nav')!.addEventListener('click',()=>{if(studio.classList.contains('menu-open'))setMenu(false)})
  root.querySelector('[data-logout]')!.addEventListener('click',async()=>{try{await api('auth/signout','POST',{});clearTasks();location.assign('/#signin')}catch{notify('Could not sign out. Try again.')}})
  return root.querySelector<HTMLElement>('#studio-main')!
}
export function projectForm(p:Project|null,onSave:(id:string)=>void){
  const d=dialog(p?'Edit project':'Create a project','<form class="form"><label>Project title<input name="title" maxlength="160" required autofocus placeholder="e.g. Pacific Coast Run" value="'+esc(p?.title)+'"></label><label>Client name<input name="client" maxlength="160" required placeholder="Client or company" value="'+esc(p?.client)+'"></label><label>Project date<input name="date" type="date" value="'+esc(p?.date)+'"></label><label>Cover image <small>JPEG, PNG, or WebP</small><input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>'+(p?.cover?'<label class="check-line"><input type="checkbox" name="remove">Remove current cover</label>':'')+'<div class="form-error" role="alert"></div><button type="submit" class="primary">'+(p?'Save changes':'Create project')+'</button></form>')
  const form=d.querySelector('form')!
  busyForm(form,async()=>{const data=new FormData(form),file=data.get('image') as File
    const cover=file?.size?await smallImage(file):data.get('remove')?'':p?.cover||''
    const res=await api('projects'+(p?'/'+p.id:''),p?'PATCH':'POST',{title:data.get('title'),client:data.get('client'),date:data.get('date'),cover})
    d.close();onSave(p?.id||res.id)
  })
}
function card(p:Project){
  return '<a href="#project/'+esc(p.id)+'/files" class="project-card"><div class="project-art '+(p.cover?'':'pattern')+'">'+(p.cover?'<img src="'+esc(p.cover)+'" alt="">':'<span class="project-monogram">'+esc(initials(p.title))+'</span>')+'<span class="status '+(p.published?'live':'')+'">'+(p.published?'Published':'Private')+'</span></div><div class="project-meta"><h3>'+esc(p.title)+'</h3><p>'+esc(p.client)+'</p><div><span>'+icon('file',14)+p.count+' files</span><span>'+dateText(p.date)+'</span></div></div></a>'
}
export function dashboard(root:HTMLElement,s:Studio,tab:string){
  const overview=tab==='overview',galleries=tab==='galleries'
  const list=galleries?s.projects.filter(p=>p.published):s.projects
  const all=s.projects.length,published=s.projects.filter(p=>p.published).length
  root.innerHTML='<div class="headrow"><div><div class="eyebrow"><i></i> '+esc(s.workspace.name.toUpperCase())+'</div><h1>'+(overview?'Studio overview':galleries?'Client galleries':'Projects')+'</h1><p>'+(overview?'Manage your shoots and client deliveries.':galleries?'Manage the galleries you’ve shared with clients.':'Organize footage and deliverables by project.')+'</p></div>'+(!galleries?'<button class="primary" data-create>'+icon('plus')+'New project</button>':'')+'</div>'+
    (overview?'<div class="metrics">'+[['folder','Projects',all],['layers','Published galleries',published],['drive','Storage used',bytes(s.used)]].map(([i,label,value])=>'<div class="metric"><span>'+icon(String(i))+label+'</span><b>'+value+'</b></div>').join('')+'</div>':'')+
    '<div id="upload-queue">'+queueHTML()+'</div>'+
    (s.pending?'<p class="notice">'+icon('upload')+' '+s.pending+' unfinished upload'+(s.pending===1?'':'s')+'. Open the project and reselect the same file to resume.</p>':'')+
    '<div class="section-title"><h2>'+(overview?'Recent projects':galleries?'Published galleries':'All projects')+'</h2>'+(overview&&all?'<a class="textlink" href="#projects">View all</a>':'')+'</div>'+
    (list.length?'<div class="filter-row"><div class="searchbox">'+icon('search')+'<input type="search" placeholder="Search project or client…" aria-label="Search project or client"></div></div>':'')+
    '<div id="project-list"></div>'
  const output=root.querySelector<HTMLElement>('#project-list')!
  function render(term=''){
    if(!list.length){
      const empty='<div class="empty-project"><div class="empty-art">'+icon(galleries?'layers':'folder',37)+'</div><h2>'+(galleries?'No published galleries yet':'Your first project starts here')+'</h2><p>'+(galleries?'Publish a project gallery to see it here.':'Create a project to upload footage, organize edits, and deliver a client gallery.')+'</p>'+(galleries?'<a href="#projects" class="secondary">Open projects</a>':'<button class="primary" data-create>'+icon('plus',16)+'Create your first project</button>')+'</div>'
      output.innerHTML=overview?'<div class="first-project">'+empty+'<a class="sample-tile" href="/g/sample"><img src="/sample/film.jpg" alt=""><div><span>'+icon('play',15)+'Sample gallery</span><h3>Pacific Coast Run</h3></div></a></div>':empty
      return
    }
    const matches=list.filter(p=>(p.title+' '+p.client).toLowerCase().includes(term.toLowerCase()))
    output.innerHTML=matches.length?'<div class="project-grid '+(overview?'overview-grid':'')+'">'+(overview&&!term?matches.slice(0,6):matches).map(card).join('')+'</div>':'<p class="quiet">No matching projects.</p>'
  }
  render();root.querySelector('input[type=search]')?.addEventListener('input',e=>render((e.target as HTMLInputElement).value))
  root.addEventListener('click',e=>{if((e.target as Element).closest('[data-create]'))projectForm(null,id=>{location.hash='project/'+id+'/files'})})
}
export function settings(root:HTMLElement,w:Workspace,refresh:()=>void){
  root.innerHTML='<div class="headrow"><div><div class="eyebrow"><i></i> WORKSPACE</div><h1>Brand settings</h1><p>Choose the identity clients see when they open a gallery.</p></div></div><div class="settings-grid"><form class="form settings-card"><h2>Studio identity</h2><label>Business name<input name="name" value="'+esc(w.name)+'" required maxlength="100"></label><label>Studio logo<input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>'+(w.logo?'<label class="check-line"><input name="remove" type="checkbox">Remove studio logo</label>':'')+'<label>Accent color<input type="color" name="accent" value="'+esc(w.accent)+'"></label><div class="form-error" role="alert"></div><button class="primary" type="submit">Save branding</button></form><div><div class="brand-preview"><span class="eyebrow light">GALLERY IDENTITY</span><span class="brand-preview-logo">'+(w.logo?'<img alt="" src="'+esc(w.logo)+'">':esc(initials(w.name)))+'</span><h2></h2><i></i></div></div></div>'
  const f=root.querySelector('form')!,prev=root.querySelector<HTMLElement>('.brand-preview')!
  const update=()=>{const b=new FormData(f);prev.querySelector('h2')!.textContent=String(b.get('name'));prev.style.setProperty('--accent',String(b.get('accent')))}
  update();f.oninput=update
  busyForm(f,async()=>{const b=new FormData(f),file=b.get('image') as File;await api('workspace','PATCH',{name:b.get('name'),accent:b.get('accent'),logo:file.size?await smallImage(file):b.get('remove')?'':w.logo});notify('Workspace branding saved');refresh()})
}
export function projectHeader(root:HTMLElement,p:Detail,tab:string,refresh:()=>void){
  root.innerHTML='<div class="project-back"><a href="#projects">'+icon('folder',15)+'All projects</a></div><div class="headrow"><div><div class="eyebrow"><i></i> PROJECT WORKSPACE</div><h1>'+esc(p.title)+'</h1><p>'+esc(p.client)+(p.date?' · '+dateText(p.date):'')+'</p></div><button class="secondary" data-edit>'+icon('edit',16)+'Edit project</button></div><nav class="tabs"><a class="'+(tab==='files'?'active':'')+'" href="#project/'+p.id+'/files">'+icon('folder',17)+'Project files</a><a class="'+(tab==='gallery'?'active':'')+'" href="#project/'+p.id+'/gallery">'+icon('layers',17)+'Gallery builder</a></nav><div id="project-body"></div>'
  root.querySelector('[data-edit]')!.addEventListener('click',()=>projectForm(p,refresh))
  return root.querySelector<HTMLElement>('#project-body')!
}
