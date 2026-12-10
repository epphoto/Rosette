import { brand, icon } from './ui.ts'

// The public homepage: a centred hero, then the sample studio itself (/demo, the real studio on sample data)
// in a window below it. View demo scrolls down to that window; nothing moves on its own.
// Start opens sign-up (signed-in visitors never reach this page: main.ts sends them to their studio).
export function homeView(root: HTMLElement) {
  root.innerHTML = `
    <div class="folio-home home-sky">
      <header class="home-nav home-pill">
        <a class="brand-link" href="/" aria-label="Rosette home">${brand()}</a>
        <nav aria-label="Account"><a class="home-link" href="#signin">Sign in</a><a class="primary" href="#signup"><span>Create <span class="nav-long">your </span>workspace</span></a></nav>
      </header>

      <main>
        <section class="sky-hero" aria-labelledby="home-title">
          <div class="sky-haze" aria-hidden="true"></div>
          <h1 id="home-title">Get organized.<br><em>Stay creative.</em></h1>
          <p class="sky-lede">Manage clients, schedule shoots, organize footage, and deliver finished galleries from one workspace.</p>
          <div class="home-actions"><a class="primary big" href="#signup">Start ${icon('arrow',16)}</a><a class="secondary big" href="/demo" data-to-demo>${icon('eye',16)}View demo</a></div>

          <figure class="sky-demo" id="studio-demo" tabindex="-1" aria-labelledby="demo-caption">
            <figcaption id="demo-caption"><span class="sky-live" aria-hidden="true"></span>Explore Westward Studio<a href="/demo" target="_blank" rel="noopener">Open full screen ${icon('external',13)}</a></figcaption>
            <div class="sky-window"><iframe src="/demo" title="Rosette sample studio" loading="lazy"></iframe></div>
          </figure>
        </section>
      </main>

      <footer class="home-foot">${brand()}<span>Built for the people behind the lens.</span><nav aria-label="Footer"><a href="#signin">Sign in</a></nav></footer>
    </div>`

  // View demo brings the sample studio into view (instantly when reduced motion is preferred).
  const demo = root.querySelector<HTMLElement>('#studio-demo')!
  root.querySelector<HTMLAnchorElement>('[data-to-demo]')!.addEventListener('click', e => {
    e.preventDefault()
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
    demo.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
    demo.focus({ preventScroll: true })
  })
}
