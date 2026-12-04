// Pre-launch waiting list: anyone can add their email; nothing is ever read back to the browser.
import { query } from './db.ts'
import { fail, json, str } from './util.ts'
import { replyTo, sendMail } from './mail.ts'
import { waitlistEmail } from './waitlist-email.ts'
const roles = ['', 'video', 'photo', 'both']

// At most 8 attempts per address in 10 minutes. Kept in memory, so each server instance counts on its own:
// enough to blunt a script hammering one instance, not a defence against a distributed flood.
const WINDOW = 10 * 60_000, MAX = 8
const hits = new Map<string, number[]>()
function limited(ip: string) {
  if (!ip) return false
  const now = Date.now(), recent = (hits.get(ip) || []).filter(t => now - t < WINDOW)
  recent.push(now); hits.set(ip, recent)
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > WINDOW) hits.delete(k)
  return recent.length > MAX
}

// site: the public origin the person signed up on, for the share link in the email. ip: for the rate limit only, never stored.
export async function joinWaitlist(b: Record<string, any>, site: string, ip = '') {
  if (limited(ip)) fail(429, 'Too many tries from this connection. Wait a few minutes and try again.')
  const email = str(b.email, 254, 'email').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Check the email address, e.g. you@studio.com.')
  // Bots fill every field; people never see this one, and its meaningless name keeps browser autofill away from it.
  // Trapped sign-ups are logged (domain only), so a real person caught by mistake shows up in the logs.
  if (typeof b.rz_hp === 'string' && b.rz_hp) { console.warn('waitlist: honeypot filled, dropped a sign-up from @' + email.split('@')[1]); return json({ ok: true }) }
  // Faster than a person can type: ask again rather than drop it, in case it was autofill and a quick click.
  if (typeof b.t === 'number' && b.t < 800) fail(400, 'That was quick. Press Join the waiting list once more.')
  const role = typeof b.role === 'string' && roles.includes(b.role) ? b.role : ''
  const source = typeof b.source === 'string' ? b.source.replace(/[^\w.-]/g, '').slice(0, 60) : ''
  // Joining twice is harmless, and the reply is the same either way so the list can't be probed.
  const added = await query('INSERT INTO waitlist(email,role,source,created) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING email', [email, role, source, Date.now()])
  // One confirmation per address, ever: only a new row sends it, so repeat sign-ups can't be used to spam someone.
  if (added.length) await sendMail(waitlistEmail(email, role, site, !!replyTo()))
  return json({ ok: true })
}
