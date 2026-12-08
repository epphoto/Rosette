// What a client does in a delivered gallery besides looking: hearts on the photos they love, a one-tap note to the
// studio, and "Download all". Plus the two emails that follow from it, sent by the worker: a short digest to the
// studio when a client replies, and the "your gallery closes soon" reminders to the client.
import { createHash, randomUUID } from 'node:crypto'
import { query } from './db.ts'
import type { Row } from './db.ts'
import { body, fail, json, str, ticket, unticket } from './util.ts'
import { readObject } from './storage.ts'
import { sendMail } from './mail.ts'
import { archiveNames, zipLength, zipStream } from './zip.ts'
import { closingEmail, closingNoticeEmail, repliesEmail } from './gallery-email.ts'

type Draft = { sections: { name: string, items: string[] }[] }

export const REACTIONS: Record<string, string> = {
  love: 'Love them',
  wow: 'Wow',
  thanks: 'Thank you!',
  share: 'Can’t wait to share these',
}

const DAY = 86400000

// The live gallery behind a client link, or a 404/410 the client can understand.
export async function liveProject(token: string) {
  const [p] = token ? await query('SELECT * FROM projects WHERE token=? AND live IS NOT NULL', [token]) : []
  if (!p) fail(404, 'This gallery is unavailable.')
  if (closed(p)) {
    const [w] = await query('SELECT name FROM workspaces WHERE id=?', [p.owner])
    fail(410, 'This gallery closed on ' + dayText(p.expires_day) + '. Contact ' + (w?.name || 'your photographer') + ' if you still need your files.')
  }
  return p
}
export const closed = (p: Row) => p.expires_at != null && Number(p.expires_at) <= Date.now()
export const dayText = (day: string) => day ? new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''

// Shared by every visitor with the link, and cheap enough to allow plenty: a busy client hearts a lot of photos.
async function limit(key: string, max: number) {
  const now = Date.now(), id = createHash('sha256').update('reply:' + key).digest('hex')
  const [row] = await query('INSERT INTO attempts(id,n,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET n=CASE WHEN attempts.expires<? THEN 1 ELSE attempts.n+1 END, expires=CASE WHEN attempts.expires<? THEN ? ELSE attempts.expires END RETURNING n', [id, now + 600000, now, now, now + 600000])
  if (Number(row.n) > max) fail(429, 'That’s a lot of taps. Try again in a few minutes.')
}

export async function heartsFor(project: string) {
  return (await query('SELECT asset FROM hearts WHERE project=? ORDER BY created', [project])).map(r => String(r.asset))
}
export async function notesFor(project: string) {
  return (await query('SELECT id,reaction,message,name,created FROM notes WHERE project=? ORDER BY created DESC LIMIT 50', [project]))
    .map(n => ({ id: n.id, reaction: n.reaction, label: REACTIONS[n.reaction] || '', message: n.message, name: n.name, created: Number(n.created) }))
}

export async function galleryAction(req: Request, token: string, action: string, ip: string) {
  const p = await liveProject(token), live: Draft = JSON.parse(p.live)
  if (action === 'zip' && req.method === 'GET') return zip(p, live, new URL(req.url).searchParams.get('loved') === '1')
  if (req.method !== 'POST') fail(404, 'Not found.')
  const b = await body(req)
  if (action === 'heart') {
    await limit(ip + ':' + p.id + ':heart', 600)
    const id = String(b.file || '')
    if (!live.sections.some(s => s.items.includes(id))) fail(404, 'File unavailable.')
    if (typeof b.on !== 'boolean') fail(400, 'Say whether the photo is loved.')
    if (b.on) await query('INSERT INTO hearts(project,asset,created) VALUES(?,?,?) ON CONFLICT(project,asset) DO NOTHING', [p.id, id, Date.now()])
    else await query('DELETE FROM hearts WHERE project=? AND asset=?', [p.id, id])
    return json({ hearts: await heartsFor(p.id) })
  }
  if (action === 'note') {
    // A reaction sends at once; the words and name can follow, on the same note, with the edit ticket it returns.
    const message = str(b.message ?? '', 1000, 'message', true).trim(), name = str(b.name ?? '', 80, 'name', true).trim()
    if (b.edit) {
      const t = unticket(String(b.edit))
      if (t.use !== 'note' || t.project !== p.id) fail(403, 'This note can no longer be changed.')
      await query('UPDATE notes SET message=?,name=?,created=? WHERE id=? AND project=?', [message, name, Date.now(), t.id, p.id])
      return json({ ok: true })
    }
    const reaction = String(b.reaction || '')
    if (!REACTIONS[reaction] && !message) fail(400, 'Pick a reaction or write a few words.')
    // key: made by the client's page for this note, so a retry after a dropped connection finds the note already
    // sent instead of adding a second one (and a second line in the studio's email).
    const key = typeof b.key === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(b.key) ? b.key : ''
    if (key) { const [had] = await query('SELECT project FROM notes WHERE id=?', [key]); if (had) { if (had.project !== p.id) fail(409, 'Refresh the page and send your note again.'); return json({ ok: true, edit: ticket({ use: 'note', id: key, project: p.id }, 3600) }) } }
    await limit(ip + ':' + p.id + ':note', 12)
    const id = key || randomUUID()
    const made = await query('INSERT INTO notes(id,project,reaction,message,name,created) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id', [id, p.id, REACTIONS[reaction] ? reaction : '', message, name, Date.now()])
    if (!made.length) { const [had] = await query('SELECT project FROM notes WHERE id=?', [id]); if (had?.project !== p.id) fail(409, 'Refresh the page and send your note again.') }
    return json({ ok: true, edit: ticket({ use: 'note', id, project: p.id }, 3600) })
  }
  fail(404, 'Not found.')
}

async function zip(p: Row, live: Draft, loved: boolean) {
  if (!p.downloads) fail(403, 'Downloads are turned off for this gallery.')
  const want = loved ? new Set(await heartsFor(p.id)) : null
  const assets = new Map((await query("SELECT id,filename,object_key,bytes FROM assets WHERE project=? AND state<>'uploading'", [p.id])).map(a => [a.id, a]))
  // In the creator's order. With more than one section, each gets its own folder in the archive.
  const filled = live.sections.filter(s => s.items.some(id => assets.has(id) && (!want || want.has(id))))
  const seen = new Set<string>(), picked: { folder: string, a: Row }[] = []
  for (const s of filled) for (const id of s.items) {
    if (seen.has(id) || !assets.has(id) || (want && !want.has(id))) continue
    seen.add(id); picked.push({ folder: filled.length > 1 ? s.name : '', a: assets.get(id)! })
  }
  if (!picked.length) fail(404, loved ? 'Heart a few photos first.' : 'There’s nothing to download yet.')
  const names = archiveNames(picked.map(x => ({ folder: x.folder, name: x.a.filename })))
  const entries = picked.map(({ a }, i) => ({
    name: names[i], size: Number(a.bytes),
    open: async () => { const r = await readObject(a.object_key); if (!r.body) throw new Error('empty file'); return r.body },
  }))
  const title = String(p.title).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Gallery'
  const file = title + (loved ? ' (loved)' : '') + '.zip'
  return new Response(zipStream(entries), {
    headers: {
      'Content-Type': 'application/zip', 'Content-Length': String(zipLength(entries)),
      'Content-Disposition': "attachment; filename=\"" + file.replace(/[^\x20-\x7e]|"/g, '_') + "\"; filename*=UTF-8''" + encodeURIComponent(file),
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    },
  })
}

// ---------- expiry ----------
// The creator picks a day; the link closes at the end of that day in the creator's own time zone (the browser
// sends that moment). Reminders already due when the date is set are skipped, so setting a date never fires one.
export function expiryFields(b: Row) {
  const day = str(b.day ?? '', 10, 'date', true)
  if (!day) return { day: '', at: null as number | null, email: '', reminded: 0 }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day + 'T00:00:00Z'))) fail(400, 'Choose a valid date.')
  const at = Number(b.at), end = Date.parse(day + 'T23:59:59.999Z')
  if (!Number.isFinite(at) || Math.abs(at - end) > 15 * 3600000) fail(400, 'Choose a valid date.')
  if (at <= Date.now()) fail(400, 'Choose a date after today.')
  if (at > Date.now() + 3 * 366 * DAY) fail(400, 'Choose a date within three years.')
  const email = str(b.email ?? '', 254, 'email', true).trim().toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email for the reminder.')
  return { day, at, email, reminded: stage(at) }
}
// 0: more than a week left. 1: within a week (the first reminder). 2: the last day or so (the second).
const stage = (at: number) => { const left = at - Date.now(); return left <= 36 * 3600000 ? 2 : left <= 7 * DAY ? 1 : 0 }

// The client's address for reminders: the one the creator typed, else the linked CRM client's.
async function clientEmail(p: Row) {
  if (p.reminder_email) return String(p.reminder_email)
  if (!p.client_id) return ''
  const [c] = await query("SELECT COALESCE((SELECT k.email FROM contacts k WHERE k.client=c.id AND k.email<>'' ORDER BY k.created LIMIT 1),c.email) AS email FROM clients c WHERE c.id=?", [p.client_id])
  return String(c?.email || '')
}

const site = () => (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '')

// Run by the worker every few minutes. Each step marks its rows before sending, so two workers never send twice.
export async function sendDueEmails() {
  const now = Date.now()
  const due = await query('SELECT p.*,w.name AS studio,w.email AS studio_email,w.accent FROM projects p JOIN workspaces w ON w.id=p.owner WHERE p.live IS NOT NULL AND p.token IS NOT NULL AND p.expires_at IS NOT NULL AND p.expires_at>? AND p.expires_at<=? AND p.reminded<2', [now, now + 7 * DAY])
  for (const p of due) {
    const next = stage(Number(p.expires_at))
    if (next <= Number(p.reminded)) continue
    if (!(await query('UPDATE projects SET reminded=? WHERE id=? AND reminded=? RETURNING id', [next, p.id, p.reminded])).length) continue
    const to = await clientEmail(p), link = site() + '/g/' + p.token, files = (JSON.parse(p.live) as Draft).sections.reduce((n, s) => n + s.items.length, 0)
    if (to) await sendMail({ ...closingEmail({ to, studio: p.studio, accent: p.accent, title: p.title, day: dayText(p.expires_day), lastDay: next === 2, link, downloads: !!p.downloads, files }), fromName: p.studio + ' via Rosette', replyTo: p.studio_email })
    if (next === 2) await sendMail(closingNoticeEmail({ to: p.studio_email, title: p.title, client: p.client, day: dayText(p.expires_day), link: site() + '/#project/' + p.id + '/gallery', reminded: to }))
  }
  // Reply digests wait for a quiet spell, so a client hearting 30 photos sends one email, not 30.
  const quiet = now - 10 * 60000
  const fresh = await query('SELECT p.id,p.title,p.client,p.notified_at,w.email AS studio_email,MAX(x.created) AS latest FROM projects p JOIN workspaces w ON w.id=p.owner JOIN (SELECT project,created FROM hearts UNION ALL SELECT project,created FROM notes) x ON x.project=p.id WHERE x.created>p.notified_at GROUP BY p.id,p.title,p.client,p.notified_at,w.email', [])
  for (const p of fresh) {
    if (Number(p.latest) > quiet) continue
    if (!(await query('UPDATE projects SET notified_at=? WHERE id=? AND notified_at=? RETURNING id', [now, p.id, p.notified_at])).length) continue
    const [h] = await query('SELECT COUNT(*) AS n FROM hearts WHERE project=?', [p.id])
    const [nh] = await query('SELECT COUNT(*) AS n FROM hearts WHERE project=? AND created>?', [p.id, p.notified_at])
    const notes = (await query('SELECT reaction,message,name FROM notes WHERE project=? AND created>? ORDER BY created', [p.id, p.notified_at])).map(n => ({ label: REACTIONS[n.reaction] || '', message: n.message, name: n.name }))
    if (!Number(nh.n) && !notes.length) continue
    await sendMail(repliesEmail({ to: p.studio_email, title: p.title, client: p.client, hearts: Number(h.n), newHearts: Number(nh.n), notes, link: site() + '/#project/' + p.id + '/gallery' }))
  }
}
