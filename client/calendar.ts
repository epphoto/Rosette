// Calendar: one month of shoots, follow-ups, project dates and gallery closing dates, with the chosen day listed beside it.
import { api, esc, icon, message } from './ui.ts'

type Kind = 'followup' | 'shoot' | 'request' | 'project' | 'expiry'
interface CalEvent { kind: Kind, date: string, title: string, detail: string, href: string, stage?: string }

const KINDS: { id: Kind, label: string }[] = [
  { id: 'followup', label: 'Follow-ups' },
  { id: 'shoot', label: 'Confirmed shoots' },
  { id: 'request', label: 'Requested dates' },
  { id: 'project', label: 'Project dates' },
  { id: 'expiry', label: 'Galleries closing' },
]
const STAGE: Record<string, string> = { new: 'New inquiry', conversation: 'In conversation', proposal: 'Proposal sent', booked: 'Booked' }

const pad = (n: number) => String(n).padStart(2, '0')
const key = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const parse = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }

// A month cell has room for a word or two: the name that identifies the work (the client, or the project), while the
// pill's style says what kind of event it is. The day list and the accessible name keep the full type and title.
function cellName(e: CalEvent) {
  const who = (e.detail || '').split(' · ')[0].trim()
  if (e.kind === 'request' || e.kind === 'shoot' || e.kind === 'followup') return who || e.title.replace(/^inquiry from\s+/i, '')
  return e.title
}
// Hidden kinds and the chosen day survive moving between months while the tab is open.
const hidden = new Set<Kind>()
let chosen = ''

export async function calendarView(root: HTMLElement, month?: string) {
  const today = new Date(), todayKey = key(today)
  const m = /^(\d{4})-(\d{2})$/.exec(month || '')
  const first = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date(today.getFullYear(), today.getMonth(), 1)
  const monthKey = first.getFullYear() + '-' + pad(first.getMonth() + 1)
  const shift = (n: number) => { const d = new Date(first.getFullYear(), first.getMonth() + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) }
  // Whole weeks, starting on the locale's first weekday (Sunday here; the grid stays 7 columns either way).
  const start = new Date(first); start.setDate(1 - first.getDay())
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0)
  const end = new Date(last); end.setDate(last.getDate() + (6 - last.getDay()))
  const days: Date[] = []
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d))
  if (!chosen || chosen.slice(0, 7) !== monthKey) chosen = todayKey.slice(0, 7) === monthKey ? todayKey : key(first)

  const title = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const weekdays = days.slice(0, 7).map(d => '<span>' + esc(d.toLocaleDateString(undefined, { weekday: 'short' })) + '</span>').join('')
  root.innerHTML = '<div class="headrow cal-head"><div><h1>Calendar</h1><p>Shoots, follow-ups and gallery dates in one place.</p></div>' +
    '<div class="cal-nav"><a class="secondary small" href="#calendar/' + shift(-1) + '" aria-label="Previous month">' + icon('left', 16) + '</a><h2 aria-live="polite">' + esc(title) + '</h2><a class="secondary small" href="#calendar/' + shift(1) + '" aria-label="Next month">' + icon('chevron', 16) + '</a>' +
    (monthKey !== todayKey.slice(0, 7) ? '<a class="plain" href="#calendar">Today</a>' : '') + '</div></div>' +
    '<div class="cal-filters" role="group" aria-label="Show on calendar">' + KINDS.map(k => '<button type="button" class="cal-filter" data-kind="' + k.id + '" aria-pressed="' + !hidden.has(k.id) + '"><i class="cal-dot ' + k.id + '"></i>' + k.label + '</button>').join('') + '</div>' +
    '<div class="cal-layout"><div class="cal-grid" aria-busy="true"><div class="cal-week" aria-hidden="true">' + weekdays + '</div><div class="cal-days" role="grid" aria-label="' + esc(title) + '"></div></div><aside class="cal-agenda" aria-live="polite"></aside></div>'

  const grid = root.querySelector<HTMLElement>('.cal-days')!, agenda = root.querySelector<HTMLElement>('.cal-agenda')!
  let events: CalEvent[] = []
  try { events = (await api<{ events: CalEvent[] }>('crm/calendar?from=' + key(start) + '&to=' + key(end))).events }
  catch (e) { root.querySelector('.cal-grid')!.removeAttribute('aria-busy'); grid.innerHTML = '<p class="quiet small-quiet cal-error">Couldn’t load the calendar. ' + esc(message(e)) + '</p>'; return }
  root.querySelector('.cal-grid')!.removeAttribute('aria-busy')

  const visible = () => events.filter(e => !hidden.has(e.kind))
  const row = (e: CalEvent) => '<li><a href="' + esc(e.href) + '" class="cal-item ' + e.kind + '"><i class="cal-dot ' + e.kind + '"></i><span><b>' + esc(e.title) + '</b><small>' + esc(KINDS.find(k => k.id === e.kind)!.label.replace(/s$/, '')) + (e.kind === 'request' ? ' · not confirmed' + (e.stage ? ', ' + esc((STAGE[e.stage] || e.stage).toLowerCase()) : '') : '') + (e.detail ? ' · ' + esc(e.detail) : '') + '</small></span></a></li>'

  const drawAgenda = () => {
    const list = visible().filter(e => e.date === chosen), d = parse(chosen)
    const heading = chosen === todayKey ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
    const later = visible().find(e => e.date > chosen)
    // On today, follow-ups that slipped past their date come first.
    const overdue = chosen === todayKey ? visible().filter(e => e.kind === 'followup' && e.date < todayKey) : []
    agenda.innerHTML = '<h2>' + esc(heading) + '</h2>' + (overdue.length ? '<p class="cal-overdue">' + icon('calendar', 14) + overdue.length + ' overdue</p><ul class="cal-list">' + overdue.map(row).join('') + '</ul>' : '') + (list.length ? '<ul class="cal-list">' + list.map(row).join('') + '</ul>'
      : '<div class="ov-calm ov-line">' + icon('check', 16) + '<p>Nothing' + (overdue.length ? ' else' : '') + ' on this day.' + (later ? ' Next: <button type="button" class="textlink" data-jump="' + later.date + '">' + esc(later.title) + ', ' + esc(parse(later.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) + '</button>' : '') + '</p></div>')
  }
  const drawGrid = () => {
    const shown = visible()
    grid.innerHTML = days.map(d => {
      const k = key(d), list = shown.filter(e => e.date === k), out = d.getMonth() !== first.getMonth()
      const name = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) + (list.length ? ', ' + list.map(e => ({ request: 'requested date: ', shoot: 'confirmed shoot: ', followup: 'follow-up: ', project: 'project date: ', expiry: 'gallery closes: ' }[e.kind]) + e.title + (e.detail ? ', ' + e.detail : '')).join('; ') : '')
      return '<button type="button" role="gridcell" class="cal-day' + (out ? ' out' : '') + (k === todayKey ? ' today' : '') + (k === chosen ? ' chosen' : '') + (k < todayKey ? ' past' : '') + '" data-day="' + k + '" aria-label="' + esc(name) + '" aria-selected="' + (k === chosen) + '" tabindex="' + (k === chosen ? 0 : -1) + '">' +
        '<span class="cal-num">' + d.getDate() + '</span>' +
        (list.length ? '<span class="cal-pills">' + list.slice(0, 3).map(e => '<span class="cal-pill ' + e.kind + '" title="' + esc(KINDS.find(k => k.id === e.kind)!.label.replace(/s$/, '') + ': ' + e.title + (e.detail ? ' · ' + e.detail : '')) + '">' + esc(cellName(e)) + '</span>').join('') + (list.length > 3 ? '<span class="cal-more">+' + (list.length - 3) + ' more</span>' : '') + '</span>' +
          '<span class="cal-dots" aria-hidden="true">' + list.slice(0, 4).map(e => '<i class="cal-dot ' + e.kind + '"></i>').join('') + '</span>' : '') +
        '</button>'
    }).join('')
  }
  const choose = (k: string, focus = false) => {
    if (k.slice(0, 7) !== monthKey) { chosen = k; location.hash = 'calendar/' + k.slice(0, 7); return }
    chosen = k; drawGrid(); drawAgenda()
    if (focus) grid.querySelector<HTMLElement>('[data-day="' + k + '"]')?.focus()
  }
  drawGrid(); drawAgenda()

  grid.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-day]'); if (b) choose(b.dataset.day!) })
  // Arrow keys move a day or a week; Home and End go to the ends of the week.
  grid.addEventListener('keydown', e => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    const d = parse(chosen)
    if (e.key in step) d.setDate(d.getDate() + step[e.key])
    else if (e.key === 'Home') d.setDate(d.getDate() - d.getDay())
    else if (e.key === 'End') d.setDate(d.getDate() + 6 - d.getDay())
    else return
    e.preventDefault(); choose(key(d), true)
  })
  agenda.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-jump]'); if (b) choose(b.dataset.jump!) })
  root.querySelector('.cal-filters')!.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-kind]'); if (!b) return
    const k = b.dataset.kind as Kind
    if (hidden.has(k)) hidden.delete(k); else hidden.add(k)
    b.setAttribute('aria-pressed', String(!hidden.has(k)))
    drawGrid(); drawAgenda()
  })
}
