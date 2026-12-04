// The pre-launch waiting list. A page of its own: the wordmark is not a link and nothing here
// leads into the rest of Rosette (only the privacy notice), so it can be shared and advertised before the product opens.
// The server sends the markup (waitlist-markup.ts); this attaches the form and the product tour to it.
import { api, busyForm, copyLink, esc, icon, ROSETTE_MARK } from './ui.ts'
import { Frame, screenHtml } from './previews.ts'
import { motionAllowed } from './motion.ts'
import { CHAPTERS, waitlistHtml } from './waitlist-markup.ts'

export function waitlistView(root: HTMLElement) {
  // Rendered in the browser only when the page did not arrive from the server (e.g. a client-side route).
  if (!root.querySelector('.wl')) root.innerHTML = waitlistHtml(new Date().getFullYear())
  document.title = 'Join the waiting list · Rosette'
  const q = new URLSearchParams(location.search)
  const source = q.get('ref') || q.get('utm_source') || ''
  const born = performance.now()
  tour(root)

  const signup = root.querySelector<HTMLElement>('.wl-signup')!
  const form = signup.querySelector<HTMLFormElement>('.wl-form')!
  // The shoot type is optional, so a second click on the chosen one clears it.
  form.querySelectorAll<HTMLInputElement>('input[name=role]').forEach(r => {
    let was = false
    r.addEventListener('pointerdown', () => { was = r.checked })
    r.addEventListener('click', () => { if (was) r.checked = false; was = false })
  })
  busyForm(form, async () => {
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>
    await api('waitlist', 'POST', { ...data, source, t: Math.round(performance.now() - born) })
    const email = data.email.trim()
    form.hidden = true
    const done = document.createElement('div')
    done.className = 'wl-done'; done.setAttribute('role', 'status'); done.tabIndex = -1
    done.innerHTML = `<span class="wl-done-mark">${ROSETTE_MARK}</span>
      <h2>You’re on the list.</h2>
      <p>A confirmation is on its way to <b>${esc(email)}</b>. We’ll write again when Rosette opens.</p>
      <div class="wl-done-actions">
        <button type="button" class="secondary" data-share>${icon('link', 15)} Share Rosette</button>
        <button type="button" class="wl-change" data-change>Wrong address? Change it</button>
      </div>`
    signup.append(done)
    done.focus({ preventScroll: true })
    done.querySelector('[data-share]')!.addEventListener('click', () => share())
    done.querySelector('[data-change]')!.addEventListener('click', () => {
      done.remove(); form.hidden = false
      const input = form.querySelector<HTMLInputElement>('input[name=email]')!
      input.focus(); input.select()
    })
  })
}

// The phone's share sheet where there is one, otherwise copy. ref=share tells the list where sign-ups came from.
async function share() {
  const url = location.origin + '/waitlist?ref=share'
  if (navigator.share) {
    try { await navigator.share({ title: 'Rosette', text: 'Client galleries branded as you, for videographers and photographers.', url }); return }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return }
  }
  await copyLink(url, 'Link copied')
}

// The tour plays on its own once it scrolls into view, when motion is allowed; Pause, a hidden tab, typing in the email field or reduced motion stop it.
// Choosing a chapter jumps there and keeps playing (unless paused).
function tour(root: HTMLElement) {
  const win = root.querySelector<HTMLElement>('[data-tour]')!
  win.innerHTML = screenHtml([...CHAPTERS.map(c => c.key), 'privacy']) + '<div class="pv-toast" aria-hidden="true"></div>'
  let paused = !motionAllowed(), seen = false, chapter = 0, timer = 0, revokeTimer = 0
  const frame = new Frame(root.querySelector('.wl-frame')!, motionAllowed, () => paused)
  const demo = root.querySelector<HTMLElement>('.wl-demo')!, play = demo.querySelector<HTMLButtonElement>('[data-demo-play]')!
  const dots = [...demo.querySelectorAll<HTMLButtonElement>('[data-chapter]')]
  // typing: the email field has focus, so nothing moves beside it.
  let typing = false
  const autoplay = () => seen && !typing && !paused && !document.hidden && motionAllowed()
  const go = (n: number) => {
    chapter = n; clearTimeout(timer); clearTimeout(revokeTimer)
    const c = CHAPTERS[n]
    demo.querySelector('[data-demo-n]')!.textContent = String(n + 1)
    demo.querySelector('[data-demo-title]')!.textContent = c.title
    demo.querySelector('[data-demo-text]')!.textContent = c.text
    demo.querySelector('[data-demo-tags]')!.innerHTML = c.tags.map(t => '<li>' + esc(t) + '</li>').join('')
    dots.forEach((d, i) => { d.setAttribute('aria-current', i === n ? 'step' : 'false'); d.parentElement!.classList.toggle('done', i < n); d.parentElement!.style.setProperty('--dur', CHAPTERS[i].ms + 'ms') })
    // Restart this chapter's progress fill from empty.
    demo.classList.remove('auto'); void demo.offsetWidth; demo.classList.toggle('auto', autoplay())
    if (c.key === 'off' && autoplay()) {
      // The live gallery, then the same link once it's turned off.
      frame.show('privacy', true)
      revokeTimer = window.setTimeout(() => { frame.show('off', true); frame.toast('Client link turned off') }, 1700)
    } else frame.show(c.key, true)
    if (autoplay()) timer = window.setTimeout(() => go((chapter + 1) % CHAPTERS.length), c.ms)
  }
  const setPaused = (p: boolean) => {
    paused = p
    play.innerHTML = icon(p ? 'play' : 'pause', 15)
    play.setAttribute('aria-label', p ? 'Play tour' : 'Pause tour')
    go(chapter)
  }
  dots.forEach((d, i) => d.addEventListener('click', () => go(i)))
  play.addEventListener('click', () => setPaused(!paused))
  if (!motionAllowed()) play.hidden = true
  requestAnimationFrame(() => go(0))
  // Start once most of the tour is on screen (on phones it sits below the form).
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); seen = true; if (!paused) go(chapter) } }, { threshold: 0.45 })
  io.observe(root.querySelector('.wl-stage')!)
  // Hold the current chapter while someone types their email; carry on when they leave the field.
  const email = root.querySelector<HTMLInputElement>('.wl-email input')!
  email.addEventListener('focus', () => { typing = true; clearTimeout(timer); clearTimeout(revokeTimer); demo.classList.remove('auto') })
  email.addEventListener('blur', () => { typing = false; go(chapter) })
  // A hidden tab stops the tour and the film; coming back carries on from the same chapter.
  document.addEventListener('visibilitychange', () => {
    frame.visible = !document.hidden; frame.syncMedia()
    if (!document.hidden && !paused) go(chapter); else { clearTimeout(timer); clearTimeout(revokeTimer); demo.classList.remove('auto') }
  })
}
