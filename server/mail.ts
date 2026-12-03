// Outgoing email. Hosted: sent through Resend (RESEND_API_KEY, MAIL_FROM, optional MAIL_REPLY_TO).
// Local without a key: written to DATA_DIR/mail/ so it can be opened and checked.
// Never throws: a failed email must not fail the request that triggered it.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { cloud, dataDir } from './db.ts'

export interface Mail { to: string, subject: string, html: string, text: string }

export const replyTo = () => process.env.MAIL_REPLY_TO || ''

export async function sendMail(m: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM
  try {
    if (key && from) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text, ...(replyTo() ? { reply_to: replyTo() } : {}) }),
        signal: AbortSignal.timeout(5000),
      })
      if (!r.ok) console.error('mail: Resend answered ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 300))
      return r.ok
    }
    if (!cloud) {
      const dir = join(dataDir, 'mail'); await mkdir(dir, { recursive: true, mode: 0o700 })
      const name = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8)
      await writeFile(join(dir, name + '.html'), m.html, { mode: 0o600 })
      await writeFile(join(dir, name + '.txt'), 'To: ' + m.to + '\nSubject: ' + m.subject + '\n\n' + m.text, { mode: 0o600 })
      return true
    }
    console.warn('mail: RESEND_API_KEY or MAIL_FROM is not set; nothing sent')
    return false
  } catch (e) {
    console.error('mail: ' + (e instanceof Error ? e.message : String(e)))
    return false
  }
}
