import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

test('Storage usage: totals match the sidebar, largest project first, in-progress uploads reserved, workspace-scoped', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'folio-storage-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'; process.env.STORAGE_LIMIT_GB = '1'
  const { handle } = await import('../server/api.ts')
  const { query } = await import('../server/db.ts')
  t.after(() => { delete process.env.STORAGE_LIMIT_GB; return rm(dir, { recursive: true, force: true }) })
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) {
    const r = await response, data = await r.json(); assert.equal(r.status, status, JSON.stringify(data)); return data
  }
  async function signup(email: string, name: string) {
    const r = await request('/api/auth/signup', 'POST', '', { name, email, password: 'correct test password!' })
    assert.equal(r.status, 200); return r.headers.get('set-cookie')!.split(';')[0]
  }
  const project = async (cookie: string, title: string) => (await ok(request('/api/projects', 'POST', cookie, { title, client: title + ' client', date: '', cover: '' }), 201)).id
  const file = (projectId: string, bytes: number, state = 'ready', derivative = 0, folder = 'Footage') => query(
    'INSERT INTO assets(id,project,filename,bytes,mime,folder,object_key,upload_id,part_size,fingerprint,state,derivative_bytes,preview,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [randomUUID(), projectId, 'clip.mp4', bytes, 'video/mp4', folder, randomUUID(), '', 0, randomUUID().replace(/-/g, '').padEnd(64, '0'), state, derivative, state === 'ready' ? 'preview.mp4' : '', Date.now()])
  const MB = 1024 ** 2, GB = 1024 ** 3
  const A = await signup('a@storage.example', 'Westward Studio'), B = await signup('b@storage.example', 'North Studio')

  // Empty workspace
  const empty = await ok(request('/api/storage', 'GET', A))
  assert.deepEqual(empty, { used: 0, reserved: 0, limit: GB, left: GB, projects: [], emptyProjects: 0 })

  // Several projects of different sizes, files in more than one folder, previews not counted (plans count originals only), one upload in progress.
  const small = await project(A, 'Menu stills'), big = await project(A, 'Wedding film'), mid = await project(A, 'Brand film')
  await project(A, 'Not started')
  await file(small, 4 * MB)
  await file(big, 300 * MB, 'ready', 20 * MB, 'Footage'); await file(big, 200 * MB, 'processing', 0, 'Edits')
  await file(mid, 90 * MB); await file(mid, 50 * MB, 'uploading')
  const other = await project(B, 'Other studio'); await file(other, 700 * MB)
  // A gallery only points at a project's files, so putting a file in it must not change the totals.
  const detail = await ok(request('/api/projects/' + big, 'GET', A))
  const ready = detail.files.find((f: any) => f.state === 'ready')
  await ok(request('/api/projects/' + big + '/publish', 'POST', A, { revision: detail.revision, draft: { ...detail.draft, sections: [{ name: 'Highlight Film', items: [ready.id] }, { name: 'Social Clips', items: [] }] } }))

  const u = await ok(request('/api/storage', 'GET', A))
  assert.equal(u.used, 594 * MB)
  assert.equal(u.reserved, 50 * MB)
  assert.equal(u.left, GB - 644 * MB)
  assert.deepEqual(u.projects.map((p: any) => [p.title, p.bytes, p.files]), [['Wedding film', 500 * MB, 2], ['Brand film', 90 * MB, 1], ['Menu stills', 4 * MB, 1]])
  assert.equal(u.emptyProjects, 1)
  // Same "used" as the sidebar total.
  assert.equal((await ok(request('/api/projects', 'GET', A))).used, u.used)

  // Near the limit; never negative past it.
  await file(small, 300 * MB)
  assert.equal((await ok(request('/api/storage', 'GET', A))).left, GB - 944 * MB)
  await file(small, 200 * MB)
  assert.equal((await ok(request('/api/storage', 'GET', A))).left, 0)

  // Scoped to the signed-in workspace.
  const b = await ok(request('/api/storage', 'GET', B))
  assert.equal(b.used, 700 * MB); assert.deepEqual(b.projects.map((p: any) => p.title), ['Other studio'])
  assert.equal((await request('/api/storage', 'GET', '')).status, 401)
})
