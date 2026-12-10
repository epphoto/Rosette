// Analytics: the overview numbers over a longer period, plus where the work comes from and where it goes.
import { api, esc, icon, message } from './ui.ts'
import { money, otherMoney, tile, type OtherMoney, type Stats } from './overview-metrics.ts'

interface Row { name: string, count: number, value: number }
interface Source { name: string, inquiries: number, booked: number, bookedInPeriod: number, value: number }
interface Analytics {
  days: number, currency: string, other: OtherMoney[],
  funnel: { inquiries: number, open: number, booked: number, lost: number },
  pipeline: { stage: string, count: number, value: number }[],
  sources: Source[], services: Row[], lostReasons: { name: string, count: number }[],
  daysToBook: number | null
}

const PERIODS: [number, string][] = [[30, '30 days'], [90, '90 days'], [365, '12 months']]
const STAGES: Record<string, string> = { new: 'New inquiry', conversation: 'In conversation', proposal: 'Proposal sent' }
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
const pct = (a: number, b: number) => b ? Math.round(a / b * 100) + '%' : '—'
const bar = (part: number, whole: number) => '<span class="an-bar"><i style="width:' + (whole ? Math.max(part ? 2 : 0, part / whole * 100) : 0).toFixed(1) + '%"></i></span>'
const empty = (text: string, link = '') => '<div class="ov-calm ov-line">' + icon('grid', 16) + '<p>' + text + link + '</p></div>'

export async function analyticsView(root: HTMLElement, period?: string) {
  const days = PERIODS.some(([d]) => String(d) === period) ? Number(period) : 30
  const label = PERIODS.find(([d]) => d === days)![1]
  root.innerHTML = '<div class="headrow"><div><h1>Analytics</h1><p>How inquiries turn into booked work, and where they come from.</p></div>' +
    '<nav class="an-periods" aria-label="Period">' + PERIODS.map(([d, l]) => '<a href="#analytics/' + d + '" class="' + (d === days ? 'active' : '') + '"' + (d === days ? ' aria-current="page"' : '') + '>' + l + '</a>').join('') + '</nav></div>' +
    '<section class="an-section" aria-labelledby="an-numbers"><header class="an-head"><h2 id="an-numbers">Your numbers</h2><span class="subtle">Last ' + label + ', against the ' + label + ' before</span></header><div class="ov-strip" data-n="4" aria-busy="true">' + '<div class="ov-kpi ov-kpi-skel"></div>'.repeat(4) + '</div></section>' +
    '<section class="an-section" aria-label="Booked revenue chart"><div class="ov-metric" data-chart></div></section>' +
    '<div data-detail aria-busy="true"><div class="an-skel"></div></div>'

  const strip = root.querySelector<HTMLElement>('.ov-strip')!, detail = root.querySelector<HTMLElement>('[data-detail]')!
  const [stats, data] = await Promise.allSettled([api<Stats>('crm/stats?days=' + days), api<Analytics>('crm/analytics?days=' + days)])
  strip.removeAttribute('aria-busy')
  strip.innerHTML = stats.status === 'fulfilled' ? (['revenue', 'conversion', 'average', 'completed'] as const).map(id => tile(id, stats.value, false)).join('') : '<p class="quiet small-quiet">Couldn’t load your numbers. ' + esc(message(stats.reason)) + '</p>'

  detail.removeAttribute('aria-busy')
  if (data.status === 'rejected') { detail.innerHTML = '<p class="quiet small-quiet">Couldn’t load analytics. ' + esc(message(data.reason)) + '</p>'; return }
  const a = data.value, cur = (c: number) => money(c, a.currency), f = a.funnel
  const openTotal = a.pipeline.reduce((n, s) => n + s.count, 0), openValue = a.pipeline.reduce((n, s) => n + s.value, 0)
  const maxStage = Math.max(...a.pipeline.map(s => s.count), 1)
  const maxService = Math.max(...a.services.map(s => s.value), 1), maxLost = Math.max(...a.lostReasons.map(r => r.count), 1)

  const funnel = f.inquiries
    ? '<ul class="an-rows">' + ([['Booked', f.booked, 'booked'], ['Still open', f.open, 'open'], ['Lost', f.lost, 'lost']] as const).map(([l, n, c]) => '<li class="' + c + '"><span>' + l + '</span>' + bar(n, f.inquiries) + '<b>' + n + '</b><small>' + pct(n, f.inquiries) + '</small></li>').join('') + '</ul>' +
      '<p class="an-note">' + (a.daysToBook === null ? 'No bookings in this period yet.' : 'Jobs booked in this period took <b>' + (a.daysToBook < 1 ? 'under a day' : a.daysToBook + ' ' + (a.daysToBook === 1 ? 'day' : 'days')) + '</b> on average from inquiry to booking.') + '</p>'
    : empty('No inquiries in the last ' + label + '. ', '<a class="textlink" href="#crm/pipeline">Log one in Clients</a>')

  const pipeline = openTotal
    ? '<ul class="an-rows">' + a.pipeline.map(s => '<li><span>' + STAGES[s.stage] + '</span>' + bar(s.count, maxStage) + '<b>' + s.count + '</b><small>' + (s.value ? cur(s.value) : '') + '</small></li>').join('') + '</ul>' +
      '<p class="an-note"><b>' + plural(openTotal, 'open job') + '</b>' + (openValue ? ' worth ' + cur(openValue) : '') + '. <a class="textlink" href="#crm/pipeline">Open the pipeline</a></p>'
    : empty('No open jobs right now.')

  const sources = a.sources.length
    ? '<div class="an-table-wrap"><table class="an-table"><thead><tr><th scope="col">Source</th><th scope="col">Inquiries</th><th scope="col">Booked</th><th scope="col">Conversion</th><th scope="col">Booked value</th></tr></thead><tbody>' +
      a.sources.map(s => '<tr><th scope="row">' + (s.name ? esc(s.name) : '<span class="subtle">No source</span>') + '</th><td>' + s.inquiries + '</td><td>' + s.booked + '</td><td>' + pct(s.booked, s.inquiries) + '</td><td>' + (s.value ? cur(s.value) : '—') + '</td></tr>').join('') + '</tbody></table></div>' +
      '<p class="an-note">Inquiries, booked and conversion follow the inquiries that came in during the last ' + label + '. Booked value is every job booked in that time, including ones that first came in earlier.</p>' +
      (a.other.length ? '<p class="an-note">' + esc(otherMoney(a.other)) + '</p>' : '') +
      (a.sources.some(s => !s.name) ? '<p class="an-note">Add a source when you log an inquiry to see which channels book.</p>' : '')
    : empty('No inquiries in the last ' + label + '.')

  const services = a.services.length
    ? '<ul class="an-rows">' + a.services.map(s => '<li><span>' + (s.name ? esc(s.name) : 'No service') + '</span>' + bar(s.value, maxService) + '<b>' + (s.value ? cur(s.value) : '—') + '</b><small>' + plural(s.count, 'job') + '</small></li>').join('') + '</ul>'
    : empty('No jobs booked in the last ' + label + '.')
  const servicesNote = a.other.length ? '<p class="an-note">' + esc(otherMoney(a.other)) + '</p>' : ''

  const lost = a.lostReasons.length
    ? '<ul class="an-rows">' + a.lostReasons.map(r => '<li class="lost"><span>' + (r.name ? esc(r.name) : 'No reason given') + '</span>' + bar(r.count, maxLost) + '<b>' + r.count + '</b><small></small></li>').join('') + '</ul>'
    : empty('No lost jobs in the last ' + label + '.')

  // Booking-dependent views (revenue chart, booked by service) only appear once the period has a booking; until then one
  // short line says what will show up, instead of three empty panels repeating "nothing booked".
  const chartBox = root.querySelector<HTMLElement>('[data-chart]')!
  if (f.booked || a.sources.some(s => s.bookedInPeriod)) void import('./metric.tsx').then(m => m.mountBookedRevenue(chartBox, days)).catch(e => console.error('Revenue chart failed:', e))
  else chartBox.closest('section')!.hidden = true
  const waiting = [!f.booked ? 'booked revenue over time' : '', !a.services.length ? 'booked work by service' : '', !a.lostReasons.length ? 'reasons jobs were lost' : ''].filter(Boolean)
  const later = waiting.length ? '<p class="an-later">' + icon('grid', 15) + '<span>' + (f.inquiries ? 'Once ' + (f.booked ? 'more jobs are booked or lost' : 'a job is booked or lost') + ' in the last ' + label + ', you’ll also see ' : 'As inquiries come in, you’ll also see ') + waiting.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.</span></p>' : ''
  const section = (id: string, title: string, sub: string, body: string) => '<section class="an-card" aria-labelledby="an-' + id + '"><header class="an-head"><h2 id="an-' + id + '">' + title + '</h2><span class="subtle">' + sub + '</span></header>' + body + '</section>'
  const rest = [a.services.length || a.other.length ? section('services', 'Booked by service', 'Last ' + label, services + servicesNote) : '', a.lostReasons.length ? section('lost', 'Why jobs were lost', 'Inquiries in the last ' + label, lost) : ''].filter(Boolean)
  detail.innerHTML =
    '<div class="an-pair">' + section('funnel', 'Inquiries', plural(f.inquiries, 'inquiry').replace('inquirys', 'inquiries') + ' in the last ' + label, funnel) + section('pipeline', 'Open pipeline', 'Right now', pipeline) + '</div>' +
    (f.inquiries || a.sources.length ? section('sources', 'Where your work comes from', 'Inquiries in the last ' + label + ', by source', sources) : '') +
    (rest.length ? '<div class="an-pair">' + rest.join('') + '</div>' : '') + later
}
