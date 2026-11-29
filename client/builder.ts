import { api, bytes, dialog, esc, icon, message, notify } from './ui.ts'
import type { Detail } from './ui.ts'
export function builder(root:HTMLElement,p:Detail){
  let draft=structuredClone(p.draft),dirty=false,busy=false
  const file=(id:string)=>p.files.find(f=>f.id===id)
  const options=(values:string[],label:(s:string)=>string,selected='')=>values.map(v=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(label(v))+'</option>').join('')
  const controls=(what:string,i:number,j?:number)=>{
    const index=j??i,len=j===undefined?draft.sections.length:draft.sections[i].items.length,attrs=' data-i="'+i+'"'+(j===undefined?'':' data-j="'+j+'"')
    return '<span class="order-controls"><button class="icon" '+attrs+' data-do="up" aria-label="Move '+what+' up" '+(index===0?'disabled':'')+'>'+icon('up',14)+'</button><button class="icon" '+attrs+' data-do="down" aria-label="Move '+what+' down" '+(index===len-1?'disabled':'')+'>'+icon('down',14)+'</button><button class="icon" '+attrs+' data-do="remove" aria-label="Remove '+what+'">'+icon('close',14)+'</button></span>'
  }
  function render(){
    const included=draft.sections.flatMap(s=>s.items),available=p.files.filter(a=>a.state!=='uploading'&&!included.includes(a.id))
    const videos=included.filter(id=>file(id)?.mime.startsWith('video/')||/\.(mp4|m4v|mov|mxf|mkv|webm|avi|mts|m2ts)$/i.test(file(id)?.name||''))
    root.innerHTML='<div class="builder"><section><div class="section-title"><h2>Gallery content</h2><span class="subtle" id="draft-state">'+(dirty?'Unsaved changes':'Saved draft')+'</span></div><div class="builder-card form"><label>Welcome message<textarea data-message maxlength="2000" rows="3" placeholder="A note for your client…">'+esc(draft.message)+'</textarea></label><label>Featured film<select data-feature><option value="">No featured film</option>'+options(videos,id=>file(id)!.name,draft.featured)+'</select></label></div><div class="section-title"><h2>Sections</h2><button class="plain" data-do="section">'+icon('plus',15)+'Add section</button></div>'+
      draft.sections.map((s,i)=>'<div class="builder-section"><div class="section-row"><input class="section-name" aria-label="Section name" maxlength="80" data-name="'+i+'" value="'+esc(s.name)+'">'+controls('section',i)+'</div>'+
        s.items.map((id,j)=>'<div class="chosen"><span class="file-icon">'+icon(file(id)?.mime.startsWith('video/')?'film':'file',16)+'</span><div><b>'+esc(file(id)?.name)+'</b><small>'+bytes(file(id)?.bytes||0)+'</small></div>'+controls('item',i,j)+'</div>').join('')+
        '<label class="add-file">'+icon('plus',15)+'<select data-add="'+i+'" aria-label="Add a file to '+esc(s.name)+'"><option value="">'+(available.length?'Add a project file…':'No more available files')+'</option>'+options(available.map(a=>a.id),id=>file(id)!.folder+' / '+file(id)!.name)+'</select></label></div>').join('')+'</section>'+
      '<aside class="delivery"><h2>Delivery</h2><span class="status '+(p.published?'live':'')+'">'+(p.published?'Published':'Private draft')+'</span><div class="download-setting"><label class="check-line"><input type="checkbox" data-downloads '+(p.downloads?'checked':'')+'>Allow original downloads</label><small>Applies immediately to the live gallery.</small></div><button data-do="save" class="secondary">Save draft</button><button data-do="preview" class="secondary">'+icon('eye',16)+'Client-view preview</button><button data-do="publish" class="primary">'+icon('layers',16)+(p.published?'Publish changes':'Publish gallery')+'</button>'+
      (p.published?'<div class="share-box"><label>Client link<input readonly value="'+esc(location.origin+'/g/'+p.token)+'"></label><button class="secondary" data-do="copy">'+icon('link',16)+'Copy link</button><div class="share-actions"><button class="plain" data-do="rotate">Replace link</button><button class="plain danger" data-do="unpublish">Unpublish</button></div></div>':'')+'<div class="form-error" role="alert"></div></aside></div>'
  }
  function mark(){dirty=true;const label=root.querySelector('#draft-state');if(label)label.textContent='Unsaved changes'}
  root.oninput=e=>{
    const v=e.target as HTMLInputElement
    if(v.hasAttribute('data-message')){draft.message=v.value;mark()}
    if(v.dataset.name!==undefined){draft.sections[Number(v.dataset.name)].name=v.value;mark()}
  }
  root.onchange=async e=>{
    const el=e.target as HTMLInputElement
    if(el.dataset.add!==undefined&&el.value){draft.sections[Number(el.dataset.add)].items.push(el.value);mark();render()}
    if(el.hasAttribute('data-feature')){draft.featured=el.value;mark()}
    if(el.hasAttribute('data-downloads')){
      el.disabled=true
      try{const v=await api<Detail>('projects/'+p.id+'/downloads','POST',{enabled:el.checked});p.downloads=v.downloads;notify('Download setting saved')}
      catch(e){el.checked=p.downloads;notify(message(e))}finally{el.disabled=false}
    }
  }
  async function persist(action:string){
    p=await api<Detail>('projects/'+p.id+'/'+action,'POST',{draft,revision:p.revision})
    if(action==='draft'||action==='publish'){draft=structuredClone(p.draft);dirty=false}
  }
  async function operate(action:string){
    if(busy)return
    busy=true
    root.setAttribute('inert','')
    try{
      if(action==='save'||action==='preview'){await persist('draft');if(action==='preview'){location.assign('/?preview='+p.id);return}notify('Draft saved')}
      else {await persist(action);notify(action==='publish'?'Gallery published':action==='rotate'?'New link is ready':'Gallery unpublished')}
      render()
    }catch(e){root.querySelector('.form-error')!.textContent=message(e)}finally{busy=false;root.removeAttribute('inert')}
  }
  root.onclick=async e=>{
    const b=(e.target as Element).closest<HTMLElement>('[data-do]');if(!b||busy)return
    const action=b.dataset.do!,i=Number(b.dataset.i),j=b.dataset.j===undefined?undefined:Number(b.dataset.j)
    if(action==='copy'){
      try{await navigator.clipboard.writeText(location.origin+'/g/'+p.token);notify('Gallery link copied')}
      catch{const field=root.querySelector<HTMLInputElement>('.share-box input')!;field.select();notify('Link selected. Copy it to share.')};return
    }
    if(action==='rotate'||action==='unpublish'){
      const d=dialog(action==='rotate'?'Replace this share link?':'Unpublish this gallery?','<p>The current client link will stop working immediately.</p><div class="dialog-actions"><button class="secondary" data-cancel>Cancel</button><button class="primary" data-yes>'+(action==='rotate'?'Replace link':'Unpublish')+'</button></div>')
      d.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close());d.querySelector('[data-yes]')!.addEventListener('click',()=>{d.close();void operate(action)});return
    }
    if(['save','preview','publish'].includes(action)){await operate(action);return}
    if(action==='section')draft.sections.push({name:'New section',items:[]})
    else{
      const list=j===undefined?draft.sections:draft.sections[i].items,idx=j??i
      if(action==='remove')list.splice(idx,1)
      else{
        const next=idx+(action==='up'?-1:1)
        if(next<0||next>=list.length)return
        if(j===undefined)[draft.sections[idx],draft.sections[next]]=[draft.sections[next],draft.sections[idx]]
        else{const a=draft.sections[i].items;[a[idx],a[next]]=[a[next],a[idx]]}
      }
    }
    if(!draft.sections.some(s=>s.items.includes(draft.featured)))draft.featured=''
    mark();render()
  }
  render()
}
