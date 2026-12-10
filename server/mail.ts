// Outgoing email. Hosted: sent through Resend (RESEND_API_KEY, MAIL_FROM, optional MAIL_REPLY_TO).
// Local without a key: written to DATA_DIR/mail/ so it can be opened and checked.
// Never throws: a failed email must not fail the request that triggered it. trySend says why it failed ('' when sent),
// for the gallery email queue, which retries; sendMail just says whether it went.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { cloud, dataDir } from './db.ts'

export interface Mail { to: string, subject: string, html: string, text: string, fromName?: string, replyTo?: string }

export const replyTo = () => process.env.MAIL_REPLY_TO || ''

const named = (name: string, from: string) => '"' + name.replace(/["\\<>\r\n]/g, '').slice(0, 70) + '" <' + (/<([^>]+)>/.exec(from)?.[1] || from).trim() + '>'

export async function sendMail(m: Mail): Promise<boolean> { return (await trySend(m)) === '' }

export async function trySend(m: Mail): Promise<string> {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM
  try {
    if (key && from) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        // A studio's own emails keep Rosette's sending address but show the studio's name, and replies go to the studio.
        body: JSON.stringify({ from: m.fromName ? named(m.fromName, from) : from, to: [m.to], subject: m.subject, html: m.html, text: m.text, ...((m.replyTo || replyTo()) ? { reply_to: m.replyTo || replyTo() } : {}) }),
        signal: AbortSignal.timeout(5000),
      })
      if (r.ok) return ''
      const why = 'The email provider answered ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 300)
      console.error('mail: ' + why)
      return why
    }
    if (!cloud) {
      const dir = join(dataDir, 'mail'); await mkdir(dir, { recursive: true, mode: 0o700 })
      const name = new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8)
      await writeFile(join(dir, name + '.html'), m.html, { mode: 0o600 })
      await writeFile(join(dir, name + '.txt'), 'To: ' + m.to + '\nSubject: ' + m.subject + '\n\n' + m.text, { mode: 0o600 })
      return ''
    }
    console.warn('mail: RESEND_API_KEY or MAIL_FROM is not set; nothing sent')
    return 'Email sending isn’t set up on this server.'
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e)
    console.error('mail: ' + why)
    return why || 'The email could not be sent.'
  }
}
