// The Overview and Analytics share one tile renderer, so the words and numbers agree across screens.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Metric tiles: denominators, real zeros and unavailable values', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-metrics-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts'), { tile } = await import('../client/overview-metrics.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  const ok = async (r: Promise<Response>, status = 200) => { const x = await r, d = await x.json(); assert.equal(x.status, status, JSON.stringify(d)); return d }
  const A = (await request('/api/auth/signup', 'POST', '', { name: 'Metric Studio', email: 'm@metrics.example', password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const text = async (id: any) => tile(id, await ok(request('/api/crm/stats', 'GET', A)), false).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

  // Empty account.
  assert.match(await text('conversion'), /— No inquiries in this period/)
  assert.match(await text('revenue'), /\$0 No jobs booked in this period/)
  assert.match(await text('average'), /— No priced bookings in this period/)
  assert.match(await text('completed'), /Galleries published 0 No galleries published in this period/)
  // One open inquiry: 0 of 1, not "nothing yet".
  const one = (await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'One Co.' }, title: 'Open one' }), 201)).opportunity
  assert.match(await text('conversion'), /0% 0 of 1 inquiry booked/)
  // Booked with no price: revenue is a real $0 with a reason; the average is unavailable.
  await ok(request('/api/crm/opportunities/' + one + '/book', 'POST', A, { title: 'Open one', client: 'One Co.', date: '', cover: '' }), 201)
  assert.match(await text('revenue'), /\$0 1 booked, no price set/)
  assert.match(await text('average'), /— Booked jobs have no price yet/)
  assert.match(await text('conversion'), /100% 1 of 1 inquiry booked/)
  // A priced booking.
  const two = (await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'Two Co.' }, title: 'Priced', value: '1,500' }), 201)).opportunity
  await ok(request('/api/crm/opportunities/' + two + '/book', 'POST', A, { title: 'Priced', client: 'Two Co.', date: '', cover: '' }), 201)
  assert.match(await text('revenue'), /\$1,500 .*1 without a price/)
  assert.match(await text('average'), /\$1,500/)
  assert.match(await text('conversion'), /2 of 2 inquiries booked/)
  // Analytics counts the same cohort.
  const a = await ok(request('/api/crm/analytics?days=30', 'GET', A))
  assert.deepEqual([a.funnel.inquiries, a.funnel.booked], [2, 2])
})
