// The pre-launch fixes whose safety depends on the database itself, run against real PostgreSQL as the restricted
// frameport_app role: the storage lock under simultaneous uploads, and the email queue (retry, send once).
// Skipped unless TEST_DATABASE_URL is set, like crm-postgres.test.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const url = process.env.TEST_DATABASE_URL
test('pre-launch fixes on PostgreSQL', { skip: !url && 'Set TEST_DATABASE_URL to run' }, async t => {
  process.env.APP_MODE = 'cloud'; process.env.DATABASE_URL = url; process.env.APP_ORIGIN = 'http://localhost:3000'
  process.env.MEDIA_SIGNING_SECRET ||= 'x'.repeat(40)
  const { query, transaction } = await import('../server/db.ts')
  const owner = randomUUID(), project = randomUUID()
  await query('INSERT INTO workspaces(id,email,name) VALUES(?,?,?)', [owner, owner + '@pg.example', 'PG Launch Studio'])
  await query("INSERT INTO projects(id,owner,title,client,date,cover,folders,draft,updated,downloads) VALUES(?,?,?,?,?,?,?,?,?,0)", [project, owner, 'PG project', 'Client', '', '', '["Final Deliverables"]', '{"message":"","featured":"","sections":[]}', Date.now()])

  await t.test('three uploads at once: the workspace lock lets only what fits through', async () => {
    const { reserveWithinLimit } = await import('../server/catalog.ts')
    process.env.STORAGE_LIMIT_GB = String(100 / 1024 ** 3)
    try {
      const start = (n: number) => transaction(async q => {
        await reserveWithinLimit(q, owner, 75)
        // Hold the transaction open briefly, so without the lock the other two would read the same total.
        await new Promise(r => setTimeout(r, 150))
        await q("INSERT INTO assets(id,project,filename,bytes,mime,folder,object_key,upload_id,part_size,fingerprint,state,created) VALUES(?,?,?,?,?,?,?,?,?,?,'uploading',?)", [randomUUID(), project, 'f' + n, 75, 'application/octet-stream', 'Final Deliverables', randomUUID(), '', 0, randomUUID().replace(/-/g, '').padEnd(64, '0'), Date.now()])
      }).then(() => 'ok', (e: any) => String(e.status))
      assert.deepEqual((await Promise.all([1, 2, 3].map(start))).sort(), ['409', '409', 'ok'])
      const [u] = await query('SELECT SUM(bytes) AS n FROM assets WHERE project=?', [project])
      assert.equal(Number(u.n), 75)
    } finally { delete process.env.STORAGE_LIMIT_GB }
  })

  await t.test('a reminder survives a provider outage and is sent exactly once', async () => {
    const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)
    const live = JSON.stringify({ message: '', featured: '', sections: [{ name: 'Photos', items: ['a'] }] })
    await query('UPDATE projects SET live=?,token=?,expires_at=?,expires_day=?,reminder_email=?,reminded=0 WHERE id=?', [live, randomUUID(), Date.now() + 3 * 864e5, day, 'client@pg.example', project])
    const { sendDueEmails, deliverEmails } = await import('../server/replies.ts')
    const realFetch = globalThis.fetch, sent: string[] = []
    let down = true
    process.env.RESEND_API_KEY = 'test-key'; process.env.MAIL_FROM = 'Rosette <hello@pg.example>'
    globalThis.fetch = (async (u: any, init: any) => {
      if (!String(u).includes('api.resend.com')) return realFetch(u, init)
      if (down) return new Response('down', { status: 503 })
      await new Promise(r => setTimeout(r, 50)); sent.push(JSON.parse(init.body).to[0]); return new Response('{}', { status: 200 })
    }) as typeof fetch
    try {
      await Promise.all([sendDueEmails(), sendDueEmails()])
      const rows = await query('SELECT status,attempts FROM emails WHERE project=?', [project])
      assert.equal(rows.length, 1, 'two workers queue the reminder once'); assert.equal(Number(rows[0].attempts), 1); assert.deepEqual(sent, [])
      down = false
      await query('UPDATE emails SET next_at=0 WHERE project=?', [project])
      await Promise.all([deliverEmails(), deliverEmails(), deliverEmails()])
      assert.deepEqual(sent, ['client@pg.example'], 'three workers send it once')
      assert.equal((await query('SELECT status FROM emails WHERE project=?', [project]))[0].status, 'sent')
    } finally { globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM }
  })
  await t.test('hearts are kept per visitor after the hearts table is rebuilt', async () => {
    const asset = randomUUID()
    await query("INSERT INTO assets(id,project,filename,bytes,mime,folder,object_key,upload_id,part_size,fingerprint,state,created) VALUES(?,?,?,?,?,?,?,?,?,?,'ready',?)", [asset, project, 'h.jpg', 1, 'image/jpeg', 'Final Deliverables', randomUUID(), '', 0, randomUUID().replace(/-/g, '').padEnd(64, '0'), Date.now()])
    const love = (v: string) => query('INSERT INTO hearts(project,asset,visitor,created) VALUES(?,?,?,?) ON CONFLICT(project,asset,visitor) DO NOTHING', [project, asset, v, Date.now()])
    await Promise.all([love('a'), love('a'), love('b')])
    const { heartsFor, visitorHearts } = await import('../server/replies.ts')
    assert.deepEqual(await heartsFor(project), [asset]); assert.deepEqual(await visitorHearts(project, 'b'), [asset])
    assert.equal((await query('SELECT visitor FROM hearts WHERE project=?', [project])).length, 2)
  })
  await t.test('deleting the project removes its queued emails but keeps its first publication', async () => {
    await query('UPDATE projects SET delivered_at=? WHERE id=?', [Date.now(), project])
    const record = () => query('INSERT INTO deliveries(project,owner,delivered_at) SELECT id,owner,delivered_at FROM projects WHERE id=? AND delivered_at IS NOT NULL ON CONFLICT(project) DO NOTHING', [project])
    await Promise.all([record(), record()])
    await query('DELETE FROM assets WHERE project=?', [project]); await query('DELETE FROM projects WHERE id=?', [project])
    assert.equal((await query('SELECT id FROM emails WHERE project=?', [project])).length, 0)
    assert.equal((await query('SELECT project FROM deliveries WHERE project=?', [project])).length, 1, 'recorded once, and kept')
  })
})
