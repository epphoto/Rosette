// Studio overview metrics: KPI tiles from the CRM plus the Booked revenue chart.
// The creator picks which ones show with the + menu; the choice is saved to the workspace.
import { api, esc, icon, message, notify } from './ui.ts'

export type WidgetId = 'revenue' | 'completed' | 'conversion' | 'average' | 'chart'
interface Period { revenue: number, priced: number, booked: number, completed: number, inquiries: number, converted: number }
export interface Stats { days: number, currency: string, current: Period, previous: Period, widgets: WidgetId[] }

export const WIDGETS: { id: WidgetId, label: string, hint: string }[] = [
  { id: 'revenue', label: 'Booked revenue', hint: 'Value of jobs booked' },
  { id: 'completed', label: 'Jobs completed', hint: 'Galleries delivered to clients' },
  { id: 'conversion', label: 'Inquiry conversion', hint: 'Inquiries that became bookings' },
  { id: 'average', label: 'Average job value', hint: 'Booked value per priced job' },
  { id: 'chart', label: 'Revenue chart', hint: 'Booked revenue by day and service' },
]

export const money = (cents: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100)
const rate = (p: Period) => p.inquiries ? p.converted / p.inquiries : null
const average = (p: Period) => p.priced ? p.revenue / p.priced : null

// The footer line under a tile: change against the period before, or why there's none.
function change(now: number | null, before: number | null, days: number, points = false) {
  const prior = 'vs prior ' + days + ' days'
  if (now === null) return '<span class="ov-delta-none">No data yet</span>'
  if (before === null || (!points && before === 0)) return '<span class="ov-delta-none">' + (now ? 'Nothing in the prior ' + days + ' days' : 'Nothing yet in the last ' + days + ' days') + '</span>'
  const diff = points ? (now - before) * 100 : (now - before) / before * 100
  if (Math.abs(diff) < 0.05) return '<span class="ov-delta flat">No change</span> ' + prior
  const up = diff > 0
  return '<span class="ov-delta ' + (up ? 'up' : 'down') + '">' + icon(up ? 'up' : 'down', 14) + Math.abs(diff).toFixed(1) + (points ? ' pts' : '%') + '</span> ' + prior
}

export function tile(id: WidgetId, s: Stats, removable = true) {
  const { current: c, previous: p, days, currency } = s
  const w = WIDGETS.find(x => x.id === id)!
  let value = '', foot = ''
  if (id === 'revenue') { value = money(c.revenue, currency); foot = change(c.revenue, p.revenue, days) }
  if (id === 'completed') { value = c.completed.toLocaleString(); foot = change(c.completed, p.completed, days) }
  if (id === 'conversion') { const r = rate(c); value = r === null ? '—' : (r * 100).toFixed(r * 100 % 1 ? 1 : 0) + '%'; foot = change(r, rate(p), days, true) }
  if (id === 'average') { const a = average(c); value = a === null ? '—' : money(Math.round(a), currency); foot = change(a, average(p), days) }
  // One cell of the shared strip: label, then the number, then how it compares (or why there's no comparison).
  return '<article class="ov-kpi" data-widget="' + id + '"><h3 title="' + esc(w.hint) + '">' + esc(w.label) + '</h3><b>' + esc(value) + '</b>' +
    '<p class="ov-kpi-foot">' + foot + '</p>' + (removable ?
    '<button type="button" class="ov-tile-remove" data-remove="' + id + '" aria-label="Remove ' + esc(w.label) + ' from overview">' + icon('close', 14) + '</button>' : '') + '</article>'
}

async function showChart(host: HTMLElement, on: boolean) {
  const m = await import('./metric.tsx')
  if (on) { host.hidden = false; await m.mountBookedRevenue(host) } else { m.unmountBookedRevenue(); host.hidden = true; host.innerHTML = '' }
}

export async function mountOverviewMetrics(section: HTMLElement) {
  const tiles = section.querySelector<HTMLElement>('[data-tiles]')!, chart = section.querySelector<HTMLElement>('[data-metric]')!
  const add = section.querySelector<HTMLButtonElement>('[data-add-metric]')!, menu = section.querySelector<HTMLElement>('[data-metric-menu]')!
  let s: Stats
  try { s = await api<Stats>('crm/stats') } catch (e) { tiles.innerHTML = '<p class="quiet small-quiet">Couldn’t load your numbers. ' + esc(message(e)) + '</p>'; tiles.removeAttribute('aria-busy'); return }
  if (!section.isConnected) return
  let shown = s.widgets
  let chartOn: boolean | null = null

  const render = () => {
    const kpis = shown.filter(id => id !== 'chart')
    tiles.innerHTML = kpis.map(id => tile(id, s)).join('')
    tiles.dataset.n = String(kpis.length)
    tiles.hidden = !kpis.length
    tiles.removeAttribute('aria-busy')
    section.querySelector<HTMLElement>('[data-metrics-empty]')!.hidden = shown.length > 0
    menu.querySelectorAll<HTMLInputElement>('input[data-pick]').forEach(i => { i.checked = shown.includes(i.value as WidgetId) })
    const wantChart = shown.includes('chart')
    if (wantChart !== chartOn) { chartOn = wantChart; void showChart(chart, wantChart) }
  }
  const save = async (next: WidgetId[], undo?: string) => {
    const before = shown
    shown = WIDGETS.map(w => w.id).filter(id => next.includes(id)); render()
    try {
      await api('crm/overview-widgets', 'POST', { widgets: shown })
      if (undo) notify(undo + ' removed', { label: 'Undo', run: () => void save(before) })
    } catch (e) { shown = before; render(); notify(message(e)) }
  }

  menu.innerHTML = '<p class="ov-menu-title" id="ov-menu-title">Show on overview</p><ul role="group" aria-labelledby="ov-menu-title">' + WIDGETS.map(w =>
    '<li><label><input type="checkbox" data-pick value="' + w.id + '"><span><b>' + esc(w.label) + '</b><small>' + esc(w.hint) + '</small></span></label></li>').join('') + '</ul>'
  menu.addEventListener('change', e => {
    const i = (e.target as Element).closest<HTMLInputElement>('input[data-pick]')
    if (!i) return
    void save(i.checked ? [...shown, i.value as WidgetId] : shown.filter(x => x !== i.value))
  })
  // Opens under the + button; Escape and clicks elsewhere close it (native popover).
  menu.addEventListener('toggle', e => {
    const open = (e as ToggleEvent).newState === 'open'
    add.setAttribute('aria-expanded', String(open))
    if (!open) return
    const r = add.getBoundingClientRect(), width = menu.offsetWidth
    menu.style.top = r.bottom + 8 + 'px'
    menu.style.left = Math.max(12, Math.min(r.right - width, innerWidth - width - 12)) + 'px'
  })
  tiles.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-remove]')
    if (!b) return
    const w = WIDGETS.find(x => x.id === b.dataset.remove)!
    void save(shown.filter(x => x !== w.id), w.label)
  })
  section.querySelector('[data-metrics-empty] button')?.addEventListener('click', () => menu.showPopover())
  render()
}
