// The pre-launch review's critical bugs, each reproduced as it was reported and then held fixed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

test('pre-launch critical bugs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-launch-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  const signup = async (email: string) => (await request('/api/auth/signup', 'POST', '', { name: 'Launch Studio', email, password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const A = await signup('studio@launch.example')
  const newProject = async (title = 'Launch project') => (await ok(request('/api/projects', 'POST', A, { title, client: 'Client', date: '', cover: '' }), 201)).id as string
  const detail = (p: string) => ok(request('/api/projects/' + p, 'GET', A))
  const listed = async (p: string) => (await ok(request('/api/projects', 'GET', A))).projects.find((x: any) => x.id === p)
  async function upload(p: string, name: string, mime: string, text: string, ready = true) {
    const data = Buffer.from(text), b = { name, mime, folder: 'Final Deliverables', bytes: data.length, fingerprint: createHash('sha256').update(name).update(data).digest('hex') }
    const init = await ok(request('/api/projects/' + p + '/upload', 'POST', A, b))
    const { url } = await ok(request('/api/files/' + init.id + '/part', 'POST', A, { number: 1 }))
    assert.equal((await handle(new Request(new URL(url, 'http://localhost:3000'), { method: 'PUT', body: new Uint8Array(data) }))).status, 200)
    await ok(request('/api/files/' + init.id + '/finish', 'POST', A, {}))
    if (ready) await query("UPDATE assets SET state='ready',poster=?,preview=?,width=1500,height=1000 WHERE id=?", ['poster-' + init.id, 'preview-' + init.id, init.id])
    return init.id as string
  }
  const save = async (p: string, action: string, items: string[], status = 200) =>
    ok(request('/api/projects/' + p + '/' + action, 'POST', A, { draft: { message: '', featured: '', sections: [{ name: 'Photos', items }] }, revision: (await detail(p)).revision }), status)

  await t.test('a gallery goes to the contact who booked the job, not the oldest contact', async () => {
    const made = await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'Halden Motor Co.' }, contact: { name: 'Maya', email: 'maya@halden.example' }, title: 'First job' }), 201)
    await ok(request('/api/crm/clients/' + made.client + '/contacts', 'POST', A, { name: 'Leo', email: 'leo@halden.example' }), 201)
    const leo = (await ok(request('/api/crm/clients/' + made.client, 'GET', A))).contacts.find((k: any) => k.name === 'Leo')
    const job = await ok(request('/api/crm/inquiries', 'POST', A, { client: { id: made.client }, contact: { id: leo.id }, title: 'Leo’s job' }), 201)
    const { project } = await ok(request('/api/crm/opportunities/' + job.opportunity + '/book', 'POST', A, { title: 'Leo’s job', client: 'Halden', date: '', cover: '' }), 201)
    const d = await detail(project)
    assert.equal(d.clientEmail, 'leo@halden.example'); assert.equal(d.reminderTo, 'leo@halden.example')
    assert.deepEqual(d.recipients.map((r: any) => r.email).sort(), ['leo@halden.example', 'maya@halden.example'])
    // Linked to the client without a job: two contacts, so Rosette asks instead of guessing.
    const loose = await newProject('Loose project')
    await ok(request('/api/projects/' + loose, 'PATCH', A, { title: 'Loose project', client: 'Halden', date: '', cover: '', clientId: made.client }))
    const l = await detail(loose)
    assert.equal(l.clientEmail, ''); assert.equal(l.reminderTo, ''); assert.equal(l.recipients.length, 2)
  })

  await t.test('deleting a booked project keeps the booking and its revenue', async () => {
    const made = await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'Revenue Co.' }, title: 'Big shoot', value: '2500' }), 201)
    const { project } = await ok(request('/api/crm/opportunities/' + made.opportunity + '/book', 'POST', A, { title: 'Big shoot', client: 'Revenue Co.', date: '', cover: '' }), 201)
    const before = await ok(request('/api/crm/opportunities/' + made.opportunity, 'GET', A))
    await ok(request('/api/projects/' + project, 'DELETE', A, {}))
    const after = (await ok(request('/api/crm/opportunities/' + made.opportunity, 'GET', A))).opportunity
    assert.equal(after.stage, 'booked'); assert.equal(after.project, ''); assert.equal(after.bookedAt, before.opportunity.bookedAt)
    const booked = await ok(request('/api/crm/booked?from=0', 'GET', A))
    assert.ok(booked.booked.some((b: any) => b.cents === 250000))
    // A new project can be started for the booking without moving its booked date.
    const again = await ok(request('/api/crm/opportunities/' + made.opportunity + '/book', 'POST', A, { title: 'Big shoot', client: 'Revenue Co.', date: '', cover: '' }), 201)
    const re = (await ok(request('/api/crm/opportunities/' + made.opportunity, 'GET', A))).opportunity
    assert.equal(re.project, again.project); assert.equal(re.bookedAt, before.opportunity.bookedAt)
  })

  await t.test('two uploads at once cannot pass the storage limit', async () => {
    const B = await signup('limit@launch.example'), p = (await ok(request('/api/projects', 'POST', B, { title: 'Limit', client: 'C', date: '', cover: '' }), 201)).id
    process.env.STORAGE_LIMIT_GB = String(100 / 1024 ** 3)
    try {
      const start = (n: number) => request('/api/projects/' + p + '/upload', 'POST', B, { name: 'f' + n + '.bin', mime: 'application/octet-stream', folder: 'Final Deliverables', bytes: 75, fingerprint: createHash('sha256').update('race' + n).digest('hex') })
      const results = await Promise.all([1, 2, 3].map(start))
      assert.deepEqual(results.map(r => r.status).sort(), [200, 409, 409])
      const [u] = await query("SELECT SUM(a.bytes) AS n FROM assets a JOIN projects p ON p.id=a.project WHERE p.owner=(SELECT owner FROM projects WHERE id=?)", [p])
      assert.equal(Number(u.n), 75)
    } finally { delete process.env.STORAGE_LIMIT_GB }
  })

  await t.test('a failed reminder email is retried, not recorded as sent', async () => {
    const p = await newProject('Reminder project'), a = await upload(p, 'r.jpg', 'image/jpeg', 'reminder photo')
    await save(p, 'publish', [a])
    const day = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)
    await ok(request('/api/projects/' + p + '/expiry', 'POST', A, { day, at: Date.parse(day + 'T23:59:59.999Z'), email: 'client@launch.example' }))
    await query('UPDATE projects SET expires_at=? WHERE id=?', [Date.now() + 3 * 864e5, p])
    const { sendDueEmails } = await import('../server/replies.ts')
    const realFetch = globalThis.fetch, sent: string[] = []
    let down = true
    process.env.RESEND_API_KEY = 'test-key'; process.env.MAIL_FROM = 'Rosette <hello@launch.example>'
    globalThis.fetch = (async (url: any, init: any) => {
      if (!String(url).includes('api.resend.com')) return realFetch(url, init)
      if (down) return new Response('provider down', { status: 503 })
      sent.push(JSON.parse(init.body).to[0]); return new Response('{"id":"x"}', { status: 200 })
    }) as typeof fetch
    try {
      await sendDueEmails()
      assert.deepEqual(sent, [])
      let status = (await detail(p)).emails[0]
      assert.equal(status.status, 'retrying'); assert.equal(status.to, 'client@launch.example'); assert.equal(status.attempts, 1)
      down = false
      await sendDueEmails(); assert.deepEqual(sent, [], 'waits for its retry time')
      await query("UPDATE emails SET next_at=0 WHERE status='queued'")
      await sendDueEmails()
      assert.deepEqual(sent, ['client@launch.example'])
      status = (await detail(p)).emails[0]
      assert.equal(status.status, 'sent')
      await query("UPDATE emails SET next_at=0"); await sendDueEmails()
      assert.deepEqual(sent, ['client@launch.example'], 'sent once')
    } finally { globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM }
  })

  await t.test('a gallery the client cannot open or download cannot be published', async () => {
    const p = await newProject('Access project'), photo = await upload(p, 'ok.jpg', 'image/jpeg', 'viewable'), raw = await upload(p, 'master.bin', 'application/octet-stream', 'no preview', false)
    const refused = await save(p, 'publish', [photo, raw], 400)
    assert.match(refused.error, /master\.bin/)
    await ok(request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: true }))
    await save(p, 'publish', [photo, raw])
    const off = await request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: false })
    assert.equal(off.status, 409)
    assert.equal((await detail(p)).downloads, true)
  })

  await t.test('deleting a published file removes it from the live gallery too', async () => {
    const p = await newProject('Delete file project'), a = await upload(p, 'only.jpg', 'image/jpeg', 'only photo')
    await save(p, 'publish', [a])
    await ok(request('/api/files/' + a + '/delete', 'POST', A, {}))
    assert.equal((await listed(p)).liveItems, 0)
    const d = await detail(p)
    assert.deepEqual(d.live.sections.flatMap((s: any) => s.items), [])
    const g = await ok(request('/api/gallery/' + d.token))
    assert.deepEqual(g.sections.flatMap((s: any) => s.items), []); assert.equal(g.files.length, 0)
  })

  await t.test('an expired gallery reads Closed, not live', async () => {
    const p = await newProject('Expired project'), a = await upload(p, 'e.jpg', 'image/jpeg', 'expired photo')
    await save(p, 'publish', [a])
    await query('UPDATE projects SET expires_at=?,expires_day=? WHERE id=?', [Date.now() - 1000, '2026-12-01', p])
    const row = await listed(p)
    assert.equal(row.closed, true)
    assert.equal((await detail(p)).closed, true)
    assert.equal((await request('/api/gallery/' + (await detail(p)).token)).status, 410)
  })
})
