// Renders the carousel with the installed Google Chrome over the DevTools protocol (no npm dependency).
//   node marketing/carousel-lose-clients/render.mjs frame [origin]   → gallery-frame.png (the waiting list's product tour, 2x)
//   node marketing/carousel-lose-clients/render.mjs slides           → slide-01.png … slide-08.png and carousel.pdf
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DIR = dirname(fileURLToPath(import.meta.url))
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 9333
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'carousel-chrome-'))
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' })
  let pages
  for (let i = 0; i < 50 && !pages; i++) {
    await sleep(200)
    pages = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json()).catch(() => null)
  }
  const page = pages.find(p => p.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const waiting = new Map()
  const listeners = []
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result) }
    else if (m.method) listeners.forEach(l => l(m))
  }
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; waiting.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
  const loaded = () => new Promise(res => { const l = m => { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); res() } }; listeners.push(l) })
  const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value
  await send('Page.enable')
  const close = async () => { ws.close(); const exited = new Promise(r => proc.once('exit', r)); proc.kill(); await exited; rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
  return { send, loaded, evaluate, close }
}

const png = (path, data) => writeFileSync(path, Buffer.from(data, 'base64'))

async function frame(origin) {
  const c = await launch()
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false })
    const done = c.loaded()
    await c.send('Page.navigate', { url: origin + '/waitlist' })
    await done
    await c.evaluate('document.fonts.ready.then(() => true)')
    await sleep(2600) // the tour opens on the client's gallery; let its images settle
    const r = await c.evaluate(`(() => { const b = document.querySelector('.wl-frame').getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height } })()`)
    const shot = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true })
    png(join(DIR, 'gallery-frame.png'), shot.data)
    console.log('gallery-frame.png', Math.round(r.width * 2) + '×' + Math.round(r.height * 2))
  } finally { await c.close() }
}

async function slides() {
  const c = await launch()
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1350, deviceScaleFactor: 1, mobile: false })
    const done = c.loaded()
    await c.send('Page.navigate', { url: pathToFileURL(join(DIR, 'slides.html')).href })
    await done
    await c.evaluate(`document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))).then(() => true)`)
    const fonts = await c.evaluate(`[...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight).join(', ')`)
    console.log('fonts loaded:', fonts)
    const rects = await c.evaluate(`[...document.querySelectorAll('.slide')].map(s => { const b = s.getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height } })`)
    for (const [i, r] of rects.entries()) {
      const shot = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true })
      const name = `slide-${String(i + 1).padStart(2, '0')}.png`
      png(join(DIR, name), shot.data)
      console.log(name, r.width + '×' + r.height)
    }
    await c.evaluate(`document.body.classList.add('linkedin'), true`) // LinkedIn PDF: no bio link there
    const pdf = await c.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 })
    png(join(DIR, 'carousel.pdf'), pdf.data)
    console.log('carousel.pdf')
  } finally { await c.close() }
}

const [mode = 'slides', origin = 'http://localhost:3000'] = process.argv.slice(2)
await (mode === 'frame' ? frame(origin) : slides())
