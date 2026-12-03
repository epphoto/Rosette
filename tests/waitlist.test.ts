import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('waiting list accepts emails once, ignores bots and never reads the list back', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-waitlist-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts'), { query } = await import('../server/db.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const join_ = (payload: unknown, origin = 'http://localhost:3000') => handle(new Request('http://localhost:3000/api/waitlist', { method: 'POST', headers: { origin }, body: JSON.stringify(payload) }))

  assert.equal((await join_({ email: 'Ava@Studio.example', role: 'photo', source: 'instagram' })).status, 200)
  // Same email in a different case: same answer, still one row, first details kept.
  const again = await join_({ email: 'ava@studio.example', role: 'video' })
  assert.equal(again.status, 200); assert.deepEqual(await again.json(), { ok: true })
  assert.equal((await join_({ email: 'not-an-email' })).status, 400)
  assert.equal((await join_({ email: '' })).status, 400)
  // Unknown roles are dropped; the source is reduced to safe characters.
  assert.equal((await join_({ email: 'leo@studio.example', role: 'admin', source: 'news<script>letter' })).status, 200)
  // The hidden field means a bot: reply as if it worked, store nothing.
  assert.equal((await join_({ email: 'bot@spam.example', company: 'Acme' })).status, 200)
  assert.equal((await join_({ email: 'x@other.example' }, 'https://evil.example')).status, 403)
  assert.equal((await handle(new Request('http://localhost:3000/api/waitlist'))).status, 401)


  const rows = await query('SELECT email,role,source FROM waitlist ORDER BY created')
  assert.deepEqual(rows.map(r => ({ ...r })), [
    { email: 'ava@studio.example', role: 'photo', source: 'instagram' },
    { email: 'leo@studio.example', role: '', source: 'newsscriptletter' }
  ])

  // Pre-launch switch: only joining the list works; every other API answers 404.
  process.env.WAITLIST_ONLY = '1'
  try {
    assert.equal((await join_({ email: 'pre@launch.example' })).status, 200)
    assert.equal((await handle(new Request('http://localhost:3000/api/auth/signup', { method: 'POST', headers: { origin: 'http://localhost:3000' }, body: '{}' }))).status, 404)
    assert.equal((await handle(new Request('http://localhost:3000/api/gallery/sample'))).status, 404)
    assert.equal((await handle(new Request('http://localhost:3000/api/projects'))).status, 404)
  } finally { delete process.env.WAITLIST_ONLY }
})
