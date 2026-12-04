// "You're on the list" email for the waiting list, in the Rosette palette (white, rose, black).
// Table layout and inline styles, so it holds up in Gmail, Outlook and Apple Mail.
import type { Mail } from './mail.ts'

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const INK = '#141012', MUTED = '#55494c', ROSE = '#c8324a', ROSE_TEXT = '#a3243a', LINE = '#efe6e6', BLUSH = '#fcf3f1'
const FONT = "'Poppins','Helvetica Neue',Helvetica,Arial,sans-serif"

const forRole: Record<string, string> = {
  video: 'your films',
  photo: 'your photo sets',
  both: 'your films and photo sets',
}

const POINTS: [string, string][] = [
  ['Store the shoot', 'Private cloud storage for every project, with uploads that pick up where they left off.'],
  ['Deliver the gallery', 'One private link with your logo, your colors and your download rules.'],
  ['Keep the client', 'Inquiries, bookings and follow-ups next to every project.'],
]

export function waitlistEmail(email: string, role: string, site: string, canReply: boolean): Mail {
  const work = forRole[role] || 'your work'
  const share = site.replace(/\/$/, '') + '/waitlist?ref=email'
  const subject = 'You’re on the Rosette waiting list'
  const removal = canReply ? 'Didn’t sign up, or changed your mind? Reply to this email and we’ll remove you.' : 'Didn’t sign up? You can ignore this email.'

  const text = [
    'You’re on the list.',
    '',
    'Thanks for joining the Rosette waiting list. We’ll email you once, when Rosette opens, so you can set up a private workspace for ' + work + '.',
    '',
    ...POINTS.map(([h, t]) => '• ' + h + ': ' + t),
    '',
    'Know someone who should hear about it? Share ' + share,
    '',
    '—',
    'You’re getting this because ' + email + ' joined the waiting list at ' + share + '. ' + removal,
  ].join('\n')

  const point = ([h, t]: [string, string]) => `<tr><td style="padding:0 0 14px 0;vertical-align:top;width:22px"><div style="width:8px;height:8px;margin-top:8px;border-radius:8px;background:${ROSE}"></div></td><td style="padding:0 0 14px 0;font:15px/1.55 ${FONT};color:${MUTED}"><b style="color:${INK};font-weight:600">${esc(h)}.</b> ${esc(t)}</td></tr>`

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="display:none;max-height:0;overflow:hidden">We’ll email you once, when Rosette opens.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
  <tr><td style="padding:0 0 28px 0;font:700 24px/1 ${FONT};letter-spacing:-0.04em;color:${INK}">rosette<span style="color:${ROSE};padding-left:2px">&#10047;</span></td></tr>
  <tr><td style="border:1px solid ${LINE};border-radius:20px;padding:32px 28px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="padding:0 0 6px 0"><span style="display:inline-block;width:34px;height:34px;border-radius:34px;background:${BLUSH};color:${ROSE};font:700 18px/34px ${FONT};text-align:center">&#10003;</span></td></tr>
      <tr><td style="padding:12px 0 8px 0;font:600 26px/1.2 ${FONT};letter-spacing:-0.02em;color:${INK}">You’re on the list.</td></tr>
      <tr><td style="padding:0 0 24px 0;font:16px/1.6 ${FONT};color:${MUTED}">Thanks for joining the Rosette waiting list. We’ll email you once, when Rosette opens, so you can set up a private workspace for ${esc(work)}.</td></tr>
      <tr><td style="border-top:1px solid ${LINE};padding:22px 0 8px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${POINTS.map(point).join('')}</table></td></tr>
      <tr><td style="padding:6px 0 0 0;font:15px/1.55 ${FONT};color:${MUTED}">Know someone who should hear about it? <a href="${esc(share)}" style="color:${ROSE_TEXT};font-weight:600;text-decoration:none">Share the waiting list</a></td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:20px 6px 0 6px;font:12px/1.6 ${FONT};color:#716467">You’re getting this because ${esc(email)} joined the waiting list at ${esc(share.replace(/^https?:\/\//, ''))}. ${esc(removal)}</td></tr>
</table>
</td></tr></table>
</body></html>`

  return { to: email, subject, html, text }
}
