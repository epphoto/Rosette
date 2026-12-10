import { DEMO, api, bytes, dateText, dialog, esc, icon, initials, mediaPath, message, notify, timeText } from './ui.ts'
import type { Asset, Gallery } from './ui.ts'
import { galleryIntro } from './motion.ts'
import { kindOf } from './versions.ts'

// The collection is named for what it holds: "Photos" for a photo delivery, "Videos" for film, a general name for a mix.
export function collectionLabel(files:{mime:string,name:string}[]){
  const kinds=new Set(files.map(f=>kindOf(f.mime||'',f.name||'')))
  if(kinds.size===1&&kinds.has('photo'))return 'Photos'
  if(kinds.size===1&&kinds.has('video'))return 'Videos'
  if(kinds.size===2&&kinds.has('photo')&&kinds.has('video'))return 'Photos & videos'
  return 'Gallery files'
}
// Photos open as photos: no play button, and labelled by what they are.
const isImage=(f:Asset)=>f.mime.startsWith('image/')||/\.(png|webp|jpe?g|heic|avif)$/i.test(f.name)
// This browser's own id for gallery hearts: each person opening a shared link keeps their own loved photos.
// Kept in localStorage; if storage is blocked, it lasts for this page only.
let visitorFallback=''
function visitor(){
  try{let v=localStorage.getItem('rosette-visitor');if(!v){v=crypto.randomUUID();localStorage.setItem('rosette-visitor',v)};return v}
  catch{return visitorFallback||=crypto.randomUUID()}
}
export async function galleryView(root:HTMLElement,token:string,project=''){
  // The sample galleries (/g/sample…) come from the sample studio's snapshot: see demo.ts.
  const demo=DEMO&&!project,g:Gallery=await api(project?'projects/'+project+'/preview':'gallery/'+encodeURIComponent(token)+'?v='+visitor())
  const url=(f:Asset,kind:string)=>mediaPath(f.id,kind,project?'':token)
  const get=(id:string)=>g.files.find(a=>a.id===id)
  const feature=get(g.featured)
  // The banner: a photo the creator picked from this gallery, else the cover uploaded with the project.
  const coverAsset=g.coverFile?get(g.coverFile):undefined,cover=coverAsset?.poster?url(coverAsset,isImage(coverAsset)?'preview':'poster'):g.cover
  const player=(f:Asset,preload='metadata')=>!f.preview?'<div class="media-pending">'+icon(f.state==='failed'?'film':'clock',24)+'<span>'+((f.state==='failed')?'Preview unavailable':f.state==='processing'?'Preparing preview':'Original file')+'</span></div>':f.mime.startsWith('image/')||/\.(png|webp|jpe?g|heic|avif)$/i.test(f.name)?'<img class="full-media" src="'+esc(url(f,'preview'))+'" alt="'+esc(f.name)+'">':'<video class="full-media" controls playsinline preload="'+preload+'" '+(f.poster?'poster="'+esc(url(f,'poster'))+'"':'')+' src="'+esc(url(f,'preview'))+'"></video>'
  // Search earns its place only on big deliveries; a photo set of a few dozen is browsed, not searched.
  const many=g.files.length>30
  // Empty sections stay out of the way: no pill, no heading.
  const filled=g.sections.map((s,i)=>({s,i})).filter(({s})=>s.items.some(get))
  // Client replies. Hearts are shared by everyone with the link; in the creator's preview, taps only explain themselves.
  const live=!demo&&!project,base='gallery/'+encodeURIComponent(token)
  let loved=new Set(g.hearts||[]),lovedOnly=false
  const studio=g.workspace.name
  const heart=(f:Asset,big=false)=>'<button type="button" class="'+(big?'secondary heart-big':'tile-heart')+'" data-heart="'+esc(f.id)+'" aria-pressed="'+loved.has(f.id)+'" aria-label="'+(loved.has(f.id)?'Loved. Tap to unlove ':'Love ')+esc(f.name)+'">'+icon('heart',big?17:18)+(big?'<span>'+(loved.has(f.id)?'Loved':'Love it')+'</span>':'')+'</button>'
  // Closing date: shown quietly in the banner, and as a plain warning in the last week.
  // Counted in calendar days: the closing day itself is the last day it's open.
  const midnight=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime()
  const left=g.expires?Math.round((midnight(new Date(g.expires+'T12:00:00'))-midnight(new Date()))/86400000):Infinity
  const closing=g.expires&&left<=7?'<div class="closing-notice">'+icon('clock',16)+'<span>'+(left<=0?'This gallery closes <b>tonight</b>.':left===1?'This gallery closes <b>tomorrow</b>, '+dateText(g.expires)+'.':'This gallery closes in <b>'+left+' days</b>, on '+dateText(g.expires)+'.')+(g.downloads?' Download your photos to keep them.':'')+'</span></div>':''
  const zipHref=(onlyLoved:boolean)=>'/api/'+base+'/zip'+(onlyLoved?'?loved=1&v='+visitor():'')
  const total=g.files.reduce((n,f)=>n+(f.bytes||0),0)
  const downloadAll=()=>g.downloads&&g.files.length>1?'<span class="download-all">'+(loved.size?'<a class="secondary" data-zip="loved" href="'+(live?esc(zipHref(true)):'#')+'" download>'+icon('heart',16)+'Download loved ('+loved.size+')</a>':'')+'<a class="primary" data-zip="all" href="'+(live?esc(zipHref(false)):'#')+'" download>'+icon('download',16)+'Download all'+(total?'<small>'+bytes(total)+'</small>':'')+'</a></span>':''
  const download=(f:Asset,compact=false)=>g.downloads?'<a class="'+(compact?'download-small':'secondary')+'" href="'+esc(url(f,'original'))+'" download="'+esc(f.name)+'" '+(compact?'aria-label="Download original '+esc(f.name)+'"':'')+'>'+icon('download',17)+(compact?'':'Download original')+'</a>':''
  root.innerHTML='<div class="client-gallery" style="--accent:'+esc(g.workspace.accent)+'">'+((project||demo)?'<div class="preview-strip"><span>'+icon('eye',15)+(project?(g.pending?'Draft preview · not live yet. Your client’s link still opens the last published version ('+g.liveCount+' '+(g.liveCount===1?'item':'items')+').':g.published?'Client view · matches the live gallery':'Draft preview · only you can see this'):'Sample client gallery')+'</span>'+(project?'<a href="'+(DEMO?'/demo':'/')+'#project/'+project+'/gallery">Back to builder</a>':'<span class="strip-links"><a href="/demo">Sample studio</a><a href="/" target="_top">Rosette home</a><a href="/#signup" target="_top">Create your workspace</a></span>')+'</div>':'')+
    // The cover runs edge to edge with square corners; the title sits in a slim bar beneath it, with the quick actions.
    (cover?'<section class="gallery-cover"><img alt="" src="'+esc(cover)+'"'+(coverAsset&&g.coverFocus?' style="object-position:'+Number(g.coverFocus.x)+'% '+Number(g.coverFocus.y)+'%"':'')+'></section>':'')+
    '<header class="gallery-bar'+(cover?'':' no-cover')+'"><div class="gallery-bar-title">'+(g.workspace.logo?'<img src="'+esc(g.workspace.logo)+'" alt="'+esc(g.workspace.name)+'">':'')+'<div><h1>'+esc(g.title)+'</h1><span>'+esc(g.workspace.name)+'</span></div></div>'+
    '<span class="gallery-bar-date">'+(g.date?dateText(g.date):'')+(g.expires?'<small>Available until '+dateText(g.expires)+'</small>':'')+'</span>'+
    '<nav class="gallery-bar-actions" aria-label="Gallery actions"><button type="button" class="bar-icon" data-bar="loved" aria-label="Show loved photos" title="Loved photos">'+icon('heart',20)+'</button>'+(g.downloads&&g.files.length>1?'<a class="bar-icon" data-zip="all" href="'+(live?esc(zipHref(false)):'#')+'" download aria-label="Download all" title="Download all">'+icon('download',20)+'</a>':'')+'<button type="button" class="bar-icon" data-bar="share" aria-label="Share this gallery" title="Share">'+icon('external',20)+'</button><button type="button" class="bar-icon gallery-index-link" aria-label="Browse files" title="Browse files">'+icon('grid',20)+'</button></nav></header><main class="gallery-main">'+
    (g.message?'<p class="welcome">'+esc(g.message)+'</p>':'')+(feature?'<section class="featured"><div class="section-title"><h2>Featured film</h2>'+download(feature)+'</div><div class="feature-frame '+(feature.height>feature.width?'portrait':'')+'">'+player(feature)+'</div><p>'+esc(feature.name)+'</p></section>':'')+
    (g.files.some(f=>f.state==='processing')?'<div class="notice">Some previews are processing. <button class="plain" data-refresh>Refresh previews</button></div>':'')+closing+'<section class="gallery-files" id="gallery-index"><div class="section-title"><h2>'+collectionLabel(g.files)+' <span class="count">· '+g.files.length+'</span></h2><span class="subtle" hidden></span><span data-download-all>'+downloadAll()+'</span></div>'+'<div class="gallery-tools"'+(many||filled.length>1||loved.size?'':' hidden')+'>'+(filled.length>1?'<div class="section-pills" role="group" aria-label="Show a section"><button type="button" data-section="" aria-pressed="true">All</button>'+filled.map(({s,i})=>'<button type="button" data-section="'+i+'" aria-pressed="false">'+esc(s.name)+'</button>').join('')+'</div>':'')+'<button type="button" class="loved-filter" data-loved aria-pressed="false"'+(loved.size?'':' hidden')+'>'+icon('heart',15)+'<span>Loved</span><b>'+loved.size+'</b></button>'+(many?'<div class="searchbox">'+icon('search')+'<input id="clipsearch" aria-label="Find a file" placeholder="Find a file…"></div>':'')+'</div><div id="gallery-files"></div></section>'+
    // The one-tap reply: a reaction sends straight away; words and a name are optional, after.
    (demo?'':'<section class="client-note" aria-labelledby="note-title"><h2 id="note-title">Send '+esc(studio)+' a note</h2><p>Write a question or request, or tap a quick reaction. They’ll see it right away.</p><p class="note-or">Or send a quick reaction</p><div class="note-reactions" role="group" aria-label="Pick a reaction">'+[['love','Love them'],['wow','Wow'],['thanks','Thank you!'],['share','Can’t wait to share these']].map(([k,l])=>'<button type="button" class="note-reaction" data-reaction="'+k+'">'+esc(l)+'</button>').join('')+'</div><div class="note-after" hidden></div>'+
      // A written note needs no reaction first: questions and change requests start here.
      '<form class="note-write"><label for="note-text">Write a note</label><textarea id="note-text" name="message" rows="3" maxlength="1000" required placeholder="e.g. Could you send the horizontal version of the second photo?"></textarea><div class="note-write-row"><label><span class="lbl">Your name <i>(optional)</i></span><input name="name" maxlength="80" autocomplete="name"></label><button class="primary" type="submit">'+icon('mail',16)+'Send note</button></div><p class="note-write-status" role="status"></p></form></section>')+'</main>'+(demo?'<section class="sample-end"><h2>Deliver your own work like this.</h2><p>This sample gallery was built with Rosette.</p><div class="home-actions"><a class="primary big" href="/#signup">Create your workspace</a><a class="secondary big" href="/">Back to the homepage</a></div><p class="free-line">Free to start · No card needed</p></section>':'')+'<footer class="gallery-foot">Delivered by '+esc(g.workspace.name)+'</footer></div>'
  root.querySelector('.gallery-index-link')?.addEventListener('click',()=>{
    const target=root.querySelector<HTMLElement>('#clipsearch')||root.querySelector<HTMLElement>('#gallery-index')!
    if(target.tagName==='INPUT')target.focus({preventScroll:true})
    target.scrollIntoView({block:target.tagName==='INPUT'?'center':'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
  })
  root.querySelector('[data-refresh]')?.addEventListener('click',()=>location.reload())
  // A browser may reuse the final redirected URL for a later range request.
  // Re-enter the authorization gateway once if its short-lived ticket expired.
  function renew(video:HTMLVideoElement){
    if(demo)return
    const entry=video.getAttribute('src')||''
    if(!entry.startsWith('/api/media/'))return
    video.addEventListener('error',()=>{
      const last=Number(video.dataset.renewed||0)
      if(Date.now()-last<120000)return
      video.dataset.renewed=String(Date.now())
      const position=video.currentTime,wasPlaying=!video.paused
      const gateway=new URL(entry,location.origin);gateway.searchParams.set('r',String(Date.now()))
      video.addEventListener('loadedmetadata',()=>{if(position)video.currentTime=position;if(wasPlaying)void video.play().catch(()=>{})},{once:true})
      video.src=gateway.toString()
    })
  }
  root.querySelectorAll('video').forEach(renew)
  const list=root.querySelector<HTMLElement>('#gallery-files')!,search=root.querySelector<HTMLInputElement>('#clipsearch'),pills=root.querySelector<HTMLElement>('.section-pills')
  let only=''
  // Photos keep their own shape: each tile takes the frame's aspect ratio, so nothing is cropped and the page doesn't jump as images load.
  const tile=(f:Asset)=>{
    const w=f.width||4,h=f.height||3,video=!isImage(f)&&f.mime.startsWith('video')
    return '<figure class="tile'+(video?' is-video':'')+'" style="aspect-ratio:'+w+' / '+h+'"><button class="tile-open" data-play="'+esc(f.id)+'" aria-label="Open '+esc(f.name)+'">'+(f.poster?'<img loading="lazy" decoding="async" src="'+esc(url(f,'poster'))+'" width="'+w+'" height="'+h+'" alt="">':'<span class="tile-pending">'+icon(f.state==='failed'?'film':f.state==='processing'?'clock':'file',26)+'</span>')+(video&&f.preview?'<span class="play-dot">'+icon('play',16)+'</span>':'')+(f.duration?'<span class="duration">'+timeText(f.duration)+'</span>':'')+'</button>'+heart(f)+download(f,true)+'</figure>'
  }
  // Rows that read left to right in the photographer's saved order: each row is filled with whole frames at their own
  // shape and scaled to the page width, so nothing is cropped and the visual, keyboard and viewer orders all agree.
  // (A column masonry put the third photo under the first, so the page read in a different order from the builder.)
  // Row height follows the size of the delivery: one or two finished frames are shown large and centred, a big set
  // packs into denser rows. Heights are capped by the window so a tall portrait never runs off the screen.
  const target=(w:number,n:number)=>{
    const vh=innerHeight||800
    if(w>=860)return n<=1?Math.min(vh*.8,760):n<=3?Math.min(vh*.72,560):n<=6?Math.min(vh*.62,420):320
    if(w>=520)return n<=3?Math.min(vh*.6,380):240
    return n<=1?Math.min(vh*.7,520):200
  }
  const gapOf=()=>innerWidth<=620?6:Math.min(14,Math.max(8,innerWidth*.01))
  function rows(files:Asset[],width:number,h:number){
    // A short row may grow past the target to fill the width, but a small set stays near its (already large) height.
    const out:{files:Asset[],full:boolean}[]=[],gap=gapOf(),stretch=files.length<=6&&width>=520?1.15:1.6
    let row:Asset[]=[],sum=0
    const fit=(n:number,total:number)=>(width-gap*(n-1))/total
    for(const f of files){
      const r=(f.width||4)/(f.height||3)
      // Break where the row height stays closest to the target: before this photo if adding it would shrink the row more.
      if(row.length&&fit(row.length+1,sum+r)<h&&Math.abs(Math.log(fit(row.length,sum)/h))<Math.abs(Math.log(fit(row.length+1,sum+r)/h))&&fit(row.length,sum)<=h*stretch){out.push({files:row,full:true});row=[];sum=0}
      row.push(f);sum+=r
      if(fit(row.length,sum)<=h){out.push({files:row,full:true});row=[];sum=0}
    }
    // A short last row fills the width too when that keeps it near the others' height; otherwise it keeps theirs.
    if(row.length)out.push({files:row,full:(width-gap*(row.length-1))/sum<=h*stretch})
    return out
  }
  let shown=0
  new ResizeObserver(()=>{if(Math.abs(list.clientWidth-shown)>24)render()}).observe(list)
  const section=root.querySelector<HTMLElement>('.gallery-files')!
  // The viewer walks through what's on screen, in the same order.
  let order:string[]=[]
  function render(){
    shown=list.clientWidth;order=[]
    const term=(search?.value||'').toLowerCase(),width=shown,gap=gapOf()
    const groups=g.sections.map((s,i)=>({s,i,files:(only!==''&&Number(only)!==i)?[]:s.items.map(get).filter((f):f is Asset=>!!f&&f.name.toLowerCase().includes(term)&&(!lovedOnly||loved.has(f.id)))}))
    const n=groups.reduce((t,x)=>t+x.files.length,0),h=target(width,n)
    // A small delivery whose sections each fit on one row is centred, and its heading and Download all line up with it.
    let widest=0,compact=n>0&&n<=6
    const html=groups.map(({s,files})=>{
      order.push(...files.map(f=>f.id))
      if(!files.length)return ''
      const laid=rows(files,width,h)
      if(laid.length>1||laid[0].full)compact=false
      else widest=Math.max(widest,laid[0].files.reduce((t,f)=>t+Math.min(width,h*(f.width||4)/(f.height||3)),0)+gap*(laid[0].files.length-1))
      const row=(r:{files:Asset[],full:boolean})=>'<div class="mrow'+(r.full?'':' last')+'">'+r.files.map(f=>tile(f).replace('<figure class="tile','<figure style="'+(r.full?'flex:'+(100*(f.width||4)/(f.height||3)).toFixed(2)+' 1 0':'flex:none;width:'+Math.round(h*(f.width||4)/(f.height||3))+'px;max-width:100%')+'" class="tile')).join('')+'</div>'
      return '<div class="client-section">'+(filled.length>1?'<h3>'+esc(s.name)+'</h3>':'')+'<div class="masonry rows">'+laid.map(row).join('')+'</div></div>'
    }).join('')
    section.classList.toggle('compact',compact&&widest>0)
    section.style.setProperty('--collection',compact&&widest>0?Math.ceil(Math.min(width,widest))+'px':'100%')
    list.innerHTML=html||'<p class="quiet">'+(lovedOnly?'No loved photos yet. Tap the heart on the ones you like.':'No matching files.')+'</p>'
  }
  if(search)search.oninput=render
  pills?.addEventListener('click',e=>{const b=(e.target as Element).closest<HTMLButtonElement>('[data-section]');if(!b)return;only=b.dataset.section!;pills.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render()})
  render()
  void galleryIntro(root)
  list.onclick=e=>{const b=(e.target as Element).closest<HTMLElement>('[data-play]');if(b)viewer(b.dataset.play!,b,e.detail===0)}
  // Full-screen viewer: arrows, arrow keys and swipes move through the photos; Esc or the cross closes it.
  function viewer(start:string,opener:HTMLElement,byKeyboard:boolean){
    const ids=order.includes(start)?[...order]:[start]
    let i=ids.indexOf(start)
    const d=document.createElement('dialog');d.className='viewer';d.setAttribute('aria-label','Photo viewer');d.style.setProperty('--accent',g.workspace.accent)
    d.innerHTML='<div class="viewer-top"><span class="viewer-count" aria-live="polite"></span><span class="viewer-name"></span><div class="viewer-actions"><span data-v-tools></span><button type="button" class="viewer-btn" data-v-close aria-label="Close viewer">'+icon('close',22)+'</button></div></div>'+
      '<div class="viewer-stage"><button type="button" class="viewer-nav prev" data-v-step="-1" aria-label="Previous photo">'+icon('left',30)+'</button><div class="viewer-media"></div><button type="button" class="viewer-nav next" data-v-step="1" aria-label="Next photo">'+icon('right',30)+'</button></div>'
    document.body.append(d)
    const media=d.querySelector<HTMLElement>('.viewer-media')!,count=d.querySelector('.viewer-count')!,name=d.querySelector('.viewer-name')!,tools=d.querySelector('[data-v-tools]')!
    const prev=d.querySelector<HTMLButtonElement>('.prev')!,next=d.querySelector<HTMLButtonElement>('.next')!
    function show(dir=0){
      media.querySelector('video')?.pause()
      const f=get(ids[i])!
      media.innerHTML=player(f,'auto');media.querySelectorAll('video').forEach(renew)
      media.className='viewer-media'+(dir?' from-'+(dir>0?'next':'prev'):'')
      count.textContent=(i+1)+' / '+ids.length;name.textContent=f.name
      tools.innerHTML=heart(f,true)+download(f,true)
      prev.hidden=i===0;next.hidden=i===ids.length-1
      // The neighbours load in the background, so the next arrow shows its photo straight away.
      for(const k of [i-1,i+1]){const n=ids[k]?get(ids[k]):undefined;if(n?.preview&&isImage(n)){const im=new Image();im.src=url(n,'preview')}}
    }
    const step=(n:number)=>{const k=i+n;if(k<0||k>=ids.length)return;i=k;show(n)}
    d.addEventListener('click',e=>{
      const t=e.target as Element
      if(t.closest('[data-v-close]')){d.close();return}
      const s=t.closest<HTMLElement>('[data-v-step]');if(s){step(Number(s.dataset.vStep));return}
      if(t===d||t.classList.contains('viewer-stage'))d.close()
    })
    d.addEventListener('click',onHeart)
    d.addEventListener('keydown',e=>{
      if((e.target as Element).closest?.('video'))return
      if(e.key==='ArrowRight'){e.preventDefault();step(1)}else if(e.key==='ArrowLeft'){e.preventDefault();step(-1)}
    })
    // Swipe: the photo follows the finger, and a flick past a short distance moves on. Vertical moves and pinches are left alone.
    let sx=0,sy=0,dragging=false,pid=-1
    media.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||!e.isPrimary)return;sx=e.clientX;sy=e.clientY;dragging=true;pid=e.pointerId})
    media.addEventListener('pointermove',e=>{if(!dragging||e.pointerId!==pid)return;const dx=e.clientX-sx;if(Math.abs(dx)>Math.abs(e.clientY-sy))media.style.translate=dx+'px 0'})
    const end=(e:PointerEvent)=>{
      if(!dragging||e.pointerId!==pid)return;dragging=false;media.style.translate=''
      const dx=e.clientX-sx,dy=e.clientY-sy
      if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.3)step(dx<0?1:-1)
    }
    media.addEventListener('pointerup',end);media.addEventListener('pointercancel',()=>{dragging=false;media.style.translate=''})
    d.addEventListener('close',()=>{media.querySelector('video')?.pause();d.remove();document.documentElement.classList.remove('viewer-open');opener.focus({preventScroll:true})})
    document.documentElement.classList.add('viewer-open')
    // Keyboard users start on the next arrow; a tap or click leaves no focus ring on screen.
    d.tabIndex=-1;show();d.showModal()
    if(byKeyboard)d.querySelector<HTMLElement>(i<ids.length-1?'.next':'[data-v-close]')!.focus();else d.focus()
  }
  // Hearts: the button flips at once and quietly undoes itself if Rosette can't save it.
  const lovedFilter=root.querySelector<HTMLButtonElement>('[data-loved]')!,tools=root.querySelector<HTMLElement>('.gallery-tools')!
  function paintHearts(){
    document.querySelectorAll<HTMLButtonElement>('[data-heart]').forEach(b=>{
      const on=loved.has(b.dataset.heart!),name=get(b.dataset.heart!)?.name||''
      b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',(on?'Loved. Tap to unlove ':'Love ')+name)
      const t=b.querySelector('span');if(t)t.textContent=on?'Loved':'Love it'
    })
    lovedFilter.hidden=!loved.size&&!lovedOnly;lovedFilter.querySelector('b')!.textContent=String(loved.size)
    tools.hidden=!(many||filled.length>1||!lovedFilter.hidden)
    root.querySelector('[data-download-all]')!.innerHTML=downloadAll()
  }
  async function onHeart(e:Event){
    const b=(e.target as Element).closest<HTMLButtonElement>('[data-heart]');if(!b)return
    e.stopPropagation()
    if(!live){notify(demo?'Clients tap the heart on photos they love.':'Preview only. Your client’s hearts show up in the builder.');return}
    const id=b.dataset.heart!,on=!loved.has(id),before=new Set(loved)
    if(on)loved.add(id);else loved.delete(id)
    paintHearts();if(lovedOnly&&!on)render()
    try{loved=new Set((await api<{hearts:string[]}>(base+'/heart','POST',{file:id,on,visitor:visitor()})).hearts);paintHearts()}
    catch(err){loved=before;paintHearts();notify(message(err))}
  }
  root.addEventListener('click',onHeart,true)
  root.querySelector('[data-bar="loved"]')?.addEventListener('click',()=>{
    if(!loved.size){notify('Tap the heart on the photos you love.');return}
    if(!lovedOnly)lovedFilter.click()
    root.querySelector('#gallery-index')!.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
  })
  root.querySelector('[data-bar="share"]')?.addEventListener('click',async()=>{
    const link=live?location.origin+'/g/'+token:location.href
    if(navigator.share){try{await navigator.share({title:g.title,url:link})}catch{};return}
    try{await navigator.clipboard.writeText(link);notify('Link copied')}catch{notify(link)}
  })
  lovedFilter.addEventListener('click',()=>{lovedOnly=!lovedOnly;lovedFilter.setAttribute('aria-pressed',String(lovedOnly));render();paintHearts()})
  root.addEventListener('click',e=>{const a=(e.target as Element).closest<HTMLAnchorElement>('[data-zip]');if(a&&!live){e.preventDefault();notify('Preview only. On the client link this downloads every file in one zip.')}})
  // A written note on its own. One key per note, so trying again after an error never sends it twice.
  const write=root.querySelector<HTMLFormElement>('.note-write')
  let writeKey=crypto.randomUUID()
  write?.addEventListener('submit',async ev=>{
    ev.preventDefault()
    const fd=new FormData(write),msg=String(fd.get('message')||'').trim(),name=String(fd.get('name')||'').trim(),status=write.querySelector<HTMLElement>('.note-write-status')!
    if(!msg){write.querySelector('textarea')!.focus();return}
    if(!live){notify('Preview only. Your client’s notes show up in the builder.');return}
    const btn=write.querySelector<HTMLButtonElement>('button[type=submit]')!;btn.disabled=true;status.textContent='Sending…'
    try{
      await api(base+'/note','POST',{key:writeKey,message:msg,name})
      writeKey=crypto.randomUUID()
      write.innerHTML='<p class="note-sent" role="status">'+icon('check',16)+'Sent to '+esc(studio)+(name?', from '+esc(name):'')+'.</p><button type="button" class="plain" data-write-again>Write another note</button>'
      write.querySelector('[data-write-again]')!.addEventListener('click',()=>location.reload())
    }catch(err){btn.disabled=false;status.textContent='Not sent: '+message(err)+' Your note is still here. Try again.'}
  })
  // The note: reaction first, then an optional few words that land on the same note.
  const noteBox=root.querySelector<HTMLElement>('.client-note')
  noteBox?.addEventListener('click',async e=>{
    const b=(e.target as Element).closest<HTMLButtonElement>('[data-reaction]');if(!b)return
    if(!live){notify('Preview only. Your client’s notes show up in the builder.');return}
    noteBox.querySelectorAll<HTMLButtonElement>('[data-reaction]').forEach(x=>x.disabled=true)
    try{
      const {edit}=await api<{edit:string}>(base+'/note','POST',{reaction:b.dataset.reaction})
      b.classList.add('chosen');noteBox.querySelectorAll<HTMLButtonElement>('[data-reaction]:not(.chosen)').forEach(x=>x.hidden=true)
      const after=noteBox.querySelector<HTMLElement>('.note-after')!
      after.hidden=false
      after.innerHTML='<p class="note-sent" role="status">'+icon('check',16)+'Sent to '+esc(studio)+'.</p><form class="note-more"><label>Add a few words <span>(optional)</span><textarea name="message" rows="3" maxlength="1000" placeholder="What did you love?"></textarea></label><label>Your name <span>(optional)</span><input name="name" maxlength="80" autocomplete="name"></label><button class="secondary" type="submit">Send</button></form>'
      const form=after.querySelector<HTMLFormElement>('form')!
      form.addEventListener('submit',async ev=>{
        ev.preventDefault();const fd=new FormData(form),msg=String(fd.get('message')||'').trim(),name=String(fd.get('name')||'').trim()
        if(!msg&&!name){form.querySelector('textarea')!.focus();return}
        const btn=form.querySelector('button')!;btn.disabled=true
        try{await api(base+'/note','POST',{edit,message:msg,name});after.innerHTML='<p class="note-sent" role="status">'+icon('check',16)+'Thanks'+(name?', '+esc(name):'')+'. '+esc(studio)+' will see your note.</p>'}
        catch(err){btn.disabled=false;notify(message(err))}
      })
    }catch(err){noteBox.querySelectorAll<HTMLButtonElement>('[data-reaction]').forEach(x=>x.disabled=false);notify(message(err))}
  })
}
