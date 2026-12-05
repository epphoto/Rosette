import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'

test('two creator workspaces, a signed-out client, and private media lifecycle',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'frameport-test-'))
  process.env.APP_MODE='local';process.env.DATA_DIR=dir;process.env.APP_ORIGIN='http://localhost:3000'
  const {handle}=await import('../server/api.ts'),{processOne}=await import('../server/processor.ts')
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const request=(path:string,method='GET',cookie='',payload?:unknown,headers:Record<string,string>={})=>handle(new Request(new URL(path,'http://localhost:3000'),{method,headers:{cookie,...headers},...(payload===undefined?{}:{body:JSON.stringify(payload)})}))
  async function ok(response:Promise<Response>,status=200){
    const r=await response,data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data
  }
  async function signup(email:string,name:string){
    const r=await request('/api/auth/signup','POST','',{name,email,password:'correct test password!'})
    assert.equal(r.status,200);return r.headers.get('set-cookie')!.split(';')[0]
  }
  const A=await signup('a@test.example','Westward Studio'),B=await signup('b@test.example','North Studio')
  const empty=await ok(request('/api/projects','GET',A));assert.equal(empty.projects.length,0)
  const create=(c:string,title:string)=>ok(request('/api/projects','POST',c,{title,client:'Private client',date:'2026-11-10',cover:''}),201)
  const p=(await create(A,'Pacific Coast Run')).id,other=(await create(B,'Confidential B')).id
  const film=await readFile('public/sample/film.mp4'),social=await readFile('public/sample/vertical.mp4')
  async function upload(c:string,p:string,name:string,mime:string,data:Buffer,interrupt=false){
    const b={name,mime,folder:'Final Deliverables',bytes:data.length,fingerprint:createHash('sha256').update(name).update(data).digest('hex')}
    const path='/api/projects/'+p+'/upload',init=await ok(request(path,'POST',c,b))
    for(let n=1;n<=Math.ceil(data.length/init.partSize);n++){
      const {url}=await ok(request('/api/files/'+init.id+'/part','POST',c,{number:n}))
      const bytes=data.subarray((n-1)*init.partSize,n*init.partSize)
      const put=await handle(new Request(new URL(url,'http://localhost:3000'),{method:'PUT',body:new Uint8Array(bytes)}))
      assert.equal(put.status,200)
      if(interrupt&&n===1){const resumed=await ok(request(path,'POST',c,b));assert.equal(resumed.id,init.id);assert.deepEqual(resumed.parts,[1]);assert.equal((await request('/api/files/'+init.id+'/finish','POST',c,{})).status,409)}
    }
    await ok(request('/api/files/'+init.id+'/finish','POST',c,{}))
    await ok(request('/api/files/'+init.id+'/finish','POST',c,{}))
    return init.id
  }
  const f=await upload(A,p,'Coast film.mp4','video/mp4',film)
  const s=await upload(A,p,'Vertical cut.mp4','video/mp4',social)
  const s2=await upload(A,p,'Social teaser.mp4','video/mp4',social)
  const raw=await upload(A,p,'Private originals.bin','application/octet-stream',Buffer.alloc(8*1024*1024+7,19),true)
  const privateB=await upload(B,other,'B-only.txt','text/plain',Buffer.from('Private shoot B'))
  const get=()=>ok(request('/api/projects/'+p,'GET',A))
  const edit=(action:string,b:unknown)=>request('/api/projects/'+p+'/'+action,'POST',A,b)
  const before=await get()
  await t.test('new uploads stay private and workspaces isolate project and file operations',async()=>{
    assert.equal(before.token,'');assert.equal(before.published,false)
    assert.equal((await request('/api/projects/'+other,'GET',A)).status,404)
    assert.equal((await request('/api/media/'+privateB+'/original','GET',A)).status,404)
    assert.equal((await request('/api/files/'+privateB+'/move','POST',A,{folder:'Raw Footage'})).status,404)
    assert.equal((await request('/api/projects/'+p,'GET',B)).status,404)
    assert.equal((await request('/api/media/'+raw+'/original')).status,401)
    assert.equal((await edit('publish',{revision:before.revision,draft:{sections:[{name:'Film',items:[privateB]}]}})).status,400)
    const data=await ok(request('/api/projects','GET',B));assert.deepEqual(data.projects.map((x:any)=>x.id),[other])
  })
  const canEncode=spawnSync(process.env.FFMPEG_BIN||'ffmpeg',['-version']).status===0
  await t.test('worker creates a playable landscape proxy and portrait proxy',{skip:!canEncode},async()=>{
    while(await processOne()){}
    const x=await get()
    for(const id of [f,s,s2]){const a=x.files.find((v:any)=>v.id===id);assert.equal(a.state,'ready');assert.ok(a.preview&&a.poster);assert.ok(id===f?a.width>a.height:a.height>a.width)}
  })
  await t.test('project edits, folder moves, branding and storage totals persist independently',async()=>{
    await ok(request('/api/workspace','PATCH',A,{name:'Coastline Studio',accent:'#af5739',logo:''}))
    await ok(request('/api/projects/'+p,'PATCH',A,{title:'Coast Run',client:'Westward',date:'2026-11-12',cover:''}))
    await ok(edit('folder',{name:'Archive'}))
    await ok(request('/api/files/'+raw+'/move','POST',A,{folder:'Archive'}))
    const project=await get(),overview=await ok(request('/api/projects','GET',A))
    assert.equal(project.title,'Coast Run');assert.equal(project.client,'Westward')
    assert.equal(project.files.find((x:any)=>x.id===raw).folder,'Archive')
    const originals=project.files.reduce((n:number,x:any)=>n+x.bytes,0)
    assert.ok(canEncode?overview.used>originals:overview.used===originals)
    assert.equal((await ok(request('/api/projects','GET',B))).workspace.name,'North Studio')
  })
  const draft={message:'Your films are ready.',featured:f,sections:[{name:'Highlight Film',items:[f]},{name:'Social Clips',items:[s2,s]}]}
  const published=await ok(edit('publish',{revision:before.revision,draft}))
  // New galleries are private by default: original downloads start off, so this test turns them on first.
  assert.equal(published.downloads,false)
  await ok(edit('downloads',{enabled:true}))
  const token=published.token,client='/api/gallery/'+token,media=(id:string,k:string,tok=token)=>'/api/media/'+id+'/'+k+'?gallery='+tok
  async function signed(path:string){const r=await request(path);assert.equal(r.status,307);return r.headers.get('location')!}
  const original=await signed(media(s,'original'))
  let playback=''
  await t.test('signed-out client receives only selected items in the saved order and original bytes',async()=>{
    const g=await ok(request(client));assert.equal(g.workspace.name,'Coastline Studio');assert.equal(g.workspace.accent,'#af5739');assert.deepEqual(g.sections,draft.sections);assert.deepEqual(g.files.map((a:any)=>a.id).sort(),[f,s,s2].sort())
    assert.equal((await request(media(raw,'original'))).status,404);assert.equal((await request(media(privateB,'original'))).status,404)
    const response=await request(original);assert.equal(response.status,200);assert.match(response.headers.get('content-disposition')!,/attachment/);assert.deepEqual(Buffer.from(await response.arrayBuffer()),social)
    if(canEncode){playback=await signed(media(f,'preview'));const res=await request(playback,'GET','',undefined,{Range:'bytes=0-127'});assert.equal(res.status,206);const b=Buffer.from(await res.arrayBuffer());assert.equal(b.length,128);assert.equal(b.toString('ascii',4,8),'ftyp')}
  })
  await t.test('download setting takes effect on new and previously issued links',async()=>{
    await ok(edit('downloads',{enabled:false}));assert.equal((await ok(request(client))).downloads,false)
    assert.equal((await request(media(s,'original'))).status,403);assert.equal((await request(original)).status,403)
    if(playback){const r=await request(playback);assert.equal(r.status,200);await r.body?.cancel()}
    await ok(edit('downloads',{enabled:true}))
  })
  await t.test('draft edits stay private until publication, and replaced share links expire immediately',async()=>{
    await ok(edit('draft',{revision:published.revision,draft:{...draft,sections:[{name:'New draft',items:[raw,f]}]}}))
    assert.deepEqual((await ok(request(client))).sections,draft.sections)
    const rotated=await ok(edit('rotate',{}));assert.notEqual(rotated.token,token)
    assert.equal((await request(client)).status,404);assert.equal((await request(original)).status,404)
    if(playback)assert.equal((await request(playback)).status,404)
    const download=await signed(media(s,'original',rotated.token))
    const preview=canEncode?await signed(media(f,'preview',rotated.token)):''
    await ok(edit('unpublish',{}));assert.equal((await request('/api/gallery/'+rotated.token)).status,404)
    assert.equal((await request(media(s,'original',rotated.token))).status,404);assert.equal((await request(download)).status,404)
    if(preview){assert.equal((await request(media(f,'preview',rotated.token))).status,404);assert.equal((await request(preview,'GET','',undefined,{Range:'bytes=0-7'})).status,404)}
  })
  await t.test('a cover photo comes from the gallery and needs a preview frame',async()=>{
    const cur=await get()
    const bad=await edit('draft',{revision:cur.revision,draft:{message:'',featured:'',sections:[{name:'Photos',items:[f]}],coverFile:s}})
    assert.equal(bad.status,400);assert.match((await bad.json()).error,/cover photo to a section/)
    const photos={message:'',featured:'',sections:[{name:'Photos',items:[f,s]}],coverFile:s}
    assert.equal((await edit('draft',{revision:cur.revision,draft:{...photos,coverFocus:{x:50,y:150}}})).status,400)
    const res=await edit('publish',{revision:cur.revision,draft:{...photos,coverFocus:{x:50,y:22.25}}})
    if(!canEncode){assert.equal(res.status,400);return} // no preview frame without the encoder
    const live=await ok(Promise.resolve(res));assert.equal(live.draft.coverFile,s);assert.deepEqual(live.draft.coverFocus,{x:50,y:22.3})
    const g=await ok(request('/api/gallery/'+live.token));assert.equal(g.coverFile,s);assert.deepEqual(g.coverFocus,{x:50,y:22.3})
  })
  await t.test('sign-out, one-use password recovery, and session invalidation',async()=>{
    await ok(request('/api/auth/signout','POST',B,{}));assert.equal((await request('/api/projects','GET',B)).status,401)
    await ok(request('/api/auth/forgot','POST','',{email:'a@test.example'}))
    const files=await readdir(join(dir,'mail'));const mail=await readFile(join(dir,'mail',files[0]),'utf8');const tok=mail.split('?reset=')[1]
    const b={token:tok,password:'a replacement password'}
    await ok(request('/api/auth/reset','POST','',b));assert.equal((await request('/api/auth/reset','POST','',b)).status,400)
    assert.equal((await request('/api/projects','GET',A)).status,401)
    await ok(request('/api/auth/signin','POST','',{email:'a@test.example',password:b.password}))
  })
})
