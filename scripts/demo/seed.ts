// Seeds the sample studio behind /demo into a throwaway local Rosette, so capture.mjs can record what the
// real screens read. Photos are the studio's own set (public/demo/ws-*.jpg); videos come from public/demo and public/sample.
//   APP_MODE=local DATA_DIR=<empty dir> PORT=3198 node scripts/local.ts   (in another shell)
//   APP_MODE=local DATA_DIR=<same dir> node scripts/demo/seed.ts http://localhost:3198 > ids.json
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
const BASE = process.argv[2], DATA = process.env.DATA_DIR!
const { query } = await import(process.cwd() + '/server/db.ts')
export const DEMO_LOGIN = { email: 'studio@demo.example', password: 'sample studio password' }
const r = await fetch(BASE + '/api/auth/signup', { method: 'POST', body: JSON.stringify({ name: 'Westward Studio', ...DEMO_LOGIN }) })
const cookie = (r.headers.get('set-cookie') || '').split(';')[0]
const call = async (path: string, method = 'GET', body?: unknown) => {
  const x = await fetch(BASE + '/api/' + path, { method, headers: { cookie, origin: BASE }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const j = await x.json(); if (x.status >= 400) throw Error(path + ' ' + x.status + ' ' + JSON.stringify(j)); return j
}
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
await call('workspace', 'PATCH', { name: 'Westward Studio', accent: '#9a5b13', logo: '' })

// Each upload records which public file stands in for it, so the demo can show it without a server.
const media: Record<string, { poster: string, preview: string, original: string }> = {}
const SIZE: Record<string, [number, number, number]> = { // width, height, original bytes as shown
  'demo/interview.mp4': [1920, 1080, 2.1e9], 'demo/interview-vertical.mp4': [1080, 1920, 310e6],
  'sample/film.mp4': [1920, 1080, 1.4e9], 'sample/vertical.mp4': [1080, 1920, 240e6],
}
async function upload(p: string, src: string, name: string, folder: string) {
  const file = 'public/' + src, data = readFileSync(file), video = src.endsWith('.mp4')
  const poster = '/' + src.replace(/\.mp4$/, '.jpg')
  const b = { name, mime: video ? 'video/mp4' : 'image/jpeg', folder, bytes: data.length, fingerprint: createHash('sha256').update(name + p).update(data).digest('hex') }
  const init = await call('projects/' + p + '/upload', 'POST', b)
  const { url } = await call('files/' + init.id + '/part', 'POST', { number: 1 })
  if (!(await fetch(new URL(url, BASE), { method: 'PUT', body: data })).ok) throw Error('put ' + src)
  await call('files/' + init.id + '/finish', 'POST', {})
  mkdirSync(join(DATA, 'objects'), { recursive: true })
  const key = init.id + '.jpg'; copyFileSync('public' + poster, join(DATA, 'objects', key))
  // Photos keep their real shape, scaled to a camera-sized original (long edge 5760).
  const px = video ? [] : execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' }).match(/\d+$/gm)!.map(Number)
  const [w, h, bytes] = SIZE[src] || [Math.round(5760 * px[0] / Math.max(px[0], px[1])), Math.round(5760 * px[1] / Math.max(px[0], px[1])), data.length * 14]
  const [pw, ph] = [w, h]
  await query("UPDATE assets SET state='ready',poster=?,preview=?,width=?,height=?,original_width=?,original_height=?,bytes=?,duration=? WHERE id=?",
    [key, key, pw, ph, pw, ph, Math.round(bytes), video ? (src.includes('vertical') ? 45 : 222) : 0, init.id])
  media[init.id] = { poster, preview: video ? '/' + src : poster, original: video ? '/' + src : poster }
  return init.id as string
}
// New projects start with "New Folder" and "Final Deliverables"; the sample's projects use these working folders too.
const project = async (title: string, client: string, date: number) => {
  const id = (await call('projects', 'POST', { title, client, date: day(date), cover: '' })).id as string
  for (const name of ['Raw Footage', 'Project Files']) await call('projects/' + id + '/folder', 'POST', { name })
  await call('projects/' + id + '/folder-delete', 'POST', { name: 'New Folder' })
  return id
}
const save = async (p: string, d: any, action = 'draft') => call('projects/' + p + '/' + action, 'POST', { draft: { message: '', featured: '', ...d }, revision: (await call('projects/' + p)).revision })

// 1. Delivered: the same gallery as /g/sample.
const p1 = await project('Cinematic Interview', 'Harbor Coffee Co.', -12)
const raw = [await upload(p1, 'demo/interview.mp4', 'A-cam — Interview wide 001.mov', 'Raw Footage'), await upload(p1, 'sample/film.mp4', 'B-cam — Detail 004.mov', 'Raw Footage')]
const film = await upload(p1, 'demo/interview.mp4', 'Cinematic Interview.mp4', 'Final Deliverables')
const vert = await upload(p1, 'demo/interview-vertical.mp4', 'Cinematic Interview — Vertical Cut.mp4', 'Final Deliverables')
const s1 = await upload(p1, 'demo/ws-911-street.jpg', 'Stills — 001.jpg', 'Final Deliverables'), s2 = await upload(p1, 'demo/ws-ferrari-red.jpg', 'Stills — 014.jpg', 'Final Deliverables')
await save(p1, { message: 'Thank you for a great day on set. Your film, the vertical cut and the stills are ready to watch and download.', featured: film, coverFile: film, sections: [{ name: 'Highlight Film', items: [film] }, { name: 'Social Clips', items: [vert] }, { name: 'Photo Set', items: [s1, s2] }] }, 'publish')
await call('projects/' + p1 + '/downloads', 'POST', { enabled: true })

// 2. Live with unpublished changes: a wedding set with one photo added since publishing.
const p2 = await project('Ava & Leo, Big Sur', 'Ava Reyes', -5)
const hl = await upload(p2, 'sample/vertical.mp4', 'Ava & Leo — Vows teaser.mp4', 'Final Deliverables')
const w = [await upload(p2, 'demo/ws-wedding-bentley.jpg', 'Big Sur — 001.jpg', 'Final Deliverables'), await upload(p2, 'demo/ws-wedding-classic.jpg', 'Big Sur — 014.jpg', 'Final Deliverables'), await upload(p2, 'demo/ws-911-convertible.jpg', 'Big Sur — 027.jpg', 'Final Deliverables')]
await save(p2, { coverFile: w[0], sections: [{ name: 'Photos', items: [w[0], w[1]] }] }, 'publish')
await call('projects/' + p2 + '/downloads', 'POST', { enabled: true })
await save(p2, { coverFile: w[0], message: 'Your first look at the day. The full set follows next week.', sections: [{ name: 'Photos', items: w }, { name: 'Film', items: [hl] }] })

// 3. Files in, gallery not started.
const p3 = await project('The 911, Restored', 'Northbound Garage', 3)
for (const [s, n] of [['sample/film.mp4', 'Shakedown drive — v2 review.mp4'], ['demo/ws-911-matte-rear.jpg', 'NBG_2201.jpg'], ['demo/ws-gt2rs-wheel.jpg', 'NBG_2214.jpg'], ['demo/ws-911-white-taillight.jpg', 'NBG_2227.jpg'], ['demo/ws-911-lot.jpg', 'NBG_2240.jpg'], ['demo/ws-carrera-showroom.jpg', 'NBG_2252.jpg']]) await upload(p3, s, n, 'Project Files')

// Project cards show a photo rather than a video frame. The demo reads covers as plain image paths.
for (const [id, src] of [[p2, '/demo/ws-wedding-bentley.jpg'], [p3, '/demo/ws-911-lot.jpg']]) await query('UPDATE projects SET cover=? WHERE id=?', [src, id])

// 4. Booked, shoot still ahead: an empty project.
const p4 = await project('Summit Outfitters launch', 'Summit Outfitters', 9)

// Clients: one job per stage, so the pipeline, follow-ups, calendar and analytics all have something to show.
const inquiry = async (b: any) => (await call('crm/inquiries', 'POST', b)).opportunity as string
const jobs = (await call('crm/opportunities')).opportunities as any[]
const bookInto = async (o: string, p: string) => call('crm/opportunities/' + o + '/book', 'POST', { existing: p })
const j1 = await inquiry({ client: { name: 'Harbor Coffee Co.' }, title: 'Founder interview film', service: 'Brand film', source: 'Referral', value: '3200', currency: 'USD', shootDate: day(-12), inquiry: 'We’d love a short film of our founder telling the story of the roastery.' })
await bookInto(j1, p1)
const j2 = await inquiry({ client: { name: 'Ava Reyes' }, title: 'Big Sur elopement', service: 'Wedding', source: 'Instagram', value: '4800', currency: 'USD', shootDate: day(-5), inquiry: 'Small elopement on the coast, photos and a short film.' })
await bookInto(j2, p2)
const j3 = await inquiry({ client: { name: 'Summit Outfitters' }, title: 'Spring product launch', service: 'Commercial', source: 'Website', value: '6500', currency: 'USD', shootDate: day(9), inquiry: 'Launch campaign for our spring line: a hero film plus social cutdowns.' })
await bookInto(j3, p4)
const j4 = await inquiry({ client: { name: 'Northbound Garage' }, title: 'Restoration series', service: 'Automotive', source: 'Referral', value: '5400', currency: 'USD', shootDate: day(3), inquiry: 'Stills and a drive film for the finished 911.' })
await call('crm/opportunities/' + j4 + '/stage', 'POST', { stage: 'proposal' })
await call('crm/followups', 'POST', { opportunity: j4, action: 'Send revised proposal', due: day(1) }).catch(() => {})
const j5 = await inquiry({ client: { name: 'Priya Shah' }, contact: { name: 'Priya Shah', email: 'priya@example.com' }, title: 'Engagement session', service: 'Portraits', source: 'Instagram', shootDate: day(16), inquiry: 'Hoping for golden-hour engagement photos in the hills. Are you free that weekend?', followup: { action: 'Reply to inquiry', due: day(0) } })
const j6 = await inquiry({ client: { name: 'Mara Ellis' }, contact: { name: 'Mara Ellis', email: 'mara@example.com' }, title: 'Mara & Jon — Elopement film', service: 'Wedding', source: 'Website', value: '3900', currency: 'USD', shootDate: day(24), inquiry: 'Two of us and a dog, somewhere with a view.' })
await call('crm/opportunities/' + j6 + '/stage', 'POST', { stage: 'conversation' })
await call('crm/activities', 'POST', { opportunity: j6, kind: 'call', body: 'Talked through locations. Sending options for the coast and the desert.' })
await call('crm/followups', 'POST', { opportunity: j6, action: 'Send location options', due: day(2) }).catch(() => {})
await query("UPDATE assets SET state='ready' WHERE poster<>''")
void jobs
console.log(JSON.stringify({ media, projects: { p1, p2, p3, p4 }, jobs: { j1, j2, j3, j4, j5, j6 }, raw }))
