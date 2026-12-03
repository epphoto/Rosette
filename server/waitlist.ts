// Pre-launch waiting list: anyone can add their email; nothing is ever read back to the browser.
import { query } from './db.ts'
import { fail, json, str } from './util.ts'
import { replyTo, sendMail } from './mail.ts'
import { waitlistEmail } from './waitlist-email.ts'
const roles = ['', 'video', 'photo', 'both']
// site: the public origin the person signed up on, for the share link in the email.
export async function joinWaitlist(b: Record<string, any>, site: string) {
  // Bots fill every field; people never see this one.
  if (typeof b.company === 'string' && b.company) return json({ ok: true })
  const email = str(b.email, 254, 'email').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Check the email address, e.g. you@studio.com.')
  const role = typeof b.role === 'string' && roles.includes(b.role) ? b.role : ''
  const source = typeof b.source === 'string' ? b.source.replace(/[^\w.-]/g, '').slice(0, 60) : ''
  // Joining twice is harmless, and the reply is the same either way so the list can't be probed.
  const added = await query('INSERT INTO waitlist(email,role,source,created) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING email', [email, role, source, Date.now()])
  // One confirmation per address, ever: only a new row sends it, so repeat sign-ups can't be used to spam someone.
  if (added.length) await sendMail(waitlistEmail(email, role, site, !!replyTo()))
  return json({ ok: true })
}
