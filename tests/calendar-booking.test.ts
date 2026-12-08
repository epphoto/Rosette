// The calendar label follows the booking state: an inquiry's date is requested, booked work is a confirmed shoot.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Calendar: requested dates vs confirmed shoots', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-cal-booking-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) { const r = await response, d = await r.json(); assert.equal(r.status, status, JSON.stringify(d)); return d }
  const A = (await request('/api/auth/signup', 'POST', '', { name: 'Cal Studio', email: 'c@booking.example', password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const cal = async () => (await ok(request('/api/crm/calendar?from=2027-05-01&to=2027-05-31', 'GET', A))).events.filter((e: any) => e.kind !== 'followup').map((e: any) => e.kind + ':' + e.date)
  const job = (await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'North Co.' }, title: 'Team portraits', shootDate: '2027-05-10' }), 201)).opportunity
  assert.deepEqual(await cal(), ['request:2027-05-10'])
  await ok(request('/api/crm/opportunities/' + job + '/stage', 'POST', A, { stage: 'proposal' }))
  assert.deepEqual(await cal(), ['request:2027-05-10'])
  // Booking makes it confirmed, and its project (same date) doesn't add a second entry.
  await ok(request('/api/crm/opportunities/' + job + '/book', 'POST', A, { title: 'Team portraits', client: 'North Co.', date: '2027-05-10', cover: '' }), 201)
  assert.deepEqual(await cal(), ['shoot:2027-05-10'])
  // Rescheduled: the old date no longer shows anything, the project's stale date included.
  const j = (await ok(request('/api/crm/opportunities/' + job, 'GET', A))).opportunity
  await ok(request('/api/crm/opportunities/' + job, 'PATCH', A, { title: j.title, service: '', source: '', notes: '', value: '', currency: 'USD', shootDate: '2027-05-17' }))
  assert.deepEqual(await cal(), ['shoot:2027-05-17'])
  // A lost inquiry's requested date leaves the calendar.
  const other = (await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'South Co.' }, title: 'Event', shootDate: '2027-05-20' }), 201)).opportunity
  assert.ok((await cal()).includes('request:2027-05-20'))
  await ok(request('/api/crm/opportunities/' + other + '/stage', 'POST', A, { stage: 'lost', reason: 'Budget' }))
  assert.ok(!(await cal()).includes('request:2027-05-20'))
})
