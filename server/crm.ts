// CRM: clients, contacts, opportunities (jobs), activity history and follow-ups.
// Every query is scoped to the signed-in workspace (owner). Any id supplied by the
// browser is re-checked against that workspace before it is read, changed or linked.
import { randomUUID } from 'node:crypto'
import { calendarKind } from '../client/booking.ts'
import { query, transaction } from './db.ts'
import type { Row } from './db.ts'
import { body, fail, json, str } from './util.ts'
import { defaultFolders, emptyDraft, projectFields } from './catalog.ts'
import { formSettings, setFormOpen } from './inquiry-form.ts'


type Q = typeof query

export const stages = ['new', 'conversation', 'proposal', 'booked', 'lost'] as const
const openStages = ['new', 'conversation', 'proposal']
const activityKinds = ['call', 'email', 'meeting', 'note']
const currencies = ['USD', 'CAD', 'EUR', 'GBP', 'AUD']
const stageNames: Record<string, string> = { new: 'New inquiry', conversation: 'In conversation', proposal: 'Proposal sent', booked: 'Booked', lost: 'Lost' }

// ---------- validation ----------
const text = (v: unknown, max: number, label: string) => str(v ?? '', max, label, true)
const required = (v: unknown, max: number, label: string) => str(v, max, label)
function day(v: unknown, label: string, optional = true) {
  const d = str(v ?? '', 10, label, optional)
  if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d)) fail(400, 'Choose a valid ' + label + '.')
  return d
}
function email(v: unknown) {
  const e = text(v, 254, 'email').toLowerCase()
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail(400, 'Enter a valid email address.')
  return e
}
// Accepts 1500, "1500", "1,500.50" or "$1,500". Returns integer cents.
export function cents(v: unknown): number {
  if (v === undefined || v === null || v === '') return 0
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.replace(/[\s,$]/g, '') : ''
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) fail(400, 'Enter the estimated value as a number, like 2500 or 2500.00.')
  const [whole, frac = ''] = s.split('.')
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2))
}
function currency(v: unknown) {
  const c = String(v || 'USD').toUpperCase()
  if (!currencies.includes(c)) fail(400, 'Choose a supported currency.')
  return c
}
function isUnique(e: unknown) {
  const err = e as { code?: string, message?: string }
  return err?.code === '23505' || /UNIQUE constraint failed/i.test(err?.message || '')
}
const like = (q: string) => '%' + q.toLowerCase().replace(/[\\%_]/g, c => '\\' + c) + '%'

// ---------- ownership checks ----------
async function own(q: Q, table: 'clients' | 'contacts' | 'opportunities' | 'followups' | 'projects' | 'markers', id: unknown, owner: string, label: string) {
  if (typeof id !== 'string' || !id) fail(404, label + ' unavailable.')
  const [row] = await q('SELECT * FROM ' + table + ' WHERE id=? AND owner=?', [id, owner])
  if (!row) fail(404, label + ' unavailable.')
  return row
}
async function log(q: Q, w: Row, client: string, opportunity: string | null, kind: string, text: string) {
  await q('INSERT INTO activities(id,owner,client,opportunity,kind,body,author,author_name,created) VALUES(?,?,?,?,?,?,?,?,?)',
    [randomUUID(), w.id, client, opportunity, kind, text, w.id, w.name, Date.now()])
}
const touch = (q: Q, client: string) => q('UPDATE clients SET updated=? WHERE id=?', [Date.now(), client])

// ---------- views ----------
const clientView = (c: Row) => ({ id: c.id, kind: c.kind, name: c.name, email: c.email, phone: c.phone, notes: c.notes, created: Number(c.created), updated: Number(c.updated) })
const contactView = (k: Row) => ({ id: k.id, client: k.client, name: k.name, email: k.email, phone: k.phone, role: k.role })
const opportunityView = (o: Row) => ({
  id: o.id, client: o.client, clientName: o.client_name ?? '', contact: o.contact || '', contactName: o.contact_name ?? '',
  title: o.title, service: o.service, source: o.source, notes: o.notes, inquiry: o.inquiry || '', inquiryDate: o.inquiry_date || '', value: Number(o.value_cents), currency: o.currency,
  shootDate: o.shoot_date, stage: o.stage, lostReason: o.lost_reason, project: o.project || '', bookedAt: o.booked_at ? Number(o.booked_at) : 0,
  created: Number(o.created), updated: Number(o.updated)
})
const followupView = (f: Row) => ({
  id: f.id, client: f.client, clientName: f.client_name ?? '', opportunity: f.opportunity || '', opportunityTitle: f.opportunity_title ?? '',
  action: f.action, due: f.due, doneAt: f.done_at ? Number(f.done_at) : 0, closedReason: String(f.closed_reason || '')
})
const activityView = (a: Row) => ({ id: a.id, client: a.client, opportunity: a.opportunity || '', opportunityTitle: a.opportunity_title ?? '', kind: a.kind, body: a.body, authorName: a.author_name, created: Number(a.created) })
// Gallery state is read live from the project row, so unpublishing or replacing a link shows here immediately.
const projectLinkView = (p: Row) => ({ id: p.id, title: p.title, clientText: p.client, date: p.date, published: !!p.live && !!p.token, closed: !!p.live && p.expires_at != null && Number(p.expires_at) <= Date.now(), token: p.live ? p.token || '' : '', updated: Number(p.updated) })

const opportunitySelect = 'SELECT o.*,c.name AS client_name,k.name AS contact_name FROM opportunities o JOIN clients c ON c.id=o.client LEFT JOIN contacts k ON k.id=o.contact'
const followupSelect = 'SELECT f.*,c.name AS client_name,o.title AS opportunity_title FROM followups f JOIN clients c ON c.id=f.client LEFT JOIN opportunities o ON o.id=f.opportunity'
const activitySelect = 'SELECT a.*,o.title AS opportunity_title FROM activities a LEFT JOIN opportunities o ON o.id=a.opportunity'

async function nextFollowups(owner: string) {
  const rows = await query('SELECT id,opportunity,client,action,due FROM followups WHERE owner=? AND done_at IS NULL ORDER BY due,created', [owner])
  const byOpportunity = new Map<string, Row>(), byClient = new Map<string, Row>()
  for (const f of rows) {
    if (f.opportunity && !byOpportunity.has(f.opportunity)) byOpportunity.set(f.opportunity, { id: f.id, action: f.action, due: f.due })
    if (!byClient.has(f.client)) byClient.set(f.client, { id: f.id, action: f.action, due: f.due })
  }
  return { byOpportunity, byClient }
}
function totals(rows: Row[]) {
  return rows.map(r => ({ currency: r.currency, cents: Number(r.total), count: Number(r.n) }))
}

// ---------- router ----------
export async function crm(req: Request, parts: string[], w: Row): Promise<Response> {
  const [resource, id, action] = parts, method = req.method
  const url = new URL(req.url)
  const b = method === 'GET' ? {} : await body(req)

  if (resource === 'overview' && method === 'GET') return overview(w, url)
  if (resource === 'booked' && method === 'GET') return bookedSince(w, url)
  if (resource === 'stats' && method === 'GET') return stats(w, periodDays(url))
  if (resource === 'analytics' && method === 'GET') return analytics(w, periodDays(url))
  if (resource === 'calendar' && method === 'GET') return calendar(w, url)
  if (resource === 'overview-widgets' && method === 'POST') return saveWidgets(w, b)
  if (resource === 'markers') {
    if (!id && method === 'GET') return json({ markers: (await query('SELECT id,day,label FROM markers WHERE owner=? ORDER BY day,created LIMIT 200', [w.id])).map(m => ({ id: m.id, date: m.day, label: m.label })) })
    if (!id && method === 'POST') return createMarker(w, b)
    if (id && action === 'delete' && method === 'POST') {
      const m = await own(query, 'markers', id, w.id, 'Marker')
      await query('DELETE FROM markers WHERE id=? AND owner=?', [m.id, w.id])
      return json({ ok: true })
    }
  }
  if (resource === 'inquiries' && method === 'POST') return createInquiry(w, b)
  if (resource === 'inquiry-form' && method === 'GET') return formSettings(w)
  if (resource === 'inquiry-form' && method === 'POST') return setFormOpen(w, b)

  if (resource === 'opportunities') {
    if (!id && method === 'GET') {
      const { byOpportunity } = await nextFollowups(w.id)
      const rows = await query(opportunitySelect + ' WHERE o.owner=? ORDER BY o.updated DESC', [w.id])
      return json({ opportunities: rows.map(o => ({ ...opportunityView(o), next: byOpportunity.get(o.id) || null })) })
    }
    if (id && !action && method === 'GET') return opportunityDetail(w, id)
    if (id && !action && method === 'PATCH') return updateOpportunity(w, id, b)
    if (id && action === 'stage' && method === 'POST') return changeStage(w, id, b)
    if (id && action === 'reopen' && method === 'POST') return reopen(w, id)
    if (id && action === 'book' && method === 'POST') return book(w, id, b)
    if (id && action === 'delete' && method === 'POST') {
      const o = await own(query, 'opportunities', id, w.id, 'Job')
      await transaction(async q => {
        await q('DELETE FROM followups WHERE opportunity=? AND owner=?', [o.id, w.id])
        await q('DELETE FROM activities WHERE opportunity=? AND owner=?', [o.id, w.id])
        await q('DELETE FROM opportunities WHERE id=? AND owner=?', [o.id, w.id])
      })
      return json({ ok: true })
    }
  }

  if (resource === 'clients') {
    if (!id && method === 'GET') return listClients(w, url.searchParams.get('q') || '')
    if (!id && method === 'POST') {
      const c = await createClient(query, w, b)
      return json({ id: c }, 201)
    }
    if (id && !action && method === 'GET') return clientDetail(w, id)
    if (id && !action && method === 'PATCH') {
      const c = await own(query, 'clients', id, w.id, 'Client')
      const kind = b.kind === 'individual' ? 'individual' : 'company'
      await query('UPDATE clients SET kind=?,name=?,email=?,phone=?,notes=?,updated=? WHERE id=? AND owner=?',
        [kind, required(b.name, 160, 'client name'), email(b.email), text(b.phone, 40, 'phone'), text(b.notes, 4000, 'notes'), Date.now(), c.id, w.id])
      return json({ ok: true })
    }
    if (id && action === 'delete' && method === 'POST') {
      // Removes the client with its contacts, jobs, history and follow-ups. Projects stay, unlinked.
      const c = await own(query, 'clients', id, w.id, 'Client')
      await transaction(async q => {
        await q('DELETE FROM followups WHERE client=? AND owner=?', [c.id, w.id])
        await q('DELETE FROM activities WHERE client=? AND owner=?', [c.id, w.id])
        await q('DELETE FROM opportunities WHERE client=? AND owner=?', [c.id, w.id])
        await q('DELETE FROM contacts WHERE client=? AND owner=?', [c.id, w.id])
        await q('UPDATE projects SET client_id=NULL WHERE client_id=? AND owner=?', [c.id, w.id])
        await q('DELETE FROM clients WHERE id=? AND owner=?', [c.id, w.id])
      })
      return json({ ok: true })
    }
    if (id && action === 'contacts' && method === 'POST') {
      const c = await own(query, 'clients', id, w.id, 'Client')
      const contact = await transaction(q => createContact(q, w, c.id, b))
      return json({ id: contact }, 201)
    }
  }

  if (resource === 'contacts') {
    // Lookup by email so the inquiry form can offer an existing contact instead of a duplicate.
    if (!id && method === 'GET') {
      const e = email(url.searchParams.get('email') || '')
      if (!e) return json({ contact: null })
      const [k] = await query('SELECT k.*,c.name AS client_name FROM contacts k JOIN clients c ON c.id=k.client WHERE k.owner=? AND k.email=?', [w.id, e])
      return json({ contact: k ? { ...contactView(k), clientName: k.client_name } : null })
    }
    if (id && action === 'delete' && method === 'POST') {
      const k = await own(query, 'contacts', id, w.id, 'Contact')
      await transaction(async q => {
        await q('UPDATE opportunities SET contact=NULL WHERE contact=? AND owner=?', [k.id, w.id])
        await q('DELETE FROM contacts WHERE id=? AND owner=?', [k.id, w.id])
      })
      return json({ ok: true })
    }
    if (id && method === 'PATCH') {
      const k = await own(query, 'contacts', id, w.id, 'Contact')
      try {
        await query('UPDATE contacts SET name=?,email=?,phone=?,role=? WHERE id=? AND owner=?', [required(b.name, 160, 'contact name'), email(b.email), text(b.phone, 40, 'phone'), text(b.role, 120, 'role'), k.id, w.id])
      } catch (e) { if (isUnique(e)) fail(409, 'Another contact in this workspace already uses that email.'); throw e }
      return json({ ok: true })
    }
  }

  if (resource === 'activities' && !id && method === 'POST') {
    const kind = String(b.kind)
    if (!activityKinds.includes(kind)) fail(400, 'Choose call, email, meeting or note.')
    const note = kind === 'note' ? required(b.body, 4000, 'note') : text(b.body, 4000, 'details')
    const { client, opportunity } = await target(query, w, b)
    await transaction(async q => { await log(q, w, client, opportunity, kind, note); await touch(q, client) })
    return json({ ok: true }, 201)
  }

  if (resource === 'followups') {
    if (!id && method === 'POST') {
      const { client, opportunity } = await target(query, w, b)
      const fid = randomUUID(), now = Date.now()
      await query('INSERT INTO followups(id,owner,client,opportunity,action,due,created,updated) VALUES(?,?,?,?,?,?,?,?)',
        [fid, w.id, client, opportunity, required(b.action, 160, 'next action'), day(b.due, 'due date', false), now, now])
      return json({ id: fid }, 201)
    }
    if (id && action === 'delete' && method === 'POST') {
      const f = await own(query, 'followups', id, w.id, 'Follow-up')
      await query('DELETE FROM followups WHERE id=? AND owner=?', [f.id, w.id])
      return json({ ok: true })
    }
    if (id && action === 'done' && method === 'POST') {
      const f = await own(query, 'followups', id, w.id, 'Follow-up')
      await transaction(async q => {
        const done = await q('UPDATE followups SET done_at=?,updated=? WHERE id=? AND owner=? AND done_at IS NULL RETURNING id', [Date.now(), Date.now(), f.id, w.id])
        if (done.length) await log(q, w, f.client, f.opportunity || null, 'followup', 'Completed: ' + f.action)
      })
      return json({ ok: true })
    }
    // Log an email reply and complete this follow-up in one step. The key names the reply, so a double-click or a retry
    // after a dropped connection can't log it twice, and only this follow-up is completed.
    if (id && action === 'reply' && method === 'POST') {
      const f = await own(query, 'followups', id, w.id, 'Follow-up')
      const key = String(b.key || '')
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) fail(400, 'Missing reply key.')
      const body = text(b.body, 4000, 'details') || 'Replied to their inquiry by email.'
      let state: 'done' | 'retry' | 'closed' = 'closed'
      await transaction(async q => {
        const [seen] = await q('SELECT id FROM activities WHERE id=? AND owner=?', [key, w.id])
        if (seen) { state = 'retry'; return }
        const done = await q('UPDATE followups SET done_at=?,updated=? WHERE id=? AND owner=? AND done_at IS NULL RETURNING id', [Date.now(), Date.now(), f.id, w.id])
        if (!done.length) return
        const now = Date.now()
        await q('INSERT INTO activities(id,owner,client,opportunity,kind,body,author,author_name,created) VALUES(?,?,?,?,?,?,?,?,?)', [key, w.id, f.client, f.opportunity || null, 'email', body, w.id, w.name, now])
        await log(q, w, f.client, f.opportunity || null, 'followup', 'Completed: ' + f.action)
        await touch(q, f.client)
        state = 'done'
      })
      if (state === 'closed') fail(409, 'This follow-up was already completed, so nothing was logged.')
      return json({ ok: true, repeated: state === 'retry' })
    }
    if (id && action === 'reschedule' && method === 'POST') {
      const f = await own(query, 'followups', id, w.id, 'Follow-up')
      if (f.done_at) fail(409, 'This follow-up is already complete.')
      await query('UPDATE followups SET due=?,action=?,updated=? WHERE id=? AND owner=?', [day(b.due, 'due date', false), b.action === undefined ? f.action : required(b.action, 160, 'next action'), Date.now(), f.id, w.id])
      return json({ ok: true })
    }
  }

  if (resource === 'link-suggestions' && method === 'GET') return linkSuggestions(w)
  if (resource === 'projects' && id && method === 'POST' && (action === 'link' || action === 'unlink')) {
    const p = await own(query, 'projects', id, w.id, 'Project')
    if (action === 'unlink') {
      await query('UPDATE projects SET client_id=NULL WHERE id=? AND owner=?', [p.id, w.id])
      return json({ ok: true })
    }
    const client = await transaction(async q => {
      const c = b.create ? await createClient(q, w, { name: p.client, kind: 'company' }) : (await own(q, 'clients', b.client, w.id, 'Client')).id
      await q('UPDATE projects SET client_id=? WHERE id=? AND owner=?', [c, p.id, w.id])
      await log(q, w, c, null, 'project', 'Linked project “' + p.title + '”')
      await touch(q, c)
      return c
    })
    return json({ client })
  }

  fail(404, 'Page unavailable.')
}

// Resolve the client/opportunity an activity or follow-up belongs to, both scoped to this workspace.
async function target(q: Q, w: Row, b: Row) {
  if (b.opportunity) {
    const o = await own(q, 'opportunities', b.opportunity, w.id, 'Job')
    if (b.client && b.client !== o.client) fail(400, 'That job belongs to a different client.')
    return { client: o.client as string, opportunity: o.id as string }
  }
  const c = await own(q, 'clients', b.client, w.id, 'Client')
  return { client: c.id as string, opportunity: null }
}

async function createClient(q: Q, w: Row, b: Row) {
  const id = randomUUID(), now = Date.now()
  await q('INSERT INTO clients(id,owner,kind,name,email,phone,notes,created,updated) VALUES(?,?,?,?,?,?,?,?,?)',
    [id, w.id, b.kind === 'individual' ? 'individual' : 'company', required(b.name, 160, 'client name'), email(b.email), text(b.phone, 40, 'phone'), text(b.notes, 4000, 'notes'), now, now])
  return id
}
async function createContact(q: Q, w: Row, client: string, b: Row) {
  const id = randomUUID(), e = email(b.email)
  if (e) {
    const [existing] = await q('SELECT k.id,k.name,c.name AS client_name FROM contacts k JOIN clients c ON c.id=k.client WHERE k.owner=? AND k.email=?', [w.id, e])
    if (existing) fail(409, e + ' already belongs to ' + existing.name + ' at ' + existing.client_name + '. Select that contact instead.')
  }
  try {
    await q('INSERT INTO contacts(id,owner,client,name,email,phone,role,created) VALUES(?,?,?,?,?,?,?,?)', [id, w.id, client, required(b.name, 160, 'contact name'), e, text(b.phone, 40, 'phone'), text(b.role, 120, 'role'), Date.now()])
  } catch (err) { if (isUnique(err)) fail(409, 'Another contact in this workspace already uses that email.'); throw err }
  return id
}

// One form creates (or reuses) the client and contact, then the job and its first follow-up.
async function createInquiry(w: Row, b: Row) {
  return json(await transaction(q => addInquiry(q, w, b)), 201)
}
// The one way an inquiry is made: by the creator in Clients, or by a prospect through the studio's inquiry form.
export async function addInquiry(q: Q, w: Row, b: Row): Promise<{ opportunity: string, client: string }> {
  const title = required(b.title, 160, 'job title')
  const fields = { inquiry: text(b.inquiry, 4000, 'message'), service: text(b.service, 80, 'service type'), source: text(b.source, 80, 'lead source'), notes: text(b.notes, 4000, 'notes'), value: cents(b.value), currency: currency(b.currency), shootDate: day(b.shootDate, 'shoot date') }
  const followup = b.followup && (b.followup.due || b.followup.action) ? { action: required(b.followup.action || 'Reply to inquiry', 160, 'next action'), due: day(b.followup.due, 'follow-up date', false) } : null
  const contactInput = b.contact && (b.contact.id || b.contact.name || b.contact.email) ? b.contact : null
  if (contactInput && !contactInput.id && !String(contactInput.name || '').trim()) fail(400, 'Add the contact’s name, or leave the contact fields empty.')
  {
    let client: string
    if (b.client?.id) client = (await own(q, 'clients', b.client.id, w.id, 'Client')).id
    else client = await createClient(q, w, { name: b.client?.name, kind: b.client?.kind })
    let contact: string | null = null
    if (contactInput?.id) {
      const k = await own(q, 'contacts', contactInput.id, w.id, 'Contact')
      if (k.client !== client) fail(400, 'That contact belongs to a different client.')
      contact = k.id
    } else if (contactInput) contact = await createContact(q, w, client, contactInput)
    const from = contact ? (await q('SELECT name FROM contacts WHERE id=?', [contact]))[0]?.name : ''
    const id = randomUUID(), now = Date.now()
    // inquiry/inquiry_date: what the prospect sent (form submissions), never edited afterwards.
    await q('INSERT INTO opportunities(id,owner,client,contact,title,service,source,notes,value_cents,currency,shoot_date,stage,created,updated,inquiry,inquiry_date) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, w.id, client, contact, title, fields.service, fields.source, fields.notes, fields.value, fields.currency, fields.shootDate, 'new', now, now, fields.inquiry, fields.inquiry ? fields.shootDate : ''])
    if (followup) await q('INSERT INTO followups(id,owner,client,opportunity,action,due,created,updated) VALUES(?,?,?,?,?,?,?,?)', [randomUUID(), w.id, client, id, followup.action, followup.due, now, now])
    await log(q, w, client, id, 'created', [from ? 'From ' + from : '', fields.service, fields.source ? 'via ' + fields.source : '', text(b.via, 120, 'note')].filter(Boolean).join(' · '))
    await touch(q, client)
    return { opportunity: id, client }
  }
}

async function opportunityDetail(w: Row, id: string) {
  const [o] = await query(opportunitySelect + ' WHERE o.id=? AND o.owner=?', [id, w.id])
  if (!o) fail(404, 'Job unavailable.')
  const [client] = await query('SELECT * FROM clients WHERE id=? AND owner=?', [o.client, w.id])
  const contacts = await query('SELECT * FROM contacts WHERE client=? AND owner=? ORDER BY created', [o.client, w.id])
  const followups = await query(followupSelect + ' WHERE f.opportunity=? AND f.owner=? ORDER BY f.done_at IS NOT NULL, f.due, f.created', [o.id, w.id])
  const activities = await query(activitySelect + ' WHERE a.opportunity=? AND a.owner=? ORDER BY a.created DESC LIMIT 200', [o.id, w.id])
  const [project] = o.project ? await query('SELECT * FROM projects WHERE id=? AND owner=?', [o.project, w.id]) : []
  return json({
    opportunity: opportunityView(o), client: clientView(client), contacts: contacts.map(contactView),
    followups: followups.map(followupView), activities: activities.map(activityView), project: project ? projectLinkView(project) : null
  })
}

async function updateOpportunity(w: Row, id: string, b: Row) {
  const o = await own(query, 'opportunities', id, w.id, 'Job')
  let contact: string | null = o.contact || null
  if (b.contact !== undefined) {
    if (!b.contact) contact = null
    else {
      const k = await own(query, 'contacts', b.contact, w.id, 'Contact')
      if (k.client !== o.client) fail(400, 'That contact belongs to a different client.')
      contact = k.id
    }
  }
  await query('UPDATE opportunities SET title=?,service=?,source=?,notes=?,value_cents=?,currency=?,shoot_date=?,contact=?,updated=? WHERE id=? AND owner=?',
    [required(b.title, 160, 'job title'), text(b.service, 80, 'service type'), text(b.source, 80, 'lead source'), text(b.notes, 4000, 'notes'), cents(b.value), currency(b.currency), day(b.shootDate, 'shoot date'), contact, Date.now(), o.id, w.id])
  return json({ ok: true })
}

async function changeStage(w: Row, id: string, b: Row) {
  const stage = String(b.stage)
  if (!(stages as readonly string[]).includes(stage)) fail(400, 'Choose a pipeline stage.')
  const reason = text(b.reason, 400, 'reason')
  await transaction(async q => {
    const [o] = await q('UPDATE opportunities SET updated=updated WHERE id=? AND owner=? RETURNING *', [id, w.id])
    if (!o) fail(404, 'Job unavailable.')
    if (o.stage === stage) return
    if (stage === 'booked' && !o.project) fail(400, 'Use “Book & create project” to book this job.')
    let closed = 0
    if (stage === 'lost') {
      await q('UPDATE opportunities SET stage=?,reopen_stage=?,lost_reason=?,updated=? WHERE id=?', [stage, o.stage, reason, Date.now(), o.id])
      // A lost job's open follow-ups close with it, so they stop showing as due; reopening the job brings them back.
      closed = (await q("UPDATE followups SET done_at=?,closed_reason='lost',updated=? WHERE opportunity=? AND owner=? AND done_at IS NULL RETURNING id", [Date.now(), Date.now(), o.id, w.id])).length
    } else {
      await q('UPDATE opportunities SET stage=?,lost_reason=?,updated=? WHERE id=?', [stage, '', Date.now(), o.id])
      if (o.stage === 'lost') await restoreFollowups(q, w, o.id)
    }
    await log(q, w, o.client, o.id, 'stage', stageNames[o.stage] + ' → ' + stageNames[stage] + (stage === 'lost' && reason ? ' · ' + reason : '') + (closed ? ' · ' + closed + ' follow-up' + (closed === 1 ? '' : 's') + ' closed' : ''))
    await touch(q, o.client)
  })
  return json({ ok: true })
}

// Follow-ups closed only because their job was lost come back when it's reopened.
async function restoreFollowups(q: Q, w: Row, opportunity: string) {
  return (await q("UPDATE followups SET done_at=NULL,closed_reason='',updated=? WHERE opportunity=? AND owner=? AND closed_reason='lost' RETURNING id", [Date.now(), opportunity, w.id])).length
}
async function reopen(w: Row, id: string) {
  await transaction(async q => {
    const [o] = await q('UPDATE opportunities SET updated=updated WHERE id=? AND owner=? RETURNING *', [id, w.id])
    if (!o) fail(404, 'Job unavailable.')
    if (o.stage !== 'lost') return
    let next = o.reopen_stage || 'conversation'
    if (next === 'booked' && !o.project) next = 'proposal'
    if (next === 'lost') next = 'conversation'
    await q('UPDATE opportunities SET stage=?,lost_reason=?,reopen_stage=?,updated=? WHERE id=?', [next, '', '', Date.now(), o.id])
    const back = await restoreFollowups(q, w, o.id)
    await log(q, w, o.client, o.id, 'stage', 'Reopened → ' + stageNames[next] + (back ? ' · ' + back + ' follow-up' + (back === 1 ? '' : 's') + ' reopened' : ''))
    await touch(q, o.client)
  })
  return json({ ok: true })
}

// Book & create project. The job row is locked for the whole transaction, so a retry or
// double-click waits, sees the linked project and returns it instead of creating a second one.
// If project validation or insertion fails, the transaction rolls back and the stage is unchanged.
// Booking answers the inquiry: pre-booking follow-ups for this job are marked done.
async function closeInquiryFollowups(q: Q, w: Row, opportunity: string) {
  const now = Date.now()
  await q("UPDATE followups SET done_at=?,updated=? WHERE opportunity=? AND owner=? AND done_at IS NULL AND action IN ('Reply to inquiry','Send estimate','Send proposal')", [now, now, opportunity, w.id])
}
// A job that is already booked (its project was deleted) keeps the date it was booked, so revenue stays in its period.
const bookedAt = (o: Row, now: number) => o.stage === 'booked' && o.booked_at ? Number(o.booked_at) : now
async function book(w: Row, id: string, b: Row) {
  const result = await transaction(async q => {
    const [o] = await q('UPDATE opportunities SET updated=updated WHERE id=? AND owner=? RETURNING *', [id, w.id])
    if (!o) fail(404, 'Job unavailable.')
    if (o.project) return { project: o.project as string, created: false }
    if (o.stage === 'lost') fail(409, 'Reopen this job before booking it.')
    if (b.existing) {
      // Book into a project the creator already started instead of creating a duplicate.
      const p = await own(q, 'projects', b.existing, w.id, 'Project')
      if ((await q('SELECT id FROM opportunities WHERE project=?', [p.id])).length) fail(409, 'That project is already linked to another job.')
      const now = Date.now()
      await q('UPDATE projects SET client_id=? WHERE id=?', [o.client, p.id])
      await q('UPDATE opportunities SET project=?,stage=?,booked_at=?,lost_reason=?,updated=? WHERE id=?', [p.id, 'booked', bookedAt(o, now), '', now, o.id])
      await log(q, w, o.client, o.id, 'booking', o.stage === 'booked' ? 'Linked to project “' + p.title + '”' : 'Booked from ' + stageNames[o.stage] + ' · linked to project “' + p.title + '”')
      await closeInquiryFollowups(q, w, o.id)
      await touch(q, o.client)
      return { project: p.id as string, created: false }
    }
    const fields = projectFields(b), project = randomUUID(), now = Date.now()
    await q('INSERT INTO projects(id,owner,title,client,date,cover,folders,draft,updated,client_id,downloads) VALUES(?,?,?,?,?,?,?,?,?,?,0)',
      [project, w.id, ...fields, JSON.stringify(defaultFolders), JSON.stringify(emptyDraft()), now, o.client])
    await q('UPDATE opportunities SET project=?,stage=?,booked_at=?,lost_reason=?,updated=? WHERE id=?', [project, 'booked', bookedAt(o, now), '', now, o.id])
    await log(q, w, o.client, o.id, 'booking', o.stage === 'booked' ? 'Project “' + fields[0] + '” created' : 'Booked from ' + stageNames[o.stage] + ' · project “' + fields[0] + '” created')
    await closeInquiryFollowups(q, w, o.id)
    await touch(q, o.client)
    return { project, created: true }
  })
  return json(result, result.created ? 201 : 200)
}

async function overview(w: Row, url: URL) {
  const from = Number(url.searchParams.get('from') || 0), to = Number(url.searchParams.get('to') || 8.64e15)
  if (!Number.isFinite(from) || !Number.isFinite(to)) fail(400, 'Choose a valid period.')
  const followups = await query(followupSelect + ' WHERE f.owner=? AND f.done_at IS NULL ORDER BY f.due,f.created', [w.id])
  const open = await query("SELECT currency,SUM(value_cents) AS total,COUNT(*) AS n FROM opportunities WHERE owner=? AND stage IN ('new','conversation','proposal') GROUP BY currency ORDER BY currency", [w.id])
  const booked = await query("SELECT currency,SUM(value_cents) AS total,COUNT(*) AS n FROM opportunities WHERE owner=? AND stage='booked' AND booked_at>=? AND booked_at<? GROUP BY currency ORDER BY currency", [w.id, from, to])
  const close = await query(opportunitySelect + " WHERE o.owner=? AND o.stage='proposal' ORDER BY o.updated DESC LIMIT 12", [w.id])
  const [counts] = await query('SELECT (SELECT COUNT(*) FROM clients WHERE owner=?) AS clients,(SELECT COUNT(*) FROM opportunities WHERE owner=?) AS opportunities,(SELECT COUNT(*) FROM projects WHERE owner=? AND client_id IS NULL) AS unlinked', [w.id, w.id, w.id])
  return json({
    followups: followups.map(followupView), open: totals(open), booked: totals(booked),
    closeToBooking: close.map(opportunityView),
    counts: { clients: Number(counts.clients), opportunities: Number(counts.opportunities), unlinkedProjects: Number(counts.unlinked) }
  })
}

// ---------- overview metrics ----------
// Until a studio chooses, the Overview shows the four numbers; the revenue chart lives in Analytics (and can be added back).
export const overviewWidgets = ['revenue', 'completed', 'conversion', 'average', 'chart'] as const
const STATS_DAYS = 30, DAY_MS = 86_400_000
export const periods = [30, 90, 365] as const
function periodDays(url: URL) {
  const v = url.searchParams.get('days')
  if (v === null) return STATS_DAYS
  const n = Number(v)
  if (!(periods as readonly number[]).includes(n)) fail(400, 'Choose 30, 90 or 365 days.')
  return n
}

// Different currencies can't be added together, so every money figure (overview tiles, analytics, the revenue chart)
// uses one main currency: the one with the most booked value across all of the studio's jobs, falling back to the
// currency of its open jobs, then USD. One answer for the whole studio, so two sections never pick different ones.
async function mainCurrency(owner: string) {
  const [top] = await query("SELECT currency,SUM(value_cents) AS v FROM opportunities WHERE owner=? AND stage='booked' GROUP BY currency ORDER BY v DESC,currency LIMIT 1", [owner])
  if (top && Number(top.v) > 0) return String(top.currency)
  const [open] = await query("SELECT currency,COUNT(*) AS n FROM opportunities WHERE owner=? AND stage<>'lost' GROUP BY currency ORDER BY n DESC,currency LIMIT 1", [owner])
  return String(open?.currency || 'USD')
}
// Bookings in other currencies, totalled per currency, so the page can say what the main-currency figures leave out.
function others(rows: Row[], currency: string) {
  const m = new Map<string, { currency: string, cents: number, count: number }>()
  for (const r of rows) {
    if (r.currency === currency) continue
    const e = m.get(r.currency) || { currency: String(r.currency), cents: 0, count: 0 }
    e.cents += Number(r.value_cents); e.count++; m.set(r.currency, e)
  }
  return [...m.values()].sort((a, b) => b.cents - a.cents)
}

// The last N days (30 by default) against the N before them.
async function stats(w: Row, days = STATS_DAYS) {
  const now = Date.now(), cut = now - days * DAY_MS, since = now - 2 * days * DAY_MS
  const [booked, inquiries, delivered, [prefs], currency] = await Promise.all([
    query("SELECT booked_at,value_cents,currency FROM opportunities WHERE owner=? AND stage='booked' AND booked_at>=?", [w.id, since]),
    query('SELECT created,stage FROM opportunities WHERE owner=? AND created>=?', [w.id, since]),
    query('SELECT delivered_at FROM deliveries WHERE owner=? AND delivered_at>=?', [w.id, since]),
    query('SELECT overview_widgets FROM workspaces WHERE id=?', [w.id]),
    mainCurrency(w.id),
  ])
  const period = (from: number, to: number) => {
    const inside = (t: unknown) => Number(t) >= from && Number(t) < to
    const sales = booked.filter(r => inside(r.booked_at) && r.currency === currency)
    const asked = inquiries.filter(r => inside(r.created))
    return {
      revenue: sales.reduce((s, r) => s + Number(r.value_cents), 0),
      priced: sales.filter(r => Number(r.value_cents) > 0).length,
      unpriced: sales.filter(r => !Number(r.value_cents)).length,
      booked: booked.filter(r => inside(r.booked_at)).length,
      completed: delivered.filter(r => inside(r.delivered_at)).length,
      inquiries: asked.length,
      converted: asked.filter(r => r.stage === 'booked').length,
      other: others(booked.filter(r => inside(r.booked_at)), currency),
    }
  }
  let widgets: string[] | null = null
  try { const v = JSON.parse(prefs?.overview_widgets || 'null'); if (Array.isArray(v)) widgets = v.filter(x => (overviewWidgets as readonly string[]).includes(x)) } catch { }
  return json({ days, currency, current: period(cut, now + 1), previous: period(since, cut), widgets: widgets ?? overviewWidgets.filter(x => x !== 'chart') })
}

// Analytics: where the work comes from and where it goes. Inquiry counts and conversion follow the inquiries that
// arrived in the last N days; booked value follows the jobs booked in the last N days, whenever they first came in,
// so it matches booked revenue on the overview. Money is in the studio's main currency, like the overview tiles.
async function analytics(w: Row, days: number) {
  const since = Date.now() - days * DAY_MS
  const [cohort, booked, open, currency] = await Promise.all([
    query('SELECT stage,source,lost_reason FROM opportunities WHERE owner=? AND created>=?', [w.id, since]),
    query("SELECT service,source,value_cents,currency,created,booked_at FROM opportunities WHERE owner=? AND stage='booked' AND booked_at>=?", [w.id, since]),
    query("SELECT stage,value_cents,currency FROM opportunities WHERE owner=? AND stage IN ('new','conversation','proposal')", [w.id]),
    mainCurrency(w.id),
  ])
  const money = (rows: Row[]) => rows.filter(r => r.currency === currency).reduce((n, r) => n + Number(r.value_cents), 0)
  const group = <T,>(rows: Row[], key: (r: Row) => string, make: (k: string, rows: Row[]) => T) => {
    const m = new Map<string, Row[]>()
    for (const r of rows) { const k = key(r); m.set(k, [...(m.get(k) || []), r]) }
    return [...m].map(([k, rs]) => make(k, rs))
  }
  const label = (v: unknown) => String(v || '').trim()
  // A source appears when it brought inquiries in the period or booked work in it; a job that came in earlier and
  // booked now still credits its source's booked value.
  const asked = new Map(group(cohort, r => label(r.source), (k, rs) => [k, rs] as const))
  const sold = new Map(group(booked, r => label(r.source), (k, rs) => [k, rs] as const))
  const sources = [...new Set([...asked.keys(), ...sold.keys()])].map(name => {
    const rs = asked.get(name) || [], bs = sold.get(name) || []
    return { name, inquiries: rs.length, booked: rs.filter(r => r.stage === 'booked').length, bookedInPeriod: bs.length, value: money(bs) }
  })
  const speed = booked.filter(r => Number(r.booked_at) >= Number(r.created)).map(r => (Number(r.booked_at) - Number(r.created)) / DAY_MS)
  return json({
    days, currency, other: others(booked, currency),
    funnel: {
      inquiries: cohort.length,
      open: cohort.filter(r => ['new', 'conversation', 'proposal'].includes(r.stage)).length,
      booked: cohort.filter(r => r.stage === 'booked').length,
      lost: cohort.filter(r => r.stage === 'lost').length,
    },
    pipeline: (['new', 'conversation', 'proposal'] as const).map(stage => { const rs = open.filter(r => r.stage === stage); return { stage, count: rs.length, value: money(rs) } }),
    sources: sources.sort((a, b) => b.inquiries - a.inquiries || b.value - a.value),
    // In the main currency only, so each row's job count matches its value; other currencies are named beside it.
    services: group(booked.filter(r => r.currency === currency), r => label(r.service), (name, rs) => ({ name, count: rs.length, value: money(rs) })).sort((a, b) => b.value - a.value || b.count - a.count),
    lostReasons: group(cohort.filter(r => r.stage === 'lost'), r => label(r.lost_reason), (name, rs) => ({ name, count: rs.length })).sort((a, b) => b.count - a.count),
    daysToBook: speed.length ? Math.round(speed.reduce((a, b) => a + b, 0) / speed.length * 10) / 10 : null,
  })
}

// Everything with a date between two days: shoots, follow-ups, project dates and gallery closing dates.
const CALENDAR_MAX_DAYS = 62
async function calendar(w: Row, url: URL) {
  const from = day(url.searchParams.get('from'), 'start date', false), to = day(url.searchParams.get('to'), 'end date', false)
  if (to < from || (Date.parse(to) - Date.parse(from)) / DAY_MS > CALENDAR_MAX_DAYS) fail(400, 'Choose a range of up to ' + CALENDAR_MAX_DAYS + ' days.')
  const [shoots, followups, projects] = await Promise.all([
    query(opportunitySelect + " WHERE o.owner=? AND o.stage<>'lost' AND o.shoot_date>=? AND o.shoot_date<=? ORDER BY o.shoot_date,o.title", [w.id, from, to]),
    query(followupSelect + ' WHERE f.owner=? AND f.done_at IS NULL AND f.due>=? AND f.due<=? ORDER BY f.due,f.created', [w.id, from, to]),
    query('SELECT p.id,p.title,p.client,p.date,(p.live IS NOT NULL) AS published,p.expires_day,o.id AS job,o.shoot_date AS job_date FROM projects p LEFT JOIN opportunities o ON o.project=p.id WHERE p.owner=? AND ((p.date>=? AND p.date<=?) OR (p.expires_day>=? AND p.expires_day<=?)) ORDER BY p.date', [w.id, from, to, from, to]),
  ])
  const events: Row[] = []
  // Only booked work is a confirmed shoot; an unbooked inquiry's date is what the prospect asked for.
  for (const o of shoots) events.push({ kind: calendarKind(o.stage), date: o.shoot_date, title: o.title, detail: o.client_name, stage: o.stage, href: '#crm/job/' + o.id })
  for (const f of followups) events.push({ kind: 'followup', date: f.due, title: f.action, detail: f.client_name + (f.opportunity_title ? ' · ' + f.opportunity_title : ''), href: f.opportunity ? '#crm/job/' + f.opportunity : '#crm/client/' + f.client })
  for (const p of projects) {
    // One engagement, one entry: a booked job's project date isn't shown beside the job's shoot date (even when the two
    // differ after a reschedule); the job's date is the one the creator keeps current. Projects without a dated job show.
    if (p.date >= from && p.date <= to && !(p.job && p.job_date)) events.push({ kind: 'project', date: p.date, title: p.title, detail: p.client, href: '#project/' + p.id + '/files' })
    if (p.published && p.published !== '0' && p.expires_day >= from && p.expires_day <= to) events.push({ kind: 'expiry', date: p.expires_day, title: p.title, detail: 'Gallery closes for ' + p.client, href: '#project/' + p.id + '/gallery' })
  }
  const order = ['followup', 'shoot', 'request', 'project', 'expiry']
  events.sort((a, b) => a.date.localeCompare(b.date) || order.indexOf(a.kind) - order.indexOf(b.kind))
  return json({ from, to, events })
}

async function saveWidgets(w: Row, b: Row) {
  if (!Array.isArray(b.widgets) || b.widgets.some((x: unknown) => typeof x !== 'string' || !(overviewWidgets as readonly string[]).includes(x))) fail(400, 'Choose metrics from the list.')
  const widgets = [...new Set(b.widgets as string[])]
  await query('UPDATE workspaces SET overview_widgets=? WHERE id=?', [JSON.stringify(widgets), w.id])
  return json({ widgets })
}

const MAX_MARKERS = 200
async function createMarker(w: Row, b: Row) {
  const date = day(b.date, 'date', false), label = required(b.label, 60, 'label')
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM markers WHERE owner=?', [w.id])
  if (Number(n) >= MAX_MARKERS) fail(409, 'You have ' + MAX_MARKERS + ' markers. Remove one to add another.')
  const id = randomUUID()
  await query('INSERT INTO markers(id,owner,day,label,created) VALUES(?,?,?,?,?)', [id, w.id, date, label, Date.now()])
  return json({ id, date, label }, 201)
}

// Booked jobs since a moment, one row each; the browser buckets them into its own local days.
async function bookedSince(w: Row, url: URL) {
  const from = Number(url.searchParams.get('from') || 0)
  if (!Number.isFinite(from)) fail(400, 'Choose a valid period.')
  const rows = await query("SELECT booked_at,service,value_cents,currency FROM opportunities WHERE owner=? AND stage='booked' AND booked_at>=? ORDER BY booked_at LIMIT 5000", [w.id, from])
  return json({ currency: await mainCurrency(w.id), booked: rows.map(r => ({ at: Number(r.booked_at), service: String(r.service || ''), cents: Number(r.value_cents), currency: String(r.currency) })) })
}

async function listClients(w: Row, search: string) {
  const term = search.trim().slice(0, 120)
  const rows = term
    ? await query("SELECT DISTINCT c.* FROM clients c LEFT JOIN contacts k ON k.client=c.id WHERE c.owner=? AND (LOWER(c.name) LIKE ? ESCAPE '\\' OR LOWER(c.email) LIKE ? ESCAPE '\\' OR LOWER(k.name) LIKE ? ESCAPE '\\' OR LOWER(k.email) LIKE ? ESCAPE '\\') ORDER BY c.updated DESC LIMIT 200", [w.id, like(term), like(term), like(term), like(term)])
    : await query('SELECT * FROM clients WHERE owner=? ORDER BY updated DESC LIMIT 500', [w.id])
  const ids = rows.map(r => r.id)
  const contacts = ids.length ? await query('SELECT * FROM contacts WHERE owner=? ORDER BY created', [w.id]) : []
  const opps = ids.length ? await query("SELECT client,COUNT(CASE WHEN stage IN ('new','conversation','proposal') THEN 1 END) AS open,COUNT(*) AS n FROM opportunities WHERE owner=? GROUP BY client", [w.id]) : []
  const projects = ids.length ? await query('SELECT client_id,COUNT(*) AS n FROM projects WHERE owner=? AND client_id IS NOT NULL GROUP BY client_id', [w.id]) : []
  const { byClient } = await nextFollowups(w.id)
  const oppMap = new Map(opps.map(o => [o.client, o])), projMap = new Map(projects.map(p => [p.client_id, Number(p.n)]))
  return json({
    clients: rows.map(c => ({
      ...clientView(c), contacts: contacts.filter(k => k.client === c.id).map(contactView),
      openJobs: Number(oppMap.get(c.id)?.open || 0), jobs: Number(oppMap.get(c.id)?.n || 0), projects: projMap.get(c.id) || 0, next: byClient.get(c.id) || null
    }))
  })
}

async function clientDetail(w: Row, id: string) {
  const c = await own(query, 'clients', id, w.id, 'Client')
  const contacts = await query('SELECT * FROM contacts WHERE client=? AND owner=? ORDER BY created', [c.id, w.id])
  const opportunities = await query(opportunitySelect + ' WHERE o.client=? AND o.owner=? ORDER BY o.created DESC', [c.id, w.id])
  const projects = await query('SELECT * FROM projects WHERE client_id=? AND owner=? ORDER BY updated DESC', [c.id, w.id])
  const followups = await query(followupSelect + ' WHERE f.client=? AND f.owner=? ORDER BY f.done_at IS NOT NULL, f.due, f.created', [c.id, w.id])
  const activities = await query(activitySelect + ' WHERE a.client=? AND a.owner=? ORDER BY a.created DESC LIMIT 300', [c.id, w.id])
  const unlinked = await query('SELECT id,title,client FROM projects WHERE owner=? AND client_id IS NULL ORDER BY updated DESC LIMIT 200', [w.id])
  return json({
    client: clientView(c), contacts: contacts.map(contactView), opportunities: opportunities.map(opportunityView),
    projects: projects.map(projectLinkView), followups: followups.map(followupView), activities: activities.map(activityView),
    unlinkedProjects: unlinked.map(p => ({ id: p.id, title: p.title, clientText: p.client }))
  })
}

// Older projects only store a client name as text. Suggest exact (case-insensitive) name matches;
// the creator confirms every link, and chooses when more than one client shares the name.
async function linkSuggestions(w: Row) {
  const projects = await query('SELECT id,title,client,date FROM projects WHERE owner=? AND client_id IS NULL ORDER BY updated DESC LIMIT 300', [w.id])
  const clients = await query('SELECT id,name,kind FROM clients WHERE owner=? ORDER BY name', [w.id])
  const norm = (s: string) => String(s || '').trim().toLowerCase()
  return json({
    projects: projects.map(p => ({ id: p.id, title: p.title, clientText: p.client, date: p.date, matches: clients.filter(c => norm(c.name) === norm(p.client)).map(c => ({ id: c.id, name: c.name })) })),
    clients: clients.map(c => ({ id: c.id, name: c.name }))
  })
}
