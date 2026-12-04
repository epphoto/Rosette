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
  assert.equal((await join_({ email: 'bot@spam.example', rz_hp: 'Acme' })).status, 200)
  // Submitted faster than a person types: asked to try again, nothing stored.
  const quick = await join_({ email: 'fast@studio.example', t: 120 })
  assert.equal(quick.status, 400); assert.match((await quick.json()).error, /once more/)
  assert.equal((await join_({ email: 'x@other.example' }, 'https://evil.example')).status, 403)
  assert.equal((await handle(new Request('http://localhost:3000/api/waitlist'))).status, 401)


  // One connection gets 8 tries in 10 minutes, then a 429.
  const fromIp = (n: number) => handle(new Request('http://localhost:3000/api/waitlist', { method: 'POST', headers: { origin: 'http://localhost:3000', 'x-real-ip': '203.0.113.9' }, body: JSON.stringify({ email: 'not-an-email-' + n }) }))
  for (let i = 0; i < 8; i++) assert.equal((await fromIp(i)).status, 400)
  assert.equal((await fromIp(8)).status, 429)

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

  // Confirmation email: sent through Resend once per new address; repeats, bots and Resend failures don't change the reply.
  const sent: any[] = [], realFetch = globalThis.fetch
  let resendStatus = 200
  globalThis.fetch = (async (url: any, init: any) => {
    if (String(url) !== 'https://api.resend.com/emails') return realFetch(url, init)
    sent.push({ auth: init.headers.Authorization, ...JSON.parse(init.body) })
    return new Response(JSON.stringify({ id: 'x' }), { status: resendStatus })
  }) as typeof fetch
  process.env.RESEND_API_KEY = 're_test'; process.env.MAIL_FROM = 'Rosette <hello@rosette.example>'; process.env.MAIL_REPLY_TO = 'owner@rosette.example'
  try {
    assert.equal((await join_({ email: 'Nina@Films.example', role: 'video' })).status, 200)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].to, ['nina@films.example'])
    assert.equal(sent[0].from, 'Rosette <hello@rosette.example>'); assert.equal(sent[0].reply_to, 'owner@rosette.example'); assert.equal(sent[0].auth, 'Bearer re_test')
    assert.match(sent[0].subject, /waiting list/)
    assert.match(sent[0].text, /your films/); assert.match(sent[0].text, /http:\/\/localhost:3000\/waitlist/); assert.match(sent[0].html, /Reply to this email/)
    assert.equal((await join_({ email: 'nina@films.example' })).status, 200)
    assert.equal(sent.length, 1, 'joining again sends nothing')
    assert.equal((await join_({ email: 'bot2@spam.example', rz_hp: 'Acme' })).status, 200)
    assert.equal(sent.length, 1, 'bots get nothing')
    resendStatus = 500
    const failed = await join_({ email: 'omar@photo.example', role: 'photo' })
    assert.equal(failed.status, 200); assert.deepEqual(await failed.json(), { ok: true })
    assert.equal(sent.length, 2); assert.match(sent[1].text, /your photo sets/)
    assert.equal((await query("SELECT COUNT(*) AS n FROM waitlist WHERE email='omar@photo.example'"))[0].n, 1, 'a failed email still keeps the sign-up')
  } finally {
    globalThis.fetch = realFetch
    delete process.env.RESEND_API_KEY; delete process.env.MAIL_FROM; delete process.env.MAIL_REPLY_TO
  }
})
