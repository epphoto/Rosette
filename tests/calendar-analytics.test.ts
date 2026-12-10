import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Calendar and analytics: dated items, period stats, source breakdown and workspace isolation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'folio-cal-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  async function signup(email: string, name: string) {
    const r = await request('/api/auth/signup', 'POST', '', { name, email, password: 'correct test password!' })
    assert.equal(r.status, 200); return r.headers.get('set-cookie')!.split(';')[0]
  }
  const A = await signup('a@cal.example', 'Westward Studio'), B = await signup('b@cal.example', 'North Studio')

  // Two inquiries from Instagram, one from a referral; book one, lose one.
  const add = (title: string, source: string, value: string, shootDate: string, due = '') => ok(request('/api/crm/inquiries', 'POST', A, {
    client: { name: title + ' Co.', kind: 'company' }, title, shootDate, value, currency: 'USD', service: 'Brand film', source,
    ...(due ? { followup: { action: 'Reply to ' + title, due } } : {})
  }), 201)
  const one = await add('Launch film', 'Instagram', '2,200', '2027-03-14', '2027-03-02')
  const two = await add('Dealer event', 'Instagram', '1,800', '2027-03-20')
  await add('Wedding film', 'Referral', '4,600', '2027-04-02')
  await ok(request('/api/crm/opportunities/' + one.opportunity + '/stage', 'POST', A, { stage: 'proposal' }))
  await ok(request('/api/crm/opportunities/' + one.opportunity + '/book', 'POST', A, { title: 'Launch film', client: 'Launch film Co.', date: '2027-03-14', cover: '' }), 201)
  await ok(request('/api/crm/opportunities/' + two.opportunity + '/stage', 'POST', A, { stage: 'lost', reason: 'Went with a cheaper quote' }))

  // --- Calendar ---
  const cal = await ok(request('/api/crm/calendar?from=2027-03-01&to=2027-03-31', 'GET', A))
  const kinds = cal.events.map((e: any) => e.kind + ':' + e.date)
  assert.ok(kinds.includes('followup:2027-03-02'), JSON.stringify(kinds))
  assert.ok(kinds.includes('shoot:2027-03-14'))
  // The booked job's project shares its shoot date, so it appears once; the lost job's shoot is left out.
  assert.equal(cal.events.filter((e: any) => e.date === '2027-03-14').length, 1)
  assert.ok(!kinds.includes('shoot:2027-03-20'))
  assert.ok(!cal.events.some((e: any) => e.date === '2027-04-02'))
  assert.equal((await request('/api/crm/calendar?from=2027-01-01&to=2027-06-01', 'GET', A)).status, 400)
  assert.equal((await request('/api/crm/calendar?from=2027-03-31&to=2027-03-01', 'GET', A)).status, 400)
  assert.equal((await request('/api/crm/calendar?from=nope&to=2027-03-01', 'GET', A)).status, 400)
  assert.equal((await ok(request('/api/crm/calendar?from=2027-03-01&to=2027-03-31', 'GET', B))).events.length, 0)

  // --- Stats over a chosen period ---
  const s90 = await ok(request('/api/crm/stats?days=90', 'GET', A))
  assert.equal(s90.days, 90); assert.equal(s90.current.revenue, 220000); assert.equal(s90.current.inquiries, 3)
  assert.equal((await ok(request('/api/crm/stats', 'GET', A))).days, 30)
  assert.equal((await request('/api/crm/stats?days=7', 'GET', A)).status, 400)

  // --- Analytics ---
  const a = await ok(request('/api/crm/analytics?days=30', 'GET', A))
  assert.deepEqual(a.funnel, { inquiries: 3, open: 1, booked: 1, lost: 1 })
  assert.deepEqual(a.sources[0], { name: 'Instagram', inquiries: 2, booked: 1, bookedInPeriod: 1, value: 220000 })
  assert.deepEqual(a.sources[1], { name: 'Referral', inquiries: 1, booked: 0, bookedInPeriod: 0, value: 0 })
  assert.deepEqual(a.services, [{ name: 'Brand film', count: 1, value: 220000 }])
  assert.deepEqual(a.lostReasons, [{ name: 'Went with a cheaper quote', count: 1 }])
  assert.deepEqual(a.pipeline.map((p: any) => [p.stage, p.count, p.value]), [['new', 1, 460000], ['conversation', 0, 0], ['proposal', 0, 0]])
  assert.equal(typeof a.daysToBook, 'number')
  const b = await ok(request('/api/crm/analytics?days=365', 'GET', B))
  assert.equal(b.funnel.inquiries, 0); assert.equal(b.sources.length, 0)
  assert.equal((await request('/api/crm/analytics', 'GET', '')).status, 401)
})
