import { mkdtemp, rm, readFile, stat } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { query } from './db.ts'
import { readObject, storeDerivative } from './storage.ts'

// The original's own dimensions, from ffmpeg's description of the input's first video stream (turned when the file
// says to display it rotated). The poster and preview are scaled to at most 1280 px, so their size isn't the original's.
export function inputDimensions(log:string){
  const input=log.split(/\nOutput #0/)[0]
  const m=/Stream #0:\d+[^\n]*?: Video: [^\n]*?(?<![\dx])(\d{2,5})x(\d{2,5})(?![\dx])/.exec(input)
  if(!m)return {width:0,height:0}
  const turned=/(?:rotation of|rotate\s*:)\s*-?(90|270)(?:\.0+)?\b/.test(input)
  const w=Number(m[1]),h=Number(m[2])
  return turned?{width:h,height:w}:{width:w,height:h}
}
async function ffmpeg(args:string[]){
  return new Promise<string>((resolve,reject)=>{
    const proc=spawn(process.env.FFMPEG_BIN||'ffmpeg',['-hide_banner','-nostdin','-y',...args],{stdio:['ignore','ignore','pipe'],timeout:6*3600000})
    // The start of the log describes the input (its real dimensions); the end holds the final progress line.
    let log='',head=''
    proc.stderr.on('data',d=>{if(head.length<16000)head+=d;log=(log+d).slice(-64000)})
    proc.once('error',reject)
    proc.once('exit',code=>code===0?resolve(head.length<16000?log:head+'\n'+log):reject(Error('Encoder did not produce a preview.')))
  })
}
function jpegDimensions(buffer:Buffer){
  for(let i=2;i+9<buffer.length;){
    if(buffer[i]!==255){i++;continue}
    const marker=buffer[i+1]
    if([0xc0,0xc1,0xc2].includes(marker))return {width:buffer.readUInt16BE(i+7),height:buffer.readUInt16BE(i+5)}
    if(marker===0xda||marker===0xd9)break
    const length=buffer.readUInt16BE(i+2)
    if(length<2)break
    i+=2+length
  }
  throw Error('Could not read preview dimensions.')
}
export async function processOne(){
  const now=Date.now(),job=randomUUID()
  const [a]=await query("UPDATE assets SET job=?,lease=? WHERE id=(SELECT id FROM assets WHERE state='processing' AND lease<? ORDER BY created LIMIT 1) AND state='processing' AND lease<? RETURNING *",[job,now+300000,now,now])
  if(!a)return false
  const dir=await mkdtemp(join(tmpdir(),'frameport-'))
  const heartbeat=setInterval(()=>{void query('UPDATE assets SET lease=? WHERE id=? AND job=?',[Date.now()+300000,a.id,job]).catch(()=>{})},60000)
  try{
    const input=join(dir,'input'),out=join(dir,'preview.mp4'),poster=join(dir,'poster.jpg')
    const original=await readObject(a.object_key)
    await pipeline(Readable.fromWeb(original.body as any),createWriteStream(input,{mode:0o600}))
    const image=a.mime.startsWith('image/')||/\.(jpe?g|png|webp|heic|avif)$/i.test(a.filename)
    const safeInput=['-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm,mxf,avi,mpegts,mpeg,image2,jpeg_pipe,png_pipe,webp_pipe,heif','-threads','2','-i',input]
    const scale="scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1"
    let duration=0,source={width:0,height:0}
    const posterKey=a.id+'.jpg',previewKey=image?posterKey:a.id+'.mp4'
    if(!image){
      const log=await ffmpeg([...safeInput,'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-vf',scale,'-c:v','libx264','-crf','24','-preset','veryfast','-pix_fmt','yuv420p','-threads','2','-c:a','aac','-b:a','128k','-movflags','+faststart',out])
      source=inputDimensions(log)
      const m=/time=(\d+):(\d+):([\d.]+)/g
      for(const match of log.matchAll(m))duration=Number(match[1])*3600+Number(match[2])*60+Number(match[3])
      await storeDerivative(previewKey,out,'video/mp4')
    }
    const posterLog=await ffmpeg([...(image?safeInput:['-i',out]),'-map','0:v:0','-frames:v','1','-vf',scale,'-q:v','4','-update','1',poster])
    if(image)source=inputDimensions(posterLog)
    const {width,height}=jpegDimensions(await readFile(poster))
    await storeDerivative(posterKey,poster,'image/jpeg')
    const derivativeBytes=(await stat(poster)).size+(image?0:(await stat(out)).size)
    await query("UPDATE assets SET state='ready',derivative_bytes=?,preview=?,poster=?,width=?,height=?,original_width=?,original_height=?,duration=?,lease=0,job='' WHERE id=? AND job=?",[derivativeBytes,previewKey,posterKey,width,height,source.width,source.height,duration,a.id,job])
  }catch(e){
    await query("UPDATE assets SET state='failed',lease=0,job='' WHERE id=? AND job=?",[a.id,job])
    console.error('Preview failed for asset',a.id,e instanceof Error?e.message:'Encoder unavailable')
  }finally{clearInterval(heartbeat);await rm(dir,{recursive:true,force:true})}
  return true
}
