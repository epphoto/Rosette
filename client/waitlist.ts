// The pre-launch waiting list. A page of its own: the wordmark is not a link and nothing here
// leads into the rest of Rosette, so it can be shared and advertised before the product opens.
import { api, brand, busyForm, copyLink, esc, icon } from './ui.ts'
import { Frame, screenHtml } from './previews.ts'
import { motionAllowed } from './motion.ts'

const roles = [['video', 'Video'], ['photo', 'Photo'], ['both', 'Both']]

// The product tour: one job from first inquiry to the numbers, on Rosette's real screens with sample data.
// Between them the chapters cover every feature Rosette has today (see DESIGN.md's feature banner).
type Chapter = { key: string, ms: number, title: string, text: string, tags: string[] }
const CHAPTERS: Chapter[] = [
  { key: 'crm', ms: 4200, title: 'An inquiry comes in', text: 'Log the inquiry and move it through your pipeline. Follow-ups tell you who needs a reply today.', tags: ['Client management', 'Booking pipeline'] },
  { key: 'upload', ms: 4000, title: 'Upload the shoot', text: 'Originals go to private cloud storage. If the connection drops, the upload picks up where it left off.', tags: ['Cloud storage', 'Resumable uploads'] },
  { key: 'folders', ms: 4400, title: 'Organize the edit', text: 'Raw footage, working edits and final deliverables stay sorted in folders inside each project.', tags: ['Cloud storage'] },
  { key: 'deliver', ms: 5400, title: 'Build and publish the gallery', text: 'Choose what your client sees, feature the film, publish, then copy one private link.', tags: ['Client galleries', 'Private share links'] },
  { key: 'client', ms: 5200, title: 'Your client opens it', text: 'They see your name and colors, watch the film and download the originals you allow.', tags: ['Custom branding', 'File delivery'] },
  { key: 'off', ms: 4600, title: 'Turn the link off anytime', text: 'Galleries stay private until you publish. Turn a link off and it stops working right away.', tags: ['Private share links'] },
  { key: 'numbers', ms: 5200, title: 'See how the business is doing', text: 'Your overview shows replies due, galleries in draft, booked revenue and inquiry conversion.', tags: ['Studio overview'] },
]

export function waitlistView(root: HTMLElement) {
  const q = new URLSearchParams(location.search)
  const source = q.get('ref') || q.get('utm_source') || ''
  root.innerHTML = `
    <div class="wl">
      <header class="wl-head">${brand()}<span class="wl-soon"><i aria-hidden="true"></i>Launching soon</span></header>
      <main class="wl-main">
        <section class="wl-copy" aria-labelledby="wl-title">
          <h1 id="wl-title">Deliver the work.<br><em>Run the business.</em></h1>
          <p class="wl-lede">Rosette is the private workspace for videographers and photographers: cloud storage for every shoot, client galleries branded as you, and simple client tracking, all in one place.</p>
          <div class="wl-signup">
            <form class="wl-form" novalidate>
              <label class="wl-email"><span class="sr-only">Email address</span><input required type="email" name="email" autocomplete="email" placeholder="you@studio.com" pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]+" data-error="Enter your email address." data-error-format="Check the email address, e.g. you@studio.com."></label>
              <fieldset class="wl-roles"><legend>What do you mostly shoot? <small>Optional</small></legend>
                ${roles.map(([v, l]) => `<label><input type="radio" name="role" value="${v}"><span>${l}</span></label>`).join('')}
              </fieldset>
              <label class="wl-trap" aria-hidden="true">Company<input name="company" tabindex="-1" autocomplete="off"></label>
              <div class="form-error" role="alert"></div>
              <button type="submit" class="primary big" data-busy="Joining…">Join the waiting list ${icon('arrow', 16)}</button>
              <p class="wl-fine">We’ll email you when Rosette opens. Nothing else.</p>
            </form>
          </div>
          <ul class="wl-points">
            <li>${icon('drive', 18)}<span><b>Store the shoot.</b> Private cloud storage, with uploads that pick up where they left off.</span></li>
            <li>${icon('layers', 18)}<span><b>Deliver the gallery.</b> One private link with your logo, your colors and your download rules.</span></li>
            <li>${icon('users', 18)}<span><b>Keep the client.</b> Inquiries, bookings and follow-ups next to every project.</span></li>
          </ul>
        </section>
        <section class="wl-stage" aria-labelledby="wl-demo-title">
          <h2 class="sr-only" id="wl-demo-title">How Rosette works</h2>
          <figure class="product-frame wl-frame" aria-label="Rosette product tour with sample data">
            <div class="frame-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="frame-url" aria-hidden="true">${icon('lock', 12)}<span data-url></span></span></div>
            <div class="pv-window" inert>${screenHtml([...CHAPTERS.map(c => c.key), 'privacy'])}<div class="pv-toast" aria-hidden="true"></div></div>
          </figure>
          <div class="wl-demo">
            <div class="wl-demo-now">
              <p class="wl-demo-step"><span data-demo-n></span> of ${CHAPTERS.length}</p>
              <h3 data-demo-title></h3>
              <p data-demo-text></p>
              <ul class="wl-demo-tags" data-demo-tags aria-label="Features"></ul>
            </div>
            <div class="wl-demo-nav">
              <ol class="wl-chapters">
                ${CHAPTERS.map((c, i) => `<li><button type="button" data-chapter="${i}" aria-label="${i + 1}. ${esc(c.title)}"><i></i></button></li>`).join('')}
              </ol>
              <button type="button" class="wl-demo-play" data-demo-play aria-label="Pause tour">${icon('pause', 15)}</button>
            </div>
          </div>
          <p class="wl-caption">One job from first inquiry to delivered gallery. Sample studio and data.</p>
        </section>
      </main>
      <footer class="wl-foot">${icon('lock', 14)}<span>Private by default</span><span>© ${new Date().getFullYear()} Rosette</span></footer>
    </div>`
  document.title = 'Join the waiting list · Rosette'

  // The tour plays on its own when motion is allowed; Pause, a hidden tab or reduced motion stop it.
  // Choosing a chapter jumps there and keeps playing (unless paused).
  let paused = !motionAllowed(), chapter = 0, timer = 0, revokeTimer = 0
  const frame = new Frame(root.querySelector('.wl-frame')!, motionAllowed, () => paused)
  const demo = root.querySelector<HTMLElement>('.wl-demo')!, play = demo.querySelector<HTMLButtonElement>('[data-demo-play]')!
  const dots = [...demo.querySelectorAll<HTMLButtonElement>('[data-chapter]')]
  const autoplay = () => !paused && !document.hidden && motionAllowed()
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
  // A hidden tab stops the tour and the film; coming back carries on from the same chapter.
  document.addEventListener('visibilitychange', () => {
    frame.visible = !document.hidden; frame.syncMedia()
    if (!document.hidden && !paused) go(chapter); else { clearTimeout(timer); clearTimeout(revokeTimer); demo.classList.remove('auto') }
  })

  const form = root.querySelector<HTMLFormElement>('.wl-form')!
  busyForm(form, async () => {
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>
    await api('waitlist', 'POST', { ...data, source })
    const box = root.querySelector<HTMLElement>('.wl-signup')!
    box.innerHTML = `<div class="wl-done" role="status" tabindex="-1">
      <span class="wl-done-mark">${icon('check', 20)}</span>
      <h2>You’re on the list.</h2>
      <p>We’ll email <b>${esc(data.email.trim())}</b> when Rosette opens.</p>
      <button type="button" class="secondary" data-share>${icon('link', 15)} Copy link to share</button>
    </div>`
    const done = box.firstElementChild as HTMLElement
    done.focus({ preventScroll: true })
    box.querySelector('[data-share]')!.addEventListener('click', () => copyLink(location.origin + '/waitlist', 'Link copied'))
  })
}
