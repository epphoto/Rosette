import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { cloud, dataDir, required } from './db.ts'
export class HttpError extends Error {
  status:number
  constructor(status:number,message:string){super(message);this.status=status}
}
export function fail(status:number,message:string):never{throw new HttpError(status,message)}
export const opaque=()=>randomBytes(32).toString('base64url')
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
export function str(v:unknown,max:number,label:string,optional=false):string {
  if(typeof v!=='string' || (!optional&&!v.trim()) || v.length>max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))fail(400,'Check '+label+'.')
  return v.trim()
}
export function raster(v:unknown):string {
  if(!v)return ''
  if(typeof v!=='string'||v.length>850000)fail(400,'Choose a smaller image.')
  const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v)
  if(!m)fail(400,'Choose a JPEG, PNG or WebP image.')
  const b=Buffer.from(m[2],'base64')
  const valid=m[1]==='jpeg'?b[0]===255&&b[1]===216&&b[2]===255:m[1]==='png'?b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'
  if(!valid)fail(400,'Invalid image.')
  return v
}
export function json(value:unknown,status=200,headers?:Record<string,string>){
  return Response.json(value,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers}})
}
let key:string|undefined
function signingKey(){
  if(key)return key
  if(cloud){key=required('MEDIA_SIGNING_SECRET');if(key.length<32)throw Error('Signing secret is too short');return key}
  mkdirSync(dataDir,{recursive:true,mode:0o700})
  const path=join(dataDir,'signing.key')
  try{return key=readFileSync(path,'utf8')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
  try{writeFileSync(path,opaque(),{flag:'wx',mode:0o600})}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
  return key=readFileSync(path,'utf8')
}
export function ticket(payload:Record<string,unknown>,seconds=180){
  const body=Buffer.from(JSON.stringify({...payload,exp:Date.now()+seconds*1000})).toString('base64url')
  return body+'.'+createHmac('sha256',signingKey()).update(body).digest('base64url')
}
export function unticket(s:string):Record<string,any> {
  const [body,mac,...rest]=s.split('.')
  if(!body||!mac||rest.length)fail(403,'Media link is invalid.')
  const expected=createHmac('sha256',signingKey()).update(body).digest()
  const supplied=Buffer.from(mac,'base64url')
  if(supplied.length!==expected.length||!timingSafeEqual(expected,supplied))fail(403,'Media link is invalid.')
  const v=JSON.parse(Buffer.from(body,'base64url').toString())
  if(v.exp<Date.now())fail(403,'Media link expired. Open the item again.')
  return v
}
export async function body(req:Request):Promise<Record<string,any>> {
  const limit=1500000
  if(Number(req.headers.get('content-length'))>limit)fail(413,'Request too large.')
  const reader=req.body?.getReader()
  if(!reader)fail(400,'Missing request.')
  const chunks:Uint8Array[]=[];let n=0
  while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();fail(413,'Request too large.')}chunks.push(value)}
  try{const parsed=JSON.parse(Buffer.concat(chunks).toString());if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error();return parsed}catch{fail(400,'Invalid request.')}
}
