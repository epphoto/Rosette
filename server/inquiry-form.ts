// The studio's shareable inquiry form: a public page at /i/<token> whose submissions land in the
// pipeline as New inquiry, through the same addInquiry the creator uses in Clients.
import { createHash } from 'node:crypto'
import { query, transaction } from './db.ts'
import type { Row } from './db.ts'
import { fail, HttpError, json, opaque, str } from './util.ts'
import { addInquiry } from './crm.ts'
import { deliverEmails, enqueue } from './replies.ts'
import { inquiryEmail } from './gallery-email.ts'

// Where the link was placed, from ?source= on the link. A link can be forwarded, so this records the placement, not the person.
const PLACEMENTS = new Map([['instagram', 'Instagram'], ['website', 'Website']])
export const placement = (v: unknown) => (typeof v === 'string' && PLACEMENTS.get(v.trim().toLowerCase())) || 'Inquiry form'

// ---------- creator side (signed in) ----------
// The link is made once and kept, so a link already in a bio never breaks.
export async function formSettings(w: Row) {
  let [row] = await query('SELECT name,logo,accent,inquiry_token,inquiry_open FROM workspaces WHERE id=?', [w.id])
  if (!row?.inquiry_token) {
    await query('UPDATE workspaces SET inquiry_token=? WHERE id=? AND inquiry_token IS NULL', [opaque(), w.id])
    ;[row] = await query('SELECT name,logo,accent,inquiry_token,inquiry_open FROM workspaces WHERE id=?', [w.id])
  }
  return json({ token: row.inquiry_token, open: !!Number(row.inquiry_open), studio: { name: row.name, logo: row.logo || '', accent: row.accent } })
}
export async function setFormOpen(w: Row, b: Row) {
  if (typeof b.open !== 'boolean') fail(400, 'Choose whether the form takes inquiries.')
  await query('UPDATE workspaces SET inquiry_open=? WHERE id=?', [b.open ? 1 : 0, w.id])
  return formSettings(w)
}

// ---------- public side (no account) ----------
async function studio(token: string) {
  if (!/^[\w-]{16,128}$/.test(token)) fail(404, 'This inquiry form isn’t available.')
  const [w] = await query('SELECT id,name,email,logo,accent,inquiry_open FROM workspaces WHERE inquiry_token=?', [token])
  if (!w) fail(404, 'This inquiry form isn’t available.')
  return w
}
// Visitors only ever see the studio's identity and whether the form is open.
export async function formPage(token: string) {
  const w = await studio(token)
  return json({ studio: { name: w.name, logo: w.logo || '', accent: w.accent }, open: !!Number(w.inquiry_open) })
}

// Counted in the shared attempts table, so the limit holds across restarts: per visitor per form, and per form overall.
// Runs inside the submission's transaction: a refused or failed submission rolls its count back, so only inquiries
// actually made count, and copies of one submission (which never get this far) never count at all.
async function limit(q: typeof query, key: string, max: number, message: string) {
  const now = Date.now(), id = createHash('sha256').update('form:' + key).digest('hex')
  const [row] = await q('INSERT INTO attempts(id,n,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET n=CASE WHEN attempts.expires<? THEN 1 ELSE attempts.n+1 END, expires=CASE WHEN attempts.expires<? THEN ? ELSE attempts.expires END RETURNING n', [id, now + 600000, now, now, now + 600000])
  if (Number(row.n) > max) fail(429, message)
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Job titles hold 160 characters; a long name is shortened in the title only (the contact keeps it whole).
// The visitor's own date, which is usually the studio's too; anything more than a day from the server's is replaced by the server's.
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const today = (v: unknown) => { const now = Date.now(); return typeof v === 'string' && [iso(now - 864e5), iso(now), iso(now + 864e5)].includes(v) ? v : iso(now) }
const title = (name: string) => { const t = 'Inquiry from ' + name; return t.length > 160 ? t.slice(0, 159).trimEnd() + '…' : t }
export async function submitForm(token: string, b: Row, ip = '') {
  const w = await studio(token)
  if (!Number(w.inquiry_open)) fail(410, w.name + ' isn’t taking inquiries through this form right now.')
  const key = str(b.key, 64, 'submission')
  if (!/^[\w-]{16,64}$/.test(key)) fail(400, 'Reload the page and try again.')
  // A retry or double-click with the same key gets the inquiry already made.
  const [done] = await query('SELECT opportunity FROM form_submissions WHERE id=? AND owner=?', [key, w.id])
  if (done) return json({ ok: true, studio: w.name })
  // Same spam guards as the waiting list: a hidden field people never see, and a minimum time to fill the form.
  if (typeof b.rz_hp === 'string' && b.rz_hp) { console.warn('inquiry form: honeypot filled, dropped a submission'); return json({ ok: true, studio: w.name }) }
  if (typeof b.t === 'number' && b.t < 1500) fail(400, 'That was quick. Press Send inquiry once more.')

  const name = str(b.name ?? '', 160, 'name', true).trim()
  if (!name) fail(400, 'Add your name.')
  const email = str(b.email ?? '', 254, 'email', true).trim().toLowerCase()
  if (!email) fail(400, 'Add your email address.')
  if (!EMAIL.test(email)) fail(400, 'Check the email address, e.g. you@example.com.')
  const message = str(b.message ?? '', 4000, 'message', true).trim()
  if (!message) fail(400, 'Tell the studio about your shoot.')
  const source = placement(b.source)

  let sent = false
  const attempt = () => transaction(async q => {
    // Claim the key first: a second request with the same key waits here, then finds the first one's row.
    const claimed = await q('INSERT INTO form_submissions(id,owner,created) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id', [key, w.id, Date.now()])
    if (!claimed.length) return json({ ok: true, studio: w.name })
    if (ip) await limit(q, ip + ':' + w.id, 6, 'Too many inquiries from this connection. Wait a few minutes and try again.')
    await limit(q, 'all:' + w.id, 60, 'This form is busy right now. Try again in a few minutes.')
    // A returning client reuses their contact (and its client); anyone new becomes an individual client with one contact.
    const [known] = await q('SELECT id,client FROM contacts WHERE owner=? AND email=?', [w.id, email])
    const people = known ? { client: { id: known.client }, contact: { id: known.id } } : { client: { name, kind: 'individual' }, contact: { name, email } }
    const { opportunity } = await addInquiry(q, w, { ...people, title: title(name), source, inquiry: message, shootDate: b.shootDate || '', via: 'Sent through your inquiry form',
      // Same first step a manual inquiry gets, so it shows up in Follow-ups and on the Overview, not only in the pipeline.
      followup: { action: 'Reply to inquiry', due: today(b.today) } })
    await q('UPDATE form_submissions SET opportunity=? WHERE id=?', [opportunity, key])
    // Tell the studio straight away. Queued in the same transaction, so the email exists exactly when the inquiry does,
    // and a provider hiccup retries it instead of losing it.
    if (w.email) await enqueue(q, null, 'inquiry', inquiryEmail({ to: w.email, name, email, message, shootDate: String(b.shootDate || ''), source, link: (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '') + '/#crm/job/' + opportunity }))
    sent = true
    return json({ ok: true, studio: w.name }, 201)
  })
  // Two first inquiries from one new email at the same moment both try to add the contact; the loser's
  // transaction rolls back whole, and its retry finds the contact the winner made and reuses it.
  let res: Response
  try { res = await attempt() }
  catch (e) { if (e instanceof HttpError && e.status === 409) res = await attempt(); else throw e }
  // Send now rather than on the worker's next round; the worker still retries anything that fails.
  if (sent) void deliverEmails().catch(err => console.error('Inquiry email failed:', err instanceof Error ? err.message : err))
  return res
}
