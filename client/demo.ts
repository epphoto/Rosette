// The sample studio behind /demo: Rosette's real screens reading a recorded snapshot (public/demo/studio.json,
// made by scripts/demo) instead of the API. Nothing reaches the server and nothing is saved.
import { ApiError, demoMedia } from './ui.ts'
import { availability, kindOf, summarize, type Kind } from './versions.ts'

type Snapshot = { captured: string, wideCalendar: string, media: Record<string, Record<string, string>>, responses: Record<string, any> }
export const DEMO_NOTE = 'That part of the sample studio is view-only. Gallery edits and chart markers stay for this visit. Join the waiting list for your own workspace.'
let ready: Promise<Snapshot> | null = null

// Dates move with today, so the sample's "due today" and "shoot next week" stay true whenever it's opened.
const DAY = 864e5
function shift(value: any, days: number): any {
  if (Array.isArray(value)) return value.map(v => shift(v, days))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shift(v, days)]))
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(value)) {
    const d = new Date(value.length === 10 ? value + 'T12:00:00Z' : value); d.setTime(d.getTime() + days * DAY)
    return value.length === 10 ? d.toISOString().slice(0, 10) : d.toISOString()
  }
  if (typeof value === 'number' && value > 1.5e12 && value < 2.5e12) return value + days * DAY
  return value
}

// What the visitor changed: gallery drafts and chart markers. Kept in sessionStorage, so it lasts while this tab stays
// on the sample (reloads included) and resets when the visitor leaves.
type Edits = { drafts: Record<string, any>, markers: { id: string, date: string, label: string }[] | null }
const KEY = 'rosette-demo-edits'
function edits(): Edits {
  try { const v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (v && typeof v === 'object') return { drafts: v.drafts || {}, markers: v.markers || null } } catch { }
  return { drafts: {}, markers: null }
}
function keep(e: Edits) { try { sessionStorage.setItem(KEY, JSON.stringify(e)) } catch { } }

function load() {
  return ready ||= fetch('/demo/studio.json').then(r => { if (!r.ok) throw Error(); return r.json() }).then((s: Snapshot) => {
    // The visitor's own calendar day (not UTC), so "today" in the sample is today where they are.
    const now = new Date(), local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
    const days = Math.round((local - Date.parse(s.captured)) / DAY)
    for (const [id, kinds] of Object.entries(s.media)) demoMedia[id] = kinds
    const responses = shift(s.responses, days), e = edits()
    for (const [id, draft] of Object.entries(e.drafts)) if (responses['projects/' + id]) { responses['projects/' + id].draft = draft; responses['projects/' + id].revision = (responses['projects/' + id].revision || 0) + 1; relist(responses, id) }
    if (e.markers) responses['crm/markers'] = { markers: e.markers }
    return { ...s, responses }
  }).catch(() => { ready = null; throw new ApiError(0, 'The sample studio couldn’t load. Check your connection and try again.') })
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))

// The Galleries list and Overview read the project list's summary ("0 files added · 5 photos available"). After the
// visitor edits a draft, it's worked out again from that draft the way the server's projectView does, so the list
// agrees with the builder.
function relist(r: Record<string, any>, id: string) {
  const p = r['projects/' + id], row = r['projects']?.projects?.find((x: { id: string }) => x.id === id)
  if (!p || !row) return
  const files = (p.files || []).map((f: any) => ({ id: f.id, mime: f.mime || '', name: f.name || '', state: f.state }))
  const kinds = new Map<string, Kind>(files.map((f: any) => [f.id, kindOf(f.mime, f.name)]))
  const summary = summarize(p.live || null, p.draft, i => kinds.get(i) || 'file'), placed = new Set<string>(p.draft.sections.flatMap((s: { items: string[] }) => s.items))
  Object.assign(row, { summary, pending: summary.pending, available: availability(files, placed), items: p.draft.sections.reduce((n: number, s: { items: string[] }) => n + s.items.length, 0) })
}

// "Preview as client": built from the project's current draft, so it shows the visitor's own edits (any files added,
// a new welcome message), the same way the real preview reads the saved draft.
function preview(r: Record<string, any>, id: string) {
  const p = r['projects/' + id], base = r['projects/' + id + '/preview'] || r['gallery/sample'] || {}
  const ids = new Set<string>(p.draft.sections.flatMap((s: { items: string[] }) => s.items))
  const files = p.files.filter((f: { id: string, state: string }) => ids.has(f.id) && f.state !== 'uploading').map(({ folder, ...f }: any) => f)
  const liveCount = p.live ? p.live.sections.reduce((n: number, s: { items: string[] }) => n + s.items.length, 0) : 0
  return copy({ ...base, title: p.title, date: p.date, cover: p.cover, downloads: p.downloads, expires: p.expires || '', hearts: [], message: '', featured: '', coverFile: undefined, ...p.draft, files, published: !!p.live, pending: !!p.live && JSON.stringify(p.live) !== JSON.stringify(p.draft), liveCount })
}

export async function demoApi(path: string, method: string, payload: any) {
  const s = await load(), r = s.responses
  if (method === 'GET') {
    const pv = /^projects\/([\w-]+)\/preview$/.exec(path)
    if (pv && r['projects/' + pv[1]]) return preview(r, pv[1])
    const [base, q = ''] = path.split('?'), params = new URLSearchParams(q)
    // The revenue chart asks for bookings since a date: answer from the full recording.
    if (base === 'crm/booked' && r['crm/booked?from=0']) {
      const from = Number(params.get('from') || 0), all = r['crm/booked?from=0']
      return { ...copy(all), booked: all.booked.filter((b: { at: number }) => b.at >= from) }
    }
    if (path in r) return copy(r[path])
    // The calendar asks for one month at a time: answer from the wide recording.
    if (base === 'crm/calendar') {
      const from = params.get('from') || '', to = params.get('to') || ''
      return { ...copy(r[s.wideCalendar]), events: r[s.wideCalendar].events.filter((e: { date: string }) => e.date >= from && e.date <= to) }
    }
    if (base === 'crm/clients' && params.has('q')) {
      const term = (params.get('q') || '').toLowerCase()
      return { ...copy(r['crm/clients']), clients: r['crm/clients'].clients.filter((c: { name: string }) => c.name.toLowerCase().includes(term)) }
    }
    if (base === 'crm/contacts') return { contact: null }
    // Other ranges (Overview's month) read the one recorded.
    const near = Object.keys(r).find(k => k.split('?')[0] === base)
    if (near) return copy(r[near])
    throw new ApiError(404, 'That isn’t part of the sample studio.')
  }
  // Gallery edits stay in this tab, so the builder can be tried; everything else explains itself.
  const draft = /^projects\/([\w-]+)\/draft$/.exec(path)
  if (draft && r['projects/' + draft[1]]) {
    const p = r['projects/' + draft[1]]
    p.draft = { ...p.draft, ...payload.draft }; p.revision = (p.revision || 0) + 1
    const e = edits(); e.drafts[draft[1]] = p.draft; keep(e)
    relist(r, draft[1])
    return copy(p)
  }
  // Chart markers can be added and removed for the visit.
  if (path === 'crm/markers' && method === 'POST') {
    const list = (r['crm/markers'] ||= { markers: [] }).markers, m = { id: crypto.randomUUID(), date: String(payload.date), label: String(payload.label || '').slice(0, 60) }
    list.push(m); list.sort((a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date))
    const e = edits(); e.markers = list; keep(e)
    return copy(m)
  }
  const unmark = /^crm\/markers\/([\w-]+)\/delete$/.exec(path)
  if (unmark) {
    const box = (r['crm/markers'] ||= { markers: [] }); box.markers = box.markers.filter((m: { id: string }) => m.id !== unmark[1])
    const e = edits(); e.markers = box.markers; keep(e)
    return { ok: true }
  }
  if (path === 'auth/signout') return { ok: true }
  throw new ApiError(403, DEMO_NOTE)
}
