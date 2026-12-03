import { brand, icon } from './ui.ts'
import { Frame, STEP_KEYS, STEP_MS, applyStudio, sampleStudio, screenHtml } from './previews.ts'
import type { SampleStudio } from './previews.ts'

const SIGNUP = 'Create your workspace'
const SAMPLE = 'Watch the sample gallery'
// The honest answer to "what does it cost to try?" (owner-confirmed).
const FREE = 'Free to start · No card needed'

// Demo studios for the brand switcher. Synthetic: they show how one gallery re-themes, nothing more.
// Accents are darkened so white text on them clears 4.5:1.
const studios: (SampleStudio & { note: string })[] = [
  { ...sampleStudio, note: 'Travel films' },
  { name: 'NORTHBOUND', accent: '#26785a', note: 'Automotive', title: 'The 911, Restored', date: sampleStudio.date, cover: '/sample/film.jpg', film: 'The 911 — Shakedown drive.mp4' },
  { name: 'saltline.', accent: '#2468c9', note: 'Wedding photography', title: 'Ava & Leo, Big Sur', date: sampleStudio.date, cover: '/sample/photo-coast.jpg', film: 'Ava & Leo — Highlight film.mp4' },
]

// The product screens each section shows, in the order the frame plays them.
const SETS = [['overview'], ['copy', 'client'], STEP_KEYS, ['privacy', 'off']]

// Each section owns a spot for the floating gallery: x/y in viewport %, a scale, and whether it shows.
// Text and gallery always sit on opposite sides so they never overlap.
const SPOTS = [
  { x: 69, y: 55, s: 1, show: true },     // Overview: preview right
  { x: 29, y: 53, s: 0.94, show: true },  // Branding: gallery left, re-theming
  { x: 71, y: 52, s: 0.94, show: true },  // Workflow: preview right; near full size so the product text stays legible
  { x: 29, y: 53, s: 0.9, show: true },   // Privacy: gallery left, controls act on it
  { x: 50, y: 56, s: 0.72, show: false }, // Get started: gallery steps aside
]

// What creators can do with Rosette: only features the product has today.
const crafts = ['Client Galleries', 'Cloud Storage', 'Client Management', 'Custom Branding', 'File Delivery', 'Private Share Links', 'Resumable Uploads', 'Booking Pipeline']

// One browser-style window around Rosette's own screens. The floating copy holds every section's screens;
// the inline copies (below 1100px) hold only their own section's.
const frameHtml = (keys: string[], main: boolean) => `<figure class="product-frame sg-frame${main ? ' sg-main' : ''}" aria-label="Preview of Rosette with sample data">
  <div class="frame-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="frame-url" aria-hidden="true">${icon('lock',12)}<span data-url></span></span><span class="frame-end"><button class="pv-pause" type="button" aria-pressed="false" aria-label="Pause the previews">${icon('pause',13)}</button></span></div>
  <div class="pv-window" inert>${screenHtml(keys)}<div class="pv-toast" aria-hidden="true"></div></div>
</figure>`

export function homeView(root: HTMLElement) {
  let active = -1, ticking = false
  const reel = crafts.map(c => `<li>${c}</li>`).join('')
  const labels = ['Overview', 'Branded as you', 'Workflow', 'Privacy', 'Get started']
  root.innerHTML = `
    <div class="folio-home sg">
      <div class="sg-progress" aria-hidden="true"><i></i></div>
      <header class="home-nav">
        <a class="brand-link" href="/" aria-label="Rosette home">${brand()}</a>
        <nav aria-label="Account"><a class="home-link" href="#signin">Sign in</a><a class="primary" href="#signup"><span>Create <span class="nav-long">your </span>workspace</span></a></nav>
      </header>

      <nav class="sg-dots" aria-label="Page sections">
        ${labels.map((l, i) => `<button type="button" data-goto="${i}" aria-label="Go to ${l}"${i === 0 ? ' aria-current="true"' : ''}><span class="sg-dot-label">${l}</span><i></i></button>`).join('')}
      </nav>

      <main>
        <section class="sg-section sg-left sg-hero" aria-labelledby="home-title">
          <div class="sg-copy">
            <h1 id="home-title">Store the shoot.<br>Deliver the gallery.<br><em>Keep the client.</em></h1>
            <p class="sg-lede">Rosette is the private workspace for videographers and photographers: cloud storage for every shoot, client galleries branded as you, and simple client tracking, all in one place.</p>
            <div class="home-actions"><a class="primary big" href="#signup">${SIGNUP} ${icon('arrow',16)}</a><a class="secondary big" href="/g/sample">${icon('play',14)}${SAMPLE}</a></div>
            <p class="free-line">${FREE}</p>
          </div>

          <div class="sg-stage">
            ${frameHtml([...new Set(SETS.flat())], true)}
          </div>
        </section>


        <section class="sg-section sg-right" aria-labelledby="sg-brand">
          <div class="sg-copy">
            <h2 id="sg-brand">One link.<br><em>Your name</em> on it.</h2>
            <p class="sg-lede">Every gallery opens on your logo, your accent color, and your words. Pick a studio and watch the same gallery become theirs.</p>
            <div class="brand-pick" role="group" aria-label="Choose a sample studio">
              ${studios.map((s, i) => `<button type="button" data-studio="${i}" aria-pressed="${i === 0}" aria-label="${s.name}, ${s.note}" style="--swatch:${s.accent}"><i aria-hidden="true"></i><span aria-hidden="true"><b>${s.name}</b><small>${s.note}</small></span></button>`).join('')}
            </div>
            <p class="demo-note">Sample studios, for illustration.</p>
          </div>
          <div class="sg-inline">${frameHtml(SETS[1], false)}</div>
        </section>

        <section class="sg-section sg-left" aria-labelledby="sg-flow">
          <div class="sg-copy">
            <h2 id="sg-flow">From first inquiry to final gallery</h2>
            <p class="sg-lede">Clients, footage, edits and deliveries live in one workspace, so nothing gets lost between the booking and the handoff.</p>
            <ol class="sg-features">
              ${[['users','Track the client','Log inquiries, book the job, and keep follow-ups next to the project.'],['drive','Store the shoot','Upload originals privately. Interrupted uploads pick up where they left off.'],['folder','Organize the edit','Raw footage, working edits and final deliverables, together for each client.'],['link','Deliver one link','Choose what your client watches and which originals they can download.']].map(([ic, h, t], i) => `<li data-step="${i}">${icon(ic,18)}<div><h3><button type="button" aria-pressed="${i === 0}">${h}</button></h3><p>${t}</p></div><span class="sg-step-bar" aria-hidden="true"></span></li>`).join('')}
            </ol>
          </div>
          <div class="sg-inline">${frameHtml(SETS[2], false)}</div>
        </section>

        <section class="sg-section sg-right" aria-labelledby="sg-private">
          <div class="sg-copy">
            <h2 id="sg-private">Private by default.<br><em>Yours</em> to control.</h2>
            <p class="sg-lede">Nothing is shared until you publish. Try the controls: they change the gallery the way your client would see it.</p>
            <div class="brand-controls sg-controls">
              <label class="switch"><input type="checkbox" checked data-downloads><span aria-hidden="true"></span>Allow original downloads</label>
              <button type="button" class="secondary" data-revoke aria-pressed="false">${icon('link',15)}<span>Turn off link</span></button>
            </div>
            <ul class="sg-facts">
              <li>${icon('shield',16)}Client galleries load no trackers and no third-party scripts.</li>
              <li>${icon('lock',16)}Raw footage and working files never appear in a gallery unless you add them.</li>
            </ul>
          </div>
          <div class="sg-inline">${frameHtml(SETS[3], false)}</div>
        </section>

        <section class="sg-section sg-center sg-final" aria-labelledby="cta-title">
          <div class="sg-copy">
            <h2 id="cta-title">Make the delivery<br>as good as <em>the work.</em></h2>
            <p class="sg-lede">Set up your workspace in a minute, then upload your first shoot.</p>
            <div class="home-actions"><a class="primary big" href="#signup">${SIGNUP} ${icon('arrow',16)}</a><a class="secondary big" href="/g/sample">${icon('play',14)}${SAMPLE}</a></div>
            <p class="free-line">${FREE}</p>
          </div>
        </section>
        <section class="craft-reel" aria-label="What you can do with Rosette">
          <div class="craft-window"><ul class="craft-track">${reel}</ul><ul class="craft-track" aria-hidden="true">${reel}</ul></div>
          <button class="craft-toggle" type="button" aria-pressed="false" aria-label="Pause the scrolling list">${icon('pause',14)}</button>
        </section>
      </main>

      <footer class="home-foot">${brand()}<span>Built for the people behind the lens.</span><nav aria-label="Footer"><a href="/g/sample">Sample gallery</a><a href="#signin">Sign in</a></nav></footer>
    </div>`

  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const wide = matchMedia('(min-width: 1100px)')
  const reelBox = root.querySelector<HTMLElement>('.craft-reel')!
  const reelToggle = root.querySelector<HTMLButtonElement>('.craft-toggle')!
  reelToggle.onclick = () => {
    const paused = !reelBox.classList.contains('paused')
    reelBox.classList.toggle('paused', paused)
    reelToggle.setAttribute('aria-pressed', String(paused))
    reelToggle.setAttribute('aria-label', paused ? 'Resume the scrolling list' : 'Pause the scrolling list')
    reelToggle.innerHTML = icon(paused ? 'play' : 'pause', 14)
  }

  // Previews: the floating frame on wide screens, one inline frame per section below 1100px.
  let paused = false, revoked = false
  const motion = () => !reduce.matches
  const frame = root.querySelector<HTMLElement>('.sg-main')!
  const frames = [...root.querySelectorAll<HTMLElement>('.sg-frame')].map(el => new Frame(el, motion, () => paused))
  const main = frames[0]
  const inline = [main, ...frames.slice(1)] // hero, brand, flow, privacy (the main frame sits inline in the hero on narrow screens)
  const frameFor = (section: number) => wide.matches ? main : inline[section]
  let step = 0, stepTimer = 0, userStep = false
  const stepItems = [...root.querySelectorAll<HTMLElement>('[data-step]')]
  const setStep = (n: number) => {
    step = n; clearTimeout(stepTimer)
    stepItems.forEach((li, i) => { li.classList.toggle('on', i === n); li.querySelector('button')!.setAttribute('aria-pressed', String(i === n)); li.style.setProperty('--dur', STEP_MS[n] + 'ms') })
    const f = frameFor(2)
    f.show(STEP_KEYS[n], true)
    const auto = motion() && !paused && !userStep
    root.querySelector('.sg-features')!.classList.toggle('auto', auto)
    if (auto) stepTimer = window.setTimeout(() => { if (sectionLive(2)) setStep((step + 1) % STEP_KEYS.length) }, STEP_MS[n])
  }
  stepItems.forEach((li, i) => { li.querySelector('button')!.onclick = () => { userStep = true; setStep(i) } })
  // Entering a section plays its screens from the start.
  const enter = (section: number) => {
    const f = frameFor(section)
    if (section === 0) f.show('overview')
    if (section === 1) f.show(motion() && !paused ? 'copy' : 'client', true)
    if (section === 2) setStep(step)
    if (section === 3) f.show(revoked ? 'off' : 'privacy')
  }
  // Which sections are in play: on wide screens the one in focus, on narrow screens each frame that's on screen.
  const seen = new Set<number>()
  const sectionLive = (i: number) => wide.matches ? active === i : seen.has(i)
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      const i = inline.findIndex(f => f.el === e.target); if (i < 0) return
      inline[i].visible = e.isIntersecting
      if (!wide.matches) { if (e.isIntersecting && !seen.has(i)) { seen.add(i); enter(i) } else if (!e.isIntersecting) { seen.delete(i); inline[i].stop(); if (i === 2) clearTimeout(stepTimer) } }
      inline[i].syncMedia()
    }), { threshold: 0.35 })
    inline.forEach(f => io.observe(f.el))
  }

  // One pause button per frame stops the films and the scripted moments everywhere.
  root.querySelectorAll<HTMLButtonElement>('.pv-pause').forEach(b => b.onclick = () => {
    paused = !paused
    root.querySelectorAll<HTMLButtonElement>('.pv-pause').forEach(x => { x.setAttribute('aria-pressed', String(paused)); x.setAttribute('aria-label', paused ? 'Play the previews' : 'Pause the previews'); x.innerHTML = icon(paused ? 'play' : 'pause', 13) })
    frames.forEach(f => { if (paused) f.stop(); f.syncMedia() })
    if (paused) clearTimeout(stepTimer)
    else for (let i = 0; i < 4; i++) if (sectionLive(i)) enter(i)
  })

  // Branded as you: the studio switcher re-themes every client-view preview.
  const picks = root.querySelectorAll<HTMLButtonElement>('[data-studio]')
  picks.forEach((b, i) => { b.onclick = () => { applyStudio(root, studios[i]); picks.forEach((x, j) => x.setAttribute('aria-pressed', String(i === j))) } })

  // Privacy: both controls act on the client view the visitor is looking at.
  const downloads = root.querySelector<HTMLInputElement>('[data-downloads]')!
  downloads.onchange = () => root.classList.toggle('pv-no-dl', !downloads.checked)
  const revoke = root.querySelector<HTMLButtonElement>('[data-revoke]')!
  revoke.onclick = () => {
    revoked = !revoked
    revoke.setAttribute('aria-pressed', String(revoked))
    revoke.querySelector('span')!.textContent = revoked ? 'Turn link back on' : 'Turn off link'
    const f = frameFor(3); if (sectionLive(3) || !wide.matches) f.show(revoked ? 'off' : 'privacy')
  }

  // Scroll story: a progress bar, side dots, and the gallery gliding to each section's spot.
  const sections = [...root.querySelectorAll<HTMLElement>('.sg-section')]
  const dots = [...root.querySelectorAll<HTMLButtonElement>('[data-goto]')]
  const bar = root.querySelector<HTMLElement>('.sg-progress i')!
  const place = (i: number) => {
    if (!wide.matches) { frame.style.transform = ''; frame.classList.remove('sg-away'); frame.inert = false; return }
    const p = SPOTS[i]
    frame.style.transform = `translate3d(${p.x}vw, ${p.y}vh, 0) translate(-50%, -50%) scale(${p.s})`
    frame.classList.toggle('sg-away', !p.show)
    frame.inert = !p.show
  }
  let ready = false
  const update = () => {
    ticking = false
    if (!root.isConnected) { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); return }
    const max = document.documentElement.scrollHeight - innerHeight
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0})`
    const mid = innerHeight / 2
    let best = 0, dist = Infinity
    sections.forEach((s, i) => { const r = s.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - mid); if (d < dist) { dist = d; best = i } })
    if (best !== active) {
      const first = active < 0
      active = best
      if (wide.matches) { if (active < 4) enter(active); else { main.stop(); clearTimeout(stepTimer) } main.visible = SPOTS[active].show; main.syncMedia() }
      dots.forEach((d, i) => { if (i === best) { d.setAttribute('aria-current', 'true'); d.classList.remove('flash'); if (!first) { void d.offsetWidth; d.classList.add('flash') } } else d.removeAttribute('aria-current') })
    }
    place(active)
    if (!ready) { ready = true; requestAnimationFrame(() => frame.classList.add('sg-ready')) }
  }
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update) } }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
  dots.forEach((d, i) => { d.onclick = () => sections[i].scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'center' }) })
  requestAnimationFrame(update)

  // The nav pins in a compact bar once the hero's buttons scroll away.
  const nav = root.querySelector<HTMLElement>('.home-nav')!
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => nav.classList.toggle('stuck', !e.isIntersecting), { rootMargin: '-120px 0px 0px 0px' }).observe(root.querySelector('.sg-hero .home-actions')!)

  // Narrow screens have no section in focus, so the hero frame starts on the overview right away.
  if (!wide.matches) main.show('overview')
}
