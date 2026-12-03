// The pre-launch waiting list. A page of its own: the wordmark is not a link and nothing here
// leads into the rest of Rosette, so it can be shared and advertised before the product opens.
import { api, brand, busyForm, copyLink, esc, icon } from './ui.ts'
import { Frame, screenHtml } from './previews.ts'
import { motionAllowed } from './motion.ts'

const roles = [['video', 'Video'], ['photo', 'Photo'], ['both', 'Both']]

export function waitlistView(root: HTMLElement) {
  const q = new URLSearchParams(location.search)
  const source = q.get('ref') || q.get('utm_source') || ''
  root.innerHTML = `
    <div class="wl">
      <header class="wl-head">${brand()}<span class="wl-soon"><i aria-hidden="true"></i>Launching soon</span></header>
      <main class="wl-main">
        <section class="wl-copy" aria-labelledby="wl-title">
          <h1 id="wl-title">Deliver every shoot <em>under your own name.</em></h1>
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
        <div class="wl-stage">
          <figure class="product-frame wl-frame" aria-label="Preview of a Rosette client gallery with sample data">
            <div class="frame-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="frame-url" aria-hidden="true">${icon('lock', 12)}<span data-url></span></span></div>
            <div class="pv-window" inert>${screenHtml(['client'])}<div class="pv-toast" aria-hidden="true"></div></div>
          </figure>
          <p class="wl-caption">A client gallery as your client sees it. Sample studio.</p>
        </div>
      </main>
      <footer class="wl-foot">${icon('lock', 14)}<span>Private by default</span><span>© ${new Date().getFullYear()} Rosette</span></footer>
    </div>`
  document.title = 'Join the waiting list · Rosette'

  const frame = new Frame(root.querySelector('.wl-frame')!, motionAllowed, () => false)
  requestAnimationFrame(() => frame.show('client'))
  // Pause the film when the tab is hidden.
  document.addEventListener('visibilitychange', () => { frame.visible = !document.hidden; frame.syncMedia() })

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
