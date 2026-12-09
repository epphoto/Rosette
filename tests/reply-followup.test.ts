// "Log reply and complete follow-up": one email activity, only the matching task completed, and retries are harmless.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

test('combined reply: logs once, completes only its task, safe to retry', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'rosette-reply-'))
  process.env.APP_MODE = 'local'; process.env.DATA_DIR = dir; process.env.APP_ORIGIN = 'http://localhost:3000'
  const { handle } = await import('../server/api.ts')
  t.after(() => rm(dir, { recursive: true, force: true }))
  const request = (path: string, method = 'GET', cookie = '', payload?: unknown) =>
    handle(new Request(new URL(path, 'http://localhost:3000'), { method, headers: { cookie }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
  async function ok(response: Promise<Response>, status = 200) { const r = await response, d = await r.json(); assert.equal(r.status, status, JSON.stringify(d)); return d }
  const A = (await request('/api/auth/signup', 'POST', '', { name: 'Reply Studio', email: 'r@reply.example', password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const B = (await request('/api/auth/signup', 'POST', '', { name: 'Other Studio', email: 'o@reply.example', password: 'correct test password!' })).headers.get('set-cookie')!.split(';')[0]
  const today = new Date().toISOString().slice(0, 10)
  const job = (await ok(request('/api/crm/inquiries', 'POST', A, { client: { name: 'Elijah' }, title: 'Inquiry from Elijah', followup: { action: 'Reply to inquiry', due: today } }), 201)).opportunity
  await ok(request('/api/crm/followups', 'POST', A, { opportunity: job, action: 'Send proposal', due: today }), 201)
  const detail = async () => ok(request('/api/crm/opportunities/' + job, 'GET', A))
  const reply = (await detail()).followups.find((f: any) => f.action === 'Reply to inquiry')
  // Someone else's workspace can't touch it.
  await ok(request('/api/crm/followups/' + reply.id + '/reply', 'POST', B, { key: randomUUID() }), 404)
  const key = randomUUID()
  await ok(request('/api/crm/followups/' + reply.id + '/reply', 'POST', A, { key }))
  // A retry with the same key (dropped connection, double submit) changes nothing.
  assert.equal((await ok(request('/api/crm/followups/' + reply.id + '/reply', 'POST', A, { key }))).repeated, true)
  // A fresh attempt after it's done is refused instead of logging a second email.
  await ok(request('/api/crm/followups/' + reply.id + '/reply', 'POST', A, { key: randomUUID() }), 409)
  const d = await detail()
  assert.equal(d.activities.filter((a: any) => a.kind === 'email').length, 1)
  assert.equal(d.activities.filter((a: any) => a.kind === 'followup').length, 1)
  assert.ok(d.followups.find((f: any) => f.action === 'Reply to inquiry').doneAt)
  assert.ok(!d.followups.find((f: any) => f.action === 'Send proposal').doneAt, 'the unrelated task stays open')
})
