// The outside audit's reproducible bugs (server side), each reproduced as reported and then held fixed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

test('audit bugs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-audit-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts'), { sendDueEmails, deliverEmails } = await import('../server/replies.ts')
  const realFetch = globalThis.fetch
  t.after(async () => { globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; delete process.env.STORAGE_LIMIT_GB; await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) })
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  const A = (await request('/api/auth/signup', 'POST', '', { name: 'Audit Studio', email: 'studio@audit.example', password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const DAY = 86_400_000
  const newProject = async (title: string) => (await ok(request('/api/projects', 'POST', A, { title, client: 'Client', date: '', cover: '' }), 201)).id as string
  const detail = (p: string) => ok(request('/api/projects/' + p, 'GET', A))
  async function upload(p: string, name: string, text: string, mime = 'image/jpeg') {
    const data = Buffer.from(text)
    const init = await ok(request('/api/projects/' + p + '/upload', 'POST', A, { name, mime, folder: 'Final Deliverables', bytes: data.length, fingerprint: createHash('sha256').update(name).update(data).digest('hex') }))
    const { url } = await ok(request('/api/files/' + init.id + '/part', 'POST', A, { number: 1 }))
    assert.equal((await handle(new Request(new URL(url, 'http://localhost:3000'), { method: 'PUT', body: new Uint8Array(data) }))).status, 200)
    await ok(request('/api/files/' + init.id + '/finish', 'POST', A, {}))
    return init.id as string
  }
  const ready = (id: string) => query("UPDATE assets SET state='ready',poster=?,preview=?,width=1500,height=1000 WHERE id=?", ['poster-' + id, 'preview-' + id, id])
  const publish = async (p: string, items: string[], status = 200) => {
    const d = await detail(p)
    return ok(request('/api/projects/' + p + '/publish', 'POST', A, { revision: d.revision, draft: { ...d.draft, sections: [{ name: 'Gallery', items }] } }), status)
  }
  async function publishedGallery(title: string) {
    const p = await newProject(title), f = await upload(p, title + '.jpg', 'photo ' + title)
    await ready(f); await publish(p, [f]); return p
  }
  // days: a day whose end (UTC) falls between days-0.5 and days+0.5 days from now.
  const expiry = (p: string, days: number | null, email: string) => {
    const day = days == null ? '' : new Date(Date.now() + (days - 0.5) * DAY).toISOString().slice(0, 10)
    return ok(request('/api/projects/' + p + '/expiry', 'POST', A, days == null ? { day: '' } : { day, at: Date.parse(day + 'T23:59:59.999Z'), email }))
  }
  // A stand-in email provider: records what it accepted, and refuses any address in `down`.
  const sent: { to: string, subject: string, text: string }[] = [], down = new Set<string>()
  process.env.RESEND_API_KEY = 'test'; process.env.MAIL_FROM = 'Rosette <hello@rosette.test>'
  globalThis.fetch = (async (url: any, init: any) => {
    if (!String(url).startsWith('https://api.resend.com/')) return realFetch(url, init)
    const m = JSON.parse(init.body)
    if (down.has(m.to[0]) || down.has('*')) return new Response('provider outage', { status: 503 })
    sent.push({ to: m.to[0], subject: m.subject, text: m.text }); return new Response('{}', { status: 200 })
  }) as typeof fetch
  const emails = (p: string) => query('SELECT kind,recipient,status FROM emails WHERE project=? ORDER BY created,id', [p])
  const due = (p: string) => query("UPDATE emails SET next_at=0 WHERE project=? AND status='queued'", [p])

  await t.test('a retried reminder goes to the corrected address, not the original one', async () => {
    const p = await publishedGallery('Retry')
    await expiry(p, 3, 'wrong@audit.example')
    down.add('*'); await sendDueEmails(); down.clear()
    assert.deepEqual((await emails(p)).map(e => [e.kind, e.status]), [['closing', 'queued']], 'the outage leaves it waiting to retry')
    sent.length = 0
    await expiry(p, 3, 'right@audit.example')
    await deliverEmails()
    assert.deepEqual(sent.map(m => m.to), ['right@audit.example'])
    assert.deepEqual((await emails(p)).map(e => [e.recipient, e.status]), [['right@audit.example', 'sent']])
  })

  await t.test('removing the closing date cancels a reminder waiting to retry', async () => {
    const p = await publishedGallery('No date')
    await expiry(p, 3, 'client@audit.example')
    down.add('*'); await sendDueEmails(); down.clear()
    sent.length = 0
    await expiry(p, null, '')
    await due(p); await deliverEmails()
    assert.equal(sent.length, 0)
    assert.deepEqual((await emails(p)).map(e => e.status), ['skipped'])
  })

  await t.test('a new date replaces the old reminder rather than sending it', async () => {
    const p = await publishedGallery('Moved')
    await expiry(p, 3, 'client@audit.example')
    down.add('*'); await sendDueEmails(); down.clear()
    sent.length = 0
    await expiry(p, 30, 'client@audit.example')
    await due(p); await deliverEmails()
    assert.equal(sent.length, 0, 'the week-out reminder for the old date is not sent')
  })

  await t.test('the studio hears "We sent…" only after the client reminder is accepted', async () => {
    const p = await publishedGallery('Last day')
    await expiry(p, 1, 'client@audit.example')
    down.add('client@audit.example'); sent.length = 0
    await sendDueEmails()
    assert.equal(sent.length, 0, 'nothing reaches the studio while the client email is failing')
    assert.deepEqual((await emails(p)).map(e => e.kind), ['closing'])
    down.clear(); await due(p); await deliverEmails()
    assert.deepEqual(sent.map(m => m.to), ['client@audit.example', 'studio@audit.example'])
    assert.match(sent[1].text, /We sent client@audit\.example a last reminder/)
  })

  await t.test('when the client reminder finally fails, the studio is told it wasn’t delivered', async () => {
    const p = await publishedGallery('Undeliverable')
    await expiry(p, 1, 'bounce@audit.example')
    down.add('bounce@audit.example'); sent.length = 0
    await sendDueEmails()
    await query("UPDATE emails SET attempts=7,next_at=0 WHERE project=? AND kind='closing'", [p])
    await deliverEmails(); down.clear()
    assert.deepEqual(sent.map(m => m.to), ['studio@audit.example'])
    assert.match(sent[0].text, /couldn’t deliver the last reminder to bounce@audit\.example/)
    assert.doesNotMatch(sent[0].text, /We sent/)
  })

  await t.test('with downloads off, a video still being prepared can’t be published', async () => {
    const p = await newProject('Film'), v = await upload(p, 'film.mp4', 'film bytes', 'video/mp4')
    assert.equal((await detail(p)).files[0].state, 'processing')
    const blocked = await publish(p, [v], 400)
    assert.match(blocked.error, /“film\.mp4” is still being prepared/)
    assert.equal((await detail(p)).published, false, 'the gallery stays a draft')
    // A preview that failed is still blocked, with the other remedy.
    await query("UPDATE assets SET state='ready',preview='',poster='' WHERE id=?", [v])
    assert.match((await publish(p, [v], 400)).error, /“film\.mp4” has no preview to view/)
    // With downloads on, the client can always download it.
    await ok(request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: true }))
    await publish(p, [v])
    // And downloads can't be turned off while the live gallery has a file that can't be viewed.
    assert.equal((await request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: false })).status, 409)
    await ready(v)
    await ok(request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: false }))
  })

  await t.test('previews Rosette makes never count against the storage plan', async () => {
    const p = await newProject('Storage'), film = 'f'.repeat(578_831)
    process.env.STORAGE_LIMIT_GB = String((578_831 + 100) / 1024 ** 3)
    const v = await upload(p, 'exact.mp4', film, 'video/mp4')
    await query('UPDATE assets SET derivative_bytes=? WHERE id=?', [985_557 - 578_831, v]); await ready(v)
    const u = await ok(request('/api/storage', 'GET', A))
    const others = u.used - 578_831
    assert.equal((await ok(request('/api/projects', 'GET', A))).used, u.used, 'meter and sidebar agree')
    assert.ok(u.used <= u.limit, 'encoding did not push the studio over')
    assert.equal(u.projects.find((x: any) => x.title === 'Storage').bytes, 578_831)
    assert.ok(others >= 0)
    delete process.env.STORAGE_LIMIT_GB
  })

  await t.test('deleting a published project keeps "Galleries published" for that period', async () => {
    const before = (await ok(request('/api/crm/stats?days=30', 'GET', A))).current.completed
    const p = await publishedGallery('History')
    assert.equal((await ok(request('/api/crm/stats?days=30', 'GET', A))).current.completed, before + 1)
    await publish(p, (await detail(p)).draft.sections[0].items) // republishing doesn't count twice
    assert.equal((await ok(request('/api/crm/stats?days=30', 'GET', A))).current.completed, before + 1)
    await ok(request('/api/projects/' + p, 'DELETE', A, {}))
    assert.equal((await ok(request('/api/crm/stats?days=30', 'GET', A))).current.completed, before + 1)
  })
})
