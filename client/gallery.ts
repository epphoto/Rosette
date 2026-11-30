import { api, bytes, dateText, dialog, esc, icon, initials, mediaPath, timeText } from './ui.ts'
import type { Asset, Gallery } from './ui.ts'
const sampleFiles=[
  {id:'film',name:'Pacific Coast Run.mp4',bytes:0,mime:'video/mp4',width:1280,height:720,duration:6},
  {id:'vertical',name:'Coastline — Vertical Cut.mp4',bytes:0,mime:'video/mp4',width:720,height:1280,duration:5}
].map(a=>({...a,state:'ready',poster:true,preview:true,folder:''}))
const sample={title:'Pacific Coast Run',date:'',cover:'/coast.jpg',workspace:{name:'Westward Studio',logo:'',accent:'#3158e8',id:'',email:''},downloads:true,
  message:'A motion study along the California coast. Watch the film and take the vertical cut with you.',featured:'film',sections:[{name:'Highlight Film',items:['film']},{name:'Social Clips',items:['vertical']}],files:sampleFiles}
export async function galleryView(root:HTMLElement,token:string,project=''){
  const demo=token==='sample',g:Gallery=demo?sample:await api(project?'projects/'+project+'/preview':'gallery/'+encodeURIComponent(token))
  const url=(f:Asset,kind:string)=>demo?'/sample/'+f.id+(kind==='poster'?'.jpg':'.mp4'):mediaPath(f.id,kind,project?'':token)
  const get=(id:string)=>g.files.find(a=>a.id===id)
  const feature=get(g.featured)
  const player=(f:Asset,preload='metadata')=>!f.preview?'<div class="media-pending">'+icon(f.state==='failed'?'film':'clock',24)+'<span>'+((f.state==='failed')?'Preview unavailable':f.state==='processing'?'Preparing preview':'Original file')+'</span></div>':f.mime.startsWith('image/')||/\.(png|webp|jpe?g|heic|avif)$/i.test(f.name)?'<img class="full-media" src="'+esc(url(f,'preview'))+'" alt="'+esc(f.name)+'">':'<video class="full-media" controls playsinline preload="'+preload+'" '+(f.poster?'poster="'+esc(url(f,'poster'))+'"':'')+' src="'+esc(url(f,'preview'))+'"></video>'
  const download=(f:Asset,compact=false)=>g.downloads?'<a class="'+(compact?'download-small':'secondary')+'" href="'+esc(url(f,'original'))+'" download="'+esc(f.name)+'" '+(compact?'aria-label="Download original '+esc(f.name)+'"':'')+'>'+icon('download',17)+(compact?'':'Download original')+'</a>':''
  root.innerHTML='<div class="client-gallery" style="--accent:'+esc(g.workspace.accent)+'">'+((project||demo)?'<div class="preview-strip"><span>'+icon('eye',15)+(project?'Client-view preview':'Sample client gallery')+'</span><a href="'+(project?'/#project/'+project+'/gallery':'/#signup')+'">'+(project?'Back to builder':'Create a workspace')+'</a></div>':'')+
    '<header class="client-header">'+(g.workspace.logo?'<img src="'+esc(g.workspace.logo)+'" alt="">':'<span class="client-monogram">'+esc(initials(g.workspace.name))+'</span>')+'<b>'+esc(g.workspace.name)+'</b><button class="gallery-index-link" type="button">Browse files '+icon('grid',15)+'</button></header><main class="gallery-main"><section class="gallery-hero '+(g.cover?'has-cover':'')+'">'+(g.cover?'<img alt="" src="'+esc(g.cover)+'">':'')+'<div><div class="eyebrow light"><i></i> CLIENT GALLERY</div><h1>'+esc(g.title)+'</h1><span>'+esc(g.workspace.name)+(g.date?' · '+dateText(g.date):'')+'</span></div></section>'+
    (g.message?'<p class="welcome">'+esc(g.message)+'</p>':'')+(feature?'<section class="featured"><div class="section-title"><h2>Featured film</h2>'+download(feature)+'</div><div class="feature-frame '+(feature.height>feature.width?'portrait':'')+'">'+player(feature)+'</div><p>'+esc(feature.name)+'</p></section>':'')+
    (g.files.some(f=>f.state==='processing')?'<div class="notice">Some previews are processing. <button class="plain" data-refresh>Refresh previews</button></div>':'')+'<section><div class="section-title"><h2>Gallery files</h2><span class="subtle">'+g.files.length+' '+(g.files.length===1?'item':'items')+'</span></div><div class="gallery-tools"><div class="searchbox">'+icon('search')+'<input id="clipsearch" aria-label="Find a file" placeholder="Find a file…"></div><select id="sectionfilter" aria-label="Filter by section"><option value="">All sections</option>'+g.sections.map((s,i)=>'<option value="'+i+'">'+esc(s.name)+'</option>').join('')+'</select></div><div id="gallery-files"></div></section></main><footer class="gallery-foot">Delivered by '+esc(g.workspace.name)+'</footer></div>'
  root.querySelector('.gallery-index-link')?.addEventListener('click',()=>{
    const search=root.querySelector<HTMLInputElement>('#clipsearch')!
    search.focus({preventScroll:true})
    search.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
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
  const list=root.querySelector<HTMLElement>('#gallery-files')!,search=root.querySelector<HTMLInputElement>('#clipsearch')!,filter=root.querySelector<HTMLSelectElement>('#sectionfilter')!
  function render(){
    const term=search.value.toLowerCase()
    list.innerHTML=g.sections.map((s,i)=>{
      if(filter.value!==''&&Number(filter.value)!==i)return ''
      const files=s.items.map(get).filter((f):f is Asset=>!!f&&f.name.toLowerCase().includes(term))
      return files.length?'<div class="client-section"><h3>'+esc(s.name)+'</h3><div class="clip-grid">'+files.map(f=>'<article class="clip-card '+(f.height>f.width?'vertical':'')+'"><button class="clip-thumb" data-play="'+esc(f.id)+'" aria-label="Open '+esc(f.name)+'">'+(f.poster?'<img loading="lazy" src="'+esc(url(f,'poster'))+'" alt="">':icon('file',32))+(f.preview?'<span class="play-dot">'+icon('play',16)+'</span>':'')+(f.duration?'<span class="duration">'+timeText(f.duration)+'</span>':'')+'</button><div class="clip-meta"><div><b>'+esc(f.name)+'</b><small>'+(f.height>f.width?'Vertical clip':f.mime.startsWith('video')?'Film':'File')+(f.bytes?' · '+bytes(f.bytes):'')+'</small></div>'+download(f,true)+'</div></article>').join('')+'</div></div>':''
    }).join('')||'<p class="quiet">No matching files.</p>'
  }
  search.oninput=render;filter.onchange=render;render()
  list.onclick=e=>{const b=(e.target as Element).closest<HTMLElement>('[data-play]');if(!b)return;const f=get(b.dataset.play!)!;const d=dialog(f.name,'<div class="modal-player">'+player(f)+'</div><div class="dialog-actions">'+download(f)+'</div>');d.querySelectorAll('video').forEach(renew);d.addEventListener('close',()=>{d.querySelector('video')?.pause()})}
}
