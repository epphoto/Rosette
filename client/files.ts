import { api, busyForm, bytes, confirmDialog, dialog, esc, icon, mediaPath, message, notify, timeText } from './ui.ts'
import type { Asset, Detail } from './ui.ts'
import { enqueue, forgetAsset, queueHTML, renameQueued } from './uploads.ts'
const states:Record<string,string>={ready:'Ready',processing:'Preparing preview',failed:'Preview failed',uploading:'Incomplete — reselect to resume'}
const preferences=new Map<string,string>()
// Final Deliverables (and the older starter folders) stay; any other folder, "New Folder" included, can be deleted when empty.
const DEFAULTS=['Raw Footage','Project Files','Final Deliverables']
const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s')
// The page is "Project files"; the starter folder with the same name reads "Working files" so the two don't collide.
// Display only: the folder's stored name (and every file in it) stays as it is, and a folder the creator made is never renamed.
const folderLabel=(f:string)=>f==='Project Files'?'Working files':f
// Original dimensions when Rosette measured them; older files only know their preview's size, and say so.
const dims=(f:Asset)=>f.originalWidth&&f.originalHeight?f.originalWidth+'×'+f.originalHeight:f.width&&f.height?'Preview '+f.width+'×'+f.height:''
const shape=(f:Asset)=>{const w=f.originalWidth||f.width,h=f.originalHeight||f.height;return w&&h?(h>w?'Vertical':w===h?'Square':'Landscape'):''}
let view:'grid'|'list'='grid'
const meta=(f:Asset)=>[f.duration?timeText(f.duration):'',[shape(f),dims(f)].filter(Boolean).join(' '),bytes(f.bytes),states[f.state]||esc(f.state)].filter(Boolean).join(' · ')
export function fileView(root:HTMLElement,p:Detail,refresh:()=>void){
  // New projects start in the first folder (New Folder), not Final Deliverables.
  // A returning creator lands on their files: the folder they last chose, else the first one with files in it.
  let folder=preferences.get(p.id)||p.folders.find(f=>p.files.some(x=>x.folder===f))||p.folders[0]
  if(!p.folders.includes(folder))folder=p.folders[0]
  let search=''
  const selected=new Set<string>()
  function render(){
    const inFolder=p.files.filter(f=>f.folder===folder)
    root.innerHTML='<div class="file-layout"><aside class="folders"><div class="linehead"><b>Folders</b><button class="icon" data-newfolder aria-label="Create folder">'+icon('plus',16)+'</button></div>'+
      p.folders.map(s=>'<button data-folder="'+esc(s)+'" class="'+(s===folder?'selected':'')+'" '+(s===folder?'aria-current="true"':'')+'>'+icon('folder',17)+'<span>'+esc(folderLabel(s))+'</span><small>'+p.files.filter(f=>f.folder===s).length+'</small></button>').join('')+'</aside>'+
      // A folder with files leads with the files: one compact header row (name, count, search, view, upload) and the grid.
      // An empty folder keeps the big drop target, which is the right first step there.
      '<section class="file-content">'+(inFolder.length?
        '<div class="file-head"><h2>'+esc(folderLabel(folder))+'<button type="button" class="icon folder-rename" data-renamefolder aria-label="Rename folder" title="Rename folder">'+icon('edit',16)+'</button>'+'</h2><span class="subtle">'+plural(inFolder.length,'file')+'</span>'+(inFolder.length>5?'<div class="searchbox file-search">'+icon('search',16)+'<input type="search" value="'+esc(search)+'" placeholder="Find a file…" aria-label="Find a project file"></div>':'')+'<div class="view-switch" role="group" aria-label="View"><button type="button" data-view="grid" aria-pressed="'+(view==='grid')+'">'+icon('grid',15)+'Grid</button><button type="button" data-view="list" aria-pressed="'+(view==='list')+'">'+icon('menu',15)+'List</button></div>'+'<button type="button" class="primary small" data-upload aria-label="Upload files to '+esc(folderLabel(folder))+'">'+icon('upload',15)+'Upload files</button></div>'+
        '<input hidden type="file" multiple id="uploads"><div id="upload-queue">'+queueHTML(p.id)+'</div><div class="select-bar" data-select-bar></div>'+
        '<div class="file-drop-hint" aria-hidden="true">'+icon('upload',26)+'<b>Drop to upload to '+esc(folderLabel(folder))+'</b><small>Private · Resumes if interrupted</small></div>'
      :'<div class="section-title"><h2>'+esc(folderLabel(folder))+'<button type="button" class="icon folder-rename" data-renamefolder aria-label="Rename folder" title="Rename folder">'+icon('edit',16)+'</button>'+'</h2><span class="subtle">'+plural(inFolder.length,'file')+(!inFolder.length&&p.folders.length>1&&!DEFAULTS.includes(folder)?' · <button class="inline-link" data-delfolder>Delete this empty folder</button>':'')+'</span></div>'+'<div class="dropzone" tabindex="0" role="button" aria-label="Upload files to '+esc(folderLabel(folder))+'">'+icon('upload',26)+'<b>Drop files here, or <u>browse</u></b><small>Uploading to <strong>'+esc(folderLabel(folder))+'</strong> · Private · Resumes if interrupted</small></div><input hidden type="file" multiple id="uploads"><div id="upload-queue">'+queueHTML(p.id)+'</div>')+
      '<div id="files"></div></section></div>'
    // An incomplete upload holds its reserved storage until it finishes or is cancelled here.
    const cancelBtn=(f:Asset)=>f.state==='uploading'?'<button type="button" class="plain danger" data-cancel-upload="'+esc(f.id)+'">Cancel upload</button>':''
    const check=(f:Asset)=>f.state==='uploading'?'':'<input type="checkbox" class="file-check" data-sel="'+esc(f.id)+'" aria-label="Select '+esc(f.name)+'" '+(selected.has(f.id)?'checked':'')+'>'
    function rows(){
      const matches=inFolder.filter(f=>f.name.toLowerCase().includes(search.toLowerCase()))
      const box=root.querySelector('#files')!
      if(!matches.length){box.innerHTML='<p class="quiet">'+(search?'No matching files.':'Files uploaded to this folder will appear here.')+'</p>';bar();return}
      // Grid: thumbnails big enough to tell similar frames apart. List: names and metadata. Both keep selection and options.
      box.innerHTML=view==='grid'?'<ul class="file-grid">'+matches.map(f=>'<li class="file-card'+(selected.has(f.id)?' is-selected':'')+'">'+check(f)+'<button type="button" class="file-card-art" '+(f.state!=='uploading'?'data-manage="'+f.id+'"':'disabled')+' aria-label="Open '+esc(f.name)+'">'+(f.poster?'<img alt="" loading="lazy" src="'+mediaPath(f.id,'poster')+'">':'<span class="file-card-blank">'+icon(f.mime.startsWith('video')?'film':'file',26)+'</span>')+(f.duration?'<span class="duration">'+timeText(f.duration)+'</span>':'')+'</button><b title="'+esc(f.name)+'">'+esc(f.name)+'</b><small>'+meta(f)+'</small>'+(f.state==='failed'?'<button data-retry="'+f.id+'" class="plain">Retry preview</button>':'')+cancelBtn(f)+'</li>').join('')+'</ul>'
        :'<div class="file-rows">'+matches.map(f=>'<div class="file-row">'+check(f)+'<span class="file-icon">'+(f.poster?'<img alt="" src="'+mediaPath(f.id,'poster')+'">':icon(f.mime.startsWith('video')?'film':'file',21))+'</span><div class="file-info"><b>'+esc(f.name)+'</b><small>'+meta(f)+'</small></div>'+(f.state==='failed'?'<button data-retry="'+f.id+'" class="plain">Retry preview</button>':'')+cancelBtn(f)+(f.state!=='uploading'?'<button class="icon" data-manage="'+f.id+'" aria-label="Options for '+esc(f.name)+'">'+icon('more',18)+'</button>':'')+'</div>').join('')+'</div>'
      bar()
    }
    // The selection bar: how many are chosen, Select all (like the gallery picker), and where they can go.
    function bar(){
      const el=root.querySelector<HTMLElement>('[data-select-bar]');if(!el)return
      const pickable=inFolder.filter(f=>f.state!=='uploading'&&f.name.toLowerCase().includes(search.toLowerCase()))
      for(const id of [...selected])if(!inFolder.some(f=>f.id===id))selected.delete(id)
      const n=selected.size,all=pickable.length>0&&pickable.every(f=>selected.has(f.id))
      el.innerHTML='<span class="subtle" aria-live="polite">'+(n?n+' selected':'Select files to move them or add them to the gallery')+'</span><button type="button" class="plain" data-select-all>'+(all?'Clear selection':'Select all '+pickable.length)+'</button>'+(n?'<button type="button" class="secondary small" data-bulk="move">'+icon('folder',14)+'Move '+n+' to folder…</button><button type="button" class="primary small" data-bulk="gallery">'+icon('layers',14)+'Add '+n+' to gallery…</button>':'')
    }
    rows();const s=root.querySelector<HTMLInputElement>('.file-search input');if(s)s.oninput=e=>{search=(e.target as HTMLInputElement).value;rows()}
    root.querySelector('#files')!.addEventListener('change',e=>{const c=(e.target as Element).closest<HTMLInputElement>('[data-sel]');if(!c)return;if(c.checked)selected.add(c.dataset.sel!);else selected.delete(c.dataset.sel!);c.closest('.file-card')?.classList.toggle('is-selected',c.checked);bar()})
    const input=root.querySelector<HTMLInputElement>('#uploads')!,drop=root.querySelector<HTMLElement>('.dropzone'),content=root.querySelector<HTMLElement>('.file-content')!
    if(drop){drop.onclick=()=>input.click();drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}}}
    root.querySelector('[data-upload]')?.addEventListener('click',()=>input.click())
    input.onchange=()=>{enqueue(p.id,folder,Array.from(input.files||[]));input.value=''}
    // Files dragged anywhere over the folder: the whole area becomes the drop target and names the destination.
    let depth=0
    const carriesFiles=(e:DragEvent)=>!!e.dataTransfer&&Array.from(e.dataTransfer.types).includes('Files')
    const settle=()=>{depth=0;content.classList.remove('dragging');drop?.classList.remove('over')}
    content.ondragenter=e=>{if(!carriesFiles(e))return;depth++;content.classList.add('dragging');drop?.classList.add('over')}
    content.ondragover=e=>{if(carriesFiles(e))e.preventDefault()}
    content.ondragleave=()=>{if(--depth<=0)settle()}
    content.ondrop=e=>{if(!carriesFiles(e))return;e.preventDefault();settle();enqueue(p.id,folder,Array.from(e.dataTransfer?.files||[]))}
  }
  // Several files to another folder, one request each; a file already in that folder (same upload) is reported, not lost.
  function bulkMove(){
    const ids=[...selected],d=dialog('Move '+plural(ids.length,'file'),'<form class="form"><label>Destination folder<select name="folder">'+p.folders.filter(f=>f!==folder).map(s=>'<option value="'+esc(s)+'">'+esc(folderLabel(s))+'</option>').join('')+'</select></label><p class="subtle">From '+esc(folderLabel(folder))+'. Gallery placements don’t change.</p><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary">Move '+plural(ids.length,'file')+'</button></div></form>'),f=d.querySelector('form')!
    f.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
    busyForm(f,async()=>{
      const to=String(new FormData(f).get('folder')),failed:string[]=[]
      for(const id of ids){try{await api('files/'+id+'/move','POST',{folder:to})}catch{failed.push(p.files.find(x=>x.id===id)?.name||id)}}
      d.close();selected.clear()
      notify((ids.length-failed.length)+' moved to '+folderLabel(to)+(failed.length?'. Not moved (already there): '+failed.join(', '):''));refresh()
    })
  }
  // Several files into a gallery section of the draft (the same draft the builder edits). Files already in the gallery are skipped.
  function bulkGallery(){
    const ids=[...selected],placed=new Set(p.draft.sections.flatMap(s=>s.items)),fresh=ids.filter(id=>!placed.has(id))
    const sections=p.draft.sections.map((s,i)=>'<option value="'+i+'">'+esc(s.name)+' ('+s.items.length+')</option>').join('')
    const d=dialog('Add to gallery','<form class="form"><label>Section<select name="section">'+sections+'<option value="new">New section…</option></select></label><label data-new-name '+(p.draft.sections.length?'hidden':'')+'>New section name<input name="name" maxlength="80" value="Photos"></label><p class="subtle">'+plural(fresh.length,'file')+' will be added to the end of the section in the draft. '+(ids.length-fresh.length?(ids.length-fresh.length)+' already in the gallery will stay where they are. ':'')+(p.published?'Your client sees them after you publish changes.':'The gallery stays private until you publish it.')+'</p><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary" '+(fresh.length?'':'disabled')+'>Add '+plural(fresh.length,'file')+'</button></div></form>'),f=d.querySelector('form')!
    const sel=f.querySelector<HTMLSelectElement>('[name=section]')!,named=f.querySelector<HTMLElement>('[data-new-name]')!
    if(!p.draft.sections.length)sel.value='new'
    sel.addEventListener('change',()=>{named.hidden=sel.value!=='new'})
    f.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
    busyForm(f,async()=>{
      const draft=structuredClone(p.draft),v=new FormData(f)
      let i=sel.value==='new'?draft.sections.push({name:String(v.get('name')||'Photos').trim()||'Photos',items:[]})-1:Number(sel.value)
      draft.sections[i].items.push(...fresh)
      await api('projects/'+p.id+'/draft','POST',{draft,revision:p.revision})
      d.close();selected.clear()
      notify(plural(fresh.length,'file')+' added to '+draft.sections[i].name,{label:'Open builder',run:()=>{location.hash='project/'+p.id+'/gallery'}});refresh()
    })
  }
  render()
  root.onclick=async e=>{
    const el=(e.target as Element).closest<HTMLButtonElement>('button');if(!el)return
    try{
      if(el.dataset.folder){folder=el.dataset.folder;preferences.set(p.id,folder);search='';selected.clear();render()}
      if(el.dataset.view){view=el.dataset.view as 'grid'|'list';render();root.querySelector<HTMLElement>('[data-view="'+view+'"]')?.focus()}
      if(el.hasAttribute('data-select-all')){const pickable=p.files.filter(f=>f.folder===folder&&f.state!=='uploading'&&f.name.toLowerCase().includes(search.toLowerCase()));const all=pickable.every(f=>selected.has(f.id));selected.clear();if(!all)pickable.forEach(f=>selected.add(f.id));render()}
      if(el.dataset.bulk==='move')bulkMove()
      if(el.dataset.bulk==='gallery')bulkGallery()
      if(el.hasAttribute('data-newfolder')){
        const d=dialog('Create folder','<form class="form"><label>Folder name<input name="name" required maxlength="80" autofocus></label><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary">Create folder</button></div></form>'),f=d.querySelector('form')!
        f.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
        busyForm(f,async()=>{const name=String(new FormData(f).get('name')).trim();await api('projects/'+p.id+'/folder','POST',{name});preferences.set(p.id,name);d.close();refresh()})
      }
      if(el.hasAttribute('data-renamefolder')){
        const from=folder,d=dialog('Rename folder','<form class="form"><label>Folder name<input name="name" required maxlength="80" autofocus value="'+esc(folderLabel(from))+'"></label><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary">Rename</button></div></form>'),f=d.querySelector('form')!
        f.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
        f.querySelector<HTMLInputElement>('input')!.select()
        busyForm(f,async()=>{
          const to=String(new FormData(f).get('name')).trim()
          if(!to||to===folderLabel(from)){d.close();return}
          await api('projects/'+p.id+'/folder-rename','POST',{name:from,to})
          renameQueued(p.id,from,to);preferences.set(p.id,to);d.close();notify('Folder renamed');refresh()
        })
      }
      if(el.hasAttribute('data-delfolder')){
        if(!await confirmDialog('Delete the “'+folder+'” folder?','The folder is empty, so no files are affected.','Delete folder',true))return
        await api('projects/'+p.id+'/folder-delete','POST',{name:folder});preferences.delete(p.id);notify('Folder deleted');refresh()
      }
      if(el.dataset.retry){await api('files/'+el.dataset.retry+'/retry','POST',{});refresh()}
      if(el.dataset.cancelUpload){
        const f=p.files.find(x=>x.id===el.dataset.cancelUpload);if(!f)return
        if(!await confirmDialog('Cancel the upload of “'+f.name+'”?','The parts uploaded so far are deleted and the '+bytes(f.bytes)+' it reserved is freed. To add the file later, upload it again.','Cancel upload',true,'Keep it'))return
        forgetAsset(f.id)
        await api('files/'+f.id+'/delete','POST',{});notify('Upload cancelled');refresh()
      }
      if(el.dataset.manage){
        const f=p.files.find(x=>x.id===el.dataset.manage)!
        const isImage=f.mime.startsWith('image/')||/\.(jpe?g|png|webp|heic|avif)$/i.test(f.name)
        const d=dialog(f.name,'<div class="manage-file">'+(f.preview?(isImage?'<img class="full-media" src="'+mediaPath(f.id,'preview')+'" alt="">':'<video controls playsinline class="full-media" src="'+mediaPath(f.id,'preview')+'"></video>'):'')+'<a class="secondary" download href="'+mediaPath(f.id,'original')+'">'+icon('download')+'Download original · '+bytes(f.bytes)+'</a></div>'+
          '<form class="form" data-rename><label>File name<input name="name" required maxlength="255" value="'+esc(f.name)+'"></label><div class="form-error" role="alert"></div><button class="secondary" type="submit">Rename</button></form>'+
          '<p class="subtle file-facts">'+esc(meta(f))+(f.originalWidth?'':f.width?' · Original dimensions weren’t recorded for this file.':'')+'</p><form class="form" data-move><label>Folder<select name="folder">'+p.folders.map(s=>'<option value="'+esc(s)+'" '+(s===f.folder?'selected':'')+'>'+esc(folderLabel(s))+'</option>').join('')+'</select></label><div class="form-error" role="alert"></div><button class="secondary" type="submit">Move file</button></form>'+
          '<div class="dialog-actions"><button type="button" class="plain danger push-left" data-delete>'+icon('trash',15)+'Delete file</button><button type="button" class="primary" data-close-dialog>Done</button></div>')
        d.querySelector('[data-close-dialog]')!.addEventListener('click',()=>d.close())
        const rename=d.querySelector<HTMLFormElement>('[data-rename]')!,move=d.querySelector<HTMLFormElement>('[data-move]')!
        busyForm(rename,async()=>{await api('files/'+f.id+'/rename','POST',{name:String(new FormData(rename).get('name')).trim()});d.close();notify('File renamed');refresh()})
        busyForm(move,async()=>{await api('files/'+f.id+'/move','POST',{folder:new FormData(move).get('folder')});d.close();notify('File moved');refresh()})
        d.querySelector('[data-delete]')!.addEventListener('click',async()=>{
          d.close()
          if(!await confirmDialog('Delete “'+f.name+'”?','This permanently deletes the original and its previews, and removes it from the gallery.'+(p.live?.sections.some(x=>x.items.includes(f.id))?' Your client will no longer see it at the live link.':'')+' This can’t be undone.','Delete file',true))return
          try{await api('files/'+f.id+'/delete','POST',{});notify('File deleted');refresh()}catch(err){notify(message(err))}
        })
      }
    }catch(e){notify(message(e))}
  }
}
