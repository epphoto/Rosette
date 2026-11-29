import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

test('upload controller pauses, resumes, and recovers an interrupted direct part PUT',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'frameport-uploader-'))
  process.env.APP_MODE='local';process.env.DATA_DIR=dir
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const {handle}=await import('../server/api.ts')
  const {enqueue,tasks,taskClick}=await import('../client/uploads.ts')
  const base='http://localhost:3000'
  let cookie='',interrupt=true,puts=0
  const request=(path:string,init:RequestInit={})=>handle(new Request(new URL(path,base),{...init,headers:{...init.headers,cookie}}))
  const signup=await request('/api/auth/signup',{method:'POST',body:JSON.stringify({name:'Transfer Lab',email:'upload@example.test',password:'a valid password'})})
  cookie=signup.headers.get('set-cookie')!.split(';')[0]
  const {id}=await (await request('/api/projects',{method:'POST',body:JSON.stringify({title:'Resumed transfer',client:'Client',date:''})})).json()
  // Host only the browser primitives used by the queue. All API and object writes
  // still go through the app, SQLite, the signed upload endpoint and real files.
  const dom=new EventTarget()
  Object.defineProperty(globalThis,'document',{value:dom,configurable:true})
  const originalFetch=globalThis.fetch
  globalThis.fetch=((url:string,init:RequestInit={})=>request(url,init)) as typeof fetch
  class TestXHR{
    upload:{onprogress?:(e:{loaded:number})=>void}={}
    url='';status=0;aborted=false
    onload?:()=>void;onabort?:()=>void;onerror?:()=>void
    open(_method:string,url:string){this.url=url}
    abort(){this.aborted=true;this.onabort?.()}
    async send(part:Blob){
      puts++
      if(interrupt&&puts===2){interrupt=false;this.onerror?.();return}
      const response=await request(this.url,{method:'PUT',body:part})
      if(this.aborted)return
      this.status=response.status;this.upload.onprogress?.({loaded:part.size});this.onload?.()
    }
  }
  Object.defineProperty(globalThis,'XMLHttpRequest',{value:TestXHR,configurable:true})
  t.after(()=>{globalThis.fetch=originalFetch;Reflect.deleteProperty(globalThis,'document');Reflect.deleteProperty(globalThis,'XMLHttpRequest')})
  const bytes=new Uint8Array(8*1024*1024+123);bytes[0]=19;bytes[bytes.length-1]=52
  const file=new File([bytes],'Client edit.bin',{type:'application/octet-stream'})
  const wait=async(state:string)=>{const deadline=Date.now()+10000;while(tasks[0]?.status!==state&&Date.now()<deadline)await pause(10);assert.equal(tasks[0]?.status,state,tasks[0]?.error)}
  enqueue(id,'Project Files',[file]);taskClick(tasks[0].key);await wait('Paused')
  taskClick(tasks[0].key);await wait('Failed')
  assert.equal(puts,2)
  taskClick(tasks[0].key);await wait('Complete')
  assert.equal(puts,3,'the first committed part was retained');assert.equal(tasks[0].loaded,file.size)
  const project=await (await request('/api/projects/'+id)).json()
  assert.equal(project.files.length,1);assert.equal(project.files[0].bytes,file.size);assert.equal(project.published,false)
  const media=await request('/api/media/'+project.files[0].id+'/original')
  const original=await request(media.headers.get('location')!)
  assert.deepEqual(new Uint8Array(await original.arrayBuffer()),bytes)
})
