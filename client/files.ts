import { api, busyForm, bytes, dialog, esc, icon, mediaPath, message, notify } from './ui.ts'
import type { Detail } from './ui.ts'
import { enqueue, queueHTML } from './uploads.ts'
const states:Record<string,string>={ready:'Ready',processing:'Preparing preview',failed:'Preview failed',uploading:'Incomplete — reselect to resume'}
const preferences=new Map<string,string>()
export function fileView(root:HTMLElement,p:Detail,refresh:()=>void){
  let folder=preferences.get(p.id)||'Final Deliverables'
  let search=''
  function render(){
    const files=p.files.filter(f=>f.folder===folder&&f.name.toLowerCase().includes(search.toLowerCase()))
    root.innerHTML='<div class="file-layout"><aside class="folders"><div class="linehead"><b>Folders</b><button class="icon" data-newfolder aria-label="Create folder">'+icon('plus',16)+'</button></div>'+
      p.folders.map(s=>'<button data-folder="'+esc(s)+'" class="'+(s===folder?'selected':'')+'">'+icon('folder',17)+'<span>'+esc(s)+'</span><small>'+p.files.filter(f=>f.folder===s).length+'</small></button>').join('')+'</aside><section class="file-content"><div class="section-title"><h2>'+esc(folder)+'</h2><span class="subtle">'+files.length+' files</span></div><div class="dropzone" tabindex="0" role="button" aria-label="Upload files to '+esc(folder)+'">'+icon('upload',26)+'<b>Drop files here, or <u>browse</u></b><small>Private uploads · Resumable transfer</small></div><input hidden type="file" multiple id="uploads"><div id="upload-queue">'+queueHTML(p.id)+'</div><div class="searchbox file-search">'+icon('search',16)+'<input type="search" value="'+esc(search)+'" placeholder="Find a file…" aria-label="Find a project file"></div><div id="files"></div></section></div>'
    function rows(){
      const matches=p.files.filter(f=>f.folder===folder&&f.name.toLowerCase().includes(search.toLowerCase()))
      root.querySelector('#files')!.innerHTML=matches.length?'<div class="file-rows">'+matches.map(f=>'<div class="file-row"><span class="file-icon">'+(f.poster?'<img alt="" src="'+mediaPath(f.id,'poster')+'">':icon(f.mime.startsWith('video')?'film':'file',21))+'</span><div class="file-info"><b>'+esc(f.name)+'</b><small>'+bytes(f.bytes)+' · '+(states[f.state]||esc(f.state))+'</small></div>'+(f.state==='failed'?'<button data-retry="'+f.id+'" class="plain">Retry preview</button>':'')+(f.state!=='uploading'?'<button class="icon" data-manage="'+f.id+'" aria-label="Manage '+esc(f.name)+'">'+icon('settings',17)+'</button>':'')+'</div>').join('')+'</div>':'<p class="quiet">'+(search?'No matching files.':'Files uploaded to this folder will appear here.')+'</p>'
    }
    rows();root.querySelector<HTMLInputElement>('.file-search input')!.oninput=e=>{search=(e.target as HTMLInputElement).value;rows()}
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
        const d=dialog('Create folder','<form class="form"><label>Folder name<input name="name" required maxlength="80" autofocus></label><div class="form-error" role="alert"></div><button type="submit" class="primary">Create folder</button></form>'),f=d.querySelector('form')!
        busyForm(f,async()=>{const name=String(new FormData(f).get('name')).trim();await api('projects/'+p.id+'/folder','POST',{name});preferences.set(p.id,name);d.close();refresh()})
      }
      if(el.dataset.retry){await api('files/'+el.dataset.retry+'/retry','POST',{});refresh()}
      if(el.dataset.manage){
        const f=p.files.find(x=>x.id===el.dataset.manage)!
        const d=dialog(f.name,'<div class="manage-file">'+(f.preview?(f.mime.startsWith('image/')||/\.(jpe?g|png|webp|heic|avif)$/i.test(f.name)?'<img class="full-media" src="'+mediaPath(f.id,'preview')+'" alt="">':'<video controls playsinline class="full-media" src="'+mediaPath(f.id,'preview')+'"></video>'):'')+'<a class="secondary" download href="'+mediaPath(f.id,'original')+'">'+icon('download')+'Download original · '+bytes(f.bytes)+'</a></div><form class="form"><label>Folder<select name="folder">'+p.folders.map(s=>'<option '+(s===f.folder?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label><div class="form-error" role="alert"></div><button class="primary" type="submit">Save folder</button></form>')
        const form=d.querySelector('form')!;busyForm(form,async()=>{await api('files/'+f.id+'/move','POST',{folder:new FormData(form).get('folder')});d.close();refresh()})
      }
    }catch(e){notify(message(e))}
  }
}
