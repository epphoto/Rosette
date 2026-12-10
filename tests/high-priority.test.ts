// The pre-launch review's high-priority issues, each reproduced as reported and then held fixed (server side).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

test('pre-launch high-priority issues', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-high-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  const signup = async (email: string) => (await request('/api/auth/signup', 'POST', '', { name: 'High Studio', email, password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const A = await signup('studio@high.example')
  const DAY = 86_400_000
  const newProject = async (title = 'High project') => (await ok(request('/api/projects', 'POST', A, { title, client: 'Client', date: '', cover: '' }), 201)).id as string
  const detail = (p: string) => ok(request('/api/projects/' + p, 'GET', A))
  const initUpload = async (p: string, name: string, text: string) => {
    const data = Buffer.from(text)
    return ok(request('/api/projects/' + p + '/upload', 'POST', A, { name, mime: 'image/jpeg', folder: 'Final Deliverables', bytes: data.length, fingerprint: createHash('sha256').update(name).update(data).digest('hex') }))
  }
  async function upload(p: string, name: string, text: string) {
    const data = Buffer.from(text), init = await initUpload(p, name, text)
    const { url } = await ok(request('/api/files/' + init.id + '/part', 'POST', A, { number: 1 }))
    assert.equal((await handle(new Request(new URL(url, 'http://localhost:3000'), { method: 'PUT', body: new Uint8Array(data) }))).status, 200)
    await ok(request('/api/files/' + init.id + '/finish', 'POST', A, {}))
    await query("UPDATE assets SET state='ready',poster=?,preview=?,width=1500,height=1000 WHERE id=?", ['poster-' + init.id, 'preview-' + init.id, init.id])
    return init.id as string
  }
  const inquiry = async (b: Record<string, unknown>) => ok(request('/api/crm/inquiries', 'POST', A, b), 201)
  const book = async (opportunity: string, title: string) => ok(request('/api/crm/opportunities/' + opportunity + '/book', 'POST', A, { title, client: 'Client', date: '', cover: '' }), 201)

  await t.test('an incomplete upload can be cancelled, freeing what it reserved', async () => {
    const p = await newProject('Uploads')
    const init = await initUpload(p, 'half.jpg', 'x'.repeat(500))
    assert.equal((await ok(request('/api/storage', 'GET', A))).reserved, 500)
    await ok(request('/api/files/' + init.id + '/delete', 'POST', A, {}))
    assert.equal((await ok(request('/api/storage', 'GET', A))).reserved, 0)
    assert.equal((await detail(p)).files.length, 0)
  })

  await t.test('a job that came in 45 days ago and booked today keeps its source in the breakdown', async () => {
    const made = await inquiry({ client: { name: 'Old Lead Co.' }, title: 'Old lead', value: '2500', source: 'Instagram' })
    await query('UPDATE opportunities SET created=? WHERE id=?', [Date.now() - 45 * DAY, made.opportunity])
    await book(made.opportunity, 'Old lead')
    const stats = await ok(request('/api/crm/stats?days=30', 'GET', A))
    assert.equal(stats.current.revenue, 250000)
    const a = await ok(request('/api/crm/analytics?days=30', 'GET', A))
    const ig = a.sources.find((s: any) => s.name === 'Instagram')
    assert.ok(ig, 'the source is listed'); assert.equal(ig.value, 250000); assert.equal(ig.bookedInPeriod, 1); assert.equal(ig.inquiries, 0)
    assert.equal(a.sources.reduce((n: number, s: any) => n + s.value, 0), stats.current.revenue, 'source values add up to booked revenue')
  })

  await t.test('every section uses one main currency and reports what it leaves out', async () => {
    // A bigger EUR booking long ago, a smaller USD one this month: the all-time main currency is EUR everywhere.
    const eur = await inquiry({ client: { name: 'Euro Co.' }, title: 'Euro job', value: '9000', currency: 'EUR' })
    await book(eur.opportunity, 'Euro job')
    await query('UPDATE opportunities SET booked_at=?,created=? WHERE id=?', [Date.now() - 200 * DAY, Date.now() - 210 * DAY, eur.opportunity])
    const stats = await ok(request('/api/crm/stats?days=30', 'GET', A)), a = await ok(request('/api/crm/analytics?days=30', 'GET', A))
    const chart = await ok(request('/api/crm/booked?from=0', 'GET', A))
    assert.equal(stats.currency, 'EUR'); assert.equal(a.currency, 'EUR'); assert.equal(chart.currency, 'EUR')
    // The USD bookings in the last 30 days aren't silently dropped: they're reported beside the totals.
    assert.deepEqual(stats.current.other.map((o: any) => o.currency), ['USD'])
    assert.equal(stats.current.other[0].cents, 250000)
    assert.deepEqual(a.other.map((o: any) => [o.currency, o.cents]), [['USD', 250000]])
    await query("UPDATE opportunities SET currency='USD' WHERE id=?", [eur.opportunity])
  })

  await t.test('each visitor to a shared link keeps their own loved photos', async () => {
    const p = await newProject('Shared link')
    const one = await upload(p, 'one.jpg', 'photo one'), two = await upload(p, 'two.jpg', 'photo two')
    const d = await detail(p)
    const pub = await ok(request('/api/projects/' + p + '/publish', 'POST', A, { draft: { message: '', featured: '', sections: [{ name: 'Photos', items: [one, two] }] }, revision: d.revision }))
    const token = pub.token, ann = randomUUID(), ben = randomUUID()
    const heart = (visitor: string, file: string, on: boolean) => ok(request('/api/gallery/' + token + '/heart', 'POST', '', { file, on, visitor }))
    assert.deepEqual((await heart(ann, one, true)).hearts, [one])
    assert.deepEqual((await heart(ben, one, true)).hearts, [one])
    assert.deepEqual((await heart(ben, two, true)).hearts, [one, two])
    // Ben un-loving photo one leaves Ann's heart on it.
    assert.deepEqual((await heart(ben, one, false)).hearts, [two])
    assert.deepEqual((await ok(request('/api/gallery/' + token + '?v=' + ann, 'GET'))).hearts, [one])
    assert.deepEqual((await ok(request('/api/gallery/' + token + '?v=' + ben, 'GET'))).hearts, [two])
    assert.deepEqual((await ok(request('/api/gallery/' + token, 'GET'))).hearts, [], 'a new visitor starts with none')
    // The creator sees every loved photo.
    assert.deepEqual((await detail(p)).hearts.sort(), [one, two].sort())
    assert.equal((await request('/api/gallery/' + token + '/heart', 'POST', '', { file: one, on: true })).status, 400, 'a heart needs a visitor')
  })

  await t.test('a failed storage delete is kept and retried, not ignored', async () => {
    const p = await newProject('Delete retry')
    const id = await upload(p, 'stuck.jpg', 'stuck photo')
    const [a] = await query('SELECT object_key FROM assets WHERE id=?', [id])
    // Make the original undeletable: a non-empty folder where the file was.
    const path = join(dir, 'objects', a.object_key)
    await rm(path, { force: true }); await mkdir(path, { recursive: true }); await writeFile(join(path, 'x'), 'x')
    await ok(request('/api/files/' + id + '/delete', 'POST', A, {}))
    const pending = await query('SELECT * FROM storage_cleanup WHERE object_key=?', [a.object_key])
    assert.equal(pending.length, 1); assert.ok(pending[0].last_error)
    const { retryStorageCleanup } = await import('../server/catalog.ts')
    await query('UPDATE storage_cleanup SET next_at=0'); await retryStorageCleanup()
    assert.equal(Number((await query('SELECT attempts FROM storage_cleanup WHERE object_key=?', [a.object_key]))[0].attempts), 2, 'still failing: tried again later')
    await rm(path, { recursive: true, force: true })
    await query('UPDATE storage_cleanup SET next_at=0'); await retryStorageCleanup()
    assert.equal((await query('SELECT id FROM storage_cleanup')).length, 0, 'gone once storage answers')
  })

  await t.test('a closing date set inside the reminder window still sends a reminder', async () => {
    const p = await newProject('Close soon')
    // days: a day whose end (UTC) falls between days-1+0.5 and days+0.5 days from now, so 1 is always within 36 hours.
    const set = async (days: number, email = 'client@high.example') => {
      const day = new Date(Date.now() + (days - 0.5) * DAY).toISOString().slice(0, 10)
      await ok(request('/api/projects/' + p + '/expiry', 'POST', A, { day, at: Date.parse(day + 'T23:59:59.999Z'), email }))
      return (await query('SELECT reminded FROM projects WHERE id=?', [p]))[0].reminded
    }
    assert.equal(Number(await set(20)), 0, 'far off: both reminders to come')
    assert.equal(Number(await set(4)), 0, 'four days: the week-out reminder still goes')
    assert.equal(Number(await set(1)), 1, 'tomorrow: the last-day reminder still goes')
    // Changing only the address keeps what was already sent.
    await query('UPDATE projects SET reminded=2 WHERE id=?', [p])
    const [{ expires_day }] = await query('SELECT expires_day FROM projects WHERE id=?', [p])
    await ok(request('/api/projects/' + p + '/expiry', 'POST', A, { day: expires_day, at: Date.parse(expires_day + 'T23:59:59.999Z'), email: 'other@high.example' }))
    assert.equal(Number((await query('SELECT reminded FROM projects WHERE id=?', [p]))[0].reminded), 2)
  })

  await t.test('the studio gets an email the moment its inquiry form is sent', async () => {
    const form = await ok(request('/api/crm/inquiry-form', 'GET', A))
    const send = () => request('/api/form/' + form.token, 'POST', '', { key: 'notify-key-0123456789', name: 'Jordan Lake', email: 'jordan@lake.example', message: 'Corporate event in March, two cameras.', t: 5000 })
    await ok(send(), 201); await ok(send())
    const queued = await query("SELECT recipient,status,message FROM emails WHERE kind='inquiry'")
    assert.equal(queued.length, 1, 'one email, even when the form is sent twice')
    assert.equal(queued[0].recipient, 'studio@high.example')
    const m = JSON.parse(queued[0].message)
    assert.match(m.subject, /New inquiry from Jordan Lake/); assert.equal(m.replyTo, 'jordan@lake.example'); assert.match(m.text, /two cameras/); assert.match(m.text, /#crm\/job\//)
    for (let i = 0; i < 20 && (await query("SELECT status FROM emails WHERE kind='inquiry'"))[0].status !== 'sent'; i++) await new Promise(r => setTimeout(r, 50))
    assert.equal((await query("SELECT status FROM emails WHERE kind='inquiry'"))[0].status, 'sent', 'sent right away, not on the next worker round')
  })

  await t.test('marking a job lost closes its follow-ups, and reopening brings them back', async () => {
    const made = await inquiry({ client: { name: 'Lost Co.' }, title: 'Lost job', followup: { action: 'Send proposal', due: new Date(Date.now() + DAY).toISOString().slice(0, 10) } })
    await ok(request('/api/crm/followups', 'POST', A, { opportunity: made.opportunity, action: 'Call back', due: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10) }), 201)
    const open = async () => (await ok(request('/api/crm/overview', 'GET', A))).followups.filter((f: any) => f.opportunity === made.opportunity).length
    assert.equal(await open(), 2)
    await ok(request('/api/crm/opportunities/' + made.opportunity + '/stage', 'POST', A, { stage: 'lost', reason: 'Budget' }))
    assert.equal(await open(), 0)
    const cal = await ok(request('/api/crm/calendar?from=' + new Date().toISOString().slice(0, 10) + '&to=' + new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10), 'GET', A))
    assert.equal(cal.events.filter((e: any) => e.kind === 'followup' && e.href.includes(made.opportunity)).length, 0)
    await ok(request('/api/crm/opportunities/' + made.opportunity + '/reopen', 'POST', A, {}))
    assert.equal(await open(), 2)
  })
})
