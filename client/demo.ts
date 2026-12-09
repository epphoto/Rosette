// The sample studio behind /demo: Rosette's real screens reading a recorded snapshot (public/demo/studio.json,
// made by scripts/demo) instead of the API. Nothing reaches the server and nothing is saved.
import { ApiError, demoMedia } from './ui.ts'

type Snapshot = { captured: string, wideCalendar: string, media: Record<string, Record<string, string>>, responses: Record<string, any> }
export const DEMO_NOTE = 'This is a sample studio, so changes aren’t saved. Create your workspace to try it with your own work.'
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

function load() {
  return ready ||= fetch('/demo/studio.json').then(r => { if (!r.ok) throw Error(); return r.json() }).then((s: Snapshot) => {
    // The visitor's own calendar day (not UTC), so "today" in the sample is today where they are.
    const now = new Date(), local = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
    const days = Math.round((local - Date.parse(s.captured)) / DAY)
    for (const [id, kinds] of Object.entries(s.media)) demoMedia[id] = kinds
    return { ...s, responses: shift(s.responses, days) }
  }).catch(() => { ready = null; throw new ApiError(0, 'The sample studio couldn’t load. Check your connection and try again.') })
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export async function demoApi(path: string, method: string, payload: any) {
  const s = await load(), r = s.responses
  if (method === 'GET') {
    if (path in r) return copy(r[path])
    const [base, q = ''] = path.split('?'), params = new URLSearchParams(q)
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
    return copy(p)
  }
  if (path === 'auth/signout') return { ok: true }
  throw new ApiError(403, DEMO_NOTE)
}
