// Booked revenue on the Studio overview: the Kokonut metric card, mounted into the overview's HTML.
import { useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import MetricCard, { type MetricPoint } from '@/components/kokonutui/metric-card'
import { api, busyForm, dialog, esc, icon, message, notify } from './ui.ts'

interface Booking { at: number, service: string, cents: number, currency: string }
interface Marker { id: string, date: string, label: string }

// The card's period buttons, and its data: twice the longest period, so each period has one before it to compare with.
// On the Overview: 7, 30 and 90 days. In Analytics the card follows the page's period (30 days, 90 days or 12 months).
const PERIODS: Record<number, number[]> = { 0: [7, 30, 90], 30: [7, 30], 90: [30, 90], 365: [30, 90, 365] }
const MAX_SEGMENTS = 4 // the card has four swatches

const dayKey = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

// Daily booked value per service, in the creator's main currency, oldest first.
function series(bookings: Booking[], start: Date, DAYS: number, currency: string) {
  // Mixed currencies can't be summed: the chart uses the studio's main currency, the same one as every other figure.
  const rows = bookings.filter(b => b.currency === currency)

  // The biggest services get their own segment; the rest share "Other".
  const byService = new Map<string, number>()
  for (const b of rows) { const s = b.service || 'Other'; byService.set(s, (byService.get(s) || 0) + b.cents) }
  const ranked = [...byService].sort((a, b) => b[1] - a[1]).map(([s]) => s)
  const named = ranked.length > MAX_SEGMENTS ? ranked.filter(s => s !== 'Other').slice(0, MAX_SEGMENTS - 1) : ranked
  const segments = ranked.length > named.length ? [...named, 'Other'] : named

  const index = new Map<string, number>()
  const data: MetricPoint[] = []
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    index.set(dayKey(d), i)
    data.push({ date: dayKey(d), parts: segments.map(() => 0) })
  }
  for (const b of rows) {
    const i = index.get(dayKey(new Date(b.at)))
    if (i === undefined) continue
    const s = segments.indexOf(b.service || 'Other')
    data[i].parts[s === -1 ? segments.length - 1 : s] += b.cents / 100
  }
  return { data, segments, currency }
}

const shortDate = (date: string) => new Date(date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

// Opens the site's own dialog; resolves with the saved marker, or null if cancelled.
function addMarkerDialog(): Promise<Marker | null> {
  return new Promise(resolve => {
    let saved: Marker | null = null
    const d = dialog('Add a chart marker', '<form class="form"><label>What happened<input name="label" required maxlength="60" placeholder="e.g. Raised prices, launched a new package"></label><label>Date<input name="date" type="date" required value="' + esc(dayKey(new Date())) + '" max="' + esc(dayKey(new Date())) + '"></label><p class="dialog-note">Markers appear on the Booked revenue chart, so you can see what changed around them.</p><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">Add marker</button></div></form>')
    d.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
    d.addEventListener('close', () => resolve(saved), { once: true })
    const f = d.querySelector('form')!
    busyForm(f, async () => {
      const v = new FormData(f)
      saved = await api<Marker>('crm/markers', 'POST', { date: v.get('date'), label: v.get('label') })
      d.close()
    })
  })
}

function BookedRevenue({ series: { data, segments, currency }, initialMarkers, periods, initial }: { series: ReturnType<typeof series>, initialMarkers: Marker[], periods: number[], initial: number }) {
  const [markers, setMarkers] = useState(initialMarkers)
  const sorted = (list: Marker[]) => [...list].sort((a, b) => a.date.localeCompare(b.date))
  const add = async () => {
    const m = await addMarkerDialog()
    if (m) { setMarkers(list => sorted([...list, m])); notify('Marker added') }
  }
  const remove = async (m: Marker) => {
    try {
      await api('crm/markers/' + m.id + '/delete', 'POST', {})
      setMarkers(list => list.filter(x => x.id !== m.id))
      // Undo puts it back as a new marker with the same date and label.
      notify('Marker removed', { label: 'Undo', run: () => { void api<Marker>('crm/markers', 'POST', { date: m.date, label: m.label }).then(r => setMarkers(list => sorted([...list, r])), e => notify(message(e))) } })
    } catch (e) { notify(message(e)) }
  }
  return <>
    <MetricCard className="max-w-none" label="Booked revenue" periods={periods} defaultPeriod={initial} segments={segments} data={data} events={markers.map(m => ({ date: m.date, label: m.label }))} currency={currency} format="currency" />
    <div className="ov-markers">
      <span className="subtle">Markers</span>
      {markers.length
        ? <ul aria-label="Chart markers">{markers.map(m =>
          <li key={m.id} className="chip"><span>{m.label}</span><small>{shortDate(m.date)}</small>
            <button type="button" className="ov-marker-remove" aria-label={'Remove marker ' + m.label} onClick={() => void remove(m)} dangerouslySetInnerHTML={{ __html: icon('close', 13) }} /></li>)}</ul>
        : <span className="subtle ov-markers-empty">Pin a price change or launch to see its effect.</span>}
      <button type="button" className="textlink" onClick={() => void add()}>Add marker</button>
    </div>
  </>
}

let root: Root | null = null
export function unmountBookedRevenue() { root?.unmount(); root = null }

export async function mountBookedRevenue(host: HTMLElement, days = 0) {
  // The overview re-renders by replacing its HTML, so drop the last card's root first.
  root?.unmount(); root = null
  const periods = PERIODS[days] || PERIODS[0], DAYS = 2 * periods[periods.length - 1]
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DAYS - 1))
  const [{ booked, currency }, { markers }] = await Promise.all([
    api<{ booked: Booking[], currency: string }>('crm/booked?from=' + start.getTime()),
    api<{ markers: Marker[] }>('crm/markers'),
  ])
  if (!host.isConnected) return
  host.hidden = false
  if (!booked.length) {
    // Nothing to chart yet: say what fills it instead of leaving a gap.
    // One compact row until there's something to chart, so Recent projects stays high on the page.
    host.innerHTML = '<div class="ov-chart-empty">' + icon('calendar', 16) + '<p><b>Booked revenue</b> charts here by day and service once you book a job with a value.</p><a class="textlink" href="#crm/pipeline">Open Clients ' + icon('arrow', 13) + '</a></div>'
    return
  }
  root = createRoot(host)
  root.render(<BookedRevenue series={series(booked, start, DAYS, currency)} initialMarkers={markers} periods={periods} initial={days || 30} />)
}
