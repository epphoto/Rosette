// What a client does in a delivered gallery besides looking: hearts on the photos they love, a one-tap note to the
// studio, and "Download all". Plus the two emails that follow from it, sent by the worker: a short digest to the
// studio when a client replies, and the "your gallery closes soon" reminders to the client.
import { createHash, randomUUID } from 'node:crypto'
import { query, transaction } from './db.ts'
import type { Row } from './db.ts'
import { body, fail, json, str, ticket, unticket } from './util.ts'
import { readObject } from './storage.ts'
import { trySend, type Mail } from './mail.ts'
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

// The creator sees every loved photo, whoever loved it; each visitor sees and changes only their own.
export async function heartsFor(project: string) {
  return (await query('SELECT asset,MIN(created) AS first FROM hearts WHERE project=? GROUP BY asset ORDER BY first', [project])).map(r => String(r.asset))
}
export async function visitorHearts(project: string, visitor: string) {
  if (!visitor) return []
  return (await query('SELECT asset FROM hearts WHERE project=? AND visitor=? ORDER BY created', [project, visitor])).map(r => String(r.asset))
}
// A random id the visitor's browser keeps for this site. Anything else counts as no visitor (nothing loved yet).
export const visitorId = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v) ? v : ''
export async function notesFor(project: string) {
  return (await query('SELECT id,reaction,message,name,created FROM notes WHERE project=? ORDER BY created DESC LIMIT 50', [project]))
    .map(n => ({ id: n.id, reaction: n.reaction, label: REACTIONS[n.reaction] || '', message: n.message, name: n.name, created: Number(n.created) }))
}

export async function galleryAction(req: Request, token: string, action: string, ip: string) {
  const p = await liveProject(token), live: Draft = JSON.parse(p.live)
  if (action === 'zip' && req.method === 'GET') { const q = new URL(req.url).searchParams; return zip(p, live, q.get('loved') === '1', visitorId(q.get('v'))) }
  if (req.method !== 'POST') fail(404, 'Not found.')
  const b = await body(req)
  if (action === 'heart') {
    await limit(ip + ':' + p.id + ':heart', 600)
    const id = String(b.file || '')
    if (!live.sections.some(s => s.items.includes(id))) fail(404, 'File unavailable.')
    if (typeof b.on !== 'boolean') fail(400, 'Say whether the photo is loved.')
    const visitor = visitorId(b.visitor)
    if (!visitor) fail(400, 'Refresh the page and try again.')
    if (b.on) await query('INSERT INTO hearts(project,asset,visitor,created) VALUES(?,?,?,?) ON CONFLICT(project,asset,visitor) DO NOTHING', [p.id, id, visitor, Date.now()])
    else await query('DELETE FROM hearts WHERE project=? AND asset=? AND visitor=?', [p.id, id, visitor])
    return json({ hearts: await visitorHearts(p.id, visitor) })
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

async function zip(p: Row, live: Draft, loved: boolean, visitor: string) {
  if (!p.downloads) fail(403, 'Downloads are turned off for this gallery.')
  const want = loved ? new Set(await visitorHearts(p.id, visitor)) : null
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
  // A date set inside the reminder window still gets its reminder: the most recent one due goes out on the worker's next
  // round (within a few minutes), instead of being counted as already sent. Five days out, the week-out email goes now
  // and the last-day one the day before; a day out, the last-day email goes now.
  return { day, at, email, reminded: Math.max(0, stage(at) - 1) }
}
// 0: more than a week left. 1: within a week (the first reminder). 2: the last day or so (the second).
const stage = (at: number) => { const left = at - Date.now(); return left <= 36 * 3600000 ? 2 : left <= 7 * DAY ? 1 : 0 }

// Who a gallery goes to. The contact on the booked job comes first. Without one, Rosette only picks an address when
// there is exactly one to pick (the client's only contact, or the client's own email when it has no contacts);
// with several, it returns no address and the creator chooses from the list.
export async function recipients(p: Row): Promise<{ email: string, choices: { name: string, email: string }[] }> {
  if (!p.client_id) return { email: '', choices: [] }
  const choices = (await query("SELECT name,email FROM contacts WHERE client=? AND email<>'' ORDER BY created,id", [p.client_id])).map(k => ({ name: String(k.name), email: String(k.email) }))
  const [job] = await query("SELECT k.email FROM opportunities o JOIN contacts k ON k.id=o.contact WHERE o.project=? AND k.email<>''", [p.id])
  if (job) return { email: String(job.email), choices }
  if (choices.length === 1) return { email: choices[0].email, choices }
  if (!choices.length) { const [c] = await query('SELECT email FROM clients WHERE id=?', [p.client_id]); return { email: String(c?.email || ''), choices: c?.email ? [{ name: '', email: String(c.email) }] : [] } }
  return { email: '', choices }
}
// The client's address for reminders: the one the creator typed, else the one recipients() can stand behind.
async function clientEmail(p: Row) {
  return p.reminder_email ? String(p.reminder_email) : (await recipients(p)).email
}

const site = () => (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '')

// ---------- outgoing gallery email ----------
// Emails are queued in the same transaction that marks what they're about (a reminder stage, a reply digest), so an
// email is never lost between "decided to send" and "sent". deliverEmails() then sends what's due and, when the
// provider fails, tries again later with growing waits, for about two days, before marking the email failed.
type Q = Parameters<Parameters<typeof transaction>[0]>[0]
const RETRY_MINUTES = [1, 5, 15, 60, 180, 360, 720, 1440]
export async function enqueue(q: Q, project: string | null, kind: string, m: Mail) {
  const now = Date.now()
  await q('INSERT INTO emails(id,project,kind,recipient,message,status,attempts,next_at,created) VALUES(?,?,?,?,?,?,0,?,?)', [randomUUID(), project, kind, m.to, JSON.stringify(m), 'queued', now, now])
}
// Closing reminders are rebuilt from the gallery as it is at each attempt, not as it was when queued: the current
// reminder address (so a corrected address is used on the retry), date, link and file count. A reminder whose gallery
// is unpublished, closed, has no date any more, or has moved to a different reminder stage is dropped (returns null);
// the scheduler queues the right one. The stage the email was queued for travels in the message as `stage`.
type Queued = Mail & { stage?: number, reminded?: string, failed?: string }
async function rebuild(e: Row): Promise<Queued | null> {
  const m: Queued = JSON.parse(e.message)
  if (e.kind !== 'closing' && e.kind !== 'closing-notice') return m
  const [p] = await query('SELECT p.*,w.name AS studio,w.email AS studio_email,w.accent FROM projects p JOIN workspaces w ON w.id=p.owner WHERE p.id=?', [e.project])
  if (!p || !p.live || !p.token || p.expires_at == null || closed(p)) return null
  const queued = m.stage ?? (/tomorrow/.test(m.subject) ? 2 : 1)
  if (e.kind === 'closing') {
    if (stage(Number(p.expires_at)) !== queued) return null
    const to = await clientEmail(p)
    if (!to) return null
    const files = (JSON.parse(p.live) as Draft).sections.reduce((n, s) => n + s.items.length, 0)
    return { ...closingEmail({ to, studio: p.studio, accent: p.accent, title: p.title, day: dayText(p.expires_day), lastDay: queued === 2, link: site() + '/g/' + p.token, downloads: !!p.downloads, files }), fromName: p.studio + ' via Rosette', replyTo: p.studio_email, stage: queued }
  }
  return { ...closingNoticeEmail({ to: p.studio_email, title: p.title, client: p.client, day: dayText(p.expires_day), link: site() + '/#project/' + p.id + '/gallery', reminded: m.reminded || '', failed: m.failed || '' }), reminded: m.reminded, failed: m.failed }
}
// The studio's "closes tomorrow" note goes once the client's last-day reminder has an outcome: after the provider
// accepts it, or after it finally fails, so the note never claims a reminder went out that didn't.
async function noticeAfter(e: Row, m: Queued, outcome: 'sent' | 'failed') {
  if (e.kind !== 'closing' || m.stage !== 2) return
  const [w] = await query('SELECT w.email FROM projects p JOIN workspaces w ON w.id=p.owner WHERE p.id=?', [e.project])
  if (!w?.email) return
  // Rebuilt from the gallery when it's sent, like the client's reminder; deliverEmails sends it in its next round.
  await transaction(q => enqueue(q, e.project, 'closing-notice', { to: String(w.email), subject: '', html: '', text: '', ...(outcome === 'sent' ? { reminded: m.to } : { failed: m.to }) } as Queued))
}
export async function deliverEmails() {
  // A second round sends the studio notes queued by the first (they follow the client's last-day reminder).
  for (let round = 0; round < 2; round++) if (!(await deliverRound())) break
}
async function deliverRound() {
  const now = Date.now()
  const due = await query("SELECT id FROM emails WHERE status='queued' AND next_at<=? AND lease<? ORDER BY next_at LIMIT 50", [now, now])
  for (const { id } of due) {
    // Claimed for two minutes, so a second worker never sends the same email while this one is. Still being due is part
    // of the claim: a worker that listed it before another one's failed attempt pushed it back doesn't retry it at once.
    const [e] = await query("UPDATE emails SET lease=? WHERE id=? AND status='queued' AND lease<? AND next_at<=? RETURNING *", [Date.now() + 120000, id, Date.now(), Date.now()])
    if (!e) continue
    const m = await rebuild(e)
    if (!m) { await query("UPDATE emails SET status='skipped',lease=0,last_error=? WHERE id=?", ['No longer needed: the gallery, its date or its reminder address changed.', e.id]); continue }
    // Keep the row showing who it's actually going to (the address may have been corrected since it was queued).
    if (m.to !== e.recipient) await query('UPDATE emails SET recipient=?,message=? WHERE id=?', [m.to, JSON.stringify(m), e.id])
    const why = await trySend(m), attempts = Number(e.attempts) + 1
    if (!why) { await query("UPDATE emails SET status='sent',attempts=?,sent_at=?,lease=0,last_error='' WHERE id=?", [attempts, Date.now(), e.id]); await noticeAfter(e, m, 'sent') }
    else if (attempts >= RETRY_MINUTES.length) { await query("UPDATE emails SET status='failed',attempts=?,lease=0,last_error=? WHERE id=?", [attempts, why.slice(0, 500), e.id]); await noticeAfter(e, m, 'failed') }
    else await query('UPDATE emails SET attempts=?,next_at=?,lease=0,last_error=? WHERE id=?', [attempts, Date.now() + RETRY_MINUTES[attempts - 1] * 60000, why.slice(0, 500), e.id])
  }
  return due.length
}
// Called when a gallery's closing date or reminder address is saved. A new or removed date cancels the reminders still
// waiting (the scheduler queues fresh ones for the new date); a corrected address alone keeps them and retries now,
// to the new address.
export async function reminderSettingsChanged(project: string, dateChanged: boolean) {
  if (dateChanged) await query("UPDATE emails SET status='skipped',last_error=? WHERE project=? AND kind IN ('closing','closing-notice') AND status='queued'", ['Replaced: the closing date changed.', project])
  else await query("UPDATE emails SET next_at=? WHERE project=? AND kind='closing' AND status='queued'", [Date.now(), project])
}
// The latest emails about a gallery, for the builder: who, and whether they went.
export async function emailsFor(project: string) {
  const rows = await query('SELECT kind,recipient,status,attempts,next_at,sent_at,created,last_error FROM emails WHERE project=? ORDER BY created DESC,id DESC LIMIT 6', [project])
  return rows.map(e => ({ kind: String(e.kind), to: String(e.recipient), status: e.status === 'queued' && Number(e.attempts) > 0 ? 'retrying' : String(e.status), attempts: Number(e.attempts), at: Number(e.status === 'sent' ? e.sent_at : e.status === 'queued' ? e.next_at : e.created), error: String(e.last_error || '') }))
}

// Run by the worker every few minutes: queue what's due, then send what's queued.
export async function sendDueEmails() {
  const now = Date.now()
  const due = await query('SELECT p.*,w.name AS studio,w.email AS studio_email,w.accent FROM projects p JOIN workspaces w ON w.id=p.owner WHERE p.live IS NOT NULL AND p.token IS NOT NULL AND p.expires_at IS NOT NULL AND p.expires_at>? AND p.expires_at<=? AND p.reminded<2', [now, now + 7 * DAY])
  for (const p of due) {
    const next = stage(Number(p.expires_at))
    if (next <= Number(p.reminded)) continue
    const to = await clientEmail(p), link = site() + '/g/' + p.token, files = (JSON.parse(p.live) as Draft).sections.reduce((n, s) => n + s.items.length, 0)
    await transaction(async q => {
      if (!(await q('UPDATE projects SET reminded=? WHERE id=? AND reminded=? RETURNING id', [next, p.id, p.reminded])).length) return
      if (to) await enqueue(q, p.id, 'closing', { ...closingEmail({ to, studio: p.studio, accent: p.accent, title: p.title, day: dayText(p.expires_day), lastDay: next === 2, link, downloads: !!p.downloads, files }), fromName: p.studio + ' via Rosette', replyTo: p.studio_email, stage: next } as Queued)
      // With no client address, the studio hears now that no reminder went out; otherwise once the client's has an outcome.
      else if (next === 2) await enqueue(q, p.id, 'closing-notice', closingNoticeEmail({ to: p.studio_email, title: p.title, client: p.client, day: dayText(p.expires_day), link: site() + '/#project/' + p.id + '/gallery', reminded: '' }))
    })
  }
  // Reply digests wait for a quiet spell, so a client hearting 30 photos sends one email, not 30.
  const quiet = now - 10 * 60000
  const fresh = await query('SELECT p.id,p.title,p.client,p.notified_at,w.email AS studio_email,MAX(x.created) AS latest FROM projects p JOIN workspaces w ON w.id=p.owner JOIN (SELECT project,created FROM hearts UNION ALL SELECT project,created FROM notes) x ON x.project=p.id WHERE x.created>p.notified_at GROUP BY p.id,p.title,p.client,p.notified_at,w.email')
  for (const p of fresh) {
    if (Number(p.latest) > quiet) continue
    const [h] = await query('SELECT COUNT(DISTINCT asset) AS n FROM hearts WHERE project=?', [p.id])
    const [nh] = await query('SELECT COUNT(DISTINCT asset) AS n FROM hearts WHERE project=? AND created>? AND asset NOT IN (SELECT asset FROM hearts WHERE project=? AND created<=?)', [p.id, p.notified_at, p.id, p.notified_at])
    const notes = (await query('SELECT reaction,message,name FROM notes WHERE project=? AND created>? ORDER BY created', [p.id, p.notified_at])).map(n => ({ label: REACTIONS[n.reaction] || '', message: n.message, name: n.name }))
    await transaction(async q => {
      if (!(await q('UPDATE projects SET notified_at=? WHERE id=? AND notified_at=? RETURNING id', [now, p.id, p.notified_at])).length) return
      if (Number(nh.n) || notes.length) await enqueue(q, p.id, 'replies', repliesEmail({ to: p.studio_email, title: p.title, client: p.client, hearts: Number(h.n), newHearts: Number(nh.n), notes, link: site() + '/#project/' + p.id + '/gallery' }))
    })
  }
  await deliverEmails()
}
