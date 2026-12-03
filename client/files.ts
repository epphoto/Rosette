import { api, busyForm, bytes, confirmDialog, dialog, esc, icon, mediaPath, message, notify, timeText } from './ui.ts'
import type { Detail } from './ui.ts'
import { enqueue, queueHTML } from './uploads.ts'
const states:Record<string,string>={ready:'Ready',processing:'Preparing preview',failed:'Preview failed',uploading:'Incomplete — reselect to resume'}
const preferences=new Map<string,string>()
// The three starter folders stay; only folders the creator added can be deleted (and only when empty).
const DEFAULTS=['Raw Footage','Project Files','Final Deliverables']
const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s')
export function fileView(root:HTMLElement,p:Detail,refresh:()=>void){
  // New projects start where a shoot starts: the first folder (Raw Footage), not Final Deliverables.
  let folder=preferences.get(p.id)||p.folders[0]
  if(!p.folders.includes(folder))folder=p.folders[0]
  let search=''
  function render(){
    const inFolder=p.files.filter(f=>f.folder===folder)
    root.innerHTML='<div class="file-layout"><aside class="folders"><div class="linehead"><b>Folders</b><button class="icon" data-newfolder aria-label="Create folder">'+icon('plus',16)+'</button></div>'+
      p.folders.map(s=>'<button data-folder="'+esc(s)+'" class="'+(s===folder?'selected':'')+'" '+(s===folder?'aria-current="true"':'')+'>'+icon('folder',17)+'<span>'+esc(s)+'</span><small>'+p.files.filter(f=>f.folder===s).length+'</small></button>').join('')+'</aside>'+
      '<section class="file-content"><div class="section-title"><h2>'+esc(folder)+'</h2><span class="subtle">'+plural(inFolder.length,'file')+(!inFolder.length&&p.folders.length>1&&!DEFAULTS.includes(folder)?' · <button class="inline-link" data-delfolder>Delete this empty folder</button>':'')+'</span></div>'+
      '<div class="dropzone" tabindex="0" role="button" aria-label="Upload files to '+esc(folder)+'">'+icon('upload',26)+'<b>Drop files here, or <u>browse</u></b><small>Uploading to <strong>'+esc(folder)+'</strong> · Private · Resumes if interrupted</small></div><input hidden type="file" multiple id="uploads"><div id="upload-queue">'+queueHTML(p.id)+'</div>'+
      (inFolder.length>5?'<div class="searchbox file-search">'+icon('search',16)+'<input type="search" value="'+esc(search)+'" placeholder="Find a file…" aria-label="Find a project file"></div>':'')+'<div id="files"></div></section></div>'
    function rows(){
      const matches=inFolder.filter(f=>f.name.toLowerCase().includes(search.toLowerCase()))
      root.querySelector('#files')!.innerHTML=matches.length?'<div class="file-rows">'+matches.map(f=>'<div class="file-row"><span class="file-icon">'+(f.poster?'<img alt="" src="'+mediaPath(f.id,'poster')+'">':icon(f.mime.startsWith('video')?'film':'file',21))+'</span><div class="file-info"><b>'+esc(f.name)+'</b><small>'+[f.duration?timeText(f.duration):'',f.width&&f.height?(f.height>f.width?'Vertical':f.width===f.height?'Square':'Landscape')+' '+f.width+'×'+f.height:'',bytes(f.bytes),states[f.state]||esc(f.state)].filter(Boolean).join(' · ')+'</small></div>'+(f.state==='failed'?'<button data-retry="'+f.id+'" class="plain">Retry preview</button>':'')+(f.state!=='uploading'?'<button class="icon" data-manage="'+f.id+'" aria-label="Options for '+esc(f.name)+'">'+icon('more',18)+'</button>':'')+'</div>').join('')+'</div>':'<p class="quiet">'+(search?'No matching files.':'Files uploaded to this folder will appear here.')+'</p>'
    }
    rows();const s=root.querySelector<HTMLInputElement>('.file-search input');if(s)s.oninput=e=>{search=(e.target as HTMLInputElement).value;rows()}
    const input=root.querySelector<HTMLInputElement>('#uploads')!,drop=root.querySelector<HTMLElement>('.dropzone')!
    drop.onclick=()=>input.click();drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}}
    input.onchange=()=>{enqueue(p.id,folder,Array.from(input.files||[]));input.value=''}
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};drop.ondragleave=()=>drop.classList.remove('over')
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');enqueue(p.id,folder,Array.from(e.dataTransfer?.files||[]))}
  }
  render()
  root.onclick=async e=>{
    const el=(e.target as Element).closest<HTMLButtonElement>('button');if(!el)return
    try{
      if(el.dataset.folder){folder=el.dataset.folder;preferences.set(p.id,folder);search='';render()}
      if(el.hasAttribute('data-newfolder')){
        const d=dialog('Create folder','<form class="form"><label>Folder name<input name="name" required maxlength="80" autofocus></label><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary">Create folder</button></div></form>'),f=d.querySelector('form')!
        f.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
        busyForm(f,async()=>{const name=String(new FormData(f).get('name')).trim();await api('projects/'+p.id+'/folder','POST',{name});preferences.set(p.id,name);d.close();refresh()})
      }
      if(el.hasAttribute('data-delfolder')){
        if(!await confirmDialog('Delete the “'+folder+'” folder?','The folder is empty, so no files are affected.','Delete folder',true))return
        await api('projects/'+p.id+'/folder-delete','POST',{name:folder});preferences.delete(p.id);notify('Folder deleted');refresh()
      }
      if(el.dataset.retry){await api('files/'+el.dataset.retry+'/retry','POST',{});refresh()}
      if(el.dataset.manage){
        const f=p.files.find(x=>x.id===el.dataset.manage)!
        const isImage=f.mime.startsWith('image/')||/\.(jpe?g|png|webp|heic|avif)$/i.test(f.name)
        const d=dialog(f.name,'<div class="manage-file">'+(f.preview?(isImage?'<img class="full-media" src="'+mediaPath(f.id,'preview')+'" alt="">':'<video controls playsinline class="full-media" src="'+mediaPath(f.id,'preview')+'"></video>'):'')+'<a class="secondary" download href="'+mediaPath(f.id,'original')+'">'+icon('download')+'Download original · '+bytes(f.bytes)+'</a></div>'+
          '<form class="form" data-rename><label>File name<input name="name" required maxlength="255" value="'+esc(f.name)+'"></label><div class="form-error" role="alert"></div><button class="secondary" type="submit">Rename</button></form>'+
          '<form class="form" data-move><label>Folder<select name="folder">'+p.folders.map(s=>'<option '+(s===f.folder?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label><div class="form-error" role="alert"></div><button class="secondary" type="submit">Move file</button></form>'+
          '<div class="dialog-actions"><button type="button" class="plain danger push-left" data-delete>'+icon('trash',15)+'Delete file</button><button type="button" class="primary" data-close-dialog>Done</button></div>')
        d.querySelector('[data-close-dialog]')!.addEventListener('click',()=>d.close())
        const rename=d.querySelector<HTMLFormElement>('[data-rename]')!,move=d.querySelector<HTMLFormElement>('[data-move]')!
        busyForm(rename,async()=>{await api('files/'+f.id+'/rename','POST',{name:String(new FormData(rename).get('name')).trim()});d.close();notify('File renamed');refresh()})
        busyForm(move,async()=>{await api('files/'+f.id+'/move','POST',{folder:new FormData(move).get('folder')});d.close();notify('File moved');refresh()})
        d.querySelector('[data-delete]')!.addEventListener('click',async()=>{
          d.close()
          if(!await confirmDialog('Delete “'+f.name+'”?','This permanently deletes the original and its previews, and removes it from the gallery. This can’t be undone.','Delete file',true))return
          try{await api('files/'+f.id+'/delete','POST',{});notify('File deleted');refresh()}catch(err){notify(message(err))}
        })
      }
    }catch(e){notify(message(e))}
  }
}
