import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

test('private beta: invite list and per-studio storage limit', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'frameport-beta-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  process.env.BETA_EMAILS = 'tester@test.example, Second@Test.example'
  const { handle } = await import('../server/api.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  const signup = (email: string) => request('/api/auth/signup', 'POST', '', { name: 'Test Studio', email, password: 'correct test password!' })

  await t.test('only invited emails can sign up, in any letter case', async () => {
    const outsider = await signup('stranger@test.example')
    assert.equal(outsider.status, 403)
    assert.match((await outsider.json()).error ?? '', /private beta/)
    assert.equal((await signup('second@test.example')).status, 200)
  })

  const r = await signup('tester@test.example'); assert.equal(r.status, 200)
  const cookie = r.headers.get('set-cookie')!.split(';')[0]

  await t.test('uploads stop at the storage limit, counting uploads in progress', async () => {
    process.env.STORAGE_LIMIT_GB = String(10 / 1024 / 1024) // 10 KB
    const studio = await (await request('/api/projects', 'GET', cookie)).json()
    assert.equal(studio.limit, 10 * 1024)
    const project = await (await request('/api/projects', 'POST', cookie, { title: 'Beta shoot', client: 'Client', date: '2026-12-05', cover: '' })).json()
    const start = (name: string, bytes: number) => request('/api/projects/' + project.id + '/upload', 'POST', cookie,
      { name, mime: 'application/octet-stream', folder: 'Final Deliverables', bytes, fingerprint: createHash('sha256').update(name).digest('hex') })
    assert.equal((await start('first.bin', 8 * 1024)).status, 200) // still uploading, but it counts
    const over = await start('second.bin', 4 * 1024)
    assert.equal(over.status, 409)
    assert.match((await over.json()).error ?? '', /4 KB.*2 KB of its 10 KB left/)
    assert.equal((await start('small.bin', 2 * 1024)).status, 200)
    process.env.STORAGE_LIMIT_GB = '0' // 0 = no limit
    assert.equal((await start('big.bin', 1024 * 1024)).status, 200)
  })

  await t.test('a tester removed from the list loses access on the next request', async () => {
    process.env.BETA_EMAILS = 'second@test.example'
    assert.equal((await request('/api/projects', 'GET', cookie)).status, 403)
    assert.equal((await request('/api/auth/signin', 'POST', '', { email: 'tester@test.example', password: 'correct test password!' })).status, 403)
    process.env.BETA_EMAILS = ''
    assert.equal((await request('/api/projects', 'GET', cookie)).status, 200) // unset = open
  })
})
