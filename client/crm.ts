// CRM screens: overview (follow-ups first), pipeline, job detail, clients and client detail.
// All data comes from /api/crm, which scopes every read and write to the signed-in workspace.
import { api, ApiError, busyForm, confirmDialog, copyLink, dateText, dialog, esc, fieldError, icon, initials, message, notify } from './ui.ts'
import { dateState } from './booking.ts'
import { projectForm, setCrumbs } from './studio.ts'

type Money = { currency: string, cents: number, count: number }
type Next = { id: string, action: string, due: string } | null
interface Contact { id: string, client: string, name: string, email: string, phone: string, role: string }
interface Client { id: string, kind: string, name: string, email: string, phone: string, notes: string, created: number, updated: number }
interface ClientRow extends Client { contacts: Contact[], openJobs: number, jobs: number, projects: number, next: Next }
interface Job { id: string, client: string, clientName: string, contact: string, contactName: string, title: string, service: string, source: string, notes: string, inquiry: string, inquiryDate: string, value: number, currency: string, shootDate: string, stage: string, lostReason: string, project: string, bookedAt: number, created: number, updated: number, next?: Next }
interface Followup { id: string, client: string, clientName: string, opportunity: string, opportunityTitle: string, action: string, due: string, doneAt: number }
interface Activity { id: string, client: string, opportunity: string, opportunityTitle: string, kind: string, body: string, authorName: string, created: number }
interface LinkedProject { id: string, title: string, clientText: string, date: string, published: boolean, closed: boolean, token: string, updated: number }

const STAGES: [string, string][] = [['new', 'New inquiry'], ['conversation', 'In conversation'], ['proposal', 'Proposal sent'], ['booked', 'Booked'], ['lost', 'Lost']]
const stageName = (s: string) => STAGES.find(x => x[0] === s)?.[1] || s
const SERVICES = ['Brand film', 'Product launch', 'Event', 'Wedding', 'Social content', 'Real estate', 'Portrait session', 'Music video', 'Documentary', 'Other']
const SOURCES = ['Referral', 'Website', 'Instagram', 'TikTok', 'Google', 'Repeat client', 'Event or networking', 'Inquiry form', 'Other']
const ACTIONS = ['Reply to inquiry', 'Send estimate', 'Send proposal', 'Confirm shoot location', 'Check in', 'Send contract', 'Confirm shoot date']
const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD']

// ---------- dates (calendar dates in the creator's local time, like project dates) ----------
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const today = () => ymd(new Date())
function plusDays(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d) }
function nextWeekday(target: number) { const d = new Date(); const add = ((target - d.getDay() + 7) % 7) || 7; d.setDate(d.getDate() + add); return ymd(d) }
function dueLabel(due: string) {
  const t = today()
  if (due === t) return 'Today'
  if (due === plusDays(1)) return 'Tomorrow'
  return new Date(due + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(due.slice(0, 4) !== t.slice(0, 4) ? { year: 'numeric' } : {}) })
}
const dueClass = (due: string) => due < today() ? 'overdue' : due === today() ? 'today' : ''
const stamp = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// ---------- money: integer cents + currency; never shown as collected revenue ----------
const money = (cents: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100)
// Jobs with no estimate don't add a misleading $0: totals only show currencies that have a value.
const moneyList = (list: Money[]) => { const set = list.filter(m => m.cents); return set.length ? set.map(m => money(m.cents, m.currency)).join(' + ') : list.length ? '—' : money(0, 'USD') }
const valueInput = (cents: number) => cents ? (cents / 100).toFixed(cents % 100 ? 2 : 0) : ''

// ---------- small helpers ----------
// A saved value that isn't in the list (an older or custom source) stays selectable, so editing a job never drops it.
const options = (values: string[], selected = '', blank = '') => (blank ? '<option value="">' + esc(blank) + '</option>' : '') + (selected && !values.includes(selected) ? [selected, ...values] : values).map(v => '<option ' + (v === selected ? 'selected' : '') + '>' + esc(v) + '</option>').join('')
const stageOptions = (current: string) => STAGES.map(([v, l]) => '<option value="' + v + '" ' + (v === current ? 'selected' : '') + '>' + l + '</option>').join('')
async function act(button: HTMLButtonElement | null, job: () => Promise<void>) {
  if (button?.disabled) return
  if (button) button.disabled = true
  try { await job() } catch (e) { notify(message(e)); if (button) button.disabled = false }
}
const quickDates = () => '<div class="quick-dates" role="group" aria-label="Quick dates"><button type="button" class="chip" data-quick="' + today() + '">Today</button><button type="button" class="chip" data-quick="' + plusDays(1) + '">Tomorrow</button><button type="button" class="chip" data-quick="' + nextWeekday(5) + '">Friday</button><button type="button" class="chip" data-quick="' + plusDays(7) + '">Next week</button></div>'
function wireQuickDates(scope: HTMLElement, input: HTMLInputElement) {
  const chips = scope.querySelectorAll<HTMLButtonElement>('[data-quick]')
  const sync = () => chips.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.quick === input.value)))
  chips.forEach(b => b.addEventListener('click', () => { input.value = b.dataset.quick!; input.dispatchEvent(new Event('input', { bubbles: true })); sync() }))
  input.addEventListener('input', sync); sync()
}

// ---------- shell ----------
// The Pipeline page has its own sidebar tab: same actions, no client sections.
function header(root: HTMLElement, active: string, subtitle: string) {
  const board = active === 'pipeline'
  root.innerHTML = '<div class="headrow"><div><h1>' + (board ? 'Pipeline' : 'Clients') + '</h1><p>' + esc(subtitle) + '</p></div><div class="head-actions"><button class="secondary" data-inquiry-form aria-haspopup="dialog">' + icon('link', 16) + 'Inquiry form</button><button class="primary" data-add-inquiry>' + icon('plus', 16) + 'Add inquiry</button></div></div>' +
    (board ? '' : '<nav class="tabs" aria-label="Client sections">' + [['', 'Follow-ups', 'calendar'], ['clients', 'All clients', 'users']].map(([h, l, i]) => '<a href="#crm' + (h ? '/' + h : '') + '" class="' + (active === (h || 'overview') ? 'active' : '') + '" ' + (active === (h || 'overview') ? 'aria-current="page"' : '') + '>' + icon(i, 17) + l + '</a>').join('') + '</nav>') + '<div class="crm-body"></div>'
  root.querySelector('[data-add-inquiry]')!.addEventListener('click', () => inquiryForm())
  root.querySelector('[data-inquiry-form]')!.addEventListener('click', () => void formSharing())
  setCrumbs(board ? [['Pipeline', '']] : [['Clients', '#crm/clients'], [active === 'clients' ? 'All clients' : 'Follow-ups', '']], root)
  return root.querySelector<HTMLElement>('.crm-body')!
}

export async function crmView(root: HTMLElement, bits: string[], refresh: () => void) {
  const [sub = '', id = ''] = bits
  if (sub === 'job' && id) return jobView(root, id, refresh)
  if (sub === 'client' && id) return clientView(root, id, refresh)
  if (sub === 'pipeline') return pipelineView(root, refresh)
  if (sub === 'clients') return clientsView(root, refresh)
  return overviewView(root, refresh)
}

// ---------- overview ----------
type Period = 'month' | 'quarter' | 'year' | 'all'
let period: Period = (() => { try { return (localStorage.getItem('folio-crm-period') as Period) || 'month' } catch { return 'month' } })()
function periodRange(p: Period) {
  const now = new Date()
  const start = p === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : p === 'quarter' ? new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1) : p === 'year' ? new Date(now.getFullYear(), 0, 1) : new Date(0)
  const end = p === 'month' ? new Date(now.getFullYear(), now.getMonth() + 1, 1) : p === 'quarter' ? new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 + 3, 1) : p === 'year' ? new Date(now.getFullYear() + 1, 0, 1) : new Date(8.64e15)
  return { from: start.getTime(), to: end.getTime() }
}
const periodNames: Record<Period, string> = { month: 'This month', quarter: 'This quarter', year: 'This year', all: 'All time' }

function followupRow(f: Followup, showClient = true) {
  return '<li class="task"><span class="due ' + dueClass(f.due) + '">' + icon('calendar', 14) + dueLabel(f.due) + '</span>' +
    '<div class="task-main"><b>' + esc(f.action) + '</b>' + (showClient ? '<span><a href="#crm/client/' + esc(f.client) + '">' + esc(f.clientName) + '</a>' + (f.opportunity ? ' · <a href="#crm/job/' + esc(f.opportunity) + '">' + esc(f.opportunityTitle) + '</a>' : '') + '</span>' : (f.opportunity && f.opportunityTitle ? '<span><a href="#crm/job/' + esc(f.opportunity) + '">' + esc(f.opportunityTitle) + '</a></span>' : '')) + '</div>' +
    '<div class="task-actions"><button class="secondary small" data-done="' + esc(f.id) + '" aria-label="Mark “' + esc(f.action) + '” done">' + icon('check', 15) + '<span>Done</span></button><button class="plain" data-reschedule="' + esc(f.id) + '" data-due="' + esc(f.due) + '" data-action="' + esc(f.action) + '">Reschedule</button></div></li>'
}
function wireFollowups(scope: HTMLElement, refresh: () => void) {
  scope.addEventListener('click', e => {
    const done = (e.target as Element).closest<HTMLButtonElement>('[data-done]')
    if (done) void act(done, async () => { await api('crm/followups/' + done.dataset.done + '/done', 'POST', {}); notify('Follow-up done'); refresh() })
    const re = (e.target as Element).closest<HTMLButtonElement>('[data-reschedule]')
    if (re) reschedule(re.dataset.reschedule!, re.dataset.due!, re.dataset.action!, refresh)
  })
}
function reschedule(id: string, due: string, action: string, refresh: () => void) {
  const d = dialog('Reschedule follow-up', '<form class="form"><label>Next action<input name="action" required maxlength="160" list="crm-actions" value="' + esc(action) + '"></label><label>New due date<input name="due" type="date" required value="' + esc(due < today() ? today() : due) + '"></label>' + quickDates() + '<datalist id="crm-actions">' + options(ACTIONS) + '</datalist><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="plain danger push-left" data-delete>' + icon('trash', 15) + 'Delete follow-up</button><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">Save date</button></div></form>')
  const f = d.querySelector('form')!
  wireQuickDates(f, f.querySelector('[name=due]')!)
  f.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
  f.querySelector('[data-delete]')!.addEventListener('click', async () => { if (!await confirmDialog('Delete this follow-up?', '“' + esc(action) + '” will be removed. This can’t be undone.', 'Delete follow-up', true)) return; try { await api('crm/followups/' + id + '/delete', 'POST', {}); d.close(); notify('Follow-up deleted'); refresh() } catch (e) { notify(message(e)) } })
  busyForm(f, async () => { const v = new FormData(f); await api('crm/followups/' + id + '/reschedule', 'POST', { due: v.get('due'), action: v.get('action') }); d.close(); notify('Follow-up rescheduled'); refresh() })
}

async function overviewView(root: HTMLElement, refresh: () => void) {
  const range = periodRange(period)
  const data = await api<{ followups: Followup[], open: Money[], booked: Money[], closeToBooking: Job[], counts: { clients: number, opportunities: number, unlinkedProjects: number } }>('crm/overview?from=' + range.from + '&to=' + range.to)
  const body = header(root, 'overview', 'Who needs a reply and what’s close to booking.')
  const linkNotice = data.counts.unlinkedProjects ? '<p class="notice">' + icon('link', 16) + '<span>' + data.counts.unlinkedProjects + ' project' + (data.counts.unlinkedProjects === 1 ? ' isn’t' : 's aren’t') + ' linked to a client yet.</span> <a class="textlink" href="#crm/clients">Link projects</a></p>' : ''
  if (!data.counts.opportunities && !data.counts.clients) {
    body.innerHTML = '<div class="empty-project crm-empty"><div class="empty-art">' + icon('users', 37) + '</div><h2>Every booking starts as an inquiry</h2><p>Log the first message from a client. Rosette keeps the follow-up, the booking, the project and the delivered gallery together.</p><button class="primary" data-first>' + icon('plus', 16) + 'Add your first inquiry</button></div>' + linkNotice
    body.querySelector('[data-first]')!.addEventListener('click', () => inquiryForm())
    return
  }
  const t = today(), groups: [string, string, Followup[]][] = [
    ['overdue', 'Overdue', data.followups.filter(f => f.due < t)],
    ['today', 'Today', data.followups.filter(f => f.due === t)],
    ['upcoming', 'Upcoming', data.followups.filter(f => f.due > t)]]
  const openCount = data.open.reduce((n, m) => n + m.count, 0), bookedCount = data.booked.reduce((n, m) => n + m.count, 0)
  body.innerHTML =
    '<section class="crm-section" aria-labelledby="fu-title"><div class="section-title"><h2 id="fu-title">Follow-ups</h2><span class="subtle">' + data.followups.length + ' open</span></div>' +
    (data.followups.length ? groups.filter(g => g[2].length).map(([k, label, list]) => '<div class="task-group ' + k + '"><h3>' + label + ' <span>' + list.length + '</span></h3><ul class="tasks">' + list.map(f => followupRow(f)).join('') + '</ul></div>').join('')
      : '<div class="panel quiet-panel">' + icon('check', 20) + '<p>You’re caught up. No open follow-ups.</p></div>') + '</section>' +
    '<section class="crm-section" aria-labelledby="value-title"><div class="section-title"><h2 id="value-title">Pipeline value</h2><label class="period">Booked period <select data-period>' + (Object.keys(periodNames) as Period[]).map(p => '<option value="' + p + '" ' + (p === period ? 'selected' : '') + '>' + periodNames[p] + '</option>').join('') + '</select></label></div>' +
    '<div class="metrics crm-metrics"><div class="metric"><span>' + icon('columns') + 'Open pipeline · estimated</span><b>' + esc(moneyList(data.open)) + '</b><small>' + openCount + ' open job' + (openCount === 1 ? '' : 's') + ' not yet booked</small></div>' +
    '<div class="metric"><span>' + icon('check') + 'Booked · ' + periodNames[period].toLowerCase() + '</span><b>' + esc(moneyList(data.booked)) + '</b><small>' + bookedCount + ' booking' + (bookedCount === 1 ? '' : 's') + ' · estimated value, not payments collected</small></div></div></section>' +
    '<section class="crm-section" aria-labelledby="close-title"><div class="section-title"><h2 id="close-title">Close to booking</h2><a class="textlink" href="#pipeline">Open pipeline</a></div>' +
    (data.closeToBooking.length ? '<div class="job-list">' + data.closeToBooking.map(j => jobCard(j, false)).join('') + '</div>' : '<div class="panel quiet-panel"><p>No proposals out right now. Jobs you move to “Proposal sent” show up here.</p></div>') + '</section>' + linkNotice
  wireFollowups(body, refresh); wireEstimates(body, data.closeToBooking, refresh)
  body.querySelector<HTMLSelectElement>('[data-period]')!.addEventListener('change', e => {
    period = (e.target as HTMLSelectElement).value as Period
    try { localStorage.setItem('folio-crm-period', period) } catch { }
    refresh()
  })
}

// ---------- estimates ----------
// Asks what a job is worth and saves it, keeping every other job field as it is.
// Resolves with the job as saved, the job unchanged if skipped, or null if the dialog was dismissed.
function estimateDialog(job: Job, opts: { heading?: string, note?: string, submit?: string, skip?: string } = {}): Promise<Job | null> {
  return new Promise(resolve => {
    let result: Job | null = null
    const d = dialog(opts.heading || 'Estimate for “' + job.title + '”', '<form class="form">' + (opts.note ? '<p class="dialog-note">' + esc(opts.note) + '</p>' : '') +
      '<div class="field-row"><label>Estimated value<input name="value" required inputmode="decimal" placeholder="e.g. 4500" autocomplete="off" value="' + valueInput(job.value) + '"></label><label>Currency<select name="currency">' + options(CURRENCIES, job.currency || 'USD') + '</select></label></div>' +
      '<div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>' + esc(opts.skip || 'Cancel') + '</button><button class="primary" type="submit">' + esc(opts.submit || 'Save estimate') + '</button></div></form>')
    const f = d.querySelector('form')!
    f.querySelector('[data-cancel]')!.addEventListener('click', () => { if (opts.skip) result = job; d.close() })
    d.addEventListener('close', () => resolve(result), { once: true })
    busyForm(f, async () => {
      const v = new FormData(f)
      await api('crm/opportunities/' + job.id, 'PATCH', { title: job.title, service: job.service, source: job.source, notes: job.notes, shootDate: job.shootDate, value: v.get('value'), currency: v.get('currency') })
      const saved = await api<{ opportunity: Job }>('crm/opportunities/' + job.id)
      result = saved.opportunity; d.close()
    })
  })
}
function wireEstimates(scope: ParentNode, jobs: Job[], refresh: () => void) {
  scope.querySelectorAll<HTMLButtonElement>('[data-estimate]').forEach(b => b.addEventListener('click', async e => {
    e.preventDefault(); e.stopPropagation()
    const job = jobs.find(j => j.id === b.dataset.estimate)
    if (job && await estimateDialog(job)) { notify('Estimate saved'); refresh() }
  }))
}

// ---------- pipeline ----------
const shortDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
function jobCard(j: Job, withStage = true) {
  return '<article class="job-card stage-' + j.stage + '"><a class="job-link" href="#crm/job/' + esc(j.id) + '"><b>' + esc(j.title) + '</b><span>' + esc(j.clientName) + '</span></a>' +
    '<div class="job-meta">' + (j.value ? '<span class="money">' + esc(money(j.value, j.currency)) + '</span>' : j.stage === 'lost' ? '<span class="subtle">No estimate</span>' : '<button type="button" class="add-estimate" data-estimate="' + esc(j.id) + '">' + icon('plus', 13) + 'Add estimate</button>') + (() => { const st = dateState(j.stage, j.shootDate); return st === 'none' ? (j.shootDate ? '<span>' + icon('calendar', 13) + dateText(j.shootDate) + '</span>' : '') : '<span class="job-date ' + st + '">' + icon('calendar', 13) + (st === 'confirmed' ? 'Shoot ' : 'Requested ') + shortDate(j.shootDate) + '</span>' })() + (j.source ? '<span class="job-source" title="Lead source">' + esc(j.source) + '</span>' : '') + '</div>' +
    (j.next ? '<div class="job-next ' + dueClass(j.next.due) + '">' + icon('calendar', 13) + '<span>' + esc(dueLabel(j.next.due)) + ' · ' + esc(j.next.action) + '</span></div>' : '') +
    (j.project ? '<a class="job-project" href="#project/' + esc(j.project) + '/gallery">' + icon('layers', 13) + 'Project & gallery</a>' : '') + (withStage ? '<label class="stage-menu"><span class="sr-only">Stage for ' + esc(j.title) + '</span><select data-stage="' + esc(j.id) + '" data-current="' + j.stage + '">' + stageOptions(j.stage) + '</select></label>' : '<span class="status">' + stageName(j.stage) + '</span>') + '</article>'
}
async function pipelineView(root: HTMLElement, refresh: () => void) {
  const { opportunities } = await api<{ opportunities: Job[] }>('crm/opportunities')
  const body = header(root, 'pipeline', 'Every job from first inquiry to booked.')
  if (!opportunities.length) {
    body.innerHTML = '<div class="empty-project crm-empty"><div class="empty-art">' + icon('columns', 37) + '</div><h2>No jobs in the pipeline</h2><p>Inquiries you add appear here, grouped by stage.</p><button class="primary" data-first>' + icon('plus', 16) + 'Add your first inquiry</button></div>'
    body.querySelector('[data-first]')!.addEventListener('click', () => inquiryForm())
    return
  }
  body.innerHTML = '<div class="board" role="list">' + STAGES.map(([s, label]) => {
    const list = opportunities.filter(j => j.stage === s), totals = new Map<string, number>()
    list.forEach(j => totals.set(j.currency, (totals.get(j.currency) || 0) + j.value))
    return '<section class="stage-col' + (list.length ? '' : ' is-empty') + '" role="listitem" aria-label="' + label + '"><header><h2>' + label + '</h2><span class="subtle">' + list.length + ([...totals].some(([, v]) => v) ? ' · ' + [...totals].filter(([, v]) => v).map(([c, v]) => money(v, c)).join(' + ') : '') + '</span></header>' +
      (list.length ? list.map(j => jobCard(j)).join('') : '<p class="col-empty">No jobs</p>') + '</section>'
  }).join('') + '</div>'
  wireEstimates(body, opportunities, refresh)
  body.addEventListener('change', e => {
    const sel = (e.target as Element).closest<HTMLSelectElement>('[data-stage]')
    if (!sel) return
    const job = opportunities.find(j => j.id === sel.dataset.stage)!
    void moveStage(job, sel.value, sel, refresh)
  })
  // Drag a card to another column; the stage menu on each card stays as the keyboard path.
  let dragged: Job | null = null
  body.querySelectorAll<HTMLElement>('.job-card').forEach(card => {
    card.draggable = true
    card.addEventListener('dragstart', e => { dragged = opportunities.find(j => j.id === card.querySelector<HTMLSelectElement>('[data-stage]')?.dataset.stage) || null; card.classList.add('dragging'); e.dataTransfer?.setData('text/plain', '') })
    card.addEventListener('dragend', () => { card.classList.remove('dragging'); body.querySelectorAll('.drop-target').forEach(c => c.classList.remove('drop-target')) })
  })
  body.querySelectorAll<HTMLElement>('.stage-col').forEach((col, n) => {
    col.addEventListener('dragover', e => { if (!dragged) return; e.preventDefault(); col.classList.add('drop-target') })
    col.addEventListener('dragleave', () => col.classList.remove('drop-target'))
    col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('drop-target'); if (dragged) void moveStage(dragged, STAGES[n][0], null, refresh); dragged = null })
  })
}
// Booked and Lost open their own flows; cancelling puts the menu back on the current stage.
async function moveStage(job: Job, stage: string, sel: HTMLSelectElement | null, refresh: () => void) {
  const reset = () => { if (sel) sel.value = job.stage }
  if (stage === job.stage) return
  if (stage === 'booked') {
    if (job.project) { await stageRequest(job, 'booked', '', sel, refresh); return }
    bookJob(job, reset)
    return
  }
  if (job.stage === 'booked' && job.project) {
    // Un-booking keeps the project but should never happen by accident.
    if (!await confirmDialog('Move “' + job.title + '” out of Booked?', 'The job will no longer count as booked. Its project and gallery stay as they are, still linked to this job.', 'Move to ' + stageName(stage))) { reset(); return }
  }
  if (stage === 'lost') { markLost(job, reset, refresh); return }
  await stageRequest(job, stage, '', sel, refresh)
}
async function stageRequest(job: Job, stage: string, reason: string, sel: HTMLSelectElement | null, refresh: () => void) {
  if (sel) sel.disabled = true
  try {
    await api('crm/opportunities/' + job.id + '/stage', 'POST', { stage, reason })
    const back = job.stage
    notify('Moved to ' + stageName(stage), back !== 'lost' && back !== 'booked' && stage !== 'lost' ? { label: 'Undo', run: () => { void api('crm/opportunities/' + job.id + '/stage', 'POST', { stage: back, reason: '' }).then(() => { notify('Moved back to ' + stageName(back)); refresh() }).catch(e => notify(message(e))) } } : undefined)
    refresh()
  }
  catch (e) { notify(message(e)); if (sel) { sel.value = job.stage; sel.disabled = false } }
}
function markLost(job: Job, cancelled: () => void, refresh: () => void) {
  const d = dialog('Mark “' + job.title + '” lost', '<form class="form"><label>Reason <small>Optional</small><input name="reason" maxlength="400" placeholder="e.g. Went with another studio, budget moved"></label><p class="dialog-note">Its open follow-ups close with it. You can reopen this job later, and they come back.</p><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">Mark lost</button></div></form>')
  const f = d.querySelector('form')!
  let saved = false
  f.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
  d.addEventListener('close', () => { if (!saved) cancelled() }, { once: true })
  busyForm(f, async () => { await api('crm/opportunities/' + job.id + '/stage', 'POST', { stage: 'lost', reason: new FormData(f).get('reason') }); saved = true; d.close(); notify('Marked lost'); refresh() })
}
// Reuses the project form, prefilled. The server books idempotently: a retry returns the same project.
// If the client already has projects that aren't tied to a job, offer to book into one of them first.
async function bookJob(job: Job, cancelled: () => void = () => { }) {
  // Booked value feeds the overview's revenue chart, so ask once when it's missing.
  if (!job.value) {
    const priced = await estimateDialog(job, { heading: 'What is “' + job.title + '” worth?', note: 'Your booked value shows on the Studio overview’s revenue chart. You can change it later from the job.', submit: 'Save & continue', skip: 'Skip for now' })
    if (!priced) { cancelled(); return }
    job = priced
  }
  try {
    const c = await api<{ projects: LinkedProject[], unlinkedProjects: { id: string, title: string, clientText: string }[] }>('crm/clients/' + job.client)
    const name = job.clientName.trim().toLowerCase()
    const candidates = [...c.projects.map(p => ({ id: p.id, title: p.title, note: 'Linked to ' + job.clientName })), ...c.unlinkedProjects.filter(p => p.clientText.trim().toLowerCase() === name).map(p => ({ id: p.id, title: p.title, note: 'Client on project: ' + p.clientText }))]
    if (candidates.length) {
      let handled = false
      const d = dialog('Book “' + job.title + '”', '<p class="dialog-note">' + esc(job.clientName) + ' already has ' + (candidates.length === 1 ? 'a project' : candidates.length + ' projects') + '. Book into one of them, or start a new one.</p><ul class="book-choices">' + candidates.map(p => '<li><button class="book-choice" data-existing="' + esc(p.id) + '">' + icon('folder', 17) + '<span><b>' + esc(p.title) + '</b><small>' + esc(p.note) + '</small></span>' + icon('chevron', 15) + '</button></li>').join('') + '</ul><div class="dialog-actions"><button class="secondary" data-cancel>Cancel</button><button class="primary" data-new>' + icon('plus', 16) + 'Create a new project</button></div>')
      d.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
      d.querySelector('[data-new]')!.addEventListener('click', () => { handled = true; d.close(); newProjectBooking(job, cancelled) })
      d.querySelectorAll<HTMLButtonElement>('[data-existing]').forEach(b => b.addEventListener('click', () => act(b, async () => {
        const r = await api<{ project: string }>('crm/opportunities/' + job.id + '/book', 'POST', { existing: b.dataset.existing })
        handled = true; d.close(); notify('Booked into your existing project.'); location.hash = 'project/' + r.project + '/files'
      })))
      d.addEventListener('close', () => { if (!handled) cancelled() }, { once: true })
      return
    }
  } catch { /* fall through to a new project */ }
  newProjectBooking(job, cancelled)
}
function newProjectBooking(job: Job, cancelled: () => void) {
  let saved = false
  const d = projectForm(null, id => { saved = true; notify(job.stage === 'booked' ? 'Project created for this booking.' : 'Booked. Your project is ready for footage.'); location.hash = 'project/' + id + '/files' }, {
    heading: job.stage === 'booked' ? 'Create project' : 'Book & create project', button: job.stage === 'booked' ? 'Create project' : 'Book & create project',
    note: job.stage === 'booked' ? 'The new project is linked to “' + job.title + '”, which stays booked from its original date.' : 'Saving marks “' + job.title + '” as Booked and links the new project to ' + job.clientName + '.',
    prefill: { title: job.title, client: job.clientName, date: job.shootDate },
    submit: async payload => (await api<{ project: string }>('crm/opportunities/' + job.id + '/book', 'POST', payload)).project
  })
  d.addEventListener('close', () => { if (!saved) cancelled() }, { once: true })
}

// ---------- activity ----------
const activityMeta: Record<string, [string, string]> = {
  call: ['phone', 'Call'], email: ['mail', 'Email'], meeting: ['chat', 'Meeting'], note: ['note', 'Private note'],
  stage: ['columns', 'Stage changed'], booking: ['check', 'Booked'], followup: ['check', 'Follow-up done'], created: ['plus', 'Inquiry added'], project: ['link', 'Project linked']
}
function timeline(list: Activity[], showJob: boolean) {
  if (!list.length) return '<p class="quiet">No activity yet.</p>'
  return '<ol class="timeline">' + list.map(a => {
    const [ic, label] = activityMeta[a.kind] || ['note', a.kind]
    return '<li class="tl-item kind-' + esc(a.kind) + '"><span class="tl-icon">' + icon(ic, 15) + '</span><div><div class="tl-head"><b>' + label + '</b>' + (showJob && a.opportunity ? '<a href="#crm/job/' + esc(a.opportunity) + '">' + esc(a.opportunityTitle) + '</a>' : '') + '</div>' + (a.body ? '<p>' + esc(a.body) + '</p>' : '') + '<small>' + esc(a.authorName) + ' · <time datetime="' + new Date(a.created).toISOString() + '">' + stamp(a.created) + '</time></small></div></li>'
  }).join('') + '</ol>'
}
function logForm(target: { opportunity?: string, client?: string }, refresh: () => void, first = 'call') {
  const id = 'log-' + Math.random().toString(36).slice(2)
  const html = '<form class="form log-form" aria-labelledby="' + id + '"><h3 id="' + id + '">Log activity</h3><fieldset class="segmented"><legend class="sr-only">Activity type</legend>' +
    [['call', 'Call', 'phone'], ['email', 'Email', 'mail'], ['meeting', 'Meeting', 'chat'], ['note', 'Note', 'note']].map(([v, l, i]) => '<label><input type="radio" name="kind" value="' + v + '" ' + (v === first ? 'checked' : '') + '><span>' + icon(i, 15) + l + '</span></label>').join('') +
    '</fieldset><label>What happened? <small data-hint>Optional for calls, emails and meetings</small><textarea name="body" data-error="Write a few words about what happened." rows="3" maxlength="4000" placeholder="e.g. Talked through shot list, they want a 60-second cut"></textarea></label><div class="form-error" role="alert"></div><button class="secondary" type="submit">Save to history</button></form>'
  return {
    html, wire(scope: HTMLElement) {
      const f = scope.querySelector<HTMLFormElement>('.log-form')!
      const hint = f.querySelector<HTMLElement>('[data-hint]')!, text = f.querySelector<HTMLTextAreaElement>('[name=body]')!
      f.addEventListener('change', () => { const note = (new FormData(f).get('kind')) === 'note'; text.required = note; hint.textContent = note ? 'Private, only your workspace sees notes' : 'Optional for calls, emails and meetings' })
      busyForm(f, async () => { const v = new FormData(f); await api('crm/activities', 'POST', { ...target, kind: v.get('kind'), body: v.get('body') }); notify('Saved to history'); refresh() })
    }
  }
}
function followupForm(target: { opportunity?: string, client?: string }, refresh: () => void) {
  const html = '<details class="add-followup"><summary class="plain">' + icon('plus', 15) + 'Add follow-up</summary><form class="form followup-form"><div class="field-row"><label>Next action<input name="action" required maxlength="160" list="crm-actions" placeholder="e.g. Send estimate"></label><label>Due<input name="due" type="date" required value="' + plusDays(1) + '"></label></div>' + quickDates() + '<datalist id="crm-actions">' + options(ACTIONS) + '</datalist><div class="form-error" role="alert"></div><button class="secondary" type="submit">' + icon('plus', 15) + 'Add follow-up</button></form></details>'
  return {
    html, wire(scope: HTMLElement) {
      const f = scope.querySelector<HTMLFormElement>('.followup-form')!
      wireQuickDates(f, f.querySelector('[name=due]')!)
      busyForm(f, async () => { const v = new FormData(f); await api('crm/followups', 'POST', { ...target, action: v.get('action'), due: v.get('due') }); notify('Follow-up added'); refresh() })
    }
  }
}
function followupPanel(list: Followup[], showClient: boolean) {
  const open = list.filter(f => !f.doneAt)
  return '<h2>Next follow-up</h2>' + (open.length ? '<ul class="tasks compact">' + open.map(f => followupRow(f, showClient)).join('') + '</ul>' : '<p class="quiet small-quiet">Nothing scheduled.</p>')
}
const galleryState = (p: LinkedProject) => p.closed ? '<span class="status closed">Gallery closed</span>'
  : p.published
  ? '<span class="status live">Gallery published</span><a class="textlink" href="/g/' + esc(p.token) + '" target="_blank" rel="noopener">Open client link</a>'
  : '<span class="status">Gallery not published</span>'
function projectCard(p: LinkedProject) {
  return '<div class="linked-project"><div><a href="#project/' + esc(p.id) + '/files"><b>' + esc(p.title) + '</b></a><small>' + (p.date ? dateText(p.date) : 'No date') + (p.clientText ? ' · ' + esc(p.clientText) : '') + '</small></div><div class="gallery-state">' + galleryState(p) + '<a class="textlink" href="#project/' + esc(p.id) + '/gallery">Gallery builder</a></div></div>'
}

// ---------- job detail ----------
// A new inquiry opens on what the prospect asked for and how to answer it: their message, who they are, the date they
// asked about and where they found the studio, with Reply by email beside it. History and booking follow. Opening an
// email app proves nothing was sent, so replying is logged by the creator, and the follow-up is completed separately.
function inquiryPanel(j: Job, contact: Contact | undefined, studio: string, task?: Followup) {
  const first = (contact?.name || '').split(' ')[0]
  // The same date the Pipeline card and Calendar show: the job's date, requested until the job is booked.
  const asked = dateState(j.stage, j.shootDate) === 'requested' ? j.shootDate : (j.stage === 'booked' ? '' : j.inquiryDate)
  const quote = j.inquiry ? '\n\n---\nYou wrote:\n' + j.inquiry.split('\n').map(l => '> ' + l).join('\n') : ''
  const mail = contact?.email ? 'mailto:' + encodeURIComponent(contact.email) + '?subject=' + encodeURIComponent('Re: your inquiry' + (j.service ? ' about ' + j.service.toLowerCase() : '') + (studio ? ' · ' + studio : '')) + '&body=' + encodeURIComponent('Hi' + (first ? ' ' + first : '') + ',\n\nThanks for reaching out' + (asked ? ' about ' + dateText(asked) : '') + '.\n\n' + quote) : ''
  const received = new Date(j.created).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  return '<section class="panel inquiry-panel" aria-labelledby="inquiry-title"><div class="panel-head"><h2 id="inquiry-title">' + (j.inquiry ? 'Their inquiry' : 'Inquiry') + '</h2><small class="subtle">Received ' + esc(received) + (j.source ? ' · via ' + esc(j.source) : '') + '</small></div>' +
    (j.inquiry ? '<blockquote class="inquiry-message"><p class="pre">' + esc(j.inquiry) + '</p><small>Sent' + (contact ? ' by ' + esc(contact.name) : '') + ' through your inquiry form</small></blockquote>' : '<p class="quiet small-quiet">Added by you' + (j.notes ? '. Your notes are under Details.' : ', with no message from the client.') + '</p>') +
    '<dl class="inquiry-facts"><div><dt>Contact</dt><dd>' + (contact ? esc(contact.name) + (contact.email ? ' · <a href="mailto:' + esc(contact.email) + '">' + esc(contact.email) + '</a>' : '') + (contact.phone ? ' · <a href="tel:' + esc(contact.phone) + '">' + esc(contact.phone) + '</a>' : '') : '<span class="subtle">No contact</span>') + '</dd></div>' +
    '<div><dt>' + (j.stage === 'booked' ? 'Shoot date' : 'Requested date') + '</dt><dd>' + (j.stage === 'booked' && j.shootDate ? esc(dateText(j.shootDate)) + ' <span class="date-tag confirmed">Confirmed</span>' : asked ? esc(dateText(asked)) + ' <span class="date-tag requested">Requested, not confirmed</span>' : '<span class="subtle">No date given</span>') + '</dd></div>' +
    '<div><dt>Source</dt><dd>' + (j.source ? esc(j.source) : '<span class="subtle">Not set</span>') + '</dd></div></dl>' +
    '<div class="inquiry-actions">' + (mail ? '<a class="primary" href="' + esc(mail) + '" data-reply>' + icon('mail', 16) + 'Reply by email</a>' : '<button type="button" class="primary" data-add-email>' + icon('mail', 16) + (contact ? 'Add ' + esc(first || 'their') + '’s email to reply' : 'Add a contact email to reply') + '</button>') + (task ? '<button type="button" class="secondary" data-reply-done="' + esc(task.id) + '">' + icon('check', 16) + 'Log reply and complete follow-up</button>' : '<button type="button" class="secondary" data-log-reply>' + icon('check', 16) + 'Log your reply</button>') + '</div>' +
    '<p class="inquiry-note subtle">' + (task ? 'Opening your email app doesn’t mark this answered. Once your reply is sent, log it: that also completes “' + esc(task.action) + '” (' + esc(dueLabel(task.due).toLowerCase()) + '). <button type="button" class="inline-link" data-log-reply>Log without completing it</button>' : 'Opening your email app doesn’t mark this answered. After you send your reply, log it here.') + '</p></section>'
}
async function jobView(root: HTMLElement, id: string, refresh: () => void) {
  const d = await api<{ opportunity: Job, client: Client, contacts: Contact[], followups: Followup[], activities: Activity[], project: LinkedProject | null }>('crm/opportunities/' + encodeURIComponent(id))
  const j = d.opportunity, contact = d.contacts.find(k => k.id === j.contact)
  const early = j.stage === 'new' || j.stage === 'conversation'
  const log = logForm({ opportunity: j.id }, refresh, early ? 'email' : 'call'), fu = followupForm({ opportunity: j.id }, refresh)
  const canBook = !j.project && j.stage !== 'lost'
  const studio = document.querySelector('.workspace-name b')?.textContent?.trim() || ''
  const showInquiry = early || !!j.inquiry
  // The reply task the combined action completes: the earliest open "Reply…" follow-up on this job, named on the button's note.
  const replyTask = d.followups.filter(f => !f.doneAt && /^reply/i.test(f.action)).sort((a, b) => a.due.localeCompare(b.due))[0]
  // Booking grows more prominent as the job gets closer to it: secondary while the inquiry is new, primary from Proposal sent.
  // A booked job without a project (its project was deleted) only needs a new project; it stays booked as it was.
  const book = canBook ? '<button class="' + (early ? 'secondary' : 'primary') + '" data-book>' + icon(j.stage === 'booked' ? 'plus' : 'check', 16) + (j.stage === 'booked' ? 'Create project' : 'Book & create project') + '</button>' : ''
  root.innerHTML = '<div class="project-back"><a href="#pipeline">' + icon('columns', 15) + 'Pipeline</a></div>' +
    '<div class="headrow"><div><h1>' + esc(j.title) + '</h1><p class="job-facts"><a href="#crm/client/' + esc(j.client) + '">' + esc(d.client.name) + '</a> · ' + [j.value ? money(j.value, j.currency) + ' estimated' : 'No estimate yet', !showInquiry && j.shootDate ? (dateState(j.stage, j.shootDate) === 'confirmed' ? 'Shoot ' : 'Requested ') + dateText(j.shootDate) : '', j.service, !showInquiry && j.source ? 'via ' + j.source : ''].filter(Boolean).map(esc).join(' · ') + '</p></div>' +
    '<div class="head-actions">' + book + (j.project ? '<a class="secondary" href="#project/' + esc(j.project) + '/files">' + icon('folder', 16) + 'Open project</a>' : '') + '<label class="stage-menu big-stage"><span>Stage</span><select data-stage-select>' + stageOptions(j.stage) + '</select></label>' +
    '<details class="job-menu"><summary class="secondary" aria-label="Job actions">' + icon('more', 16) + '<span>Job actions</span></summary><div class="job-menu-list">' + (j.stage !== 'lost' ? '<button type="button" class="plain" data-lost>Mark lost…</button>' : '') + '<button type="button" class="plain danger" data-delete-job>' + icon('trash', 14) + 'Delete job…</button></div></details></div></div>' +
    (j.stage === 'lost' ? '<div class="notice lost-banner">' + icon('flag', 16) + '<span>Marked lost' + (j.lostReason ? ' · ' + esc(j.lostReason) : '') + '</span><button class="secondary small" data-reopen>Reopen job</button></div>' : '') +
    '<div class="crm-grid job-grid"><div class="crm-main">' + (showInquiry ? inquiryPanel(j, contact, studio, replyTask) : '') +
    '<section class="panel activity-panel"><h2>Activity</h2>' + log.html + timeline(d.activities, false) + '</section></div>' +
    // The next follow-up sits at the top of the side column, in the first screen next to the inquiry (on phones it follows the inquiry).
    '<aside class="crm-side"><section class="panel next-panel">' + followupPanel(d.followups, false) + fu.html + '</section>' +
    '<section class="panel project-panel"><h2>Project & gallery</h2>' + (d.project ? projectCard(d.project) : '<p class="quiet small-quiet">' + (d.opportunity.stage === 'booked' ? 'This job is booked but has no project. Create one to upload files and build its gallery.' : canBook ? 'Book this job to create its project.' : 'No linked project.') + '</p>') + '</section>' +
    '<section class="panel details"><div class="panel-head"><h2>Details</h2><button class="plain" data-edit>Edit</button></div><dl>' +
    '<dt>Client</dt><dd><a href="#crm/client/' + esc(j.client) + '">' + esc(d.client.name) + '</a></dd>' +
    (showInquiry ? '' : '<dt>Contact</dt><dd>' + (contact ? esc(contact.name) + (contact.role ? '<small>' + esc(contact.role) + '</small>' : '') + (contact.email ? '<a href="mailto:' + esc(contact.email) + '">' + esc(contact.email) + '</a>' : '') + (contact.phone ? '<a href="tel:' + esc(contact.phone) + '">' + esc(contact.phone) + '</a>' : '') : '<span class="subtle">None</span>') + '</dd>' +
    '<dt>Source</dt><dd>' + (j.source ? esc(j.source) : '<span class="subtle">Not set</span>') + '</dd>' +
    '<dt>Received</dt><dd>' + esc(new Date(j.created).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</dd>') +
    (j.service ? '<dt>Service</dt><dd>' + esc(j.service) + '</dd>' : '') +
    // Notes are the creator's own. On older form inquiries they started as a copy of the message; that copy isn't shown twice.
    (j.notes && j.notes !== j.inquiry ? '<dt>Your notes</dt><dd class="pre">' + esc(j.notes) + '</dd>' : '') + '</dl>' +
    '</section></aside></div>'
  setCrumbs([['Pipeline', '#pipeline'], [j.title, '']], root)
  log.wire(root); fu.wire(root); wireFollowups(root.querySelector('.next-panel')!, refresh)
  root.querySelector('[data-add-email]')?.addEventListener('click', () => contactForm(j.client, contact || null, refresh))
  root.querySelector<HTMLButtonElement>('[data-reply-done]')?.addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement
    if (!replyTask || !await confirmDialog('Log your reply and complete the follow-up?', 'Rosette records an email reply' + (contact ? ' to ' + contact.name : '') + ' in this job’s activity and marks “' + replyTask.action + '” (' + dueLabel(replyTask.due).toLowerCase() + ') done. Only do this once your email is sent.', 'Log reply and complete')) return
    // One key per confirmed reply: a retry after a dropped connection sends the same key, so nothing is logged twice.
    const key = crypto.randomUUID()
    await act(b, async () => {
      try { await api('crm/followups/' + replyTask.id + '/reply', 'POST', { key }) }
      catch (err) { if (!(err instanceof ApiError) || err.status >= 500) await api('crm/followups/' + replyTask.id + '/reply', 'POST', { key }); else throw err }
      notify('Reply logged and follow-up completed'); refresh()
    })
  })
  root.querySelector('[data-log-reply]')?.addEventListener('click', () => {
    const f = root.querySelector<HTMLFormElement>('.log-form')!
    f.querySelector<HTMLInputElement>('[name=kind][value=email]')!.checked = true
    f.dispatchEvent(new Event('change'))
    const text = f.querySelector<HTMLTextAreaElement>('[name=body]')!
    if (!text.value) text.value = 'Replied to their inquiry by email.'
    f.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    text.focus({ preventScroll: true }); text.select()
  })
  root.querySelector('[data-delete-job]')!.addEventListener('click', async () => { if (!await confirmDialog('Delete “' + j.title + '”?', 'This permanently deletes the job, its history and follow-ups.' + (j.project ? ' Its project and gallery are kept.' : '') + ' This can’t be undone.', 'Delete job', true)) return; try { await api('crm/opportunities/' + j.id + '/delete', 'POST', {}); notify('Job deleted'); location.hash = 'crm/client/' + j.client } catch (e) { notify(message(e)) } })
  root.querySelector('[data-book]')?.addEventListener('click', () => bookJob(j))
  root.querySelector('[data-reopen]')?.addEventListener('click', e => act(e.currentTarget as HTMLButtonElement, async () => { await api('crm/opportunities/' + j.id + '/reopen', 'POST', {}); notify('Job reopened'); refresh() }))
  root.querySelector('[data-lost]')?.addEventListener('click', () => markLost(j, () => { }, refresh))
  const sel = root.querySelector<HTMLSelectElement>('[data-stage-select]')!
  sel.addEventListener('change', () => moveStage(j, sel.value, sel, refresh))
  root.querySelector('[data-edit]')!.addEventListener('click', () => editJob(j, d.contacts, refresh))
}
function editJob(j: Job, contacts: Contact[], refresh: () => void) {
  const d = dialog('Edit job', '<form class="form"><label>Job title<input name="title" required maxlength="160" value="' + esc(j.title) + '"></label>' +
    '<label>Primary contact<select name="contact"><option value="">No contact</option>' + contacts.map(k => '<option value="' + esc(k.id) + '" ' + (k.id === j.contact ? 'selected' : '') + '>' + esc(k.name) + (k.email ? ' · ' + esc(k.email) : '') + '</option>').join('') + '</select></label>' +
    '<div class="field-row"><label>Estimated value<input name="value" inputmode="decimal" value="' + valueInput(j.value) + '" placeholder="0"></label><label>Currency<select name="currency">' + options(CURRENCIES, j.currency) + '</select></label></div>' +
    '<div class="field-row"><label>Shoot date<input name="shootDate" type="date" value="' + esc(j.shootDate) + '"></label><label>Service type<select name="service">' + options(SERVICES, j.service, 'Choose…') + '</select></label></div>' +
    '<label>Lead source<select name="source">' + options(SOURCES, j.source, 'Choose…') + '</select></label><label>Notes<textarea name="notes" rows="3" maxlength="4000">' + esc(j.notes) + '</textarea></label><div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">Save job</button></div></form>')
  const f = d.querySelector('form')!
  f.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
  busyForm(f, async () => { await api('crm/opportunities/' + j.id, 'PATCH', Object.fromEntries(new FormData(f))); d.close(); notify('Job saved'); refresh() })
}

// ---------- clients ----------
let clientSearch = ''
async function clientsView(root: HTMLElement, refresh: () => void) {
  const [{ clients }, links] = await Promise.all([
    api<{ clients: ClientRow[] }>('crm/clients' + (clientSearch ? '?q=' + encodeURIComponent(clientSearch) : '')),
    api<{ projects: { id: string, title: string, clientText: string, date: string, matches: { id: string, name: string }[] }[], clients: { id: string, name: string }[] }>('crm/link-suggestions')])
  const body = header(root, 'clients', 'Companies and people you work with, and everything you’ve made for them.')
  const linkPanel = links.projects.length ? '<section class="panel link-panel" aria-labelledby="link-title"><div class="panel-head"><h2 id="link-title">Link older projects</h2><span class="subtle">' + links.projects.length + ' unlinked</span></div><p class="small-quiet">These projects only have a client name typed in. Link each one to a client record. The name on the project stays as it is.</p><ul class="link-rows">' +
    links.projects.map(p => {
      const one = p.matches.length === 1, many = p.matches.length > 1
      return '<li class="link-row" data-project="' + esc(p.id) + '"><div><b>' + esc(p.title) + '</b><small>Client on project: “' + esc(p.clientText) + '”' + (many ? ' · ' + p.matches.length + ' clients share this name. Choose one.' : '') + '</small></div><div class="link-actions">' +
        (one ? '<button class="secondary small" data-link-to="' + esc(p.matches[0].id) + '">Link to ' + esc(p.matches[0].name) + '</button>' : '') +
        '<label class="sr-only" for="pick-' + esc(p.id) + '">Choose a client for ' + esc(p.title) + '</label><select id="pick-' + esc(p.id) + '" data-pick>' + '<option value="">' + (many ? 'Choose which client…' : one ? 'Or another client…' : 'Link to a client…') + '</option>' + (many ? p.matches : links.clients).map(c => '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>').join('') + '</select>' +
        (!one && !many ? '<button class="plain" data-create-from>Create “' + esc(p.clientText) + '”</button>' : '') + '</div></li>'
    }).join('') + '</ul></section>' : ''
  body.innerHTML = '<div class="filter-row client-tools"><div class="searchbox">' + icon('search') + '<input type="search" data-client-search value="' + esc(clientSearch) + '" placeholder="Search name, company or email…" aria-label="Search clients by name, company or contact email"></div><button class="secondary" data-new-client>' + icon('plus', 16) + 'Add client</button></div>' +
    (clients.length ? '<ul class="client-list">' + clients.map(c => {
      const primary = c.contacts[0]
      return '<li><a class="client-row" href="#crm/client/' + esc(c.id) + '"><span class="client-avatar" aria-hidden="true">' + esc(c.name.trim().slice(0, 1).toUpperCase()) + '</span><div class="client-name"><b>' + esc(c.name) + '</b><small>' + (c.kind === 'individual' ? 'Individual' : 'Company') + (primary ? ' · ' + esc(primary.name) + (primary.email ? ' · ' + esc(primary.email) : '') : c.email ? ' · ' + esc(c.email) : '') + '</small></div>' +
        '<span class="client-stat"><b>' + c.openJobs + '</b><small>open job' + (c.openJobs === 1 ? '' : 's') + '</small></span><span class="client-stat"><b>' + c.projects + '</b><small>project' + (c.projects === 1 ? '' : 's') + '</small></span>' +
        '<span class="client-next ' + (c.next ? dueClass(c.next.due) : '') + '">' + (c.next ? icon('calendar', 13) + esc(dueLabel(c.next.due)) + '<small>' + esc(c.next.action) + '</small>' : '<small>No follow-up</small>') + '</span></a></li>'
    }).join('') + '</ul>' : '<div class="panel quiet-panel"><p>' + (clientSearch ? 'No clients match “' + esc(clientSearch) + '”.' : 'No clients yet. Add an inquiry or a client to start.') + '</p></div>') + linkPanel
  const search = body.querySelector<HTMLInputElement>('[data-client-search]')!
  let timer = 0
  search.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(async () => { clientSearch = search.value.trim(); await clientsView(root, refresh); const s = root.querySelector<HTMLInputElement>('[data-client-search]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length) } }, 250) })
  body.querySelector('[data-new-client]')!.addEventListener('click', () => clientForm(null, refresh))
  body.querySelector('.link-panel')?.addEventListener('click', e => {
    const row = (e.target as Element).closest<HTMLElement>('[data-project]'); if (!row) return
    const to = (e.target as Element).closest<HTMLButtonElement>('[data-link-to]'), create = (e.target as Element).closest<HTMLButtonElement>('[data-create-from]')
    if (to) void act(to, async () => { await api('crm/projects/' + row.dataset.project + '/link', 'POST', { client: to.dataset.linkTo }); notify('Project linked'); refresh() })
    if (create) void act(create, async () => { await api('crm/projects/' + row.dataset.project + '/link', 'POST', { create: true }); notify('Client created and project linked'); refresh() })
  })
  body.querySelector('.link-panel')?.addEventListener('change', e => {
    const sel = (e.target as Element).closest<HTMLSelectElement>('[data-pick]'), row = sel?.closest<HTMLElement>('[data-project]')
    if (!sel || !row || !sel.value) return
    sel.disabled = true
    api('crm/projects/' + row.dataset.project + '/link', 'POST', { client: sel.value }).then(() => { notify('Project linked'); refresh() }).catch(err => { notify(message(err)); sel.disabled = false; sel.value = '' })
  })
}
function clientForm(c: Client | null, refresh: () => void) {
  const d = dialog(c ? 'Edit client' : 'Add client', '<form class="form"><fieldset class="segmented"><legend>Client type</legend><label><input type="radio" name="kind" value="company" ' + (c?.kind !== 'individual' ? 'checked' : '') + '><span>Company</span></label><label><input type="radio" name="kind" value="individual" ' + (c?.kind === 'individual' ? 'checked' : '') + '><span>Individual</span></label></fieldset>' +
    '<label>Name<input name="name" required maxlength="160" value="' + esc(c?.name) + '" placeholder="Company or person"></label><div class="field-row"><label>Email<input name="email" type="email" maxlength="254" value="' + esc(c?.email) + '"></label><label>Phone<input name="phone" type="tel" maxlength="40" value="' + esc(c?.phone) + '"></label></div><label>Private notes<textarea name="notes" rows="3" maxlength="4000">' + esc(c?.notes) + '</textarea></label><div class="form-error" role="alert"></div><div class="dialog-actions">' + (c ? '<button type="button" class="plain danger push-left" data-delete>' + icon('trash', 15) + 'Delete client</button>' : '') + '<button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">' + (c ? 'Save client' : 'Add client') + '</button></div></form>')
  const f = d.querySelector('form')!
  f.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
  f.querySelector('[data-delete]')?.addEventListener('click', async () => { if (!await confirmDialog('Delete ' + c!.name + '?', 'This permanently deletes the client with its contacts, jobs, history and follow-ups. Projects and galleries are kept but unlinked. This can’t be undone.', 'Delete client', true)) return; try { await api('crm/clients/' + c!.id + '/delete', 'POST', {}); d.close(); notify('Client deleted'); location.hash = 'crm/clients' } catch (e) { notify(message(e)) } })
  busyForm(f, async () => {
    const v = Object.fromEntries(new FormData(f))
    if (c) { await api('crm/clients/' + c.id, 'PATCH', v); d.close(); notify('Client saved'); refresh() }
    else { const r = await api<{ id: string }>('crm/clients', 'POST', v); d.close(); notify('Client added'); location.hash = 'crm/client/' + r.id }
  })
}
function contactForm(client: string, k: Contact | null, refresh: () => void) {
  const d = dialog(k ? 'Edit contact' : 'Add contact', '<form class="form"><label>Name<input name="name" required maxlength="160" value="' + esc(k?.name) + '"></label><label>Role <small>Optional</small><input name="role" maxlength="120" value="' + esc(k?.role) + '" placeholder="e.g. Marketing Director"></label><div class="field-row"><label>Email<input name="email" type="email" maxlength="254" value="' + esc(k?.email) + '"></label><label>Phone<input name="phone" type="tel" maxlength="40" value="' + esc(k?.phone) + '"></label></div><div class="form-error" role="alert"></div><div class="dialog-actions">' + (k ? '<button type="button" class="plain danger push-left" data-delete>' + icon('trash', 15) + 'Delete contact</button>' : '') + '<button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">' + (k ? 'Save contact' : 'Add contact') + '</button></div></form>')
  const f = d.querySelector('form')!
  f.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
  f.querySelector('[data-delete]')?.addEventListener('click', async () => { if (!await confirmDialog('Delete ' + k!.name + '?', 'The contact is removed from this client and from any job that used it. This can’t be undone.', 'Delete contact', true)) return; try { await api('crm/contacts/' + k!.id + '/delete', 'POST', {}); d.close(); notify('Contact deleted'); refresh() } catch (e) { notify(message(e)) } })
  busyForm(f, async () => {
    const v = Object.fromEntries(new FormData(f))
    await api(k ? 'crm/contacts/' + k.id : 'crm/clients/' + client + '/contacts', k ? 'PATCH' : 'POST', v); d.close(); notify(k ? 'Contact saved' : 'Contact added'); refresh()
  })
}

async function clientView(root: HTMLElement, id: string, refresh: () => void) {
  const d = await api<{ client: Client, contacts: Contact[], opportunities: Job[], projects: LinkedProject[], followups: Followup[], activities: Activity[], unlinkedProjects: { id: string, title: string, clientText: string }[] }>('crm/clients/' + encodeURIComponent(id))
  const c = d.client, open = d.opportunities.filter(j => ['new', 'conversation', 'proposal'].includes(j.stage)), past = d.opportunities.filter(j => !open.includes(j))
  const log = logForm({ client: c.id }, refresh), fu = followupForm({ client: c.id }, refresh)
  root.innerHTML = '<div class="project-back"><a href="#crm/clients">' + icon('users', 15) + 'Clients</a></div>' +
    '<div class="headrow"><div><h1>' + esc(c.name) + '</h1><p>' + [(c.kind === 'individual' ? 'Individual client' : 'Company'), d.contacts.length + ' contact' + (d.contacts.length === 1 ? '' : 's'), d.opportunities.length + ' job' + (d.opportunities.length === 1 ? '' : 's'), d.projects.length + ' project' + (d.projects.length === 1 ? '' : 's')].join(' · ') + '</p></div>' +
    '<div class="head-actions"><button class="primary" data-inquiry>' + icon('plus', 16) + 'Add inquiry</button><button class="secondary" data-edit>' + icon('edit', 16) + 'Edit</button></div></div>' +
    '<div class="crm-grid"><div class="crm-main">' +
    '<section class="panel"><div class="panel-head"><h2>Open jobs</h2><span class="subtle">' + open.length + '</span></div>' + (open.length ? '<div class="job-list">' + open.map(j => jobCard(j, false)).join('') + '</div>' : '<p class="quiet small-quiet">No open jobs.</p>') + '</section>' +
    '<section class="panel"><div class="panel-head"><h2>Projects & galleries</h2><span class="subtle">' + d.projects.length + '</span></div>' + (d.projects.length ? d.projects.map(projectCard).join('') : '<p class="quiet small-quiet">No projects yet. Booking a job creates one.</p>') +
    (d.unlinkedProjects.length ? '<form class="link-existing"><label for="link-' + esc(c.id) + '">Link an existing project</label><div class="field-row"><select id="link-' + esc(c.id) + '" name="project" required><option value="">Choose a project…</option>' + d.unlinkedProjects.map(p => '<option value="' + esc(p.id) + '">' + esc(p.title) + ' · ' + esc(p.clientText) + '</option>').join('') + '</select><button class="secondary" type="submit">Link</button></div><div class="form-error" role="alert"></div></form>' : '') + '</section>' +
    (past.length ? '<section class="panel"><div class="panel-head"><h2>Booked & lost</h2><span class="subtle">' + past.length + '</span></div><div class="job-list">' + past.map(j => jobCard(j, false)).join('') + '</div></section>' : '') +
    log.html + '<section class="panel"><h2>History</h2>' + timeline(d.activities, true) + '</section></div>' +
    '<aside class="crm-side"><section class="panel next-panel">' + followupPanel(d.followups, false) + fu.html + '</section>' +
    '<section class="panel contacts"><div class="panel-head"><h2>Contacts</h2><button class="plain" data-add-contact>' + icon('plus', 15) + 'Add</button></div>' +
    (d.contacts.length ? '<ul class="contact-list">' + d.contacts.map(k => '<li><div><b>' + esc(k.name) + '</b>' + (k.role ? '<small>' + esc(k.role) + '</small>' : '') + (k.email ? '<a href="mailto:' + esc(k.email) + '">' + esc(k.email) + '</a>' : '') + (k.phone ? '<a href="tel:' + esc(k.phone) + '">' + esc(k.phone) + '</a>' : '') + '</div><button class="icon" data-edit-contact="' + esc(k.id) + '" aria-label="Edit ' + esc(k.name) + '">' + icon('edit', 15) + '</button></li>').join('') + '</ul>' : '<p class="quiet small-quiet">No contacts yet.</p>') +
    (c.email || c.phone ? '<p class="client-direct">' + (c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>' : '') + (c.phone ? '<a href="tel:' + esc(c.phone) + '">' + esc(c.phone) + '</a>' : '') + '</p>' : '') +
    (c.notes ? '<h3>Private notes</h3><p class="pre">' + esc(c.notes) + '</p>' : '') + '</section></aside></div>'
  setCrumbs([['Clients', '#crm'], ['All clients', '#crm/clients'], [c.name, '']], root)
  log.wire(root); fu.wire(root); wireFollowups(root.querySelector('.next-panel')!, refresh); wireEstimates(root, d.opportunities, refresh)
  root.querySelector('[data-inquiry]')!.addEventListener('click', () => inquiryForm({ id: c.id, name: c.name, contacts: d.contacts }))
  root.querySelector('[data-edit]')!.addEventListener('click', () => clientForm(c, refresh))
  root.querySelector('[data-add-contact]')!.addEventListener('click', () => contactForm(c.id, null, refresh))
  root.querySelectorAll<HTMLButtonElement>('[data-edit-contact]').forEach(b => b.addEventListener('click', () => contactForm(c.id, d.contacts.find(k => k.id === b.dataset.editContact)!, refresh)))
  const link = root.querySelector<HTMLFormElement>('.link-existing')
  if (link) busyForm(link, async () => { await api('crm/projects/' + new FormData(link).get('project') + '/link', 'POST', { client: c.id }); notify('Project linked'); refresh() })
}

// ---------- add inquiry ----------
// One form: choose or create the client, choose or create the contact, then the job and first follow-up.
type Picked = { id: string, name: string, contacts: Contact[] }
// ---------- shareable inquiry form ----------
// One stable link per studio; ?source= records where it was placed (Instagram bio, website, or anywhere else).
const PLACES: [string, string, string][] = [['instagram', 'Instagram', 'For your bio'], ['website', 'Website', 'For your contact page'], ['', 'General link', 'Anywhere else']]
async function formSharing() {
  const d = dialog('Inquiry form', '<div class="fs" aria-busy="true"><p class="quiet">Loading…</p></div>')
  d.classList.add('wide-modal')
  const box = d.querySelector<HTMLElement>('.fs')!
  let f: { token: string, open: boolean, studio: { name: string, logo: string, accent: string } }
  try { f = await api('crm/inquiry-form') } catch (e) { box.removeAttribute('aria-busy'); box.innerHTML = '<div class="error" role="alert">' + esc(message(e)) + '</div>'; return }
  let place = 'instagram'
  const link = () => location.origin + '/i/' + f.token + (place ? '?source=' + place : '')
  const render = () => {
    box.removeAttribute('aria-busy')
    box.innerHTML = '<p class="dialog-note">Share one link and new inquiries arrive in your pipeline as <b>New inquiry</b>, with where they came from.</p>' +
      '<div class="fs-studio" style="--accent:' + esc(f.studio.accent) + '"><span class="fs-mark">' + (f.studio.logo ? '<img src="' + esc(f.studio.logo) + '" alt="">' : esc(initials(f.studio.name))) + '</span><div><b>Inquire with ' + esc(f.studio.name) + '</b><small>Your studio name, logo and color. <a class="textlink" href="#settings">Change in Settings</a></small></div></div>' +
      '<label class="switch fs-switch"><input type="checkbox" role="switch" data-open ' + (f.open ? 'checked' : '') + '><span></span><b>' + (f.open ? 'Taking inquiries' : 'Paused') + '</b></label>' +
      '<p class="fs-state">' + (f.open ? 'Anyone with the link can send you an inquiry.' : 'Visitors see that you aren’t taking inquiries right now, and nothing new is sent.') + '</p>' +
      '<fieldset class="fs-places"><legend>Where will you share it?</legend><div class="fs-choices">' + PLACES.map(([v, l, hint]) => '<label class="fs-choice"><input type="radio" name="place" value="' + v + '" ' + (v === place ? 'checked' : '') + '><span><b>' + l + '</b><small>' + hint + '</small></span></label>').join('') + '</div>' +
      '<p class="fs-why">Every link opens the same form. Rosette records the placement as the inquiry’s source, even if someone forwards it.</p></fieldset>' +
      '<div class="fs-link"><input readonly aria-label="Inquiry form link" value="' + esc(link()) + '"><button type="button" class="primary" data-copy>' + icon('link', 15) + 'Copy link</button></div>' +
      '<div class="dialog-actions"><a class="secondary" href="/i/' + esc(f.token) + '?preview=1" target="_blank" rel="noopener">' + icon('external', 15) + 'Preview form</a><button type="button" class="secondary" data-done>Done</button></div>'
    box.querySelector('[data-copy]')!.addEventListener('click', () => void copyLink(link(), (PLACES.find(p => p[0] === place)![1]) + ' link copied'))
    box.querySelector('[data-done]')!.addEventListener('click', () => d.close())
    box.querySelector('.fs-studio a')!.addEventListener('click', () => d.close())
    box.querySelectorAll<HTMLInputElement>('input[name=place]').forEach(r => r.addEventListener('change', () => { place = r.value; box.querySelector<HTMLInputElement>('.fs-link input')!.value = link() }))
    const toggle = box.querySelector<HTMLInputElement>('[data-open]')!
    toggle.addEventListener('change', async () => {
      toggle.disabled = true
      try { f = await api('crm/inquiry-form', 'POST', { open: toggle.checked }); notify(f.open ? 'Inquiry form is taking inquiries' : 'Inquiry form paused'); render(); box.querySelector<HTMLInputElement>('[data-open]')!.focus() }
      catch (e) { toggle.checked = !toggle.checked; toggle.disabled = false; notify(message(e)) }
    })
  }
  render()
}

export function inquiryForm(preset?: Picked) {
  let picked: Picked | null = preset || null, pickedContact = ''
  const d = dialog('Add inquiry', '<form class="form inquiry-form" novalidate>' +
    '<fieldset class="group"><legend>Client</legend><div class="client-picker"></div></fieldset>' +
    '<fieldset class="group"><legend>Job</legend><label>Job title<input name="title" required maxlength="160" placeholder="e.g. Spring Product Launch" autocomplete="off"></label><div class="field-row"><label>Estimated value <small>Optional</small><input name="value" inputmode="decimal" placeholder="e.g. 4500" autocomplete="off"></label><label>Currency<select name="currency">' + options(CURRENCIES, 'USD') + '</select></label></div></fieldset>' +
    '<fieldset class="group"><legend>Next follow-up</legend><div class="field-row"><label>Action<input name="followAction" maxlength="160" list="crm-actions" value="Reply to inquiry"></label><label>Due<input name="followDue" type="date" value="' + today() + '"></label></div>' + quickDates() + '<label class="check-line skip-follow"><input type="checkbox" name="skipFollow">No follow-up for now</label><datalist id="crm-actions">' + options(ACTIONS) + '</datalist></fieldset>' +
    '<details class="more-details"><summary>More details <small>Contact, shoot date, service, source, notes</small></summary>' +
    '<fieldset class="group"><legend>Contact <small>Optional</small></legend><div class="contact-picker"></div></fieldset>' +
    '<fieldset class="group"><legend>Job details</legend><div class="field-row"><label>Shoot date<input name="shootDate" type="date"></label><label>Service type<select name="service">' + options(SERVICES, '', 'Choose…') + '</select></label></div>' +
    '<label>Lead source<select name="source">' + options(SOURCES, '', 'Choose…') + '</select></label></fieldset>' +
    '<label>Notes <small>Private</small><textarea name="notes" rows="3" maxlength="4000" placeholder="What they asked for, budget, deadlines…"></textarea></label></details>' +
    '<div class="form-error" role="alert"></div><div class="dialog-actions"><button type="button" class="secondary" data-cancel>Cancel</button><button class="primary" type="submit">Save inquiry</button></div></form>')
  d.classList.add('wide-modal')
  const f = d.querySelector<HTMLFormElement>('form')!, clientBox = f.querySelector<HTMLElement>('.client-picker')!, contactBox = f.querySelector<HTMLElement>('.contact-picker')!
  const err = f.querySelector<HTMLElement>('.form-error')!
  f.querySelector('[data-cancel]')!.addEventListener('click', () => d.close())
  wireQuickDates(f, f.querySelector('[name=followDue]')!)
  const draft = { clientName: '', kind: 'company', name: '', email: '', phone: '', role: '' }

  function renderClient() {
    if (picked) {
      clientBox.innerHTML = '<div class="existing-pill">' + icon('users', 15) + '<span>Existing client · <b>' + esc(picked.name) + '</b></span>' + (preset ? '' : '<button type="button" class="plain" data-change-client>Change</button>') + '</div>'
      clientBox.querySelector('[data-change-client]')?.addEventListener('click', () => { picked = null; pickedContact = ''; renderClient(); renderContact(); clientBox.querySelector<HTMLInputElement>('[name=clientName]')?.focus() })
      return
    }
    clientBox.innerHTML = '<label>Company or client name<input name="clientName" required maxlength="160" autocomplete="off" placeholder="Start typing to find an existing client" value="' + esc(draft.clientName) + '" aria-describedby="client-matches"></label><div id="client-matches" class="suggest" aria-live="polite"></div>' +
      '<div class="segmented compact-seg" role="radiogroup" aria-label="Client type"><label><input type="radio" name="kind" value="company" ' + (draft.kind === 'company' ? 'checked' : '') + '><span>Company</span></label><label><input type="radio" name="kind" value="individual" ' + (draft.kind === 'individual' ? 'checked' : '') + '><span>Individual</span></label></div>'
    const input = clientBox.querySelector<HTMLInputElement>('[name=clientName]')!, matches = clientBox.querySelector<HTMLElement>('.suggest')!
    let timer = 0, seq = 0
    input.addEventListener('input', () => {
      draft.clientName = input.value; clearTimeout(timer)
      const q = input.value.trim(); if (q.length < 2) { matches.innerHTML = ''; return }
      timer = window.setTimeout(async () => {
        const mine = ++seq
        try {
          const { clients } = await api<{ clients: ClientRow[] }>('crm/clients?q=' + encodeURIComponent(q))
          if (mine !== seq) return
          matches.innerHTML = clients.length ? '<span class="suggest-label">Existing clients</span>' + clients.slice(0, 5).map(c => '<button type="button" class="chip" data-use-client="' + esc(c.id) + '">' + icon('users', 13) + esc(c.name) + (c.contacts[0]?.email ? ' <small>' + esc(c.contacts[0].email) + '</small>' : '') + '</button>').join('') : ''
          matches.querySelectorAll<HTMLButtonElement>('[data-use-client]').forEach(b => b.addEventListener('click', () => { const c = clients.find(x => x.id === b.dataset.useClient)!; picked = { id: c.id, name: c.name, contacts: c.contacts }; pickedContact = ''; renderClient(); renderContact() }))
        } catch { matches.innerHTML = '' }
      }, 200)
    })
    clientBox.querySelectorAll<HTMLInputElement>('[name=kind]').forEach(r => r.addEventListener('change', () => { draft.kind = r.value }))
  }
  function renderContact() {
    const existing = picked?.contacts || []
    const chips = existing.length ? '<div class="chips" role="radiogroup" aria-label="Choose a contact">' + existing.map(k => '<label class="chip-radio"><input type="radio" name="pickContact" value="' + esc(k.id) + '" ' + (pickedContact === k.id ? 'checked' : '') + '><span>' + esc(k.name) + (k.email ? ' <small>' + esc(k.email) + '</small>' : '') + '</span></label>').join('') + '<label class="chip-radio"><input type="radio" name="pickContact" value="" ' + (!pickedContact ? 'checked' : '') + '><span>New contact</span></label></div>' : ''
    contactBox.innerHTML = chips + (pickedContact ? '' : '<div class="field-row"><label>Name<input name="contactName" maxlength="160" autocomplete="off" value="' + esc(draft.name) + '"></label><label>Job title or role<input name="contactRole" maxlength="120" value="' + esc(draft.role) + '" placeholder="e.g. Marketing Director"></label></div><div class="field-row"><label>Email<input name="contactEmail" type="email" maxlength="254" autocomplete="off" value="' + esc(draft.email) + '"></label><label>Phone<input name="contactPhone" type="tel" maxlength="40" value="' + esc(draft.phone) + '"></label></div><div class="contact-match" aria-live="polite"></div>')
    contactBox.querySelectorAll<HTMLInputElement>('[name=pickContact]').forEach(r => r.addEventListener('change', () => { pickedContact = r.value; renderContact() }))
    const keep = (sel: string, key: keyof typeof draft) => contactBox.querySelector<HTMLInputElement>(sel)?.addEventListener('input', e => { draft[key] = (e.target as HTMLInputElement).value })
    keep('[name=contactName]', 'name'); keep('[name=contactEmail]', 'email'); keep('[name=contactPhone]', 'phone'); keep('[name=contactRole]', 'role')
    const emailInput = contactBox.querySelector<HTMLInputElement>('[name=contactEmail]')
    emailInput?.addEventListener('blur', async () => {
      const box = contactBox.querySelector<HTMLElement>('.contact-match')!, value = emailInput.value.trim()
      if (!value || !emailInput.checkValidity()) { box.innerHTML = ''; return }
      try {
        const { contact } = await api<{ contact: (Contact & { clientName: string }) | null }>('crm/contacts?email=' + encodeURIComponent(value))
        if (!contact) { box.innerHTML = ''; return }
        box.innerHTML = '<div class="notice">' + icon('users', 15) + '<span>' + esc(contact.email) + ' belongs to <b>' + esc(contact.name) + '</b> at ' + esc(contact.clientName) + (contact.clientName.endsWith('.') ? '' : '.') + '</span><button type="button" class="secondary small" data-use-contact>Use this contact</button></div>'
        box.querySelector('[data-use-contact]')!.addEventListener('click', async () => {
          const c = await api<{ client: Client, contacts: Contact[] }>('crm/clients/' + contact.client)
          picked = { id: c.client.id, name: c.client.name, contacts: c.contacts }; pickedContact = contact.id; draft.email = ''; renderClient(); renderContact()
        })
      } catch { box.innerHTML = '' }
    })
  }
  renderClient(); renderContact()
  busyForm(f, async () => {
    const v = new FormData(f), title = String(v.get('title') || '').trim()
    const clientName = String(v.get('clientName') || '').trim()
    if (!picked && !clientName) { fieldError(clientBox.querySelector<HTMLInputElement>('[name=clientName]')!, 'Add the company or client name.'); return }
    if (!title) { fieldError(f.querySelector<HTMLInputElement>('[name=title]')!, 'Add a job title.'); return }
    const contact = pickedContact ? { id: pickedContact } : { name: v.get('contactName') || '', email: v.get('contactEmail') || '', phone: v.get('contactPhone') || '', role: v.get('contactRole') || '' }
    const due = v.get('skipFollow') ? '' : String(v.get('followDue') || '')
    try {
      const r = await api<{ opportunity: string }>('crm/inquiries', 'POST', {
        client: picked ? { id: picked.id } : { name: clientName, kind: v.get('kind') || 'company' }, contact,
        title, shootDate: v.get('shootDate'), value: v.get('value'), currency: v.get('currency'), service: v.get('service'), source: v.get('source'), notes: v.get('notes'),
        followup: due ? { action: v.get('followAction') || 'Reply to inquiry', due } : null
      })
      d.close(); notify('Inquiry saved'); location.hash = 'crm/job/' + r.opportunity
    } catch (e) {
      // Keep everything the creator typed; the dialog stays open with the reason.
      if (e instanceof ApiError && e.status === 409) { f.querySelector<HTMLDetailsElement>('.more-details')!.open = true; contactBox.querySelector<HTMLInputElement>('[name=contactEmail]')?.dispatchEvent(new Event('blur')) }
      throw e
    }
  })
  return d
}
