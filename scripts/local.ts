// A dependency-free local host for the same client modules and API used by Next.js.
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { spawn } from 'node:child_process'
import { handle } from '../server/api.ts'

if(process.env.APP_MODE==='cloud')throw Error('Use Next.js to run cloud mode.')
const port=Number(process.env.PORT||3000),base='http://localhost:'+port
process.env.APP_ORIGIN??=base
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Rosette — Film and photo delivery for creative studios</title><meta name="description" content="Rosette is the private workspace for videographers and photographers: cloud storage, branded client galleries and client tracking. Free to start."><meta property="og:title" content="Rosette — Film and photo delivery for creative studios"><meta property="og:description" content="Cloud storage, branded client galleries and client tracking for videographers and photographers."><meta property="og:image" content="/coast.jpg"><link rel="icon" href="/icon.svg"><script>try{if(location.pathname===\'/\'&&localStorage.getItem(\'rosette-theme-last\')===\'dark\'&&!/^#(signin|signup|forgot)?$/.test(location.hash))document.documentElement.dataset.theme=\'dark\'}catch(e){}</script><link rel="stylesheet" href="/studio.css"></head><body><div id="app"><div class="wait" role="status">Opening workspace…</div></div><script type="module">import { mount } from "/client/main.ts"; mount(document.getElementById("app"))</script></body></html>'
const types:Record<string,string>={'.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4','.js':'text/javascript','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.json':'application/json'}
const server=createServer(async (incoming,out)=>{
  try{
    const url=new URL(incoming.url||'/',base)
    out.setHeader('Referrer-Policy','no-referrer')
    out.setHeader('X-Content-Type-Options','nosniff')
    out.setHeader('X-Frame-Options',/^\/demo\/?$/.test(url.pathname)?'SAMEORIGIN':'DENY')
    if(url.pathname.startsWith('/api/')){
      const headers=new Headers()
      for(const [k,v] of Object.entries(incoming.headers))if(v)headers.set(k,Array.isArray(v)?v.join(', '):v)
      const init:RequestInit&{duplex?:string}={method:incoming.method,headers}
      if(!['GET','HEAD'].includes(incoming.method||'GET')){init.body=Readable.toWeb(incoming) as ReadableStream;init.duplex='half'}
      const r=await handle(new Request(url,init));out.writeHead(r.status,Object.fromEntries(r.headers))
      if(r.body)await pipeline(Readable.fromWeb(r.body as any),out);else out.end()
      return
    }
    if(url.pathname.startsWith('/client/')&&/^\/client\/[a-z-]+\.ts$/.test(url.pathname)){
      const js=stripTypeScriptTypes(await readFile(resolve('.'+url.pathname),'utf8'))
      out.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});out.end(js);return
    }
    if(url.pathname==='/'||/^\/waitlist\/?$/.test(url.pathname)||/^\/demo\/?$/.test(url.pathname)||/^\/[gi]\/[\w-]+\/?$/.test(url.pathname)){
      out.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});out.end(html);return
    }
    const path=resolve('public','.'+decodeURIComponent(url.pathname)),type=types[extname(path)]
    if(!path.startsWith(resolve('public')+sep)||!type){out.writeHead(404);out.end();return}
    const {size}=await stat(path)
    const range=/^bytes=(\d+)-(\d*)$/.exec(incoming.headers.range||'')
    const start=range?Number(range[1]):0,end=range&&range[2]?Math.min(size-1,Number(range[2])):size-1
    if(start>end){out.writeHead(416,{'Content-Range':'bytes */'+size});out.end();return}
    out.writeHead(range?206:200,{'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})})
    if(incoming.method==='HEAD'){out.end();return}
    await pipeline(createReadStream(path,{start,end}),out)
  }catch{if(!out.headersSent)out.writeHead(404);out.end()}
})
server.listen(port,'127.0.0.1',()=>{
  console.log('Rosette is ready at '+base)
  const worker=spawn(process.execPath,['scripts/worker.ts'],{stdio:'inherit',env:process.env})
  function stop(){worker.kill('SIGTERM');server.close();process.exitCode=0}
  process.once('SIGTERM',stop);process.once('SIGINT',stop)
})
