import { api, bytes, dateText, dialog, esc, icon, initials, mediaPath, timeText } from './ui.ts'
import type { Asset, Gallery } from './ui.ts'
import { galleryIntro } from './motion.ts'
// Photos open as photos: no play button, and labelled by what they are.
const isImage=(f:Asset)=>f.mime.startsWith('image/')||/\.(png|webp|jpe?g|heic|avif)$/i.test(f.name)
const sampleFiles=[
  {id:'film',name:'Pacific Coast Run.mp4',bytes:0,mime:'video/mp4',width:1280,height:720,duration:6},
  {id:'vertical',name:'Coastline — Vertical Cut.mp4',bytes:0,mime:'video/mp4',width:720,height:1280,duration:5},
  // A short photo set, so photographers see their kind of delivery too.
  {id:'photo-coast',name:'Big Sur — 001.jpg',bytes:0,mime:'image/jpeg',width:1125,height:1500,duration:0},
  {id:'photo-road',name:'Big Sur — 014.jpg',bytes:0,mime:'image/jpeg',width:1280,height:720,duration:0},
  {id:'photo-cliffs',name:'Big Sur — 027.jpg',bytes:0,mime:'image/jpeg',width:720,height:1280,duration:0}
].map(a=>({...a,state:'ready',poster:true,preview:true,folder:''}))
// The sample gallery at /g/sample is off until there are real photos for it. Turn this back on and restore
// the links (home page, sign-in panel, empty studio) when it returns.
const SAMPLE_GALLERY=false
const sample={title:'Pacific Coast Run',date:'',cover:'/coast.jpg',workspace:{name:'Westward Studio',logo:'',accent:'#9a5b13',id:'',email:''},downloads:true,
  message:'Thank you for a beautiful day on the coast. Your film, the vertical cut and the photo set are ready to watch and download.',featured:'film',sections:[{name:'Highlight Film',items:['film']},{name:'Social Clips',items:['vertical']},{name:'Photo Set',items:['photo-coast','photo-road','photo-cliffs']}],files:sampleFiles}
export async function galleryView(root:HTMLElement,token:string,project=''){
  const demo=SAMPLE_GALLERY&&token==='sample',g:Gallery=demo?sample:await api(project?'projects/'+project+'/preview':'gallery/'+encodeURIComponent(token))
  const url=(f:Asset,kind:string)=>demo?'/sample/'+f.id+(kind==='poster'||f.mime.startsWith('image/')?'.jpg':'.mp4'):mediaPath(f.id,kind,project?'':token)
  const get=(id:string)=>g.files.find(a=>a.id===id)
  const feature=get(g.featured)
  // The banner: a photo the creator picked from this gallery, else the cover uploaded with the project.
  const coverAsset=g.coverFile?get(g.coverFile):undefined,cover=coverAsset?.poster?url(coverAsset,isImage(coverAsset)?'preview':'poster'):g.cover
  const player=(f:Asset,preload='metadata')=>!f.preview?'<div class="media-pending">'+icon(f.state==='failed'?'film':'clock',24)+'<span>'+((f.state==='failed')?'Preview unavailable':f.state==='processing'?'Preparing preview':'Original file')+'</span></div>':f.mime.startsWith('image/')||/\.(png|webp|jpe?g|heic|avif)$/i.test(f.name)?'<img class="full-media" src="'+esc(url(f,'preview'))+'" alt="'+esc(f.name)+'">':'<video class="full-media" controls playsinline preload="'+preload+'" '+(f.poster?'poster="'+esc(url(f,'poster'))+'"':'')+' src="'+esc(url(f,'preview'))+'"></video>'
  // Search earns its place only on big deliveries; a photo set of a few dozen is browsed, not searched.
  const many=g.files.length>30
  // Empty sections stay out of the way: no pill, no heading.
  const filled=g.sections.map((s,i)=>({s,i})).filter(({s})=>s.items.some(get))
  const download=(f:Asset,compact=false)=>g.downloads?'<a class="'+(compact?'download-small':'secondary')+'" href="'+esc(url(f,'original'))+'" download="'+esc(f.name)+'" '+(compact?'aria-label="Download original '+esc(f.name)+'"':'')+'>'+icon('download',17)+(compact?'':'Download original')+'</a>':''
  root.innerHTML='<div class="client-gallery" style="--accent:'+esc(g.workspace.accent)+'">'+((project||demo)?'<div class="preview-strip"><span>'+icon('eye',15)+(project?'Client-view preview':'Sample client gallery')+'</span>'+(project?'<a href="/#project/'+project+'/gallery">Back to builder</a>':'<span class="strip-links"><a href="/">Rosette home</a><a href="/#signup">Create your workspace</a></span>')+'</div>':'')+
    '<header class="client-header">'+(g.workspace.logo?'<img src="'+esc(g.workspace.logo)+'" alt="">':'<span class="client-monogram">'+esc(initials(g.workspace.name))+'</span>')+'<b>'+esc(g.workspace.name)+'</b><button class="gallery-index-link" type="button">Browse files '+icon('grid',15)+'</button></header><main class="gallery-main"><section class="gallery-hero '+(cover?'has-cover':'')+'">'+(cover?'<img alt="" src="'+esc(cover)+'"'+(coverAsset&&g.coverFocus?' style="object-position:'+Number(g.coverFocus.x)+'% '+Number(g.coverFocus.y)+'%"':'')+'>':'')+'<div><h1>'+esc(g.title)+'</h1><span>'+esc(g.workspace.name)+(g.date?' · '+dateText(g.date):'')+'</span></div></section>'+
    (g.message?'<p class="welcome">'+esc(g.message)+'</p>':'')+(feature?'<section class="featured"><div class="section-title"><h2>Featured film</h2>'+download(feature)+'</div><div class="feature-frame '+(feature.height>feature.width?'portrait':'')+'">'+player(feature)+'</div><p>'+esc(feature.name)+'</p></section>':'')+
    (g.files.some(f=>f.state==='processing')?'<div class="notice">Some previews are processing. <button class="plain" data-refresh>Refresh previews</button></div>':'')+'<section class="gallery-files" id="gallery-index"><div class="section-title"><h2>Gallery files</h2><span class="subtle">'+g.files.length+' '+(g.files.length===1?'item':'items')+'</span></div>'+(many||filled.length>1?'<div class="gallery-tools">'+(filled.length>1?'<div class="section-pills" role="group" aria-label="Show a section"><button type="button" data-section="" aria-pressed="true">All</button>'+filled.map(({s,i})=>'<button type="button" data-section="'+i+'" aria-pressed="false">'+esc(s.name)+'</button>').join('')+'</div>':'')+(many?'<div class="searchbox">'+icon('search')+'<input id="clipsearch" aria-label="Find a file" placeholder="Find a file…"></div>':'')+'</div>':'')+'<div id="gallery-files"></div></section></main>'+(demo?'<section class="sample-end"><h2>Deliver your own work like this.</h2><p>This sample gallery was built with Rosette.</p><div class="home-actions"><a class="primary big" href="/#signup">Create your workspace</a><a class="secondary big" href="/">Back to the homepage</a></div><p class="free-line">Free to start · No card needed</p></section>':'')+'<footer class="gallery-foot">Delivered by '+esc(g.workspace.name)+'</footer></div>'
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
    return '<figure class="tile'+(video?' is-video':'')+'" style="aspect-ratio:'+w+' / '+h+'"><button class="tile-open" data-play="'+esc(f.id)+'" aria-label="Open '+esc(f.name)+'">'+(f.poster?'<img loading="lazy" decoding="async" src="'+esc(url(f,'poster'))+'" width="'+w+'" height="'+h+'" alt="">':'<span class="tile-pending">'+icon(f.state==='failed'?'film':f.state==='processing'?'clock':'file',26)+'</span>')+(video&&f.preview?'<span class="play-dot">'+icon('play',16)+'</span>':'')+(f.duration?'<span class="duration">'+timeText(f.duration)+'</span>':'')+'</button>'+download(f,true)+'</figure>'
  }
  const columns=()=>list.clientWidth>=860?3:2
  let shown=0
  new ResizeObserver(()=>{if(columns()!==shown)render()}).observe(list)
  function render(){
    shown=columns()
    const term=(search?.value||'').toLowerCase()
    list.innerHTML=g.sections.map((s,i)=>{
      if(only!==''&&Number(only)!==i)return ''
      const files=s.items.map(get).filter((f):f is Asset=>!!f&&f.name.toLowerCase().includes(term))
      // Left to right in the photographer's order, each photo dropping into the shortest column, so the columns end level.
      const n=columns(),cols:Asset[][]=Array.from({length:n},()=>[]),depth=Array(n).fill(0)
      for(const f of files){const c=depth.indexOf(Math.min(...depth));cols[c].push(f);depth[c]+=(f.height||3)/(f.width||4)}
      return files.length?'<div class="client-section">'+(filled.length>1?'<h3>'+esc(s.name)+'</h3>':'')+'<div class="masonry" style="--cols:'+n+'">'+cols.map(c=>'<div class="masonry-col">'+c.map(tile).join('')+'</div>').join('')+'</div></div>':''
    }).join('')||'<p class="quiet">No matching files.</p>'
  }
  if(search)search.oninput=render
  pills?.addEventListener('click',e=>{const b=(e.target as Element).closest<HTMLButtonElement>('[data-section]');if(!b)return;only=b.dataset.section!;pills.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render()})
  render()
  void galleryIntro(root)
  list.onclick=e=>{const b=(e.target as Element).closest<HTMLElement>('[data-play]');if(!b)return;const f=get(b.dataset.play!)!;const d=dialog(f.name,'<div class="modal-player">'+player(f)+'</div><div class="dialog-actions">'+download(f)+'</div>');d.querySelectorAll('video').forEach(renew);d.addEventListener('close',()=>{d.querySelector('video')?.pause()})}
}
