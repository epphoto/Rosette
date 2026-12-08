// Light and dark for the signed-in studio. Client-facing pages (galleries, the inquiry form, sign-in, the waiting
// list) always stay light: they show the studio's brand, not the creator's preference.
// Until the creator picks one, the studio follows the device's setting.
const KEY = 'rosette-theme', LAST = 'rosette-theme-last'
// Looked up on first use: the page is also pre-rendered on the server, where there is no matchMedia.
let mq: MediaQueryList | null = null
const media = () => {
  if (!mq && typeof matchMedia === 'function') {
    mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', () => { if (!chosen() && document.querySelector('.studio')) applyTheme(true) })
  }
  return mq
}
const read = (k: string) => { try { return localStorage.getItem(k) || '' } catch { return '' } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode: the choice lasts this visit */ } }
let session = ''
const chosen = () => session || read(KEY)
export const isDark = () => (chosen() || (media()?.matches ? 'dark' : 'light')) === 'dark'

// studio: whether the view on screen is the signed-in studio.
export function applyTheme(studio: boolean) {
  const dark = studio && isDark()
  if (dark) document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
  // Read by the snippet in the page head, so the next studio load starts dark instead of flashing white.
  write(LAST, dark ? 'dark' : 'light')
  document.querySelectorAll<HTMLElement>('[data-theme-toggle]').forEach(b => b.setAttribute('aria-checked', String(dark)))
}

export function toggleTheme() {
  const next = isDark() ? 'light' : 'dark'
  session = next; write(KEY, next)
  const swap = () => applyTheme(true)
  // A quick cross-fade where the browser supports it; an instant swap for reduced motion.
  const vt = (document as any).startViewTransition
  if (vt && !matchMedia('(prefers-reduced-motion: reduce)').matches) vt.call(document, swap)
  else swap()
}


// app/layout.tsx and scripts/local.ts carry a one-line copy of this in the page head: dark before the app loads, but only on
// the studio's own address (not sign-in or the home page) and only if the studio was last shown dark. Keep the three in step.
