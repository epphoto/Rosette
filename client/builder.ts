import { DEMO, api, confirmDialog, copyLink, dialog, esc, icon, mediaPath, message, notify, onLeave } from './ui.ts'
import type { Asset, Detail, Draft } from './ui.ts'
import { steps } from './studio.ts'
import { addable, changeList, kindOf, summarize, versionLine } from './versions.ts'
const isVideo=(f?:Asset)=>!!f&&(f.mime.startsWith('video/')||/\.(mp4|m4v|mov|mxf|mkv|webm|avi|mts|m2ts)$/i.test(f.name))
const isPhoto=(f?:Asset)=>!!f&&!isVideo(f)&&(f.mime.startsWith('image/')||/\.(png|webp|jpe?g|heic|avif|tiff?|gif)$/i.test(f.name))
const isVertical=(f?:Asset)=>!!f&&f.height>f.width&&f.width>0
const thumb=(f?:Asset)=>f?.poster?'<img alt="" src="'+mediaPath(f.id,'poster')+'">':'<span class="tile-blank">'+icon(isVideo(f)?'film':'image',22)+'</span>'
const same=(a:Draft|null,b:Draft)=>!!a&&JSON.stringify(a)===JSON.stringify(b)

export function builder(root:HTMLElement,p:Detail,review=false){
  let draft=structuredClone(p.draft),dirty=false,busy=false,saving=false,timer=0,saveText='All changes saved'
  let lastUndo:(()=>void)|null=null
  // A new or untouched gallery (never published, nothing placed, no custom section names) gets sections that fit its
  // files: Photos for a photo set, the film sections for video, both for a mix. Anything the creator has touched is kept.
  const LEGACY='["Highlight Film","Social Clips"]'
  const untouched=!p.published&&!draft.message&&!draft.featured&&!draft.coverFile&&draft.sections.every(s=>!s.items.length)&&(!draft.sections.length||JSON.stringify(draft.sections.map(s=>s.name))===LEGACY)
  const ready=()=>p.files.filter(a=>a.state!=='uploading')
  if(untouched){
    const r=ready(),video=r.some(isVideo),photo=r.some(isPhoto)
    draft.sections=video&&photo?[{name:'Films',items:[]},{name:'Photos',items:[]}]:video?[{name:'Highlight Film',items:[]},{name:'Social Clips',items:[]}]:photo?[{name:'Photos',items:[]}]:r.length?[{name:'Files',items:[]}]:[]
  }
  // The first step's action, at the top: place every ready file at once (videos to the film sections, photos to Photos).
  function addAll(only?:string[]){
    const included=new Set(draft.sections.flatMap(s=>s.items)),left=ready().filter(f=>!included.has(f.id)&&(!only||only.includes(f.id)))
    if(!draft.sections.length)draft.sections.push({name:'Gallery',items:[]})
    const at=(name:string,fallback:number)=>{const i=draft.sections.findIndex(s=>s.name===name);return i<0?fallback:i}
    for(const f of left){
      const i=isVideo(f)?(isVertical(f)?at('Social Clips',at('Films',0)):at('Highlight Film',at('Films',0))):isPhoto(f)?at('Photos',draft.sections.length-1):at('Files',draft.sections.length-1)
      draft.sections[i].items.push(f.id)
    }
    return left.length
  }
  function startCard(available:Asset[]){
    if(itemCount())return ''
    if(!available.length)return '<div class="builder-start"><div><h2>Upload files first</h2><p>This gallery is empty and the project has no files yet. Upload your photos or films, then come back to place them.</p></div><div class="builder-start-actions"><a class="primary" href="#project/'+p.id+'/files">'+icon('upload',16)+'Upload files</a></div></div>'
    const photos=available.filter(isPhoto).length,videos=available.filter(isVideo).length,n=available.length
    const noun=photos===n?(n===1?'photo':'photos'):videos===n?(n===1?'video':'videos'):(n===1?'file':'files')
    return '<div class="builder-start"><div><h2>Build the gallery</h2><p>'+n+' '+noun+' ready in this project. Add them all, or choose the ones to send.</p></div><div class="builder-start-actions"><button class="primary" data-do="add-all">'+icon('plus',16)+(n===1?'Add the '+noun:'Add all '+n+' '+noun)+'</button><button class="secondary" data-pick="-1">Choose '+noun.replace(/^(photo|video|file)$/,'$1s')+'</button></div></div>'
  }
  const file=(id:string)=>p.files.find(f=>f.id===id)
  const itemCount=()=>draft.sections.reduce((n,s)=>n+s.items.length,0)
  const announce=(text:string)=>{const el=root.querySelector('[data-announce]');if(el){el.textContent='';setTimeout(()=>{el.textContent=text},30)}}
  const sectionControls=(i:number)=>'<span class="order-controls"><button class="icon" data-i="'+i+'" data-do="up" aria-label="Move section '+esc(draft.sections[i].name)+' up" '+(i===0?'disabled':'')+'>'+icon('up',15)+'</button><button class="icon" data-i="'+i+'" data-do="down" aria-label="Move section '+esc(draft.sections[i].name)+' down" '+(i===draft.sections.length-1?'disabled':'')+'>'+icon('down',15)+'</button><button class="icon" data-i="'+i+'" data-do="remove" aria-label="Remove section '+esc(draft.sections[i].name)+'">'+icon('close',15)+'</button></span>'
  // One tile per item: the poster frame is the item. Controls sit on the tile; arrows and "Move to" are the keyboard path for drag.
  // With downloads off, a file needs a finished preview for the client to see it at all (the server refuses to publish otherwise).
  function notViewable(f:ReturnType<typeof file>){return !!f&&!p.downloads&&!(f.state==='ready'&&(f.preview||f.poster))}
  function tile(id:string,i:number,j:number){
    const f=file(id),len=draft.sections[i].items.length,featured=draft.featured===id,cover=draft.coverFile===id,name=esc(f?.name||'Missing file')
    return '<li class="tile'+(featured?' is-featured':'')+(isVertical(f)?' is-vertical':'')+'" draggable="true" data-drag-i="'+i+'" data-drag-j="'+j+'"><div class="tile-art">'+thumb(f)+(isVideo(f)?'<span class="tile-kind">'+icon('play',10)+(isVertical(f)?'Vertical':'Video')+'</span>':'')+(notViewable(f)?(f!.state==='processing'?'<span class="tile-attention" title="Preview still being prepared. With downloads off, wait for it before publishing">Preparing…</span>':'<span class="tile-attention" title="No preview: turn on downloads or remove this file">No preview</span>'):'')+(p.hearts?.includes(id)?'<span class="tile-loved" title="Your client loved this">'+icon('heart',12)+'</span>':'')+(featured||cover?'<span class="tile-badge">'+(featured&&cover?'Featured · Cover':featured?'Featured film':'Cover')+'</span>':'')+'</div>'+
      '<div class="tile-meta"><b title="'+name+'">'+name+'</b><span class="tile-tools">'+
      (isVideo(f)?'<button class="icon" data-feature="'+esc(id)+'" aria-pressed="'+featured+'" aria-label="'+(featured?'Featured film. Click to unset':'Make '+name+' the featured film')+'" title="'+(featured?'Featured film':'Make featured film')+'">'+icon('flag',14)+'</button>':'')+
      (f?.poster?'<button class="icon" data-cover="'+esc(id)+'" aria-pressed="'+cover+'" aria-label="'+(cover?'Cover photo. Click to unset':'Use '+name+' as the cover photo')+'" title="'+(cover?'Cover photo':'Use as cover')+'">'+icon('image',14)+'</button>':'')+
      '<button class="icon" data-i="'+i+'" data-j="'+j+'" data-do="up" aria-label="Move '+name+' earlier" title="Move earlier" '+(j===0?'disabled':'')+'>'+icon('left',14)+'</button><button class="icon" data-i="'+i+'" data-j="'+j+'" data-do="down" aria-label="Move '+name+' later" title="Move later" '+(j===len-1?'disabled':'')+'>'+icon('right',14)+'</button>'+
      (draft.sections.length>1?'<button class="icon" data-i="'+i+'" data-j="'+j+'" data-do="moveto" aria-label="Move '+name+' to another section" title="Move to section">'+icon('move',14)+'</button>':'')+
      '<button class="icon" data-i="'+i+'" data-j="'+j+'" data-do="remove" aria-label="Remove '+name+' from the gallery" title="Remove">'+icon('close',14)+'</button></span></div></li>'
  }
  // Cover position: the whole photo, with the part the banner shows left bright. Drag the frame (or use the arrow keys)
  // to choose what clients see. The banner is about twice as wide as it is tall, so only one direction ever moves.
  const BANNER=2
  function coverAxis(f:Asset){const r=(f.width||4)/(f.height||3);return r<BANNER?{axis:'y' as const,size:r/BANNER}:{axis:'x' as const,size:BANNER/r}}
  function coverPosition(){
    const f=draft.coverFile?file(draft.coverFile):undefined
    if(!f?.poster)return ''
    const {axis,size}=coverAxis(f),pos=draft.coverFocus?.[axis]??50
    if(size>=0.98)return ''
    return '<div class="cover-position"><span class="cover-position-label" id="cover-position-label">Cover position</span><div class="cover-frame" style="aspect-ratio:'+(f.width||4)+' / '+(f.height||3)+';width:min(100%,420px,'+Math.round(320*(f.width||4)/(f.height||3))+'px)" data-cover-frame><img src="'+mediaPath(f.id,'poster')+'" alt="" draggable="false"><div class="cover-crop" data-axis="'+axis+'" role="slider" tabindex="0" aria-labelledby="cover-position-label" aria-orientation="'+(axis==='y'?'vertical':'horizontal')+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pos+'" aria-valuetext="'+coverText(axis,pos)+'" style="'+cropStyle(axis,size,pos)+'"></div></div><small>Drag the bright frame to choose what shows in the banner. Phones show a taller slice around the same spot.</small></div>'
  }
  function cropStyle(axis:'x'|'y',size:number,pos:number){const start=(1-size)*pos;return axis==='y'?'top:'+start+'%;height:'+size*100+'%;left:0;right:0':'left:'+start+'%;width:'+size*100+'%;top:0;bottom:0'}
  function coverText(axis:'x'|'y',pos:number){const p=Math.round(pos);return p<=5?(axis==='y'?'Top':'Left'):p>=95?(axis==='y'?'Bottom':'Right'):p>=45&&p<=55?'Centre':(axis==='y'?(p<50?'Upper part':'Lower part'):(p<50?'Left side':'Right side'))+' ('+p+'%)'}
  function setCover(pos:number,save:boolean){
    const f=draft.coverFile?file(draft.coverFile):undefined,crop=root.querySelector<HTMLElement>('.cover-crop')
    if(!f||!crop)return
    const {axis,size}=coverAxis(f),v=Math.round(Math.min(100,Math.max(0,pos))*10)/10
    draft.coverFocus={x:axis==='x'?v:50,y:axis==='y'?v:50}
    crop.setAttribute('style',cropStyle(axis,size,v));crop.setAttribute('aria-valuenow',String(v));crop.setAttribute('aria-valuetext',coverText(axis,v))
    if(save)mark()
  }
  root.addEventListener('pointerdown',e=>{
    const frame=(e.target as Element).closest<HTMLElement>('[data-cover-frame]'),f=draft.coverFile?file(draft.coverFile):undefined
    if(!frame||!f||e.button!==0)return
    e.preventDefault()
    const {axis,size}=coverAxis(f),crop=frame.querySelector<HTMLElement>('.cover-crop')!
    // Grab the frame where it was pressed (or centre it on the press point, outside it), then follow the pointer.
    const box=frame.getBoundingClientRect(),at=(ev:PointerEvent)=>axis==='y'?(ev.clientY-box.top)/box.height:(ev.clientX-box.left)/box.width
    const pos0=draft.coverFocus?.[axis]??50,start0=(1-size)*pos0/100
    const grab=e.target===crop?at(e)-start0:size/2
    const move=(ev:PointerEvent)=>setCover((at(ev)-grab)/(1-size)*100,false)
    move(e);crop.focus({preventScroll:true});frame.classList.add('dragging');frame.setPointerCapture(e.pointerId)
    frame.addEventListener('pointermove',move)
    frame.addEventListener('pointerup',()=>{frame.removeEventListener('pointermove',move);frame.classList.remove('dragging');mark();announce('Cover position: '+(crop.getAttribute('aria-valuetext')||''))},{once:true})
  })
  root.addEventListener('keydown',e=>{
    const crop=(e.target as Element).closest?.('.cover-crop') as HTMLElement|null
    if(!crop)return
    const axis=crop.dataset.axis as 'x'|'y',step=e.shiftKey?10:2,now=draft.coverFocus?.[axis]??50
    const back=axis==='y'?'ArrowUp':'ArrowLeft',fwd=axis==='y'?'ArrowDown':'ArrowRight'
    const next=e.key===back?now-step:e.key===fwd?now+step:e.key==='Home'?0:e.key==='End'?100:null
    if(next===null)return
    e.preventDefault();setCover(next,true)
  })
  // Closing date. The browser sends the end of the chosen day in the creator's own time zone.
  const today=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)}
  const plusDays=(n:number)=>{const d=new Date();d.setDate(d.getDate()+n);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10)}
  const longDate=(day:string)=>new Date(day+'T12:00:00').toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'})
  // The closing date and the reminder are separate: the date governs the link; the reminder needs an address.
  // A reminder is only promised when there is one to send it to (typed here, else the linked client's).
  // What happened to the last reminder email: sent, still being retried, or given up on (with the provider's reason).
  function delivery(){
    const e=p.emails.find(x=>x.kind==='closing');if(!e)return ''
    const when=(ms:number)=>new Date(ms).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
    const text=e.status==='sent'?'Last reminder sent to <b>'+esc(e.to)+'</b> on '+when(e.at)+'.'
      :e.status==='retrying'?'The reminder to <b>'+esc(e.to)+'</b> didn’t go through. Rosette will try again around '+when(e.at)+'.'
      :e.status==='failed'?'The reminder to <b>'+esc(e.to)+'</b> couldn’t be sent after '+e.attempts+' tries. Send your client a note yourself.'
      :e.status==='queued'?'A reminder to <b>'+esc(e.to)+'</b> is about to go out.':''
    return text?'<small class="reminder-status'+(e.status==='failed'||e.status==='retrying'?' warn':'')+'" role="status">'+text+'</small>':''
  }
  // When the reminders actually go out, from the time left and what's already been sent. A date set less than a week
  // away gets one reminder straight away rather than none (the worker sends within a few minutes of publishing).
  function schedule(){
    const left=p.expiresAt-Date.now(),DAY=86400000,soon=p.published?'within a few minutes':'when you publish'
    if(!p.expiresAt||left>7*DAY)return 'a week before and the day before'
    if(left>1.5*DAY)return p.reminded>=1?'again the day before (the week-out reminder already went)':soon+', and again the day before'
    return p.reminded>=2?'nothing more: the last-day reminder already went':'a last-day reminder '+soon
  }
  function expirySetting(){
    const on=!!p.expires,email=p.reminderEmail||p.clientEmail,fromClient=!p.reminderEmail&&!!p.clientEmail
    const when=p.published?'Saving a date applies to the live link right away.':'The date applies once you publish.'
    // Several contacts and none on the job: Rosette doesn't guess; the creator picks one (the list offers them).
    const choose=!email&&p.recipients.length>1
    const reminder=p.expired?'':email?'Reminder: Rosette emails <b>'+esc(email)+'</b>'+(fromClient?' (the job’s contact)':'')+' '+schedule()+'.':choose?'<b>No reminder will be sent</b> until you choose who gets it: this client has '+p.recipients.length+' contacts.':'<b>No reminder will be sent</b>: add your client’s email to send one.'+(p.clientId?'':' This project isn’t linked to a client record.')+' The link still closes on the date.'
    return '<div class="expiry-setting"><label class="check-line"><input type="checkbox" data-expiry-on '+(on?'checked':'')+'>Close the link on a date</label>'+
      (on?'<div class="expiry-fields"><label>Last day<input type="date" data-expiry-day min="'+plusDays(1)+'" value="'+esc(p.expires)+'"></label><label>Reminder email<input type="email" data-expiry-email placeholder="client@email.com" value="'+esc(email)+'" autocomplete="off"'+(p.recipients.length?' list="reminder-contacts"':'')+'></label>'+(p.recipients.length?'<datalist id="reminder-contacts">'+p.recipients.map(r=>'<option value="'+esc(r.email)+'">'+esc(r.name)+'</option>').join('')+'</datalist>':'')+'</div><small>'+(p.expired?'<b>Closed on '+esc(longDate(p.expires))+'.</b> Pick a later date to reopen it.':'Closes at the end of '+esc(longDate(p.expires))+'. '+when)+'</small><small class="reminder-line'+(email||p.expired?'':' warn')+'">'+reminder+'</small>'+delivery():'<small>Off: the link stays open until you unpublish it. If you set a date, Rosette can email your client before it closes.</small>')+'</div>'
  }
  async function saveExpiry(day:string,email:string){
    const at=day?new Date(day+'T23:59:59.999').getTime():null
    p=await api<Detail>('projects/'+p.id+'/expiry','POST',{day,at,email})
  }
  // What the client said back: loved photos (handy as album or print picks) and their notes.
  function replies(){
    if(!p.published&&!p.hearts.length&&!p.notes.length)return ''
    const lovedFiles=p.hearts.map(file).filter((f):f is Asset=>!!f),who=p.client||'Your client'
    if(!lovedFiles.length&&!p.notes.length)return '<div class="client-replies"><h3>'+icon('heart',15)+'Client replies</h3><small>When '+esc(who)+' hearts photos or sends a note, it shows up here and we email you.</small></div>'
    const when=(t:number)=>new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'})
    return '<div class="client-replies"><h3>'+icon('heart',15)+'Client replies</h3>'+
      (lovedFiles.length?'<p class="loved-line"><b>'+esc(who)+' loved '+lovedFiles.length+' photo'+(lovedFiles.length===1?'':'s')+'</b></p><div class="loved-strip">'+lovedFiles.slice(0,8).map(f=>'<span title="'+esc(f.name)+'">'+thumb(f)+'</span>').join('')+(lovedFiles.length>8?'<span class="loved-more">+'+(lovedFiles.length-8)+'</span>':'')+'</div><button class="plain" data-do="copy-loved">'+icon('note',14)+'Copy file names</button>':'')+
      p.notes.slice(0,5).map(n=>'<blockquote class="client-reply">'+(n.label?'<b>'+esc(n.label)+'</b>':'')+(n.message?'<p>'+esc(n.message)+'</p>':'')+'<small>'+esc(n.name||who)+' · '+when(n.created)+'</small></blockquote>').join('')+'</div>'
  }
  function liveState(){
    if(!p.published)return {cls:'',text:'Private draft',note:'Only you can see this gallery until you publish it.'}
    if(p.expired)return {cls:'',text:'Closed',note:'The client link stopped working on '+longDate(p.expires)+'.'}
    if(!dirty&&same(p.live,draft))return {cls:'live',text:'Live · up to date',note:'Your client sees exactly this version.'}
    return {cls:'pending',text:'Live · unpublished changes',note:'Your client still sees the last published version until you publish.'}
  }
  // What the client link opens next to what the builder holds, from the unsaved draft as the creator edits.
  const kinds=new Map(p.files.map(f=>[f.id,kindOf(f.mime,f.name)]))
  const versions=()=>versionLine(summarize(p.published?p.live:null,draft,id=>kinds.get(id)||'file'))
  // Review changes: what the client will see differently after publishing, named file by file.
  const infoOf=(id:string)=>{const f=p.files.find(x=>x.id===id);return f?{name:f.name,kind:kinds.get(id)||'file' as const}:undefined}
  const changeLines=()=>p.published&&p.live&&!upToDate()?changeList(p.live,draft,infoOf):[]
  function changesHTML(){
    const lines=changeLines()
    if(!p.published||upToDate())return ''
    return '<h2 tabindex="-1">What publishing will change</h2><p class="changes-lede">Your client’s link opens the last published version until you publish. Download and expiry settings aren’t listed here: they already apply to the live link.</p>'+
      (lines.length?'<ul class="change-list">'+lines.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul>':'<p class="changes-lede">Small edits only, nothing your client would notice.</p>')+
      '<div class="changes-actions"><button data-do="preview" class="secondary small">'+icon('eye',15)+'Preview draft</button><a class="secondary small" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">'+icon('external',15)+'Open live gallery</a><button data-do="publish" class="primary small" '+(itemCount()?'':'disabled')+'>'+icon('layers',15)+'Publish changes</button></div>'
  }
  const publishedText=()=>p.publishedAt?'Changes published '+new Date(p.publishedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'.':''
  const upToDate=()=>p.published&&!dirty&&same(p.live,draft)
  const waiting=()=>draft.sections.flatMap(s=>s.items).map(file).filter(notViewable).length
  const publishHint=()=>!itemCount()?'Add at least one file to a section to publish.':upToDate()?'Nothing new to publish.':!p.downloads&&waiting()?(waiting()===1?'One file is':waiting()+' files are')+' marked in the sections: with downloads off, every file needs a finished preview before you publish.':!p.downloads?'Downloads are off: your client can watch but not download originals.':''
  let focusAfter=''
  // The phone bar: status and what the link opens, then the one action for now (publish, or copy an up-to-date link).
  function barHTML(){
    const st=liveState()
    return '<span class="delivery-bar-text"><span class="status '+st.cls+'">'+st.text+'</span><small data-versions>'+esc(versions())+'</small></span>'+(p.published&&upToDate()?'<button data-do="copy" class="secondary small">'+icon('link',14)+'Copy link</button>':'<button data-do="publish" class="primary small" '+(!itemCount()||upToDate()?'disabled':'')+'>'+(p.published?'Publish changes':'Publish gallery')+'</button>')
  }
  function render(){
    const included=draft.sections.flatMap(s=>s.items),available=p.files.filter(a=>addable(a)&&!included.includes(a.id))
    const st=liveState(),blocked=!itemCount()||upToDate(),label=p.published?'Publish changes':'Publish gallery',previewLabel=p.published&&!upToDate()?'Preview draft':'Preview as client'
    // Guidance only where it applies: the featured film once there's a video placed, the cover once there's a frame to use.
    const placed=included.map(file),hasVideo=placed.some(isVideo),hasFrame=placed.some(f=>f?.poster)
    if(!draft.sections.length&&available.length)draft.sections.push({name:'Gallery',items:[]})
    root.innerHTML='<div class="builder"><section><div class="changes-card" id="changes" data-changes'+(changesHTML()?'':' hidden')+'>'+changesHTML()+'</div>'+startCard(available)+'<div class="section-title"><h2>Gallery content</h2></div><div class="builder-card form"><label>Welcome message<textarea data-message maxlength="2000" rows="3" placeholder="A note for your client…">'+esc(draft.message)+'</textarea></label>'+(hasVideo||draft.featured?'<p class="feature-hint">'+icon('flag',14)+' '+(draft.featured?'Featured film: <b>'+esc(file(draft.featured)?.name)+'</b>. It opens the gallery in the large player.':'Pick a featured film with the flag on any video tile. It opens the gallery in the large player.')+'</p>':'')+(hasFrame||draft.coverFile?'<p class="feature-hint">'+icon('image',14)+' '+(draft.coverFile&&file(draft.coverFile)?'Cover photo: <b>'+esc(file(draft.coverFile)?.name)+'</b>. It fills the banner at the top of the gallery.':'Pick a cover photo with the picture button on any tile. It fills the banner at the top of the gallery.')+'</p>':'')+coverPosition()+'</div>'+
      '<div class="section-title"><h2>Sections</h2><button class="plain" data-do="section">'+icon('plus',15)+'Add section</button></div>'+
      draft.sections.map((s,i)=>'<div class="builder-section"><div class="section-row"><label class="section-name-wrap">'+icon('edit',14)+'<input class="section-name" aria-label="Name of section '+(i+1)+' of '+draft.sections.length+'" maxlength="80" data-name="'+i+'" value="'+esc(s.name)+'"></label><span class="subtle">'+s.items.length+'</span>'+sectionControls(i)+'</div>'+
        '<ul class="tile-grid" data-list="'+i+'">'+s.items.map((id,j)=>tile(id,i,j)).join('')+'<li class="tile tile-add"><button class="add-file" data-pick="'+i+'" '+(available.length?'':'disabled')+'>'+icon('plus',18)+'<span>'+(available.length?'Add files':'All files added')+'</span></button></li></ul></div>').join('')+'</section>'+
      // One status, in one place: what the client sees, plus whether the draft is saved.
      '<aside class="delivery" id="delivery"><h2 tabindex="-1">Delivery</h2><span class="status '+st.cls+'">'+st.text+'</span><p class="version-line" data-versions>'+esc(versions())+'</p><span class="sr-only" aria-live="polite" data-announce></span>'+
      // Draft content: edits save as a private draft and reach the client only when published.
      '<div class="delivery-group"><h3>Draft content</h3><p class="delivery-note">'+st.note+' <span class="save-state" id="draft-state">'+esc(saveText)+'</span> <span class="save-state" data-published>'+esc(publishedText())+'</span></p>'+
      '<button data-do="preview" class="secondary">'+icon('eye',16)+'<span data-preview-label>'+previewLabel+'</span></button><button data-do="publish" class="primary" '+(blocked?'disabled':'')+'>'+icon('layers',16)+label+'</button><p class="delivery-hint" data-hint>'+publishHint()+'</p></div>'+
      // Live link settings: these change what the shared link allows, without publishing the draft.
      '<div class="delivery-group"><h3>'+(p.published?'Live link settings':'Link settings')+'</h3><p class="delivery-note">'+(p.published?'These apply to the link your client already has, right away. They don’t publish your draft.':'These take effect when you first publish.')+'</p>'+
      (p.published?'<div class="share-box"><label>Client link<input readonly value="'+esc(location.origin+'/g/'+p.token)+'"></label><div class="share-actions"><button class="secondary small" data-do="copy">'+icon('link',14)+'Copy link</button><a class="secondary small" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">'+icon('external',14)+'Open live gallery</a></div></div>':'')+
      '<div class="download-setting"><label class="check-line"><input type="checkbox" data-downloads '+(p.downloads?'checked':'')+'>Allow original downloads</label><small>'+(p.published?(p.downloads?'Anyone with this link can download originals and the full archive.':'Viewing only: originals and Download all are blocked.')+' Changes take effect immediately.':'Off by default. Takes effect when you first publish.')+'</small></div>'+expirySetting()+
      (p.published?'<details class="manage-link"><summary>Manage link</summary><div class="manage-row"><div><b>Replace link</b><small>Makes a new link. The current link stops working right away; send the new one to your client.</small></div><button class="secondary small" data-do="rotate">Replace link</button></div><div class="manage-row"><div><b>Unpublish</b><small>Takes the gallery offline. The current link stops working; your draft and files stay.</small></div><button class="secondary small danger-text" data-do="unpublish">Unpublish</button></div></details>':'')+'</div>'+
      replies()+'<div class="form-error" role="alert"></div></aside>'+
      '<div class="delivery-bar">'+barHTML()+'</div></div>'
    refreshSteps()
    // The sticky phone bar steps aside while the full Delivery panel is on screen.
    const panel=root.querySelector('#delivery'),bar=root.querySelector<HTMLElement>('.delivery-bar')
    if(panel&&bar&&'IntersectionObserver' in window)new IntersectionObserver(([e])=>bar.classList.toggle('tucked',e.isIntersecting)).observe(panel)
    if(focusAfter){root.querySelector<HTMLElement>(focusAfter)?.focus();focusAfter=''}
  }
  // Keep the project header's delivery steps in step with the builder.
  function refreshSteps(){const wrap=root.parentElement?.querySelector('.steps-wrap');if(wrap)wrap.innerHTML=steps({...p,draft},'gallery',!upToDate()&&p.published)}
  function setSave(text:string){saveText=text;const label=root.querySelector('#draft-state');if(label)label.textContent=text}
  function syncStatus(){
    const st=liveState()
    root.querySelectorAll('.delivery .status').forEach(el=>{el.className='status '+st.cls;el.textContent=st.text})
    const bar=root.querySelector('.delivery-bar');if(bar&&!bar.contains(document.activeElement))bar.innerHTML=barHTML()
    const note=root.querySelector('.delivery-note');if(note)note.firstChild!.textContent=st.note+' '
    const hint=root.querySelector('[data-hint]');if(hint)hint.textContent=publishHint()
    root.querySelectorAll('[data-versions]').forEach(el=>el.textContent=versions())
    const ch=root.querySelector<HTMLElement>('[data-changes]')
    if(ch&&!ch.contains(document.activeElement)){const html=changesHTML();ch.hidden=!html;ch.innerHTML=html}
    const pl=root.querySelector('[data-preview-label]');if(pl)pl.textContent=p.published&&!upToDate()?'Preview draft':'Preview as client'
    root.querySelectorAll<HTMLButtonElement>('[data-do=publish]').forEach(b=>b.disabled=!itemCount()||upToDate())
    refreshSteps()
  }
  // Autosave: edits save themselves shortly after the creator stops.
  function mark(){dirty=true;setSave('Saving soon…');clearTimeout(timer);timer=window.setTimeout(()=>void autosave(),1200);syncStatus()}
  async function autosave(){
    if(!dirty||saving||busy)return
    saving=true;setSave('Saving…')
    const snapshot=JSON.stringify(draft)
    try{
      p=await api<Detail>('projects/'+p.id+'/draft','POST',{draft,revision:p.revision})
      if(JSON.stringify(draft)===snapshot){dirty=false;setSave('Draft saved.')}else{saving=false;void autosave();return}
      syncStatus()
    }catch(e){setSave('Not saved: '+message(e));announce('Draft not saved. '+message(e))}finally{saving=false}
  }
  // Leaving the builder flushes any pending save, and both page listeners go with the view.
  const unload=(e:BeforeUnloadEvent)=>{if(dirty){void autosave();e.preventDefault()}}
  const onKey=(e:KeyboardEvent)=>{
    if(!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='z'||e.shiftKey||!lastUndo)return
    const t=e.target as HTMLElement|null;if(t?.closest?.('input,textarea'))return
    e.preventDefault();const run=lastUndo;lastUndo=null;document.getElementById('toast')?.setAttribute('hidden','');run()
  }
  // The router calls this before any other view replaces the builder (a link, Back, or a refresh of this one). It waits
  // for a save already in flight, then saves what's left with the revision that save returned, and removes the page
  // listeners. A save that fails says so instead of vanishing.
  onLeave(async()=>{
    window.removeEventListener('beforeunload',unload);document.removeEventListener('keydown',onKey)
    clearTimeout(timer)
    while(saving||busy)await new Promise(r=>setTimeout(r,50))
    if(!dirty)return
    try{p=await api<Detail>('projects/'+p.id+'/draft','POST',{draft,revision:p.revision});dirty=false}
    catch(e){notify('Your last gallery change wasn’t saved: '+message(e))}
  })
  window.addEventListener('beforeunload',unload)
  document.addEventListener('keydown',onKey)

  root.oninput=e=>{
    const v=e.target as HTMLInputElement
    if(v.hasAttribute('data-message')){draft.message=v.value;mark()}
    if(v.dataset.name!==undefined){draft.sections[Number(v.dataset.name)].name=v.value;mark()}
  }
  root.onchange=async e=>{
    const el=e.target as HTMLInputElement
    if(el.hasAttribute('data-expiry-on')||el.hasAttribute('data-expiry-day')||el.hasAttribute('data-expiry-email')){
      const wrap=root.querySelector<HTMLElement>('.expiry-setting')!,on=wrap.querySelector<HTMLInputElement>('[data-expiry-on]')!.checked
      const dayBox=wrap.querySelector<HTMLInputElement>('[data-expiry-day]'),mailBox=wrap.querySelector<HTMLInputElement>('[data-expiry-email]')
      // Turning it on proposes a month out; the creator adjusts from there.
      const day=on?(dayBox?.value||plusDays(30)):'',mail=on?(mailBox?.value.trim()??(p.reminderEmail||p.clientEmail)):''
      if(mailBox&&mail&&!mailBox.checkValidity()){notify('Enter a valid email for the reminder.');return}
      if(on&&day<=today()){notify('Pick a date after today.');if(dayBox)dayBox.value=p.expires;return}
      wrap.setAttribute('inert','')
      try{await saveExpiry(day,mail===p.clientEmail&&!p.reminderEmail?'':mail);notify(day?'Link closes at the end of '+longDate(day):'The link stays open');focusAfter=el.hasAttribute('data-expiry-on')?'[data-expiry-on]':'[data-expiry-'+(el.hasAttribute('data-expiry-day')?'day':'email')+']';render()}
      catch(err){notify(message(err));render()}
      return
    }
    if(el.hasAttribute('data-downloads')){
      el.disabled=true
      try{const v=await api<Detail>('projects/'+p.id+'/downloads','POST',{enabled:el.checked});p.downloads=v.downloads;notify(p.downloads?'Clients can download originals':'Original downloads turned off');syncStatus()}
      catch(e){el.checked=p.downloads;notify(message(e))}finally{el.disabled=false}
    }
  }
  // Media picker: poster frames, grouped by folder, several at once.
  function pick(section:number){
    const included=draft.sections.flatMap(s=>s.items),available=p.files.filter(a=>addable(a)&&!included.includes(a.id))
    const folders=[...new Set(available.map(f=>f.folder))]
    // section -1: the first-step picker, which sorts what's chosen into the right sections like "Add all".
    const d=dialog(section<0?'Choose files for the gallery':'Add files to '+draft.sections[section].name,'<form class="picker">'+folders.map(fo=>{const list=available.filter(f=>f.folder===fo);return '<fieldset><legend><span>'+esc(fo)+'</span><button type="button" class="plain" data-all="'+esc(fo)+'">Select all '+list.length+'</button></legend><div class="pick-grid">'+list.map(f=>'<label class="pick-item"><input type="checkbox" name="pick" value="'+esc(f.id)+'" data-folder="'+esc(fo)+'"><span class="pick-thumb">'+thumb(f)+(isVideo(f)?'<i>'+icon('play',11)+'</i>':'')+'</span><span class="pick-name">'+esc(f.name)+'</span></label>').join('')+'</div></fieldset>'}).join('')+
      '<div class="dialog-actions"><span class="subtle" data-count>0 selected</span><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="primary" disabled>Add files</button></div></form>')
    d.classList.add('wide-modal')
    const f=d.querySelector<HTMLFormElement>('form')!,submit=f.querySelector<HTMLButtonElement>('[type=submit]')!
    const update=()=>{const n=f.querySelectorAll('input:checked').length;f.querySelector('[data-count]')!.textContent=n+' selected';submit.disabled=!n;submit.textContent=n?'Add '+n+' file'+(n===1?'':'s'):'Add files'}
    f.addEventListener('change',update)
    f.querySelectorAll<HTMLButtonElement>('[data-all]').forEach(b=>b.addEventListener('click',()=>{const boxes=[...f.querySelectorAll<HTMLInputElement>('input[data-folder="'+CSS.escape(b.dataset.all!)+'"]')],on=!boxes.every(x=>x.checked);boxes.forEach(x=>x.checked=on);update()}))
    f.querySelector('[data-cancel]')!.addEventListener('click',()=>d.close())
    let added=0
    f.addEventListener('submit',e=>{e.preventDefault();const ids=[...f.querySelectorAll<HTMLInputElement>('input:checked')].map(x=>x.value);if(section<0)addAll(ids);else draft.sections[section].items.push(...ids);added=ids.length;d.close()})
    d.addEventListener('close',()=>{focusAfter=section<0?'[data-do="publish"]':'[data-pick="'+section+'"]';if(added){mark();render();announce(added+' file'+(added===1?'':'s')+' added'+(section<0?'':' to '+draft.sections[section].name))}else root.querySelector<HTMLElement>(focusAfter)?.focus()},{once:true})
  }
  // Keyboard path for moving a tile to another section.
  function moveTo(i:number,j:number){
    const id=draft.sections[i].items[j],name=file(id)?.name||'file'
    const d=dialog('Move to section','<p class="dialog-note">'+esc(name)+'</p><ul class="book-choices">'+draft.sections.map((s,k)=>k===i?'':'<li><button class="book-choice" data-to="'+k+'">'+icon('layers',16)+'<span><b>'+esc(s.name)+'</b><small>'+s.items.length+' item'+(s.items.length===1?'':'s')+'</small></span>'+icon('right',15)+'</button></li>').join('')+'</ul>')
    d.querySelectorAll<HTMLButtonElement>('[data-to]').forEach(b=>b.addEventListener('click',()=>{const k=Number(b.dataset.to);draft.sections[i].items.splice(j,1);draft.sections[k].items.push(id);focusAfter='[data-do="remove"][data-i="'+k+'"][data-j="'+(draft.sections[k].items.length-1)+'"]';d.close();mark();render();announce('Moved to '+draft.sections[k].name)}))
  }
  async function operate(action:string){
    if(busy)return
    busy=true;clearTimeout(timer)
    while(saving)await new Promise(r=>setTimeout(r,80))
    root.setAttribute('inert','')
    try{
      if(action==='preview'){p=await api<Detail>('projects/'+p.id+'/draft','POST',{draft,revision:p.revision});dirty=false;location.assign((DEMO?'/demo':'/')+'?preview='+p.id);return}
      const first=!p.published
      p=await api<Detail>('projects/'+p.id+'/'+action,'POST',{draft,revision:p.revision})
      if(action==='publish'){draft=structuredClone(p.draft);dirty=false;saveText='Draft saved.';render();published(first);return}
      notify(action==='rotate'?'New link is ready. The old one no longer works.':'Gallery unpublished. The link no longer works.')
      focusAfter='[data-do="publish"]';render()
    }catch(e){root.querySelector('.form-error')!.textContent=message(e)}finally{busy=false;root.removeAttribute('inert')}
  }
  // The delivery moment: sending the link to the client is the main action.
  function published(first:boolean){
    const url=location.origin+'/g/'+p.token,hero=file(draft.featured)||file(draft.sections.flatMap(s=>s.items).find(id=>file(id)?.poster)||'')
    // A client with several contacts: show who the email goes to, preselecting the job's contact, so it's a choice.
    const several=p.recipients.length>1
    const pick=several?'<label class="live-recipient">Send to<select data-recipient>'+(p.clientEmail?'':'<option value="">Choose a contact…</option>')+p.recipients.map(r=>'<option value="'+esc(r.email)+'"'+(r.email===p.clientEmail?' selected':'')+'>'+esc(r.name?r.name+' · '+r.email:r.email)+'</option>').join('')+'</select></label>':''
    const mailTo=(to:string)=>'mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent('Your gallery is ready: '+p.title)+'&body='+encodeURIComponent('Hi,\n\nYour gallery for '+p.title+' is ready to watch'+(p.downloads?' and download':'')+':\n'+url+'\n'+(p.expires?'\nIt’s available until '+longDate(p.expires)+(p.downloads?', so download your favourites before then.':'.')+'\n':''))
    const d=dialog(first?'Your gallery is live':'Changes published','<div class="live-card">'+(hero?.poster?'<img src="'+mediaPath(hero.id,'poster')+'" alt="">':'')+'<div><b>'+esc(p.title)+'</b><small>'+esc(p.client)+' · '+itemCount()+' item'+(itemCount()===1?'':'s')+' · Downloads '+(p.downloads?'on':'off')+'</small></div></div>'+
      '<label class="check-line live-downloads"><input type="checkbox" data-live-downloads '+(p.downloads?'checked':'')+'>Let your client download originals</label>'+
      '<label class="live-link">Client link<input readonly value="'+esc(url)+'"></label><div class="dialog-actions live-actions"><a class="secondary" href="/g/'+esc(p.token)+'" target="_blank" rel="noopener">'+icon('external',16)+'Open live gallery</a><button class="secondary" data-copy-live>'+icon('link',16)+'Copy link</button><a class="primary" data-mail href="#">'+icon('mail',16)+(p.clientEmail?'Email '+esc(p.clientEmail):'Email your client')+'</a></div>'+pick)
    d.querySelector('[data-copy-live]')!.addEventListener('click',()=>void copyLink(url))
    const send=d.querySelector<HTMLAnchorElement>('[data-mail]')!,choice=d.querySelector<HTMLSelectElement>('[data-recipient]')
    const aim=(to:string)=>{send.href=mailTo(to);send.lastChild!.textContent=to?'Email '+to:'Email your client';send.toggleAttribute('aria-disabled',several&&!to);send.classList.toggle('disabled',several&&!to)}
    choice?.addEventListener('change',()=>aim(choice.value))
    send.addEventListener('click',e=>{if(send.hasAttribute('aria-disabled')){e.preventDefault();choice?.focus()}})
    aim(several?choice!.value:p.clientEmail||'')
    d.querySelector<HTMLInputElement>('[data-live-downloads]')!.addEventListener('change',async e=>{
      const box=e.target as HTMLInputElement;box.disabled=true
      try{const v=await api<Detail>('projects/'+p.id+'/downloads','POST',{enabled:box.checked});p.downloads=v.downloads;d.querySelector('.live-card small')!.textContent=p.client+' · '+itemCount()+' item'+(itemCount()===1?'':'s')+' · Downloads '+(p.downloads?'on':'off')}
      catch(err){box.checked=p.downloads;notify(message(err))}finally{box.disabled=false}
    })
    d.querySelector<HTMLElement>('[data-mail]')!.focus()
    d.addEventListener('close',()=>{render();root.querySelector<HTMLElement>('[data-do="copy"]')?.focus()},{once:true})
  }
  root.onclick=async e=>{
    const t=e.target as Element
    const pickBtn=t.closest<HTMLButtonElement>('[data-pick]');if(pickBtn){pick(Number(pickBtn.dataset.pick));return}
    const feat=t.closest<HTMLButtonElement>('[data-feature]')
    if(feat){const id=feat.dataset.feature!;draft.featured=draft.featured===id?'':id;focusAfter='[data-feature="'+CSS.escape(id)+'"]';mark();render();announce(draft.featured?'Featured film set':'Featured film cleared');return}
    const cov=t.closest<HTMLButtonElement>('[data-cover]')
    if(cov){const id=cov.dataset.cover!;delete draft.coverFocus;if(draft.coverFile===id)delete draft.coverFile;else draft.coverFile=id;focusAfter='[data-cover="'+CSS.escape(id)+'"]';mark();render();announce(draft.coverFile?'Cover photo set':'Cover photo cleared');return}
    const b=t.closest<HTMLElement>('[data-do]');if(!b||busy)return
    const action=b.dataset.do!,i=Number(b.dataset.i),j=b.dataset.j===undefined?undefined:Number(b.dataset.j)
    if(action==='copy'){void copyLink(location.origin+'/g/'+p.token);return}
    if(action==='copy-loved'){const names=p.hearts.map(file).filter(Boolean).map(f=>f!.name).join('\n');void navigator.clipboard.writeText(names).then(()=>notify('Copied '+p.hearts.length+' file name'+(p.hearts.length===1?'':'s')),()=>notify('Couldn’t copy. Select the names in the email instead.'));return}
    if(action==='rotate'||action==='unpublish'){
      const yes=await confirmDialog(action==='rotate'?'Replace this client link?':'Unpublish this gallery?',action==='rotate'?'The link your client has now stops working right away, and Rosette makes a new one. Send the new link to your client. Your gallery, draft and settings don’t change.':'The link your client has now stops working right away. Your draft, files and settings stay here. Publishing again makes a new link.',action==='rotate'?'Replace link':'Unpublish',action==='unpublish')
      if(yes)void operate(action);else root.querySelector<HTMLElement>('[data-do="'+action+'"]')?.focus();return
    }
    if(action==='preview'||action==='publish'){await operate(action);return}
    if(action==='add-all'){const n=addAll();focusAfter='[data-do="publish"]';mark();render();announce(n+' file'+(n===1?'':'s')+' added. Preview or publish when you’re ready.');return}
    if(action==='moveto'&&j!==undefined){moveTo(i,j);return}
    if(action==='section'){draft.sections.push({name:'New section',items:[]});mark();render();root.querySelectorAll<HTMLInputElement>('.section-name')[draft.sections.length-1]?.select();return}
    const list=j===undefined?draft.sections:draft.sections[i].items,idx=j??i
    if(action==='remove'){
      const removed=list.splice(idx,1)[0] as any
      // Remember the featured film whether a single tile or a whole section held it.
      const featured=draft.featured,heldFeatured=j===undefined?removed.items.includes(featured):removed===featured
      if(!draft.sections.some(s=>s.items.includes(draft.featured)))draft.featured=''
      const coverFile=draft.coverFile,coverFocus=draft.coverFocus,heldCover=!!coverFile&&(j===undefined?removed.items.includes(coverFile):removed===coverFile)
      if(heldCover){delete draft.coverFile;delete draft.coverFocus}
      focusAfter=j===undefined?'[data-do="section"]':list.length>idx?'[data-do="remove"][data-i="'+i+'"][data-j="'+idx+'"]':'[data-pick="'+i+'"]'
      mark();render()
      const undo=()=>{(list as any[]).splice(idx,0,removed);if(heldFeatured)draft.featured=featured;if(heldCover){draft.coverFile=coverFile;if(coverFocus)draft.coverFocus=coverFocus};lastUndo=null;mark();render();announce('Restored')}
      lastUndo=undo
      notify(j===undefined?'Section “'+removed.name+'” removed':'Removed from gallery',{label:'Undo',run:undo})
      return
    }
    const next=idx+(action==='up'?-1:1)
    if(next<0||next>=list.length)return
    if(j===undefined)[draft.sections[idx],draft.sections[next]]=[draft.sections[next],draft.sections[idx]]
    else{const a=draft.sections[i].items;[a[idx],a[next]]=[a[next],a[idx]]}
    focusAfter='[data-do="'+action+'"][data-i="'+(j===undefined?next:i)+'"]'+(j===undefined?':not([data-j])':'[data-j="'+next+'"]')
    mark();render();announce('Moved to position '+(next+1)+' of '+list.length)
  }
  // Drag tiles to reorder within or across sections.
  let dragging:{i:number,j:number}|null=null
  root.addEventListener('dragstart',e=>{const el=(e.target as Element).closest<HTMLElement>('[data-drag-i]');if(!el)return;dragging={i:Number(el.dataset.dragI),j:Number(el.dataset.dragJ)};el.classList.add('dragging');e.dataTransfer?.setData('text/plain','')})
  root.addEventListener('dragend',()=>{dragging=null;root.querySelectorAll('.dragging,.drop-before').forEach(x=>x.classList.remove('dragging','drop-before'))})
  root.addEventListener('dragover',e=>{if(!dragging)return;const list=(e.target as Element).closest<HTMLElement>('[data-list]');if(!list)return;e.preventDefault();root.querySelectorAll('.drop-before').forEach(x=>x.classList.remove('drop-before'));(e.target as Element).closest('.tile[data-drag-i]')?.classList.add('drop-before')})
  root.addEventListener('drop',e=>{
    if(!dragging)return;const list=(e.target as Element).closest<HTMLElement>('[data-list]');if(!list)return;e.preventDefault()
    const to=Number(list.dataset.list),over=(e.target as Element).closest<HTMLElement>('.tile[data-drag-i]'),items=draft.sections[to].items
    const [id]=draft.sections[dragging.i].items.splice(dragging.j,1)
    let at=over&&Number(over.dataset.dragI)===to?Number(over.dataset.dragJ):items.length
    if(dragging.i===to&&over&&dragging.j<at)at--
    items.splice(at,0,id);dragging=null;mark();render()
  })
  render()
  // Arriving from Review changes: the summary takes focus once the page has settled.
  if(review)setTimeout(()=>{const box=root.querySelector<HTMLElement>('#changes:not([hidden])');if(!box)return;box.scrollIntoView({block:'start'});box.querySelector<HTMLElement>('h2')?.focus({preventScroll:true})},80)
}
