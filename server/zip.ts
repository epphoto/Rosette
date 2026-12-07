// A streaming ZIP for "Download all": files are stored as they are (photos and videos don't compress), read one
// at a time from storage and passed straight through, so a 40 GB delivery never sits in memory or on disk.
// Sizes are known up front, which gives the browser an exact Content-Length (a real progress bar). ZIP64 fields
// are added only where a size or offset passes 4 GB, so ordinary archives open in every unzip tool.
import { crc32 } from 'node:zlib'

export interface ZipEntry { name: string, size: number, open: () => Promise<ReadableStream<Uint8Array>> }

const MAX32 = 0xffffffff, MAX16 = 0xffff
const big = (n: number) => n >= MAX32
const utf8 = (s: string) => Buffer.from(s, 'utf8')

function dosTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { time, date }
}

// Bytes before and after each file's data, so the total length can be worked out before anything is sent.
const localLength = (e: ZipEntry) => 30 + utf8(e.name).length + (big(e.size) ? 20 : 0)
const descriptorLength = (e: ZipEntry) => big(e.size) ? 24 : 16
function centralLength(e: ZipEntry, offset: number) {
  const extra = (big(e.size) ? 16 : 0) + (big(offset) ? 8 : 0)
  return 46 + utf8(e.name).length + (extra ? 4 + extra : 0)
}

export function zipLength(entries: ZipEntry[]) {
  let offset = 0, central = 0
  for (const e of entries) { central += centralLength(e, offset); offset += localLength(e) + e.size + descriptorLength(e) }
  const zip64 = entries.length >= MAX16 || big(offset) || big(central)
  return offset + central + (zip64 ? 56 + 20 : 0) + 22
}

export function zipStream(entries: ZipEntry[], when = new Date()): ReadableStream<Uint8Array> {
  const { time, date } = dosTime(when)
  async function* run(): AsyncGenerator<Uint8Array> {
    const written: { e: ZipEntry, crc: number, offset: number }[] = []
    let offset = 0
    for (const e of entries) {
      const name = utf8(e.name), z64 = big(e.size)
      const head = Buffer.alloc(30 + (z64 ? 20 : 0))
      head.writeUInt32LE(0x04034b50, 0)
      head.writeUInt16LE(z64 ? 45 : 20, 4) // version needed
      head.writeUInt16LE(0x0808, 6) // bit 3: sizes follow the data; bit 11: UTF-8 names
      head.writeUInt16LE(0, 8) // stored
      head.writeUInt16LE(time, 10); head.writeUInt16LE(date, 12)
      // CRC and sizes are 0 here and come in the descriptor; ZIP64 entries mark them 0xFFFFFFFF.
      if (z64) { head.writeUInt32LE(MAX32, 18); head.writeUInt32LE(MAX32, 22) }
      head.writeUInt16LE(name.length, 26); head.writeUInt16LE(z64 ? 20 : 0, 28)
      if (z64) { head.writeUInt16LE(0x0001, 30); head.writeUInt16LE(16, 32) } // sizes 0, filled by the descriptor
      yield Buffer.concat([head.subarray(0, 30), name, head.subarray(30)])
      let crc = 0, seen = 0
      const reader = (await e.open()).getReader()
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          crc = crc32(value, crc); seen += value.length
          if (seen > e.size) throw new Error('A file was larger than expected.')
          yield value
        }
      } finally { reader.releaseLock() }
      // A short read would leave the archive (and its promised length) wrong: stop rather than send a broken file.
      if (seen !== e.size) throw new Error('A file ended early.')
      const desc = Buffer.alloc(z64 ? 24 : 16)
      desc.writeUInt32LE(0x08074b50, 0); desc.writeUInt32LE(crc >>> 0, 4)
      if (z64) { desc.writeBigUInt64LE(BigInt(e.size), 8); desc.writeBigUInt64LE(BigInt(e.size), 16) }
      else { desc.writeUInt32LE(e.size, 8); desc.writeUInt32LE(e.size, 12) }
      yield desc
      written.push({ e, crc: crc >>> 0, offset })
      offset += head.length + name.length + e.size + desc.length
    }
    const start = offset
    let central = 0
    for (const { e, crc, offset: at } of written) {
      const name = utf8(e.name), sizes = big(e.size), far = big(at)
      const extraLen = (sizes ? 16 : 0) + (far ? 8 : 0), extra = Buffer.alloc(extraLen ? 4 + extraLen : 0)
      if (extraLen) {
        extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(extraLen, 2)
        let p = 4
        if (sizes) { extra.writeBigUInt64LE(BigInt(e.size), p); extra.writeBigUInt64LE(BigInt(e.size), p + 8); p += 16 }
        if (far) extra.writeBigUInt64LE(BigInt(at), p)
      }
      const rec = Buffer.alloc(46)
      rec.writeUInt32LE(0x02014b50, 0)
      rec.writeUInt16LE((3 << 8) | (extraLen ? 45 : 20), 4) // made by: Unix
      rec.writeUInt16LE(extraLen ? 45 : 20, 6)
      rec.writeUInt16LE(0x0808, 8); rec.writeUInt16LE(0, 10)
      rec.writeUInt16LE(time, 12); rec.writeUInt16LE(date, 14)
      rec.writeUInt32LE(crc, 16)
      rec.writeUInt32LE(sizes ? MAX32 : e.size, 20); rec.writeUInt32LE(sizes ? MAX32 : e.size, 24)
      rec.writeUInt16LE(name.length, 28); rec.writeUInt16LE(extra.length, 30)
      rec.writeUInt16LE(0, 32); rec.writeUInt16LE(0, 34); rec.writeUInt16LE(0, 36)
      rec.writeUInt32LE((0o100644 << 16) >>> 0, 38) // a regular file, rw-r--r--
      rec.writeUInt32LE(far ? MAX32 : at, 42)
      const out = Buffer.concat([rec, name, extra]); central += out.length
      yield out
    }
    const count = written.length, zip64 = count >= MAX16 || big(start) || big(central)
    if (zip64) {
      const rec = Buffer.alloc(56)
      rec.writeUInt32LE(0x06064b50, 0); rec.writeBigUInt64LE(44n, 4)
      rec.writeUInt16LE((3 << 8) | 45, 12); rec.writeUInt16LE(45, 14)
      rec.writeBigUInt64LE(BigInt(count), 24); rec.writeBigUInt64LE(BigInt(count), 32)
      rec.writeBigUInt64LE(BigInt(central), 40); rec.writeBigUInt64LE(BigInt(start), 48)
      const loc = Buffer.alloc(20)
      loc.writeUInt32LE(0x07064b50, 0); loc.writeBigUInt64LE(BigInt(start + central), 8); loc.writeUInt32LE(1, 16)
      yield Buffer.concat([rec, loc])
    }
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(Math.min(count, MAX16), 8); end.writeUInt16LE(Math.min(count, MAX16), 10)
    end.writeUInt32LE(Math.min(central, MAX32), 12); end.writeUInt32LE(Math.min(start, MAX32), 16)
    yield end
  }
  const it = run()
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      try { const { value, done } = await it.next(); if (done) c.close(); else c.enqueue(value) }
      catch (e) { console.error('zip: ' + (e instanceof Error ? e.message : String(e))); c.error(e) }
    },
    async cancel() { await it.return(undefined) },
  })
}

// Names inside the archive: no folders smuggled in through the file name, no clashes between two "IMG_0001.jpg".
export function archiveNames(files: { folder: string, name: string }[]) {
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 180) || 'file'
  const used = new Set<string>()
  return files.map(f => {
    const dir = f.folder ? clean(f.folder) + '/' : '', base = clean(f.name), dot = base.lastIndexOf('.')
    const stem = dot > 0 ? base.slice(0, dot) : base, ext = dot > 0 ? base.slice(dot) : ''
    let name = dir + base
    for (let n = 2; used.has(name.toLowerCase()); n++) name = dir + stem + ' (' + n + ')' + ext
    used.add(name.toLowerCase())
    return name
  })
}
