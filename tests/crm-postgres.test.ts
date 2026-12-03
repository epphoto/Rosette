// Runs the CRM's concurrency- and isolation-sensitive paths against real PostgreSQL,
// connected as the restricted frameport_app role. Skipped unless TEST_DATABASE_URL is set:
//   TEST_DATABASE_URL=postgresql://frameport_app:…@host/db npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'

const url = process.env.TEST_DATABASE_URL
test('CRM on PostgreSQL: one project per booking under concurrency, rollback, isolation', { skip: !url && 'Set TEST_DATABASE_URL to run' }, async t => {
  process.env.APP_MODE = 'cloud'; process.env.DATABASE_URL = url; process.env.APP_ORIGIN = 'http://localhost:3000'
  process.env.MEDIA_SIGNING_SECRET ||= 'x'.repeat(40)
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts')
  // Cloud sign-in goes through Supabase Auth; seed workspaces and sessions directly instead.
  async function workspace(name: string) {
    const id = randomUUID(), session = randomUUID()
    await query('INSERT INTO workspaces(id,email,name) VALUES(?,?,?)', [id, id + '@pg.example', name])
    await query('INSERT INTO sessions(id,owner,expires) VALUES(?,?,?)', [createHash('sha256').update(session).digest('hex'), id, Date.now() + 3600000])
    return 'fp_session=' + session
  }
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  const A = await workspace('PG Studio A'), B = await workspace('PG Studio B')
  const made = await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'Halden Motor Co.' }, contact: { name: 'Maya', email: randomUUID() + '@halden.example' }, title: 'Spring Product Launch', value: '4500', followup: { action: 'Reply', due: '2027-01-04' } }), 201)
  await ok(request('/api/crm/opportunities/' + made.opportunity + '/stage', 'POST', A, { stage: 'proposal' }))

  await t.test('failed project creation rolls back the booking', async () => {
    assert.equal((await request('/api/crm/opportunities/' + made.opportunity + '/book', 'POST', A, { title: '', client: 'Halden', date: '', cover: '' })).status, 400)
    const d = await ok(request('/api/crm/opportunities/' + made.opportunity, 'GET', A))
    assert.equal(d.opportunity.stage, 'proposal'); assert.equal(d.project, null)
  })

  await t.test('ten simultaneous booking requests create one project', async () => {
    const payload = { title: 'Spring Product Launch', client: 'Halden Motor Co.', date: '2027-03-14', cover: '' }
    const results = await Promise.all(Array.from({ length: 10 }, () => request('/api/crm/opportunities/' + made.opportunity + '/book', 'POST', A, payload).then(r => r.json())))
    assert.equal(new Set(results.map(r => r.project)).size, 1)
    assert.equal(results.filter(r => r.created).length, 1)
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM projects WHERE client_id=?', [made.client])
    assert.equal(Number(n), 1)
  })

  await t.test('search, overview and suggestions stay inside each workspace', async () => {
    assert.equal((await ok(request('/api/crm/clients?q=halden', 'GET', A))).clients.length, 1)
    assert.equal((await ok(request('/api/crm/clients?q=50%25_off', 'GET', A))).clients.length, 0)
    const o = await ok(request('/api/crm/overview', 'GET', A))
    assert.equal(o.booked[0].cents, 450000)
    const b = await ok(request('/api/crm/overview', 'GET', B))
    assert.deepEqual([b.followups, b.open, b.booked], [[], [], []])
    assert.deepEqual((await ok(request('/api/crm/clients?q=halden', 'GET', B))).clients, [])
    assert.equal((await request('/api/crm/clients/' + made.client, 'GET', B)).status, 404)
    assert.equal((await request('/api/crm/opportunities/' + made.opportunity + '/book', 'POST', B, { title: 'x', client: 'y', date: '', cover: '' })).status, 404)
    await ok(request('/api/crm/link-suggestions', 'GET', A))
    await ok(request('/api/crm/clients/' + made.client, 'GET', A))
    await ok(request('/api/crm/opportunities', 'GET', A))
  })
})
