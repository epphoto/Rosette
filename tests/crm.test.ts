import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

test('CRM: inquiry to booking to gallery, duplicate booking, and workspace isolation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'folio-crm-'))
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
  const A = await signup('a@crm.example', 'Westward Studio'), B = await signup('b@crm.example', 'North Studio')
  const today = new Date().toISOString().slice(0, 10)

  // --- Inquiry ---
  const empty = await ok(request('/api/crm/overview', 'GET', A))
  assert.equal(empty.counts.opportunities, 0)
  const inquiry = await ok(request('/api/crm/inquiries', 'POST', A, {
    client: { name: 'Halden Motor Co.', kind: 'company' },
    contact: { name: 'Maya Chen', email: 'Maya@Halden.example', role: 'Marketing Director' },
    title: 'Spring Product Launch', shootDate: '2027-03-14', value: '4,500', currency: 'USD', service: 'Brand film', source: 'Referral',
    followup: { action: 'Reply to inquiry', due: today }
  }), 201)
  const opp = inquiry.opportunity, client = inquiry.client
  let detail = await ok(request('/api/crm/opportunities/' + opp, 'GET', A))
  assert.equal(detail.opportunity.stage, 'new'); assert.equal(detail.opportunity.value, 450000)
  assert.equal(detail.opportunity.contactName, 'Maya Chen'); assert.equal(detail.followups.length, 1)
  const overview = await ok(request('/api/crm/overview', 'GET', A))
  assert.equal(overview.followups[0].clientName, 'Halden Motor Co.'); assert.equal(overview.followups[0].opportunityTitle, 'Spring Product Launch')
  assert.deepEqual(overview.open, [{ currency: 'USD', cents: 450000, count: 1 }])

  // --- Call, stage, follow-up ---
  await ok(request('/api/crm/activities', 'POST', A, { opportunity: opp, kind: 'call', body: 'Walked through the launch plan.' }), 201)
  await ok(request('/api/crm/followups/' + detail.followups[0].id + '/done', 'POST', A, {}))
  await ok(request('/api/crm/opportunities/' + opp + '/stage', 'POST', A, { stage: 'proposal' }))
  await ok(request('/api/crm/followups', 'POST', A, { opportunity: opp, action: 'Check on proposal', due: '2027-01-08' }), 201)
  assert.equal((await request('/api/crm/opportunities/' + opp + '/stage', 'POST', A, { stage: 'booked' })).status, 400)

  await t.test('a failed booking keeps the previous stage and creates no project', async () => {
    const bad = await request('/api/crm/opportunities/' + opp + '/book', 'POST', A, { title: 'Spring Product Launch', client: 'Halden Motor Co.', date: '2027-02-31', cover: '' })
    assert.equal(bad.status, 400)
    const d = await ok(request('/api/crm/opportunities/' + opp, 'GET', A))
    assert.equal(d.opportunity.stage, 'proposal'); assert.equal(d.project, null)
    assert.equal((await ok(request('/api/projects', 'GET', A))).projects.length, 0)
  })

  let projectId = ''
  await t.test('simultaneous and repeated booking requests create exactly one project', async () => {
    const payload = { title: 'Spring Product Launch', client: 'Halden Motor Co.', date: '2027-03-14', cover: '' }
    const results = await Promise.all([1, 2, 3].map(() => request('/api/crm/opportunities/' + opp + '/book', 'POST', A, payload).then(r => r.json())))
    const ids = new Set(results.map(r => r.project)); assert.equal(ids.size, 1)
    assert.equal(results.filter(r => r.created).length, 1)
    const retry = await ok(request('/api/crm/opportunities/' + opp + '/book', 'POST', A, payload))
    projectId = [...ids][0] as string
    assert.equal(retry.project, projectId); assert.equal(retry.created, false)
    const list = await ok(request('/api/projects', 'GET', A))
    assert.equal(list.projects.length, 1); assert.equal(list.projects[0].clientId, client)
    const d = await ok(request('/api/crm/opportunities/' + opp, 'GET', A))
    assert.equal(d.opportunity.stage, 'booked'); assert.equal(d.project.id, projectId)
  })

  // --- Gallery publish and client history ---
  const data = Buffer.from('not really a film, but a private deliverable')
  const up = { name: 'Launch film.mp4', mime: 'video/mp4', folder: 'Final Deliverables', bytes: data.length, fingerprint: createHash('sha256').update(data).digest('hex') }
  const init = await ok(request('/api/projects/' + projectId + '/upload', 'POST', A, up))
  const { url } = await ok(request('/api/files/' + init.id + '/part', 'POST', A, { number: 1 }))
  assert.equal((await handle(new Request(new URL(url, 'http://localhost:3000'), { method: 'PUT', body: new Uint8Array(data) }))).status, 200)
  await ok(request('/api/files/' + init.id + '/finish', 'POST', A, {}))
  // Not a real film, so it never gets a preview: the client gets it as a download.
  await ok(request('/api/projects/' + projectId + '/downloads', 'POST', A, { enabled: true }))
  const before = await ok(request('/api/projects/' + projectId, 'GET', A))
  const published = await ok(request('/api/projects/' + projectId + '/publish', 'POST', A, { revision: before.revision, draft: { message: 'Enjoy', featured: '', sections: [{ name: 'Film', items: [init.id] }] } }))

  await t.test('the client record shows inquiry, call, booking, project and live gallery state', async () => {
    const c = await ok(request('/api/crm/clients/' + client, 'GET', A))
    const kinds = c.activities.map((a: any) => a.kind)
    for (const k of ['created', 'call', 'stage', 'booking', 'followup']) assert.ok(kinds.includes(k), k)
    assert.ok(c.activities.every((a: any) => a.authorName === 'Westward Studio' && a.created > 0))
    assert.equal(c.projects.length, 1); assert.equal(c.projects[0].published, true); assert.equal(c.projects[0].token, published.token)
  })

  await t.test('public gallery responses contain no CRM data', async () => {
    const r = await request('/api/gallery/' + published.token), raw = await r.text()
    assert.equal(r.status, 200)
    for (const secret of ['Halden', 'Maya', 'halden.example', '450000', '4500', 'proposal', 'Referral', 'Brand film', 'client']) assert.ok(!raw.includes(secret), secret)
  })

  await t.test('second contact and second inquiry share one client with distinct projects', async () => {
    await ok(request('/api/crm/clients/' + client + '/contacts', 'POST', A, { name: 'Leo Park', email: 'leo@halden.example', role: 'Producer' }), 201)
    const dupe = await request('/api/crm/inquiries', 'POST', A, { client: { id: client }, contact: { name: 'Someone', email: 'maya@halden.example' }, title: 'Dupe' })
    assert.equal(dupe.status, 409)
    const lookup = await ok(request('/api/crm/contacts?email=MAYA@halden.example', 'GET', A))
    assert.equal(lookup.contact.client, client)
    const leo = (await ok(request('/api/crm/clients/' + client, 'GET', A))).contacts.find((k: any) => k.name === 'Leo Park')
    const second = await ok(request('/api/crm/inquiries', 'POST', A, { client: { id: client }, contact: { id: leo.id }, title: 'Summer Dealer Event', value: '2800.50' }), 201)
    assert.equal(second.client, client)
    await ok(request('/api/crm/opportunities/' + second.opportunity + '/book', 'POST', A, { title: 'Summer Dealer Event', client: 'Halden Motor Co.', date: '', cover: '' }), 201)
    const c = await ok(request('/api/crm/clients/' + client, 'GET', A))
    assert.equal(c.contacts.length, 2); assert.equal(c.opportunities.length, 2)
    assert.equal(new Set(c.projects.map((p: any) => p.id)).size, 2)
    const search = await ok(request('/api/crm/clients?q=leo%40halden', 'GET', A))
    assert.deepEqual(search.clients.map((x: any) => x.id), [client])
  })

  await t.test('lost jobs keep a reason and can be reopened to their previous stage', async () => {
    const third = await ok(request('/api/crm/inquiries', 'POST', A, { client: { id: client }, title: 'Holiday Spot' }), 201)
    await ok(request('/api/crm/opportunities/' + third.opportunity + '/stage', 'POST', A, { stage: 'conversation' }))
    await ok(request('/api/crm/opportunities/' + third.opportunity + '/stage', 'POST', A, { stage: 'lost', reason: 'Budget moved to Q3' }))
    let d = await ok(request('/api/crm/opportunities/' + third.opportunity, 'GET', A))
    assert.equal(d.opportunity.stage, 'lost'); assert.equal(d.opportunity.lostReason, 'Budget moved to Q3')
    assert.equal((await request('/api/crm/opportunities/' + third.opportunity + '/book', 'POST', A, { title: 'x', client: 'y', date: '', cover: '' })).status, 409)
    await ok(request('/api/crm/opportunities/' + third.opportunity + '/reopen', 'POST', A, {}))
    d = await ok(request('/api/crm/opportunities/' + third.opportunity, 'GET', A))
    assert.equal(d.opportunity.stage, 'conversation')
  })

  await t.test('older projects keep their text client name and link only when the creator confirms', async () => {
    const legacy = await ok(request('/api/projects', 'POST', A, { title: 'Fall Showroom', client: 'halden motor co. ', date: '2025-10-01', cover: '' }), 201)
    const solo = await ok(request('/api/projects', 'POST', A, { title: 'Portrait Day', client: 'Rosa Diaz', date: '', cover: '' }), 201)
    const s = await ok(request('/api/crm/link-suggestions', 'GET', A))
    const row = s.projects.find((p: any) => p.id === legacy.id)
    assert.deepEqual(row.matches.map((m: any) => m.id), [client]); assert.equal(row.clientText, 'halden motor co.')
    assert.equal((await ok(request('/api/projects/' + legacy.id, 'GET', A))).clientId, '')
    await ok(request('/api/crm/projects/' + legacy.id + '/link', 'POST', A, { client }))
    const created = await ok(request('/api/crm/projects/' + solo.id + '/link', 'POST', A, { create: true }))
    const rosa = await ok(request('/api/crm/clients/' + created.client, 'GET', A))
    assert.equal(rosa.client.name, 'Rosa Diaz'); assert.equal(rosa.projects[0].clientText, 'Rosa Diaz')
    assert.equal((await ok(request('/api/crm/clients/' + client, 'GET', A))).projects.length, 3)
  })

  await t.test('totals separate open pipeline from booked value and respect the period', async () => {
    const o = await ok(request('/api/crm/overview', 'GET', A))
    assert.deepEqual(o.booked, [{ currency: 'USD', cents: 450000 + 280050, count: 2 }])
    assert.deepEqual(o.open, [{ currency: 'USD', cents: 0, count: 1 }])
    const past = await ok(request('/api/crm/overview?from=0&to=1000', 'GET', A))
    assert.deepEqual(past.booked, [])
  })

  await t.test('Creator B cannot see, search, total, edit or link Creator A records', async () => {
    const o = await ok(request('/api/crm/overview', 'GET', B))
    assert.deepEqual(o.followups, []); assert.deepEqual(o.open, []); assert.deepEqual(o.booked, []); assert.equal(o.counts.clients, 0)
    assert.deepEqual((await ok(request('/api/crm/opportunities', 'GET', B))).opportunities, [])
    assert.deepEqual((await ok(request('/api/crm/clients?q=halden', 'GET', B))).clients, [])
    assert.equal((await ok(request('/api/crm/contacts?email=maya@halden.example', 'GET', B))).contact, null)
    assert.deepEqual((await ok(request('/api/crm/link-suggestions', 'GET', B))).projects, [])
    const own = await ok(request('/api/projects', 'POST', B, { title: 'B project', client: 'Halden Motor Co.', date: '', cover: '' }), 201)
    const bInquiry = await ok(request('/api/crm/inquiries', 'POST', B, { client: { name: 'B client' }, title: 'B job' }), 201)
    const aDetail = await ok(request('/api/crm/opportunities/' + opp, 'GET', A))
    const fu = aDetail.followups.find((f: any) => !f.doneAt)
    const attempts: [string, string, unknown?][] = [
      ['/api/crm/opportunities/' + opp, 'GET'], ['/api/crm/clients/' + client, 'GET'],
      ['/api/crm/opportunities/' + opp, 'PATCH', { title: 'Hijacked' }],
      ['/api/crm/opportunities/' + opp + '/stage', 'POST', { stage: 'lost' }],
      ['/api/crm/opportunities/' + opp + '/book', 'POST', { title: 'x', client: 'y', date: '', cover: '' }],
      ['/api/crm/clients/' + client, 'PATCH', { name: 'Hijacked' }],
      ['/api/crm/clients/' + client + '/contacts', 'POST', { name: 'Spy' }],
      ['/api/crm/inquiries', 'POST', { client: { id: client }, title: 'Spy job' }],
      ['/api/crm/inquiries', 'POST', { client: { id: bInquiry.client }, contact: { id: aDetail.contacts[0].id }, title: 'Spy job' }],
      ['/api/crm/activities', 'POST', { opportunity: opp, kind: 'note', body: 'spy' }],
      ['/api/crm/activities', 'POST', { client, kind: 'note', body: 'spy' }],
      ['/api/crm/followups', 'POST', { opportunity: opp, action: 'spy', due: today }],
      ['/api/crm/followups/' + fu.id + '/done', 'POST', {}],
      ['/api/crm/followups/' + fu.id + '/reschedule', 'POST', { due: today }],
      ['/api/crm/projects/' + own.id + '/link', 'POST', { client }],
      ['/api/crm/projects/' + projectId + '/link', 'POST', { client: bInquiry.client }],
      ['/api/crm/projects/' + projectId + '/unlink', 'POST', {}],
      ['/api/crm/contacts/' + aDetail.contacts[0].id, 'PATCH', { name: 'Spy' }],
    ]
    for (const [path, method, payload] of attempts) assert.equal((await request(path, method, B, payload)).status, 404, method + ' ' + path)
    const after = await ok(request('/api/crm/opportunities/' + opp, 'GET', A))
    assert.equal(after.opportunity.title, 'Spring Product Launch'); assert.equal(after.opportunity.stage, 'booked')
    assert.ok(after.followups.some((f: any) => f.id === fu.id && !f.doneAt))
    assert.equal((await request('/api/crm/overview')).status, 401)
  })

  await t.test('unpublishing stops the public link and the CRM shows the change', async () => {
    await ok(request('/api/projects/' + projectId + '/unpublish', 'POST', A, {}))
    assert.equal((await request('/api/gallery/' + published.token)).status, 404)
    const c = await ok(request('/api/crm/clients/' + client, 'GET', A))
    const p = c.projects.find((x: any) => x.id === projectId)
    assert.equal(p.published, false); assert.equal(p.token, '')
  })

  await t.test('booked jobs feed the revenue chart and chart markers stay inside their workspace', async () => {
    const booked = await ok(request('/api/crm/booked?from=0', 'GET', A))
    assert.ok(booked.booked.length >= 1)
    assert.ok(booked.booked.every((b: any) => typeof b.at === 'number' && typeof b.cents === 'number' && b.currency))
    assert.deepEqual((await ok(request('/api/crm/booked?from=0', 'GET', B))).booked.length, (await ok(request('/api/crm/opportunities', 'GET', B))).opportunities.filter((o: any) => o.stage === 'booked').length)
    assert.equal((await request('/api/crm/booked?from=0')).status, 401)

    assert.deepEqual((await ok(request('/api/crm/markers', 'GET', A))).markers, [])
    const m = await ok(request('/api/crm/markers', 'POST', A, { date: '2026-11-02', label: 'Raised prices' }), 201)
    await ok(request('/api/crm/markers', 'POST', A, { date: '2026-10-01', label: 'Launched packages' }), 201)
    assert.deepEqual((await ok(request('/api/crm/markers', 'GET', A))).markers.map((x: any) => x.label), ['Launched packages', 'Raised prices'])
    assert.equal((await request('/api/crm/markers', 'POST', A, { date: '2026-02-30', label: 'x' })).status, 400)
    assert.equal((await request('/api/crm/markers', 'POST', A, { date: '2026-11-02', label: '' })).status, 400)
    assert.equal((await request('/api/crm/markers', 'POST', A, { date: '2026-11-02', label: 'x'.repeat(61) })).status, 400)

    assert.deepEqual((await ok(request('/api/crm/markers', 'GET', B))).markers, [])
    assert.equal((await request('/api/crm/markers/' + m.id + '/delete', 'POST', B, {})).status, 404)
    await ok(request('/api/crm/markers/' + m.id + '/delete', 'POST', A, {}))
    assert.deepEqual((await ok(request('/api/crm/markers', 'GET', A))).markers.map((x: any) => x.label), ['Launched packages'])
  })

  await t.test('overview stats count this period and the saved metric choice is per workspace', async () => {
    const st = await ok(request('/api/crm/stats', 'GET', A))
    assert.equal(st.days, 30)
    assert.equal(st.currency, 'USD')
    assert.ok(st.current.booked >= 1)
    assert.ok(st.current.revenue >= 450000)
    assert.ok(st.current.completed >= 1, 'a published gallery counts as a completed job, even after unpublishing')
    assert.ok(st.current.inquiries >= st.current.converted && st.current.converted >= 1)
    assert.deepEqual(st.widgets, ['revenue', 'completed', 'conversion', 'average'])

    assert.equal((await request('/api/crm/overview-widgets', 'POST', A, { widgets: ['revenue', 'nope'] })).status, 400)
    assert.equal((await request('/api/crm/overview-widgets', 'POST', A, { widgets: 'revenue' })).status, 400)
    assert.deepEqual((await ok(request('/api/crm/overview-widgets', 'POST', A, { widgets: ['average', 'average', 'chart'] }))).widgets, ['average', 'chart'])
    assert.deepEqual((await ok(request('/api/crm/stats', 'GET', A))).widgets, ['average', 'chart'])
    await ok(request('/api/crm/overview-widgets', 'POST', A, { widgets: [] }))
    assert.deepEqual((await ok(request('/api/crm/stats', 'GET', A))).widgets, [])

    const other = await ok(request('/api/crm/stats', 'GET', B))
    assert.deepEqual(other.widgets, ['revenue', 'completed', 'conversion', 'average'])
    assert.equal(other.current.completed, 0)
    assert.equal((await request('/api/crm/stats')).status, 401)
  })
})
