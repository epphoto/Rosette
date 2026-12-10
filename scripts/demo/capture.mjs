// Records what Rosette's studio screens read from the seeded sample studio (see seed.ts) into
// public/demo/studio.json, which /demo serves instead of the API. Needs Google Chrome.
//   node scripts/demo/capture.mjs http://localhost:3198 ids.json
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const BASE = process.argv[2], IDS = JSON.parse(readFileSync(process.argv[3], 'utf8'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', PORT = 9300 + Math.floor(Math.random() * 600)
const profile = mkdtempSync(join(tmpdir(), 'demo-chrome-'))
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
let pages; for (let i = 0; i < 50 && !pages; i++) { await sleep(200); pages = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json()).catch(() => null) }
const ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const waiting = new Map()
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(Error(m.error.message)) : res(m.result) } }
const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; waiting.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
const ev = async x => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result.value
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
try {
  await send('Page.enable'); await send('Runtime.enable')
  // Every GET the app makes to /api is kept, keyed by its path and query.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const f=window.fetch;window.__rec={};window.fetch=async(u,o)=>{const r=await f(u,o);try{const s=String(u);if(s.startsWith('/api/')&&!(o&&o.method&&o.method!=='GET')&&r.ok)r.clone().json().then(j=>{window.__rec[s.slice(5)]=j})}catch{}return r}})()` })
  await send('Page.navigate', { url: BASE + '/' }); await sleep(1200)
  await ev(`fetch('/api/auth/signin',{method:'POST',body:JSON.stringify({email:'studio@demo.example',password:'sample studio password'})}).then(r=>r.status)`)
  await send('Page.navigate', { url: BASE + '/#overview' }); await sleep(1800)
  const go = async h => { await ev(`location.hash=${JSON.stringify(h)},1`); await sleep(1300) }
  const P = Object.values(IDS.projects), J = Object.values(IDS.jobs)
  const clients = (await ev(`fetch('/api/crm/clients').then(r=>r.json())`)).clients.map(c => c.id)
  for (const h of ['#calendar', '#projects', '#galleries', '#crm/followups', '#crm/pipeline', '#crm/clients', '#analytics', '#settings', '#settings/account', '#overview',
    ...P.flatMap(p => ['#project/' + p + '/files', '#project/' + p + '/gallery']), ...J.map(j => '#crm/job/' + j), ...clients.map(c => '#crm/client/' + c)]) await go(h)
  // Reads that take a range or period: one wide calendar, and each analytics period.
  const extra = [`crm/calendar?from=${day(-400)}&to=${day(400)}`, ...[30, 90, 365].flatMap(d => [`crm/stats?days=${d}`, `crm/analytics?days=${d}`]), 'crm/inquiry-form', 'crm/opportunities', 'crm/followups',
    // Storage usage, the revenue chart's bookings (the sample filters them by date) and its markers, and every project's preview.
    'storage', 'crm/booked?from=0', 'crm/markers', ...P.map(p => 'projects/' + p + '/preview')]
  for (const p of extra) await ev(`fetch('/api/${p}').then(r=>r.json()).then(j=>{window.__rec[${JSON.stringify(p)}]=j})`)
  // What a client sees: the two published galleries, both draft previews, and the inquiry form.
  const tok = p => ev(`fetch('/api/projects/${p}').then(r=>r.json()).then(j=>j.token)`)
  const t1 = await tok(IDS.projects.p1), t2 = await tok(IDS.projects.p2), tf = (await ev(`fetch('/api/crm/inquiry-form').then(r=>r.json())`)).token
  for (const p of ['gallery/' + t1, 'gallery/' + t2, 'projects/' + IDS.projects.p1 + '/preview', 'projects/' + IDS.projects.p2 + '/preview', 'form/' + tf]) await ev(`fetch('/api/${p}').then(r=>r.json()).then(j=>{window.__rec[${JSON.stringify(p)}]=j})`)
  const rec = await ev('window.__rec')
  // The local server's tokens become readable sample ones; /g/sample, /g/sample-wedding and /i/sample-form open them.
  let text = JSON.stringify({ captured: day(0), wideCalendar: extra[0], media: IDS.media, responses: rec })
  for (const [from, to] of [[t1, 'sample'], [t2, 'sample-wedding'], [tf, 'sample-form']]) text = text.split(from).join(to)
  if (/localhost|127\.0\.0\.1/.test(text)) throw Error('local address in the snapshot')
  writeFileSync('public/demo/studio.json', text)
  console.log(Object.keys(JSON.parse(text).responses).length + ' reads recorded')
} finally { ws.close(); proc.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) }
