// The public inquiry form at /i/<token>: the studio's name, logo and accent, four fields, and nothing else.
import { ApiError, api, busyForm, esc, initials, message } from './ui.ts'

interface FormPage { studio: { name: string, logo: string, accent: string }, open: boolean }

const mark = (s: FormPage['studio']) => '<span class="iq-mark">' + (s.logo ? '<img src="' + esc(s.logo) + '" alt="">' : esc(initials(s.name))) + '</span>'

export async function inquiryPage(root: HTMLElement, token: string) {
  let page: FormPage
  try { page = await api<FormPage>('form/' + encodeURIComponent(token)) }
  catch (e) {
    const missing = e instanceof ApiError && e.status === 404
    root.innerHTML = '<main class="iq"><div class="iq-card iq-state"><h1>' + (missing ? 'This inquiry form isn’t available' : 'This form didn’t load') + '</h1><p>' + esc(missing ? 'The link may be mistyped, or the studio may have replaced it. Ask them for a current link.' : message(e)) + '</p>' + (missing ? '' : '<button type="button" class="secondary" data-reload>Try again</button>') + '</div></main>'
    root.querySelector('[data-reload]')?.addEventListener('click', () => location.reload())
    document.title = 'Inquiry form'
    return
  }
  const s = page.studio
  // The creator's preview from Clients: the same page visitors get, with sending turned off.
  const preview = new URLSearchParams(location.search).has('preview')
  document.title = 'Inquire with ' + s.name
  root.innerHTML = '<main class="iq" style="--brand:' + esc(s.accent) + ';--brand-hover:color-mix(in srgb,' + esc(s.accent) + ' 86%,#000)"><div class="iq-card">' +
    (preview ? '<p class="iq-preview" role="note">' + (page.open ? 'Preview of your inquiry form. Sending is turned off here.' : 'Preview of your inquiry form. It’s paused, so visitors see a paused message instead. Sending is turned off here.') + '</p>' : '') + '<header class="iq-head">' + mark(s) + '<span class="iq-studio">' + esc(s.name) + '</span></header>' +
    '<div class="iq-body"></div></div></main>'
  const body = root.querySelector<HTMLElement>('.iq-body')!
  const paused = () => { body.innerHTML = '<h1>Inquire with ' + esc(s.name) + '</h1><p class="iq-lede iq-paused" role="status">' + esc(s.name) + ' isn’t taking inquiries through this form right now. If you already know them, contact them directly.</p>' }
  if (!page.open && !preview) { paused(); return }

  // One key per visit: a double-click or a retried request can't send the same inquiry twice.
  const key = crypto.randomUUID(), loaded = Date.now()
  const source = new URLSearchParams(location.search).get('source') || ''
  body.innerHTML = '<h1>Inquire with ' + esc(s.name) + '</h1>' +
    '<form class="form iq-form" novalidate>' +
    '<label>Name<input name="name" required maxlength="160" autocomplete="name" data-error="Add your name."></label>' +
    '<label>Email address<input name="email" type="email" required maxlength="254" autocomplete="email" inputmode="email" pattern="[^\\s@]+@[^\\s@]+\\.[^\\s@]+" data-error="Add your email address." data-error-format="Check the email address, e.g. you@example.com."></label>' +
    '<label><span>Shoot date <small>Optional</small></span><input name="shootDate" type="date" aria-describedby="iq-date-hint"><span class="iq-hint" id="iq-date-hint">An estimate is fine. Leave blank if you’re still figuring it out.</span></label>' +
    '<label>Tell us about your shoot<textarea name="message" required maxlength="4000" rows="5" placeholder="We’re planning a company event in Buffalo and would love photo and video coverage." data-error="Tell ' + esc(s.name) + ' about your shoot."></textarea></label>' +
    // People never see this field; bots fill it. The meaningless name keeps browser autofill away from it.
    '<div class="iq-trap" aria-hidden="true"><label>Leave this empty<input name="rz_hp" tabindex="-1" autocomplete="off"></label></div>' +
    '<div class="form-error" role="alert"></div>' +
    '<button type="submit" class="primary iq-send" data-busy="Sending…">Send inquiry</button>' +
    '</form>'
  const form = body.querySelector<HTMLFormElement>('form')!
  busyForm(form, async () => {
    const v = new FormData(form)
    if (preview) { form.querySelector<HTMLElement>('.form-error')!.textContent = 'This is a preview, so nothing was sent. Visitors see a confirmation here.'; return }
    try {
      await api('form/' + encodeURIComponent(token), 'POST', { key, source, t: Date.now() - loaded, today: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), rz_hp: v.get('rz_hp'), name: v.get('name'), email: v.get('email'), shootDate: v.get('shootDate'), message: v.get('message') })
    } catch (e) {
      // Paused while the visitor was typing: say so instead of leaving them to retry.
      if (e instanceof ApiError && e.status === 410) { paused(); return }
      throw e
    }
    body.innerHTML = '<div class="iq-done" role="status"><h1 tabindex="-1">Your inquiry was sent to ' + esc(s.name) + '.</h1><p class="iq-lede">They’ll reply to ' + esc(String(v.get('email'))) + '.</p></div>'
    body.querySelector<HTMLElement>('h1')!.focus()
  })
}
