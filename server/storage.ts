import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, stat, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createHash, randomUUID } from 'node:crypto'
import { cloud, dataDir, required } from './db.ts'
import type { Row } from './db.ts'
import { fail, ticket } from './util.ts'
export type Part={PartNumber:number,ETag:string,Size:number}
export const partSize=(bytes:number)=>Math.max(8*1024*1024,Math.ceil(bytes/(9000*1024*1024))*1024*1024)
export const partLength=(a:Row,n:number)=>Math.min(Number(a.part_size),Number(a.bytes)-(n-1)*Number(a.part_size))
const localPath=(key:string)=>join(dataDir,'objects',key)
const partDir=(id:string)=>join(dataDir,'multipart',id)
let backend:ReturnType<typeof connect>|undefined
async function connect(){
  const sdk=await import('@aws-sdk/client-s3')
  const client=new sdk.S3Client({endpoint:required('S3_ENDPOINT'),region:required('S3_REGION'),forcePathStyle:true,
    requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
    credentials:{accessKeyId:required('S3_ACCESS_KEY_ID'),secretAccessKey:required('S3_SECRET_ACCESS_KEY')}})
  return {sdk,client,Bucket:required('S3_BUCKET')}
}
const s3=()=>backend??=connect()
export async function begin(key:string){
  if(!cloud){const id=randomUUID();await mkdir(partDir(id),{recursive:true});return id}
  const {sdk,client,Bucket}=await s3()
  return (await client.send(new sdk.CreateMultipartUploadCommand({Bucket,Key:key,ContentType:'application/octet-stream'}))).UploadId!
}
export async function partUrl(a:Row,n:number){
  if(!cloud)return '/api/local-part/'+ticket({use:'part',id:a.id,n},600)
  const {sdk,client,Bucket}=await s3(),{getSignedUrl}=await import('@aws-sdk/s3-request-presigner')
  return getSignedUrl(client,new sdk.UploadPartCommand({Bucket,Key:a.object_key,UploadId:a.upload_id,PartNumber:n,ContentLength:partLength(a,n)}),{expiresIn:600})
}
export async function localPut(a:Row,n:number,req:Request){
  if(cloud||!req.body)fail(404,'Upload unavailable.')
  const dir=partDir(a.upload_id),tmp=join(dir,randomUUID()+'.tmp'),size=partLength(a,n)
  let bytes=0;const digest=createHash('sha256')
  const measure=new Transform({transform(chunk,_,cb){bytes+=chunk.length;digest.update(chunk);cb(bytes>size?new Error('oversize'):null,chunk)}})
  try{
    await pipeline(Readable.fromWeb(req.body as any),measure,createWriteStream(tmp,{flags:'wx',mode:0o600}))
    if(bytes!==size)fail(400,'Part size does not match.')
    const tag=digest.digest('hex')
    await rename(tmp,join(dir,n+'-'+tag))
    return new Response(null,{headers:{ETag:'"'+tag+'"','Cache-Control':'no-store'}})
  }catch(e){await rm(tmp,{force:true});if(e instanceof Error&&e.message==='oversize')fail(400,'Part too large.');throw e}
}
export async function parts(a:Row):Promise<Part[]>{
  if(!cloud){
    const result=new Map<number,Part>()
    for(const f of await readdir(partDir(a.upload_id))){
      const m=/^(\d+)-([0-9a-f]{64})$/.exec(f)
      if(m){const n=Number(m[1]);result.set(n,{PartNumber:n,ETag:m[2],Size:(await stat(join(partDir(a.upload_id),f))).size})}
    }
    return [...result.values()].sort((a,b)=>a.PartNumber-b.PartNumber)
  }
  const {sdk,client,Bucket}=await s3(),result:Part[]=[]
  let marker:string|undefined
  do{
    const page=await client.send(new sdk.ListPartsCommand({Bucket,Key:a.object_key,UploadId:a.upload_id,PartNumberMarker:marker}))
    for(const p of page.Parts||[])result.push({PartNumber:p.PartNumber!,ETag:p.ETag!,Size:p.Size!})
    marker=page.IsTruncated?page.NextPartNumberMarker:undefined
  }while(marker)
  return result
}
export async function exists(key:string,bytes:number){
  if(!cloud){try{return (await stat(localPath(key))).size===bytes}catch{return false}}
  const {sdk,client,Bucket}=await s3()
  try{return (await client.send(new sdk.HeadObjectCommand({Bucket,Key:key}))).ContentLength===bytes}catch(e){if((e as any).$metadata?.httpStatusCode===404)return false;throw e}
}
export async function complete(a:Row){
  if(await exists(a.object_key,Number(a.bytes)))return
  const list=await parts(a)
  if(list.length!==Math.ceil(a.bytes/a.part_size)||list.some((p,i)=>p.PartNumber!==i+1||p.Size!==partLength(a,i+1)))fail(409,'Upload is incomplete. Resume the missing parts.')
  if(cloud){
    const {sdk,client,Bucket}=await s3()
    try{await client.send(new sdk.CompleteMultipartUploadCommand({Bucket,Key:a.object_key,UploadId:a.upload_id,MultipartUpload:{Parts:list.map(({PartNumber,ETag})=>({PartNumber,ETag}))}}))}
    catch(e){if(!await exists(a.object_key,Number(a.bytes)))throw e}
    if(!await exists(a.object_key,Number(a.bytes)))fail(409,'Stored size differs from the original.')
  }else{
    const path=localPath(a.object_key),tmp=path+'.'+randomUUID()
    await mkdir(join(dataDir,'objects'),{recursive:true})
    async function* chunks(){for(const p of list){yield* createReadStream(join(partDir(a.upload_id),p.PartNumber+'-'+p.ETag))}}
    try{await pipeline(Readable.from(chunks()),createWriteStream(tmp,{mode:0o600}));await rename(tmp,path)}finally{await rm(tmp,{force:true})}
  }
}
export async function cleanup(a:Row,abort:boolean){
  if(!cloud){await rm(partDir(a.upload_id),{recursive:true,force:true});return}
  if(abort){const {sdk,client,Bucket}=await s3();await client.send(new sdk.AbortMultipartUploadCommand({Bucket,Key:a.object_key,UploadId:a.upload_id}))}
}
// Permanently removes stored objects (originals and derivatives). Missing keys are ignored.
export async function removeObjects(keys:string[]){
  const list=keys.filter(Boolean)
  if(!list.length)return
  if(!cloud){await Promise.all(list.map(k=>rm(localPath(k),{force:true})));return}
  const {sdk,client,Bucket}=await s3()
  // A batch delete answers 200 even when some keys failed; those come back in Errors and count as a failure.
  for(let i=0;i<list.length;i+=1000){
    const r=await client.send(new sdk.DeleteObjectsCommand({Bucket,Delete:{Objects:list.slice(i,i+1000).map(Key=>({Key})),Quiet:true}}))
    const failed=(r.Errors||[]).filter(e=>e.Code!=='NoSuchKey')
    if(failed.length)throw new Error('Storage could not delete '+failed.length+' object(s): '+(failed[0].Code||'')+' '+(failed[0].Message||''))
  }
}
export async function readObject(key:string,range?:string|null){
  if(cloud){
    const {sdk,client,Bucket}=await s3(),{getSignedUrl}=await import('@aws-sdk/s3-request-presigner')
    const url=await getSignedUrl(client,new sdk.GetObjectCommand({Bucket,Key:key}),{expiresIn:60})
    const res=await fetch(url,{headers:range?{Range:range}:{},cache:'no-store'})
    if(!res.ok&&res.status!==416)fail(502,'Storage is temporarily unavailable.')
    return res
  }
  const path=localPath(key),{size}=await stat(path)
  let start=0,end=size-1
  if(range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(range)
    if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416})
    if(!m[1])start=Math.max(0,size-Number(m[2]))
    else {start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end}
    if(start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
  }
  return new Response(Readable.toWeb(createReadStream(path,{start,end})) as ReadableStream,{status:range?206:200,headers:{'Content-Length':String(end-start+1),...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})}})
}
export async function storeDerivative(key:string,path:string,type:string){
  if(!cloud){await pipeline(createReadStream(path),createWriteStream(localPath(key),{mode:0o600}));return}
  const {client,Bucket}=await s3(),{Upload}=await import('@aws-sdk/lib-storage')
  await new Upload({client,params:{Bucket,Key:key,Body:createReadStream(path),ContentType:type},queueSize:2}).done()
}

// R2 can expire an unfinished multipart session independently of its database row.
export function missingUpload(error:unknown){
  const e=error as {name?:string;code?:string;$metadata?:{httpStatusCode?:number}}
  return e?.name==='NoSuchUpload'||e?.code==='ENOENT'||e?.$metadata?.httpStatusCode===404
}
