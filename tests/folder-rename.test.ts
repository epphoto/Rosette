// Renaming a folder keeps its place, moves its files with it, and refuses names already taken.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

test('folder rename', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-rename-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { handle } = await import('../server/api.ts')
  let cookie = ''
  const call = async (path: string, method = 'GET', body?: unknown) => {
    const r = await handle(new Request('http://localhost:3000/api/' + path, { method, headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) }))
    return { status: r.status, json: await r.json(), r }
  }
  const s = await call('auth/signup', 'POST', { name: 'Rename Lab', email: 'rename@example.test', password: 'a valid password' })
  cookie = s.r.headers.get('set-cookie')!.split(';')[0]
  const { id } = (await call('projects', 'POST', { title: 'Rename me', client: 'Client', date: '' })).json
  assert.deepEqual((await call('projects/' + id)).json.folders, ['New Folder', 'Final Deliverables'])
  const data = Buffer.from('frame'), init = (await call('projects/' + id + '/upload', 'POST', { name: 'a.bin', mime: 'application/octet-stream', folder: 'New Folder', bytes: data.length, fingerprint: createHash('sha256').update(data).digest('hex') })).json
  assert.ok(init.id)

  assert.equal((await call('projects/' + id + '/folder-rename', 'POST', { name: 'New Folder', to: 'Final Deliverables' })).status, 409)
  assert.equal((await call('projects/' + id + '/folder-rename', 'POST', { name: 'Nope', to: 'X' })).status, 404)
  assert.equal((await call('projects/' + id + '/folder-rename', 'POST', { name: 'New Folder', to: '  ' })).status, 400)
  assert.equal((await call('projects/' + id + '/folder-rename', 'POST', { name: 'New Folder', to: '  Raw Footage ' })).status, 200)

  const p = (await call('projects/' + id)).json
  assert.deepEqual(p.folders, ['Raw Footage', 'Final Deliverables'], 'renamed in place, trimmed')
  assert.equal(p.files.find((f: any) => f.id === init.id).folder, 'Raw Footage', 'files move with the folder')
})
