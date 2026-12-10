// Gallery emails, in the same table layout as the waiting-list email so they hold up in Gmail, Outlook and Apple Mail.
// The client's reminder comes from the studio (its name and accent); the creator's emails come from Rosette.
import type { Mail } from './mail.ts'

const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const INK = '#141012', MUTED = '#55494c', ROSE = '#c8324a', LINE = '#efe6e6', BLUSH = '#fcf3f1'
const FONT = "'Poppins','Helvetica Neue',Helvetica,Arial,sans-serif"
// A studio's accent can be pale; buttons fall back to Rosette's rose when white text wouldn't read on it.
function buttonColor(hex: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return ROSE
  const n = parseInt(m[1], 16), lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return 1.05 / (L + 0.05) >= 4.5 ? hex : ROSE
}

function layout(o: { subject: string, preheader: string, brand: string, body: string, foot: string }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="display:none;max-height:0;overflow:hidden">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
  <tr><td style="padding:0 0 28px 0;font:700 22px/1.2 ${FONT};letter-spacing:-0.03em;color:${INK}">${o.brand}</td></tr>
  <tr><td style="border:1px solid ${LINE};border-radius:20px;padding:32px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${o.body}</table></td></tr>
  <tr><td style="padding:20px 6px 0 6px;font:12px/1.6 ${FONT};color:#716467">${o.foot}</td></tr>
</table>
</td></tr></table>
</body></html>`
}
const rosette = `rosette<span style="color:${ROSE};padding-left:2px">&#10047;</span>`
const heading = (t: string) => `<tr><td style="padding:0 0 10px 0;font:600 24px/1.25 ${FONT};letter-spacing:-0.02em;color:${INK}">${t}</td></tr>`
const para = (t: string, pad = 22) => `<tr><td style="padding:0 0 ${pad}px 0;font:16px/1.6 ${FONT};color:${MUTED}">${t}</td></tr>`
const button = (href: string, label: string, color = ROSE) => `<tr><td style="padding:4px 0 6px 0"><a href="${esc(href)}" style="display:inline-block;padding:13px 22px;border-radius:999px;background:${color};color:#ffffff;font:600 15px/1 ${FONT};text-decoration:none">${esc(label)}</a></td></tr>`

// To the client, a week before and on the last day.
export function closingEmail(o: { to: string, studio: string, accent: string, title: string, day: string, lastDay: boolean, link: string, downloads: boolean, files: number }): Mail {
  const when = o.lastDay ? 'closes tomorrow' : 'closes on ' + o.day
  const subject = 'Your gallery ' + when + ': ' + o.title
  const ask = o.downloads ? 'Download your photos to your computer before then so you keep them safe.' : 'Take one more look before then, and get in touch with ' + o.studio + ' if you need anything from it.'
  const lead = (o.lastDay ? 'A last reminder: your gallery' : 'Your gallery') + ' <b style="color:' + INK + '">' + esc(o.title) + '</b> from ' + esc(o.studio) + ' ' + (o.lastDay ? 'closes tomorrow, ' + esc(o.day) + '. After that, the link stops working.' : 'has one week left. After ' + esc(o.day) + ', the link stops working.')
  const text = [
    (o.lastDay ? 'A last reminder: your gallery "' : 'Your gallery "') + o.title + '" from ' + o.studio + ' ' + (o.lastDay ? 'closes tomorrow, ' + o.day + '. After that, the link stops working.' : 'has one week left. After ' + o.day + ', the link stops working.'),
    '', ask, '', (o.downloads ? 'Open your gallery and use "Download all": ' : 'Open your gallery: ') + o.link,
    '', '—', 'Sent by Rosette for ' + o.studio + '. Reply to this email to reach them.',
  ].join('\n')
  const html = layout({
    subject, preheader: ask, brand: esc(o.studio),
    body: heading(o.lastDay ? 'Your gallery closes tomorrow' : 'Your gallery closes on ' + esc(o.day)) + para(lead, 14) + para(esc(ask)) +
      button(o.link, o.downloads ? 'Open and download all' : 'Open your gallery', buttonColor(o.accent)) +
      `<tr><td style="padding:14px 0 0 0;font:13px/1.5 ${FONT};color:${MUTED}">${o.files} item${o.files === 1 ? '' : 's'} · ${esc(o.link.replace(/^https?:\/\//, ''))}</td></tr>`,
    foot: 'Sent by Rosette for ' + esc(o.studio) + '. Reply to this email to reach them.',
  })
  return { to: o.to, subject, html, text }
}

// To the creator, alongside the client's last-day reminder.
// reminded: the address the provider accepted the client's reminder for. failed: the address it couldn't be delivered to.
export function closingNoticeEmail(o: { to: string, title: string, client: string, day: string, link: string, reminded: string, failed?: string }): Mail {
  const subject = o.title + ' closes tomorrow'
  const who = o.reminded ? 'We sent ' + o.reminded + ' a last reminder to download their files.'
    : o.failed ? 'We couldn’t deliver the last reminder to ' + o.failed + '. Send them a note if they still need their files.'
    : 'There’s no client email on this gallery, so no reminder went out. Send them a note if they still need their files.'
  const text = ['Your gallery "' + o.title + '"' + (o.client ? ' for ' + o.client : '') + ' closes tomorrow, ' + o.day + '.', '', who, '', 'Need more time? Change the date in the gallery builder: ' + o.link].join('\n')
  const html = layout({
    subject, preheader: who, brand: rosette,
    body: heading(esc(o.title) + ' closes tomorrow') + para('Your gallery' + (o.client ? ' for ' + esc(o.client) : '') + ' closes tomorrow, ' + esc(o.day) + '. ' + esc(who)) + button(o.link, 'Change the date'),
    foot: 'You’re getting this because you set a closing date on this gallery in Rosette.',
  })
  return { to: o.to, subject, html, text }
}

// To the creator, after a client hearts photos or sends a note (once things go quiet).
export function repliesEmail(o: { to: string, title: string, client: string, hearts: number, newHearts: number, notes: { label: string, message: string, name: string }[], link: string }): Mail {
  const who = o.client || 'Your client'
  const loved = o.hearts ? who + ' loved ' + o.hearts + ' photo' + (o.hearts === 1 ? '' : 's') : ''
  const noted = o.notes.length ? (o.notes.length === 1 ? 'sent you a note' : 'sent you ' + o.notes.length + ' notes') : ''
  const subject = (loved ? loved + (noted ? ' and ' + noted : '') : who + ' ' + noted) + ' · ' + o.title
  const quote = (n: { label: string, message: string, name: string }) => [n.label, n.message].filter(Boolean).join(' — ') + (n.name ? ' (' + n.name + ')' : '')
  const text = [
    subject.replace(' · ' + o.title, '') + ' in "' + o.title + '".', '',
    ...o.notes.map(n => '“' + quote(n) + '”'), ...(o.notes.length ? [''] : []),
    (o.hearts ? 'See which photos they loved: ' : 'Open the gallery: ') + o.link,
  ].join('\n')
  const note = (n: { label: string, message: string, name: string }) => `<tr><td style="padding:0 0 12px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:${BLUSH};border-radius:14px;padding:14px 16px;font:15px/1.55 ${FONT};color:${INK}">${n.label ? '<b>' + esc(n.label) + '</b>' : ''}${n.label && n.message ? '<br>' : ''}${esc(n.message)}${n.name ? `<div style="padding-top:6px;font-size:13px;color:${MUTED}">— ${esc(n.name)}</div>` : ''}</td></tr></table></td></tr>`
  const html = layout({
    subject, preheader: o.notes[0] ? quote(o.notes[0]) : loved, brand: rosette,
    body: heading(esc(subject.replace(' · ' + o.title, ''))) + para('In <b style="color:' + INK + '">' + esc(o.title) + '</b>' + (o.newHearts && o.newHearts !== o.hearts ? ', ' + o.newHearts + ' new since we last wrote.' : '.'), 18) +
      o.notes.map(note).join('') + button(o.link, o.hearts ? 'See the loved photos' : 'Open the gallery'),
    foot: 'You’re getting this because a client replied to a gallery you delivered with Rosette.',
  })
  return { to: o.to, subject, html, text }
}

// To the studio, the moment someone sends its inquiry form: who, what they asked, and a link to the job. Replying to
// the email goes straight to the person who asked.
export function inquiryEmail(o: { to: string, name: string, email: string, message: string, shootDate: string, source: string, link: string }): Mail {
  const subject = 'New inquiry from ' + o.name
  const facts = [o.shootDate ? 'Shoot date: ' + o.shootDate : '', o.source ? 'Found you through: ' + o.source : ''].filter(Boolean)
  const text = [subject + ' (' + o.email + ')', '', o.message, '', ...facts, ...(facts.length ? [''] : []), 'Open the job in Rosette: ' + o.link, 'Reply to this email to answer ' + o.name + ' directly.'].join('\n')
  const html = layout({
    subject, preheader: o.message.slice(0, 120), brand: rosette,
    body: heading(esc(subject)) + para(esc(o.email) + (facts.length ? '<br>' + facts.map(esc).join('<br>') : ''), 16) +
      `<tr><td style="padding:0 0 20px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:${BLUSH};border-radius:14px;padding:14px 16px;font:15px/1.55 ${FONT};color:${INK};white-space:pre-wrap">${esc(o.message)}</td></tr></table></td></tr>` +
      button(o.link, 'Open the job') + para('Reply to this email to answer ' + esc(o.name) + ' directly.', 0),
    foot: 'You’re getting this because someone sent your Rosette inquiry form. It’s also in Clients, with a follow-up to reply today.',
  })
  return { to: o.to, subject, html, text, replyTo: o.email }
}
