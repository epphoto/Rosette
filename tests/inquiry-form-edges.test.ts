// The inquiry form's edges: malformed requests, limits, odd input, and how it meets the rest of the CRM.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

test('Inquiry form edges', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'folio-form-edge-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const raw = (path: string, init: RequestInit & { ip?: string } = {}) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { ...init, headers: { 'x-real-ip': init.ip || randomUUID(), ...(init.headers as any) } }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown, ip?: string) =>
    raw(path, { method, ip, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) })
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  async function signup(email: string, name: string) {
    const r = await request('/api/auth/signup', 'POST', '', { name, email, password: 'correct test password!' })
    assert.equal(r.status, 200); return r.headers.get('set-cookie')!.split(';')[0]
  }
  const A = await signup('edge-a@form.example', 'Edge Studio')
  const token = (await ok(request('/api/crm/inquiry-form', 'GET', A))).token
  const jobs = async () => (await ok(request('/api/crm/opportunities', 'GET', A))).opportunities
  const send = (fields: Record<string, unknown>, status = 201) =>
    ok(request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'Jordan Lee', email: randomUUID() + '@example.com', message: 'Hi', ...fields }), status)

  await t.test('malformed requests get a 4xx, never a 500', async () => {
    const statuses = await Promise.all([
      raw('/api/form/' + token, { method: 'POST', body: 'not json' }),
      raw('/api/form/' + token, { method: 'POST', body: '[]' }),
      raw('/api/form/' + token, { method: 'POST', body: 'null' }),
      raw('/api/form/' + token, { method: 'POST' }),
      request('/api/form/' + token, 'POST', '', { t: 6000, name: 'A', email: 'a@example.com', message: 'x' }),
      request('/api/form/' + token, 'POST', '', { key: 'short', t: 6000, name: 'A', email: 'a@example.com', message: 'x' }),
      request('/api/form/' + token, 'POST', '', { key: '../../' + randomUUID(), t: 6000, name: 'A', email: 'a@example.com', message: 'x' }),
      request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: ['A'], email: 'a@example.com', message: 'x' }),
      request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'A', email: 7, message: 'x' }),
      request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'A', email: 'a@example.com', message: { a: 1 } }),
      request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'A', email: 'a@example.com', message: 'x', shootDate: 20270101 }),
      request('/api/form/' + token, 'PATCH', '', {}),
      request('/api/form/' + token + '/extra', 'POST', '', {}),
      request('/api/form/' + 'x'.repeat(300)),
      request('/api/form/%00%2F..'),
      request('/api/form/'),
    ].map(p => p.then(r => r.status)))
    for (const [i, s] of statuses.entries()) assert.ok(s >= 400 && s < 500, 'request ' + i + ' returned ' + s)
    // Nothing above made an inquiry.
    assert.equal((await jobs()).length, 0)
  })

  await t.test('length limits: at the limit is accepted, one over is refused', async () => {
    await send({ name: 'N'.repeat(160), message: 'M'.repeat(4000) })
    assert.match((await send({ name: 'N'.repeat(161) }, 400)).error, /name/i)
    assert.match((await send({ message: 'M'.repeat(4001) }, 400)).error, /message/i)
    assert.match((await send({ email: 'a'.repeat(250) + '@example.com' }, 400)).error, /email/i)
    assert.match((await send({ name: 'Bad\u0007Bell' }, 400)).error, /name/i)
    // A long name still makes a title that fits.
    const long = (await jobs()).find((j: any) => j.title.startsWith('Inquiry from NNN'))
    assert.ok(long && long.title.length === 160 && long.title.endsWith('…'))
  })

  await t.test('names and messages are kept exactly, including markup, emoji and other scripts', async () => {
    const name = '<img src=x onerror=alert(1)> Zoë Ōkubo 🎬', message = 'Line one\n\n  indented line\n<script>alert(1)</script>\nمرحبا'
    await send({ name, message, email: 'ZOE@Example.COM ' })
    const j = (await jobs()).find((x: any) => x.title === 'Inquiry from ' + name)
    assert.ok(j, 'job with the exact name')
    assert.equal(j.inquiry, message.trim()); assert.equal(j.notes, "")
    const d = await ok(request('/api/crm/opportunities/' + j.id, 'GET', A))
    assert.equal(d.contacts[0].email, 'zoe@example.com')
  })

  await t.test('placements: case and spaces don’t matter; anything else is "Inquiry form"', async () => {
    for (const [given, expected] of [['INSTAGRAM', 'Instagram'], [' Website ', 'Website'], ['', 'Inquiry form'], ['tiktok', 'Inquiry form'], ['<b>x</b>', 'Inquiry form'], [null, 'Inquiry form'], [{ evil: 1 }, 'Inquiry form'], [['instagram'], 'Inquiry form'], ['constructor', 'Inquiry form'], ['__proto__', 'Inquiry form'], ['toString', 'Inquiry form']] as const) {
      const name = 'Src ' + randomUUID().slice(0, 8)
      await send({ name, source: given })
      assert.equal((await jobs()).find((j: any) => j.title === 'Inquiry from ' + name).source, expected, String(given))
    }
  })

  await t.test('a returning client: a contact the creator added by hand, and a different name on the form', async () => {
    const made = await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'Halden Motor Co.' }, contact: { name: 'Maya Chen', email: 'Maya@Halden.example' }, title: 'Spring launch' }), 201)
    await send({ email: ' maya@HALDEN.example', name: 'Maya C.', message: 'Another shoot in June.' })
    const list = (await jobs()).filter((j: any) => j.client === made.client)
    assert.equal(list.length, 2)
    const fresh = list.find((j: any) => j.title === 'Inquiry from Maya C.')
    assert.equal(fresh.contactName, 'Maya Chen')
    assert.equal(fresh.clientName, 'Halden Motor Co.')
    const c = await ok(request('/api/crm/clients/' + made.client, 'GET', A))
    assert.equal(c.contacts.length, 1)
  })

  await t.test('the job stays editable like any other, and keeps its source on save', async () => {
    const name = 'Edit ' + randomUUID().slice(0, 6)
    await send({ name, source: 'instagram' })
    const j = (await jobs()).find((x: any) => x.title === 'Inquiry from ' + name)
    await ok(request('/api/crm/opportunities/' + j.id, 'PATCH', A, { title: 'Event inquiry from ' + name, service: 'Event', source: j.source, notes: j.notes, shootDate: '2027-03-14', value: '2400', currency: 'USD' }))
    await ok(request('/api/crm/opportunities/' + j.id + '/stage', 'POST', A, { stage: 'conversation' }))
    const after = (await jobs()).find((x: any) => x.id === j.id)
    assert.equal(after.source, 'Instagram'); assert.equal(after.stage, 'conversation'); assert.equal(after.service, 'Event')
    // The prospect's message stays as sent when the creator edits the job and its notes.
    assert.equal(after.inquiry, 'Hi'); assert.equal(after.shootDate, '2027-03-14'); assert.equal(after.inquiryDate, '')
  })

  await t.test('the studio’s current name and logo show on the form; the link stays the same', async () => {
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const r = await request('/api/workspace', 'PATCH', A, { name: 'Edge & Co. <Films>', logo, accent: '#1f6f5c' })
    assert.ok(r.status < 300, 'settings saved: ' + r.status + ' ' + await r.clone().text())
    const page = await ok(request('/api/form/' + token))
    assert.equal(page.studio.name, 'Edge & Co. <Films>'); assert.equal(page.studio.accent, '#1f6f5c'); assert.ok(page.studio.logo.startsWith('data:image/'))
    assert.equal((await ok(request('/api/crm/inquiry-form', 'GET', A))).token, token)
    assert.equal((await send({})).studio, 'Edge & Co. <Films>')
  })

  await t.test('pause and resume: bad input refused, toggling twice is harmless', async () => {
    assert.equal((await request('/api/crm/inquiry-form', 'POST', A, { open: 'false' })).status, 400)
    assert.equal((await request('/api/crm/inquiry-form', 'POST', '', { open: false })).status, 401)
    await ok(request('/api/crm/inquiry-form', 'POST', A, { open: false }))
    await ok(request('/api/crm/inquiry-form', 'POST', A, { open: false }))
    assert.equal((await ok(request('/api/form/' + token))).open, false)
    // A retry of a submission sent before the pause still gets its answer rather than an error.
    const key = randomUUID()
    await ok(request('/api/crm/inquiry-form', 'POST', A, { open: true }))
    await ok(request('/api/form/' + token, 'POST', '', { key, t: 6000, name: 'Before Pause', email: 'bp@example.com', message: 'Hi' }), 201)
    await ok(request('/api/crm/inquiry-form', 'POST', A, { open: false }))
    const retry = await request('/api/form/' + token, 'POST', '', { key, t: 6000, name: 'Before Pause', email: 'bp@example.com', message: 'Hi' })
    assert.equal(retry.status, 410)
    await ok(request('/api/crm/inquiry-form', 'POST', A, { open: true }))
  })

  await t.test('the per-studio limit holds across many connections', async () => {
    const B = await signup('edge-b@form.example', 'Busy Studio')
    const tb = (await ok(request('/api/crm/inquiry-form', 'GET', B))).token
    let made = 0, refused = 0
    for (let i = 0; i < 64; i++) {
      const r = await request('/api/form/' + tb, 'POST', '', { key: randomUUID(), t: 6000, name: 'P' + i, email: 'p' + i + '@example.com', message: 'Hi' })
      if (r.status === 201) made++; else if (r.status === 429) refused++
    }
    assert.equal(made, 60); assert.equal(refused, 4)
    // Another studio's form is unaffected.
    await send({})
  })

  await t.test('the follow-up uses the visitor’s date when it’s within a day, else the server’s', async () => {
    const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10), now = Date.now()
    for (const [given, expected] of [[iso(now + 864e5), iso(now + 864e5)], [iso(now - 864e5), iso(now - 864e5)], ['2031-01-01', iso(now)], ['nonsense', iso(now)], [undefined, iso(now)], [{ a: 1 }, iso(now)]] as const) {
      const name = 'Due ' + randomUUID().slice(0, 6)
      await send({ name, today: given })
      const j = (await jobs()).find((x: any) => x.title === 'Inquiry from ' + name)
      const d = await ok(request('/api/crm/opportunities/' + j.id, 'GET', A))
      assert.equal(d.followups[0].due, expected, JSON.stringify(given))
    }
  })

  await t.test('the waiting-list-only switch closes the form too', async () => {
    process.env.WAITLIST_ONLY = '1'
    try {
      assert.equal((await request('/api/form/' + token)).status, 404)
      assert.equal((await request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'A', email: 'a@example.com', message: 'x' })).status, 404)
    } finally { delete process.env.WAITLIST_ONLY }
  })
})
