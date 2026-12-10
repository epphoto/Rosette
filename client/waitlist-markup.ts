// The waiting list's markup, as one string with no DOM access, so the server can send the page whole
// (app/waitlist/page.tsx) and the browser only attaches the form and the View demo scroll (waitlist.ts).
import { brand, icon } from './ui.ts'

export function waitlistHtml(year: number) {
  return `
    <div class="wl wl-sky">
      <div class="sky-haze" aria-hidden="true"></div>
      <header class="wl-head home-pill">${brand()}<span class="wl-soon">Coming soon</span></header>
      <main class="wl-main">
        <section class="wl-copy sky-hero" aria-labelledby="wl-title">
          <h1 id="wl-title">Get organized.<br><em>Stay creative.</em></h1>
          <p class="wl-lede sky-lede">Manage clients, schedule shoots, organize footage, and deliver finished galleries from one workspace.</p>
          <div class="wl-signup">
            <form class="wl-form" method="post" novalidate>
              <div class="wl-row"><label class="wl-email"><span class="wl-label sr-only">Email</span><input required type="email" name="email" autocomplete="email" inputmode="email" placeholder="you@studio.com" pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]+" data-error="Enter your email address." data-error-format="Check the email address, e.g. you@studio.com."></label><div class="wl-actions"><button type="submit" class="primary big" data-busy="Joining…">Join the waiting list ${icon('arrow', 16)}</button><a class="secondary big" href="/demo" data-to-demo>${icon('eye', 16)}View demo</a></div></div>
              <label class="wl-trap" aria-hidden="true">Leave this empty<input name="rz_hp" tabindex="-1" autocomplete="off"></label>
              <div class="form-error" role="alert"></div>
              <p class="wl-fine">One confirmation now, one email when Rosette opens. Nothing else.</p>
            </form>
          </div>

          <figure class="sky-demo" id="studio-demo" tabindex="-1" aria-labelledby="demo-caption">
            <figcaption id="demo-caption"><span class="sky-live" aria-hidden="true"></span>Explore Westward Studio<a href="/demo" target="_blank" rel="noopener">Open full screen ${icon('external', 13)}</a></figcaption>
            <div class="sky-window"><iframe src="/demo" title="Rosette sample studio" loading="lazy"></iframe></div>
          </figure>
        </section>
      </main>
      <footer class="wl-foot"><span>© ${year} Rosette</span><a href="/privacy">Privacy</a></footer>
    </div>`
}
