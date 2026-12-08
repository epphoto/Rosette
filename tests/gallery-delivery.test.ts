// What a client link opens versus the creator's draft: counts beside Copy link, saved order, failed publishes,
// and live download permissions that change without publishing the draft.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

test('Gallery delivery: live vs draft, order, permissions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-delivery-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  const r = await request('/api/auth/signup', 'POST', '', { name: 'Delivery Studio', email: 'd@delivery.example', password: 'correct test password!' })
  const A = r.headers.get('set-cookie')!.split(';')[0]
  const p = (await ok(request('/api/projects', 'POST', A, { title: 'Spring portraits', client: 'Kessler Bikes', date: '2026-11-10', cover: '' }), 201)).id
  async function upload(name: string, mime: string, text: string) {
    const data = Buffer.from(text), b = { name, mime, folder: 'Final Deliverables', bytes: data.length, fingerprint: createHash('sha256').update(name).update(data).digest('hex') }
    const init = await ok(request('/api/projects/' + p + '/upload', 'POST', A, b))
    const { url } = await ok(request('/api/files/' + init.id + '/part', 'POST', A, { number: 1 }))
    assert.equal((await handle(new Request(new URL(url, 'http://localhost:3000'), { method: 'PUT', body: new Uint8Array(data) }))).status, 200)
    await ok(request('/api/files/' + init.id + '/finish', 'POST', A, {}))
    // Mark it processed with a poster, as the worker would, so it can be a cover.
    await query("UPDATE assets SET state='ready',poster=?,preview=?,width=1500,height=1000 WHERE id=?", ['poster-' + init.id, 'preview-' + init.id, init.id])
    return init.id as string
  }
  const A_ = await upload('A.jpg', 'image/jpeg', 'photo A'), B_ = await upload('B.jpg', 'image/jpeg', 'photo B'), C_ = await upload('C.jpg', 'image/jpeg', 'photo C')
  const detail = () => ok(request('/api/projects/' + p, 'GET', A))
  const row = async () => (await ok(request('/api/projects', 'GET', A))).projects.find((x: any) => x.id === p)
  const save = async (action: string, draft: unknown, status = 200) => ok(request('/api/projects/' + p + '/' + action, 'POST', A, { draft, revision: (await detail()).revision }), status)
  const client = async () => ok(request('/api/gallery/' + (await detail()).token))
  const preview = () => ok(request('/api/projects/' + p + '/preview', 'GET', A))
  const ids = (g: any) => g.sections.flatMap((s: any) => s.items)

  await t.test('two photos live, a third added to the draft: the row says 2 live, the preview 3, the link opens 2', async () => {
    await save('publish', { message: '', featured: '', sections: [{ name: 'Photos', items: [A_, B_] }] })
    await save('draft', { message: '', featured: '', sections: [{ name: 'Photos', items: [A_, B_, C_] }] })
    const x = await row()
    assert.equal(x.liveItems, 2); assert.equal(x.items, 3); assert.equal(x.pending, true)
    assert.deepEqual(x.summary.live, { photos: 2, videos: 0, files: 0 }); assert.deepEqual(x.summary.added, { photos: 1, videos: 0, files: 0 })
    assert.equal(ids(await client()).length, 2); assert.equal((await client()).files.length, 2)
    const pv = await preview(); assert.equal(ids(pv).length, 3); assert.equal(pv.pending, true); assert.equal(pv.liveCount, 2)
    const { versionLine } = await import('../client/versions.ts')
    assert.equal(versionLine(x.summary), '2 photos live · 1 photo added to draft')
  })

  await t.test('a failed publish leaves the live version, link and summary as they were', async () => {
    const before = await detail()
    const bad = await request('/api/projects/' + p + '/publish', 'POST', A, { draft: { sections: [{ name: 'Photos', items: [A_, B_, C_] }] }, revision: before.revision - 1 })
    assert.equal(bad.status, 409)
    const after = await detail()
    assert.deepEqual(after.live, before.live); assert.equal(after.token, before.token); assert.equal((await row()).liveItems, 2)
    assert.equal(ids(await client()).length, 2)
  })

  await t.test('publishing promotes the draft: the same link opens 3 and the indicator clears', async () => {
    const token = (await detail()).token
    await save('publish', { message: '', featured: '', sections: [{ name: 'Photos', items: [A_, B_, C_] }] })
    const x = await row(); assert.equal(x.liveItems, 3); assert.equal(x.pending, false); assert.ok(x.publishedAt)
    assert.equal((await detail()).token, token); assert.equal(ids(await client()).length, 3)
  })

  await t.test('a deletion and a same-count reorder are both reported', async () => {
    await save('draft', { message: '', featured: '', sections: [{ name: 'Photos', items: [A_, B_] }] })
    let x = await row(); assert.equal(x.summary.removed.photos, 1); assert.equal(x.liveItems, 3)
    await save('draft', { message: '', featured: '', sections: [{ name: 'Photos', items: [C_, A_, B_] }] })
    x = await row(); assert.equal(x.pending, true); assert.equal(x.summary.reordered, true); assert.equal(x.items, x.liveItems)
    assert.deepEqual(ids(await client()), [A_, B_, C_])
    await save('publish', { message: '', featured: '', sections: [{ name: 'Photos', items: [C_, A_, B_] }] })
    assert.deepEqual(ids(await client()), [C_, A_, B_])
  })

  await t.test('order: B → C → A with A as the cover stays B, C, A everywhere, across two sections', async () => {
    const draft = { message: '', featured: '', coverFile: A_, sections: [{ name: 'Portraits', items: [B_, C_] }, { name: 'Details', items: [A_] }] }
    await save('publish', draft)
    const d = await detail(); assert.deepEqual(d.draft.sections, draft.sections); assert.equal(d.draft.coverFile, A_)
    assert.deepEqual((await client()).sections, draft.sections); assert.deepEqual((await preview()).sections, draft.sections)
    // Moving an item between sections keeps both sections' order.
    const moved = { ...draft, sections: [{ name: 'Portraits', items: [B_] }, { name: 'Details', items: [A_, C_] }] }
    await save('draft', moved)
    assert.deepEqual((await detail()).draft.sections, moved.sections)
    assert.deepEqual((await client()).sections, draft.sections)
    await save('publish', draft)
  })

  await t.test('turning downloads off with unpublished edits: the live link loses downloads, keeps its content, and the draft stays private', async () => {
    await ok(request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: true }))
    const token = (await detail()).token
    assert.equal((await request('/api/media/' + B_ + '/original?gallery=' + token)).status, 307)
    assert.equal((await request('/api/gallery/' + token + '/zip')).status, 200)
    await save('draft', { message: 'New words', featured: '', sections: [{ name: 'Portraits', items: [B_] }] })
    await ok(request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: false }))
    const g = await ok(request('/api/gallery/' + token))
    assert.equal(g.downloads, false); assert.equal(g.message, ''); assert.deepEqual(ids(g), [B_, C_, A_])
    assert.equal((await request('/api/media/' + B_ + '/original?gallery=' + token)).status, 403)
    assert.equal((await request('/api/gallery/' + token + '/zip')).status, 403)
    // Media the draft holds but the live version doesn't is never served to the link.
    await save('publish', { message: '', featured: '', sections: [{ name: 'Portraits', items: [B_] }] })
    await ok(request('/api/projects/' + p + '/downloads', 'POST', A, { enabled: true }))
    assert.equal((await request('/api/media/' + A_ + '/original?gallery=' + token)).status, 404)
  })

  await t.test('the archive holds only published, permitted items in the creator’s order', async () => {
    await save('publish', { message: '', featured: '', sections: [{ name: 'Photos', items: [C_, A_] }] })
    await save('draft', { message: '', featured: '', sections: [{ name: 'Photos', items: [C_, A_, B_] }] })
    const zip = Buffer.from(await (await request('/api/gallery/' + (await detail()).token + '/zip')).arrayBuffer())
    const names = [...zip.toString('latin1').matchAll(/PK\x03\x04[\s\S]{26}([A-Z]\.jpg)/g)].map(m => m[1])
    assert.deepEqual(names, ['C.jpg', 'A.jpg'])
    assert.ok(zip.includes(Buffer.from('photo C')) && zip.includes(Buffer.from('photo A')) && !zip.includes(Buffer.from('photo B')))
  })

  await t.test('the reminder recipient: typed address, else the linked client, else none', async () => {
    let d = await detail(); assert.equal(d.reminderTo, '')
    const client = await ok(request('/api/crm/clients', 'POST', A, { name: 'Kessler Bikes', email: 'ops@kessler.example' }), 201)
    await ok(request('/api/projects/' + p, 'PATCH', A, { title: 'Spring portraits', client: 'Kessler Bikes', date: '2026-11-10', cover: '', clientId: client.id }))
    d = await detail(); assert.equal(d.reminderTo, 'ops@kessler.example')
    const day = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)
    await ok(request('/api/projects/' + p + '/expiry', 'POST', A, { day, at: Date.parse(day + 'T23:59:59.999Z'), email: 'me@typed.example' }))
    d = await detail(); assert.equal(d.reminderTo, 'me@typed.example'); assert.equal(d.expires, day)
  })

  const mails = async () => { try { const d = join(dir, 'mail'); return await Promise.all((await readdir(d)).filter(f => f.endsWith('.txt')).sort().map(f => readFile(join(d, f), 'utf8'))) } catch { return [] as string[] } }
  const { sendDueEmails } = await import('../server/replies.ts')

  await t.test('a written note with no reaction reaches the studio once, even when retried', async () => {
    const token = (await detail()).token, key = randomUUID(), text = 'Could you send the horizontal version of the second photo?'
    const first = await ok(request('/api/gallery/' + token + '/note', 'POST', '', { key, message: text, name: 'Sam' }))
    const again = await ok(request('/api/gallery/' + token + '/note', 'POST', '', { key, message: text, name: 'Sam' }))
    assert.ok(first.edit && again.edit)
    const notes = (await detail()).notes.filter((n: any) => n.message === text)
    assert.equal(notes.length, 1); assert.equal(notes[0].reaction, ''); assert.equal(notes[0].name, 'Sam')
    await query("UPDATE notes SET created=created-700000 WHERE project=?", [p])
    const before = (await mails()).length
    await sendDueEmails()
    const sent = (await mails()).slice(before).filter(m => m.includes(text))
    assert.equal(sent.length, 1); assert.match(sent[0], /^To: d@delivery\.example/)
    await sendDueEmails()
    assert.equal((await mails()).filter(m => m.includes(text)).length, 1)
  })

  await t.test('closing reminders: sent to the identified recipient, never promised without one', async () => {
    const remindedTo = async () => { const before = (await mails()).length; await query('UPDATE projects SET expires_at=?,reminded=0 WHERE id=?', [Date.now() + 3 * 864e5, p]); await sendDueEmails(); return (await mails()).slice(before).map(m => m.split('\n')[0]) }
    assert.deepEqual(await remindedTo(), ['To: me@typed.example'])
    // Back to the linked client's address.
    const day = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10)
    await ok(request('/api/projects/' + p + '/expiry', 'POST', A, { day, at: Date.parse(day + 'T23:59:59.999Z'), email: '' }))
    assert.deepEqual(await remindedTo(), ['To: ops@kessler.example'])
    // A name-only client: no client email, so nothing goes to the client (the studio still gets its last-day notice).
    await ok(request('/api/projects/' + p, 'PATCH', A, { title: 'Spring portraits', client: 'Kessler Bikes', date: '2026-11-10', cover: '', clientId: null }))
    assert.equal((await detail()).reminderTo, '')
    assert.deepEqual(await remindedTo(), [])
    await query('UPDATE projects SET expires_at=?,reminded=1 WHERE id=?', [Date.now() + 864e5, p]); const before = (await mails()).length; await sendDueEmails()
    assert.deepEqual((await mails()).slice(before).map(m => m.split('\n')[0]), ['To: d@delivery.example'])
  })
  await t.test('saving branding changes a gallery the client already has, without republishing', async () => {
    const before = await detail()
    await ok(request('/api/workspace', 'PATCH', A, { name: 'EPX Creative', accent: '#26785a', logo: '' }))
    const g = await ok(request('/api/gallery/' + before.token))
    assert.equal(g.workspace.name, 'EPX Creative'); assert.equal(g.workspace.accent, '#26785a')
    assert.deepEqual((await detail()).live, before.live)
  })
})
