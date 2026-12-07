// GSAP motion for Rosette. GSAP is self-hosted in /vendor (no third-party requests).
// Every effect is skipped when the visitor prefers reduced motion, and all
// scroll triggers are reverted when the view changes.
type Gsap = any
// Module may load during server rendering (Next.js), where window does not exist.
const w = (typeof window === "undefined" ? {} : window) as any
let loading: Promise<Gsap | null> | undefined
let ctx: { revert(): void } | undefined

export const motionAllowed = () => !matchMedia('(prefers-reduced-motion: reduce)').matches

function load(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Failed to load ' + src))
    document.head.append(s)
  })
}

export function gsapReady(): Promise<Gsap | null> {
  if (w.gsap) return Promise.resolve(w.gsap)
  loading ??= load('/vendor/gsap.min.js')
    .then(() => load('/vendor/ScrollTrigger.min.js'))
    .then(() => { w.gsap.registerPlugin(w.ScrollTrigger); return w.gsap as Gsap })
    .catch(() => null)
  return loading
}

// Call before rendering a new view so scroll triggers from the last view are removed.
export function resetMotion() {
  ctx?.revert()
  ctx = undefined
}

// Studio and client views: a short fade-up when moving between screens.
export async function transitionIn(el: HTMLElement) {
  if (!motionAllowed()) return
  const gsap = await gsapReady()
  if (!gsap) return
  gsap.fromTo(el, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out', clearProps: 'opacity,transform' })
}

// Client gallery: the hero title rises, then the featured film and clips arrive in sequence.
export async function galleryIntro(root: HTMLElement) {
  if (!motionAllowed()) return
  const gsap = await gsapReady()
  if (!gsap) return
  // A background tab doesn't run animation frames, so the content would sit at opacity 0. Skip the intro there,
  // and finish it outright if it hasn't completed in time.
  if (document.hidden) return
  const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
  setTimeout(() => { if (tl.progress() < 1) tl.progress(1) }, 2600)
  tl.from(root.querySelectorAll('.gallery-cover > img'), { opacity: 0, scale: 1.03, duration: 1 })
    .from(root.querySelectorAll('.gallery-bar-title, .gallery-bar-date, .gallery-bar-actions'), { opacity: 0, y: 12, duration: 0.6, stagger: 0.08 }, '-=0.7')
    .from(root.querySelectorAll('.welcome, .featured'), { opacity: 0, y: 24, duration: 0.6, stagger: 0.1 }, '-=0.4')
    // Only the first screenful rises in; later photos are already there when the client scrolls to them.
    .from([...root.querySelectorAll('.tile')].slice(0, 9), { opacity: 0, y: 28, duration: 0.6, stagger: 0.06 }, '-=0.3')
}
