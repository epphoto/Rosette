import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

test('Inquiry form: stable link, sources, pipeline, contact reuse, retries, spam guards, pause, and studio isolation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'folio-form-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts')
  // Sending a form also emails the studio in the background; give that a moment before removing its mail folder.
  t.after(async () => { await new Promise(r => setTimeout(r, 300)); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) })
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown, ip = '') =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie, ...(ip ? { 'x-real-ip': ip } : {}) }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  async function signup(email: string, name: string) {
    const r = await request('/api/auth/signup', 'POST', '', { name, email, password: 'correct test password!' })
    assert.equal(r.status, 200); return r.headers.get('set-cookie')!.split(';')[0]
  }
  const A = await signup('a@form.example', 'Westward Studio'), B = await signup('b@form.example', 'North Studio')
  const jobs = async (cookie: string) => (await ok(request('/api/crm/opportunities', 'GET', cookie))).opportunities
  let n = 0
  const send = (token: string, fields: Record<string, unknown>, status = 201, ip = '10.0.0.' + (++n)) =>
    ok(request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'Jordan Lee', email: 'jordan@example.com', message: 'Hi', ...fields }, ip), status)

  // --- The creator's link: made once, stable, open by default ---
  const s1 = await ok(request('/api/crm/inquiry-form', 'GET', A))
  const s2 = await ok(request('/api/crm/inquiry-form', 'GET', A))
  assert.equal(s1.token, s2.token); assert.equal(s1.open, true); assert.equal(s1.studio.name, 'Westward Studio')
  const tokenA = s1.token, tokenB = (await ok(request('/api/crm/inquiry-form', 'GET', B))).token
  assert.notEqual(tokenA, tokenB)
  assert.equal((await request('/api/crm/inquiry-form', 'GET', '')).status, 401)

  // --- The public page shows only the studio identity ---
  const page = await ok(request('/api/form/' + tokenA))
  assert.deepEqual(Object.keys(page).sort(), ['open', 'studio'])
  assert.deepEqual(Object.keys(page.studio).sort(), ['accent', 'logo', 'name'])
  assert.equal(page.studio.name, 'Westward Studio')
  assert.equal((await request('/api/form/not-a-real-form-token-123')).status, 404)

  // --- Instagram link, no shoot date: one New inquiry with the full message, contact and source ---
  const message = 'We’re planning a company event in Buffalo and would love photo and video coverage.\nAbout 120 guests, evening of the 14th.'
  const key = randomUUID()
  const first = { key, t: 6000, source: 'instagram', name: 'Jordan Lee', email: 'Jordan@Example.com', shootDate: '', message }
  const sent = await ok(request('/api/form/' + tokenA, 'POST', '', first, '10.1.1.1'), 201)
  assert.equal(sent.studio, 'Westward Studio')
  let list = await jobs(A)
  assert.equal(list.length, 1)
  const job = list[0]
  assert.equal(job.stage, 'new'); assert.equal(job.source, 'Instagram'); assert.equal(job.title, 'Inquiry from Jordan Lee')
  assert.equal(job.inquiry, message); assert.equal(job.notes, ''); assert.equal(job.shootDate, ''); assert.equal(job.inquiryDate, ''); assert.ok(job.created > 0)
  const detail = await ok(request('/api/crm/opportunities/' + job.id, 'GET', A))
  assert.equal(detail.contacts[0].email, 'jordan@example.com'); assert.equal(detail.contacts[0].name, 'Jordan Lee')
  assert.equal(detail.client.name, 'Jordan Lee'); assert.equal(detail.client.kind, 'individual')
  assert.match(detail.activities.at(-1).body, /via Instagram · Sent through your inquiry form/)
  // The same first follow-up a manual inquiry gets, so it shows in Follow-ups.
  assert.equal(detail.followups.length, 1); assert.equal(detail.followups[0].action, 'Reply to inquiry')
  assert.equal(detail.followups[0].due, new Date().toISOString().slice(0, 10))
  const overview = await ok(request('/api/crm/overview', 'GET', A))
  assert.ok(overview.followups.some((f: any) => f.action === 'Reply to inquiry'), JSON.stringify(overview.followups))

  // --- Double-clicks and retries with the same key make no second inquiry ---
  await ok(request('/api/form/' + tokenA, 'POST', '', first, '10.1.1.1'), 200)
  const burst = await Promise.all([1, 2, 3].map(() => request('/api/form/' + tokenA, 'POST', '', first, '10.1.1.1').then(r => r.status)))
  assert.ok(burst.every(s => s === 200 || s === 201))
  assert.equal((await jobs(A)).length, 1)

  // --- Website link records Website; a plain link (or an unknown placement) records Inquiry form ---
  await send(tokenA, { source: 'website', email: 'sam@example.com', name: 'Sam Ortiz' })
  await send(tokenA, { email: 'ava@example.com', name: 'Ava Hart', shootDate: '2027-05-02' })
  await send(tokenA, { source: 'flyer', email: 'kai@example.com', name: 'Kai Moss' })
  list = await jobs(A)
  const bySource = (s: string) => list.filter((j: any) => j.source === s).map((j: any) => j.title).sort()
  assert.deepEqual(bySource('Website'), ['Inquiry from Sam Ortiz'])
  assert.deepEqual(bySource('Inquiry form'), ['Inquiry from Ava Hart', 'Inquiry from Kai Moss'])
  assert.equal(list.find((j: any) => j.title === 'Inquiry from Ava Hart').shootDate, '2027-05-02')

  // --- A returning client: same contact and client, a separate inquiry ---
  await send(tokenA, { source: 'instagram', email: 'jordan@example.com', name: 'Jordan L.', message: 'New shoot: a product launch in March.' })
  list = await jobs(A)
  const jordans = list.filter((j: any) => j.client === job.client)
  assert.equal(jordans.length, 2)
  assert.equal((await ok(request('/api/crm/clients/' + job.client, 'GET', A))).contacts.length, 1)

  // --- Validation keeps nothing half-made ---
  const before = (await jobs(A)).length
  assert.match((await send(tokenA, { message: '  ' }, 400)).error, /about your shoot/)
  assert.match((await send(tokenA, { email: 'not-an-email' }, 400)).error, /email/)
  assert.match((await send(tokenA, { name: '' }, 400)).error, /name/)
  assert.match((await send(tokenA, { shootDate: '2027-02-31' }, 400)).error, /shoot date/)
  // Spam guards: the hidden field drops quietly; an instant submit is asked to try again.
  await send(tokenA, { rz_hp: 'http://spam.example' }, 200)
  assert.match((await send(tokenA, { t: 200 }, 400)).error, /quick/)
  assert.equal((await jobs(A)).length, before)
  // Per-connection limit: six complete inquiries in ten minutes, then a pause.
  const ip = '10.9.9.9'
  for (let i = 0; i < 6; i++) await send(tokenA, { email: 'burst' + i + '@example.com', name: 'Burst ' + i }, 201, ip)
  assert.equal((await send(tokenA, { email: 'burst7@example.com' }, 429, ip)).error.length > 0, true)

  // --- Paused: the page says so and submissions are refused ---
  assert.equal((await ok(request('/api/crm/inquiry-form', 'POST', A, { open: false }))).open, false)
  assert.equal((await ok(request('/api/form/' + tokenA))).open, false)
  const pausedCount = (await jobs(A)).length
  assert.match((await send(tokenA, { email: 'late@example.com' }, 410)).error, /isn’t taking inquiries/)
  assert.equal((await jobs(A)).length, pausedCount)
  assert.equal((await ok(request('/api/crm/inquiry-form', 'POST', A, { open: true }))).token, tokenA)

  // --- Two studios stay separate, even for the same person ---
  await send(tokenB, { source: 'instagram', email: 'jordan@example.com', name: 'Jordan Lee' })
  const bJobs = await jobs(B)
  assert.equal(bJobs.length, 1); assert.equal(bJobs[0].source, 'Instagram')
  assert.equal((await jobs(A)).length, pausedCount)
  assert.equal((await ok(request('/api/crm/clients/' + job.client, 'GET', A))).contacts.length, 1)
  assert.equal((await request('/api/crm/clients/' + job.client, 'GET', B)).status, 404)

  // --- Sources feed the existing analytics ---
  const a = await ok(request('/api/crm/analytics?days=30', 'GET', A))
  const names = a.sources.map((s: any) => s.name)
  assert.ok(names.includes('Instagram') && names.includes('Website') && names.includes('Inquiry form'), JSON.stringify(names))
  assert.equal(a.sources.find((s: any) => s.name === 'Instagram').inquiries, 2)
})
