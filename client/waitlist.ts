// The pre-launch waiting list. A page of its own: the wordmark is not a link and nothing here
// leads into the rest of Rosette (only the privacy notice), so it can be shared and advertised before the product opens.
// The server sends the markup (waitlist-markup.ts); this attaches the form and Explore demo, which scrolls to the sample
// studio shown below (/demo, the real studio on sample data, framed; it reads no account data).
import { api, busyForm, copyLink, esc, icon, ROSETTE_MARK } from './ui.ts'
import { waitlistHtml } from './waitlist-markup.ts'

export function waitlistView(root: HTMLElement) {
  // Rendered in the browser only when the page did not arrive from the server (e.g. a client-side route).
  if (!root.querySelector('.wl')) root.innerHTML = waitlistHtml(new Date().getFullYear())
  document.title = 'Join the waiting list · Rosette'
  const q = new URLSearchParams(location.search)
  const source = q.get('ref') || q.get('utm_source') || ''
  const born = performance.now()
  const demo = root.querySelector<HTMLElement>('#studio-demo')!
  root.querySelector<HTMLAnchorElement>('[data-to-demo]')!.addEventListener('click', e => {
    e.preventDefault()
    demo.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    demo.focus({ preventScroll: true })
  })

  const signup = root.querySelector<HTMLElement>('.wl-signup')!
  const form = signup.querySelector<HTMLFormElement>('.wl-form')!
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
