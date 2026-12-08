// The inquiry form's concurrency-sensitive paths on real PostgreSQL, as the restricted frameport_app role.
// Skipped unless TEST_DATABASE_URL is set (see crm-postgres.test.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'

const url = process.env.TEST_DATABASE_URL
test('Inquiry form on PostgreSQL: retries, simultaneous submissions, limits, rollback, deletes', { skip: !url && 'Set TEST_DATABASE_URL to run' }, async t => {
  process.env.APP_MODE = 'cloud'; process.env.DATABASE_URL = url; process.env.APP_ORIGIN = 'http://localhost:3000'
  process.env.MEDIA_SIGNING_SECRET ||= 'x'.repeat(40)
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts')
  async function workspace(name: string) {
    const id = randomUUID(), session = randomUUID()
    await query('INSERT INTO workspaces(id,email,name) VALUES(?,?,?)', [id, id + '@pg.example', name])
    await query('INSERT INTO sessions(id,owner,expires) VALUES(?,?,?)', [createHash('sha256').update(session).digest('hex'), id, Date.now() + 3600000])
    return { id, cookie: 'fp_session=' + session }
  }
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown, ip = '') =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie, ...(ip ? { 'x-real-ip': ip } : {}) }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  const A = await workspace('PG Form Studio A'), B = await workspace('PG Form Studio B')
  const tokenA = (await ok(request('/api/crm/inquiry-form', 'GET', A.cookie))).token
  const tokenB = (await ok(request('/api/crm/inquiry-form', 'GET', B.cookie))).token
  const count = async (owner: string) => Number((await query('SELECT COUNT(*) AS n FROM opportunities WHERE owner=?', [owner]))[0].n)
  const post = (token: string, fields: Record<string, unknown>, ip: string = randomUUID()) =>
    request('/api/form/' + token, 'POST', '', { key: randomUUID(), t: 6000, name: 'Jordan Lee', email: randomUUID() + '@example.com', message: 'Hi', ...fields }, ip)

  await t.test('the link is created once even when opened in two tabs at the same moment', async () => {
    const C = await workspace('PG Form Studio C')
    const tokens = await Promise.all([1, 2, 3, 4].map(() => ok(request('/api/crm/inquiry-form', 'GET', C.cookie)).then(d => d.token)))
    assert.equal(new Set(tokens).size, 1)
  })

  await t.test('ten copies of one submission at the same moment make one inquiry', async () => {
    const body = { key: randomUUID(), t: 6000, source: 'instagram', name: 'Jordan Lee', email: 'jordan@example.com', message: 'Event in Buffalo.' }
    const statuses = await Promise.all(Array.from({ length: 10 }, () => request('/api/form/' + tokenA, 'POST', '', body, '10.2.0.1').then(r => r.status)))
    assert.ok(statuses.every(s => s === 200 || s === 201), JSON.stringify(statuses))
    assert.equal(statuses.filter(s => s === 201).length, 1)
    assert.equal(await count(A.id), 1)
    const [sub] = await query('SELECT opportunity FROM form_submissions WHERE id=?', [body.key])
    const [o] = await query('SELECT stage,source,title FROM opportunities WHERE id=?', [sub.opportunity])
    assert.deepEqual({ ...o }, { stage: 'new', source: 'Instagram', title: 'Inquiry from Jordan Lee' })
  })

  await t.test('one new person sending several inquiries at once gets one contact and every inquiry', async () => {
    const email = 'twice-' + randomUUID() + '@example.com', before = await count(A.id)
    const results = await Promise.all([1, 2, 3, 4].map(i => post(tokenA, { email, name: 'Riley Park', message: 'Shoot ' + i }).then(async r => [r.status, await r.json()])))
    assert.ok(results.every(([s]) => s === 201), JSON.stringify(results))
    assert.equal(await count(A.id), before + 4)
    const contacts = await query('SELECT client FROM contacts WHERE owner=? AND email=?', [A.id, email])
    assert.equal(contacts.length, 1)
    assert.equal(Number((await query('SELECT COUNT(*) AS n FROM opportunities WHERE owner=? AND client=?', [A.id, contacts[0].client]))[0].n), 4)
  })

  await t.test('a burst from one connection stops at six', async () => {
    const ip = '10.3.' + Math.floor(Math.random() * 250) + '.1'
    const statuses = await Promise.all(Array.from({ length: 10 }, () => post(tokenA, {}, ip).then(r => r.status)))
    assert.equal(statuses.filter(s => s === 201).length, 6, JSON.stringify(statuses))
    assert.equal(statuses.filter(s => s === 429).length, 4)
  })

  await t.test('a submission refused after its key is claimed can be sent again once fixed', async () => {
    const key = randomUUID(), before = await count(A.id)
    const body = { key, t: 6000, name: 'Sam Ortiz', email: 'sam-' + key + '@example.com', message: 'Brand film.', shootDate: '2027-02-31' }
    assert.equal((await request('/api/form/' + tokenA, 'POST', '', body, randomUUID())).status, 400)
    assert.equal((await query('SELECT id FROM form_submissions WHERE id=?', [key])).length, 0)
    assert.equal((await query('SELECT id FROM contacts WHERE email=?', [body.email])).length, 0)
    await ok(request('/api/form/' + tokenA, 'POST', '', { ...body, shootDate: '2027-02-28' }, randomUUID()), 201)
    assert.equal(await count(A.id), before + 1)
  })

  await t.test('a key used for one studio does not reach another', async () => {
    const key = randomUUID(), body = { key, t: 6000, name: 'Ava Hart', email: 'ava@example.com', message: 'Wedding.' }
    await ok(request('/api/form/' + tokenA, 'POST', '', body, randomUUID()), 201)
    const r = await request('/api/form/' + tokenB, 'POST', '', body, randomUUID())
    assert.ok([200, 201].includes(r.status))
    // Either way, studio B never sees studio A's submission, and A's inquiry stays A's.
    const [sub] = await query('SELECT owner FROM form_submissions WHERE id=?', [key])
    assert.equal(sub.owner, A.id)
  })

  await t.test('deleting a job made by the form, and its client, works', async () => {
    const r = await ok(post(tokenA, { email: 'del-' + randomUUID() + '@example.com', name: 'Del Ete' }), 201)
    assert.equal(r.ok, true)
    const [o] = await query("SELECT id,client FROM opportunities WHERE owner=? AND title='Inquiry from Del Ete'", [A.id])
    await ok(request('/api/crm/opportunities/' + o.id + '/delete', 'POST', A.cookie, {}))
    assert.equal((await query('SELECT opportunity FROM form_submissions WHERE opportunity=?', [o.id])).length, 0)
    const del = await request('/api/crm/clients/' + o.client + '/delete', 'POST', A.cookie, {})
    assert.ok([200, 404].includes(del.status), String(del.status))
  })

  await t.test('pausing refuses new submissions; sources reach analytics', async () => {
    await ok(request('/api/crm/inquiry-form', 'POST', A.cookie, { open: false }))
    assert.equal((await post(tokenA, {})).status, 410)
    await ok(request('/api/crm/inquiry-form', 'POST', A.cookie, { open: true }))
    await ok(post(tokenA, { source: 'website' }), 201)
    const a = await ok(request('/api/crm/analytics?days=30', 'GET', A.cookie))
    const names = a.sources.map((s: any) => s.name)
    assert.ok(names.includes('Instagram') && names.includes('Website') && names.includes('Inquiry form'), JSON.stringify(names))
    assert.equal(await count(B.id), 0)
  })
})
