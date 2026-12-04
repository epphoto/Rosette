// Landing-page previews: Rosette's own screens, rebuilt with the product's markup and classes and filled with
// sample data, then cropped and scaled into the floating frame. Nothing here talks to the API.
import { dateText, esc, icon, initials } from './ui.ts'

// ---------- sample data ----------
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const plusDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d) }
const dueLabel = (n: number) => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(plusDays(n) + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

export interface SampleStudio { name: string, accent: string, title: string, date: string, cover: string, film: string }
export const sampleStudio: SampleStudio = { name: 'Westward Studio', accent: '#9a5b13', title: 'Cinematic Interview', date: plusDays(-12), cover: '/demo/interview.jpg', film: 'Cinematic Interview.mp4' }

// Photographers of the demo photos, credited wherever their photo shows.
const PHOTO_BY: Record<string, string> = {
  '/demo/ferrari-barn.jpg': 'Leo Lin',
  '/demo/nyc-street.jpg': 'Zadid Pathan', '/demo/convertible.jpg': 'Zadid Pathan',
}
const creditText = (src = '') => PHOTO_BY[src] ? 'Photo: ' + PHOTO_BY[src] : ''
const credit = (src = '', extra = '') => creditText(src) ? '<small class="pv-credit' + extra + '">' + esc(creditText(src)) + '</small>' : ''

type Row = { name: string, meta: string, poster?: string, icon?: string }
const FOLDERS: [string, Row[]][] = [
  ['Raw Footage', [
    { name: 'A-cam — Interview wide 001.mov', meta: '16:08 · Landscape 3840×2160 · 8.4 GB · Ready', poster: '/demo/interview.jpg' },
    { name: 'Stills — Mercer St 001.jpg', meta: 'Vertical 3840×5760 · 9.2 MB · Ready', poster: '/demo/nyc-street.jpg' },
    { name: 'Stills — Cockpit 004.jpg', meta: 'Vertical 3840×5760 · 8.1 MB · Ready', poster: '/demo/convertible.jpg' },
    { name: 'Audio — Lav mic 001.wav', meta: '04:12 · 46 MB · Ready', icon: 'file' },
  ]],
  ['Project Files', [
    { name: 'Shot list.pdf', meta: '220 KB · Ready', icon: 'file' },
    { name: 'Client brief.pdf', meta: '1.1 MB · Ready', icon: 'file' },
  ]],
  ['Working Edits', [
    { name: 'Cinematic Interview — v3 review.mp4', meta: '03:42 · Landscape 1920×1080 · 1.2 GB · Ready', poster: '/demo/interview.jpg' },
    { name: 'Cinematic Interview vertical — v2 review.mp4', meta: '00:45 · Vertical 1080×1920 · 180 MB · Ready', poster: '/demo/interview-vertical.jpg' },
    { name: 'Grade notes.pdf', meta: '640 KB · Ready', icon: 'file' },
  ]],
  ['Final Deliverables', [
    { name: 'Cinematic Interview.mp4', meta: '03:42 · Landscape 1920×1080 · 2.1 GB · Ready', poster: '/demo/interview.jpg' },
    { name: 'Cinematic Interview — Vertical Cut.mp4', meta: '00:45 · Vertical 1080×1920 · 310 MB · Ready', poster: '/demo/interview-vertical.jpg' },
    { name: '911 Turbo — 001.jpg', meta: 'Vertical 3840×5760 · 5.5 MB · Ready', poster: '/demo/porsche-garage.jpg' },
    { name: '911 Turbo — 014.jpg', meta: 'Vertical 3840×5760 · 8.7 MB · Ready', poster: '/demo/porsche-turbo.jpg' },
  ]],
]
const COUNTS: Record<string, number> = { 'Raw Footage': 24, 'Project Files': 2, 'Working Edits': 3, 'Final Deliverables': 4 }
const UPLOAD = { name: 'A-cam — Interview wide 002.mov', size: 8.4 }

type Job = { title: string, client: string, value: string, shoot?: number, next?: [number, string], project?: boolean }
const STAGES: [string, string][] = [['new', 'New inquiry'], ['conversation', 'In conversation'], ['proposal', 'Proposal sent'], ['booked', 'Booked'], ['lost', 'Lost']]
const MOVER: Job = { title: 'Mara & Jon — Elopement film', client: 'Mara Ellis', value: '$4,800', shoot: 102, next: [0, 'Reply to inquiry'] }
const BOARD: Record<string, Job[]> = {
  new: [MOVER, { title: 'Harbor Coffee brand film', client: 'Harbor Coffee Co.', value: '$6,500', next: [1, 'Reply to inquiry'] }],
  conversation: [{ title: 'Summit Outfitters launch', client: 'Summit Outfitters', value: '$12,000', shoot: 40, next: [2, 'Send proposal'] }],
  proposal: [{ title: 'The 911, Restored', client: 'Northbound Garage', value: '$9,200', next: [5, 'Check in'] }],
  booked: [{ title: 'Cinematic Interview', client: 'Abittan', value: '$7,500', project: true }],
  lost: [],
}

// ---------- product markup (mirrors crm.ts, files.ts, uploads.ts, builder.ts, gallery.ts and the Studio overview) ----------
const stageOptions = (cur: string) => STAGES.map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('')
const jobCard = (j: Job, stage: string, mover = false) => '<article class="job-card stage-' + stage + (mover ? ' pv-mover' : '') + '"><a class="job-link"><b>' + esc(j.title) + '</b><span>' + esc(j.client) + '</span></a>' +
  '<div class="job-meta"><span class="money">' + j.value + '</span>' + (j.shoot ? '<span>' + icon('film', 13) + dateText(plusDays(j.shoot)) + '</span>' : '') + '</div>' +
  (j.next ? '<div class="job-next' + (j.next[0] === 0 ? ' today' : '') + '">' + icon('calendar', 13) + '<span>' + dueLabel(j.next[0]) + ' · ' + j.next[1] + '</span></div>' : '') +
  (j.project ? '<a class="job-project">' + icon('layers', 13) + 'Project & gallery</a>' : '') +
  '<label class="stage-menu"><span class="sr-only">Stage</span><select tabindex="-1">' + stageOptions(stage) + '</select></label></article>'
const colHead = (label: string, list: Job[]) => '<header><h2>' + label + '</h2><span class="subtle" data-count>' + list.length + (list.length ? ' · ' + money(list) : '') + '</span></header>'
const money = (list: Job[]) => '$' + list.reduce((n, j) => n + Number(j.value.replace(/\D/g, '')), 0).toLocaleString('en-US')
const crmHtml = () => '<nav class="tabs">' + [['Follow-ups', 'calendar'], ['Pipeline', 'columns'], ['All clients', 'users']].map(([l, i]) => '<a class="' + (l === 'Pipeline' ? 'active' : '') + '">' + icon(i, 17) + l + '</a>').join('') + '</nav>' +
  '<div class="board">' + STAGES.map(([s, label]) => '<section class="stage-col" data-col="' + s + '">' + colHead(label, BOARD[s]) + (BOARD[s].length ? BOARD[s].map((j, i) => jobCard(j, s, s === 'new' && i === 0)).join('') : '<p class="col-empty">No jobs</p>') + '</section>').join('') + '</div>'

const fileRow = (r: Row, fresh = false) => '<div class="file-row' + (fresh ? ' pv-new' : '') + '"><span class="file-icon">' + (r.poster ? '<img alt="" src="' + r.poster + '">' : icon(r.icon || 'file', 21)) + '</span><div class="file-info"><b>' + esc(r.name) + '</b><small>' + esc(r.meta) + '</small>' + credit(r.poster) + '</div><button class="icon" tabindex="-1">' + icon('more', 18) + '</button></div>'
const filesHtml = (folder: string, queue = '') => {
  const rows = FOLDERS.find(f => f[0] === folder)![1]
  return '<div class="file-layout"><aside class="folders"><div class="linehead"><b>Folders</b><button class="icon" tabindex="-1">' + icon('plus', 16) + '</button></div>' +
    FOLDERS.map(([f]) => '<button data-folder="' + esc(f) + '" class="' + (f === folder ? 'selected' : '') + '" tabindex="-1">' + icon('folder', 17) + '<span>' + esc(f) + '</span><small>' + COUNTS[f] + '</small></button>').join('') + '</aside>' +
    '<section class="file-content"><div class="section-title"><h2>' + esc(folder) + '</h2><span class="subtle" data-files-count>' + COUNTS[folder] + ' files</span></div>' +
    '<div class="dropzone">' + icon('upload', 26) + '<b>Drop files here, or <u>browse</u></b><small>Uploading to <strong>' + esc(folder) + '</strong> · Private · Resumes if interrupted</small></div><div id="upload-queue">' + queue + '</div>' +
    '<div class="file-rows" data-rows>' + rows.map(r => fileRow(r)).join('') + '</div></section></div>'
}
const queueHtml = (pct: number) => {
  const done = pct >= 100, loaded = (UPLOAD.size * Math.min(pct, 100) / 100).toFixed(1)
  return '<div class="upload-queue"><div class="upload-row"><div class="upload-name"><b>' + esc(UPLOAD.name) + '</b><small data-up-text>' + (done ? 'Complete' : 'Uploading') + ' · ' + loaded + ' GB / ' + UPLOAD.size + ' GB</small><progress max="100" value="' + pct + '"></progress></div>' + (done ? icon('check') : '<button class="plain" tabindex="-1">Pause</button>') + '</div></div>'
}

const SECTIONS: [string, { id: string, name: string, video?: boolean, vertical?: boolean, src?: string }[]][] = [
  ['Highlight Film', [{ id: 'film', name: 'Cinematic Interview.mp4', video: true, src: '/demo/interview.jpg' }]],
  ['Social Clips', [{ id: 'vertical', name: 'Cinematic Interview — Vertical Cut.mp4', video: true, vertical: true, src: '/demo/interview-vertical.jpg' }]],
  ['Photo Set', [{ id: 'porsche-garage', name: '911 Turbo — 001.jpg', src: '/demo/porsche-garage.jpg' }, { id: 'porsche-turbo', name: '911 Turbo — 014.jpg', src: '/demo/porsche-turbo.jpg' }, { id: 'ferrari-barn', name: '458 Italia — 027.jpg', src: '/demo/ferrari-barn.jpg' }]],
]
type BuildState = { featured: boolean, published: boolean }
const tile = (f: SECTIONS_ITEM, featured: boolean) => '<li class="tile' + (featured ? ' is-featured' : '') + (f.vertical ? ' is-vertical' : '') + '"><div class="tile-art"><img alt="" src="' + (f.src || '/sample/' + f.id + '.jpg') + '">' + (f.video ? '<span class="tile-kind">' + icon('play', 10) + (f.vertical ? 'Vertical' : 'Video') + '</span>' : '') + (featured ? '<span class="tile-badge">Featured film</span>' : '') + '</div>' +
  '<div class="tile-meta"><b>' + esc(f.name) + credit(f.src) + '</b><span class="tile-tools">' + (f.video ? '<button class="icon" tabindex="-1" data-flag="' + f.id + '" aria-pressed="' + featured + '">' + icon('flag', 14) + '</button>' : '') + '<button class="icon" tabindex="-1">' + icon('left', 14) + '</button><button class="icon" tabindex="-1">' + icon('right', 14) + '</button><button class="icon" tabindex="-1">' + icon('close', 14) + '</button></span></div></li>'
type SECTIONS_ITEM = typeof SECTIONS[number][1][number]
const builderHtml = (st: BuildState) => {
  const status = st.published ? ['live', 'Live · up to date', 'Your client sees exactly this version.'] : ['', 'Private draft', 'Only you can see this gallery until you publish it.']
  return '<div class="builder"><section><div class="section-title"><h2>Gallery content</h2></div><div class="builder-card form"><label>Welcome message<textarea rows="3" tabindex="-1">Thank you for sitting down with us. Your interview, the vertical cut and the photo set are ready.</textarea></label><p class="feature-hint">' + icon('flag', 14) + ' ' + (st.featured ? 'Featured film: <b>Cinematic Interview.mp4</b>. It opens the gallery in the large player.' : 'Pick a featured film with the flag on any video tile. It opens the gallery in the large player.') + '</p></div>' +
    '<div class="section-title"><h2>Sections</h2><button class="plain" tabindex="-1">' + icon('plus', 15) + 'Add section</button></div>' +
    SECTIONS.map(([name, items]) => '<div class="builder-section"><div class="section-row"><label class="section-name-wrap">' + icon('edit', 14) + '<input class="section-name" tabindex="-1" value="' + esc(name) + '"></label><span class="subtle">' + items.length + '</span></div><ul class="tile-grid">' + items.map(f => tile(f, st.featured && f.id === 'film')).join('') + '</ul></div>').join('') + '</section>' +
    '<aside class="delivery"><h2>Delivery</h2><span class="status ' + status[0] + '">' + status[1] + '</span><p class="delivery-note">' + status[2] + ' <span class="save-state">All changes saved</span></p>' +
    '<div class="download-setting"><label class="check-line"><input type="checkbox" tabindex="-1" checked>Allow original downloads</label><small>' + (st.published ? '<b>Applies to the live gallery right away.</b>' : 'Off by default. Applies when you publish.') + '</small></div>' +
    '<button class="secondary" tabindex="-1">' + icon('eye', 16) + 'Preview as client</button><button class="primary" data-publish tabindex="-1"' + (st.published ? ' disabled' : '') + '>' + icon('layers', 16) + (st.published ? 'Publish changes' : 'Publish gallery') + '</button><p class="delivery-hint">' + (st.published ? 'Nothing new to publish.' : '') + '</p>' +
    (st.published ? '<div class="share-box"><label>Client link<input readonly tabindex="-1" value="' + esc(location.origin + '/g/cinematic-interview') + '"></label><div class="share-actions"><button class="secondary small" data-copy tabindex="-1">' + icon('link', 14) + 'Copy link</button><a class="secondary small">' + icon('external', 14) + 'Open</a></div><div class="share-actions"><button class="plain" tabindex="-1">Replace link</button><button class="plain danger" tabindex="-1">Unpublish</button></div></div>' : '') + '</aside></div>'
}

const clientHtml = (s: SampleStudio) => '<div class="client-gallery pv-client" style="--accent:' + s.accent + '"><header class="client-header"><span class="client-monogram" data-s-initial>' + esc(initials(s.name)) + '</span><b data-s-name>' + esc(s.name) + '</b><button class="gallery-index-link" type="button" tabindex="-1">Browse files ' + icon('grid', 15) + '</button></header>' +
  '<main class="gallery-main"><section class="gallery-hero has-cover"><img alt="" src="' + s.cover + '" data-s-cover><small class="pv-credit pv-credit-hero" data-s-credit' + (creditText(s.cover) ? '' : ' hidden') + '>' + esc(creditText(s.cover)) + '</small><div><h1 data-s-title>' + esc(s.title) + '</h1><span data-s-line>' + esc(s.name + ' · ' + dateText(s.date)) + '</span></div></section>' +
  '<section class="featured"><div class="section-title"><h2>Featured film</h2><a class="secondary pv-dl">' + icon('download', 17) + 'Download original</a></div><div class="feature-frame"><video class="full-media" muted loop playsinline preload="none" poster="/demo/interview.jpg" src="/demo/interview.mp4"></video></div><p data-s-film>' + esc(s.film) + '</p></section>' +
  '<section><div class="section-title"><h2>Gallery files</h2><span class="subtle">5 items</span></div><div class="client-section"><h3>Social Clips</h3><div class="clip-grid"><article class="clip-card vertical"><span class="clip-thumb"><img src="/demo/interview-vertical.jpg" alt=""><span class="play-dot">' + icon('play', 16) + '</span><span class="duration">0:45</span></span><div class="clip-meta"><div><b>Cinematic Interview — Vertical Cut.mp4</b><small>Vertical clip</small></div><a class="download-small pv-dl">' + icon('download', 17) + '</a></div></article></div></div></section></main>' +
  '<footer class="gallery-foot" data-s-foot>Delivered by ' + esc(s.name) + '</footer></div>'
// What a client sees once the link is turned off: the real "Gallery unavailable" page.
const offHtml = () => '<div class="wait error-page"><h1>Gallery unavailable</h1><div class="error" role="presentation">This gallery is unavailable.</div><button class="secondary" tabindex="-1">Try again</button></div>'

// The overview's "Your numbers" tiles (mirrors overview-metrics.ts), with sample figures.
const NUMBERS: [string, string, string, string, boolean][] = [
  ['Booked revenue', '$24,700', 'Value of jobs booked', '18.2%', true],
  ['Jobs completed', '6', 'Galleries delivered to clients', '50.0%', true],
  ['Inquiry conversion', '42%', 'Inquiries that became bookings', '6.0 pts', true],
  ['Average job value', '$4,117', 'Booked value per priced job', '4.1%', true],
]
const numbersHtml = () => '<section class="ov-metrics"><header class="ov-metrics-head"><h2>Your numbers</h2><span class="subtle">Last 30 days</span><span class="ov-add">' + icon('plus', 16) + '<span>Add metric</span></span></header><div class="ov-tiles pv-tiles">' +
  NUMBERS.map(([label, value, hint, delta, up]) => '<article class="ov-tile"><div class="ov-tile-body"><h3>' + label + '</h3><b>' + value + '</b><small>' + hint + '</small></div><p class="ov-tile-foot"><span class="ov-delta ' + (up ? 'up' : 'down') + '">' + icon(up ? 'up' : 'down', 14) + delta + '</span> vs prior 30 days</p></article>').join('') + '</div></section>'
const overviewHtml = () => {
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  return '<div class="ov"><header class="ov-head"><div><h1>Studio overview</h1><p class="ov-sub">' + esc(date) + ' · 6 projects · 2 live galleries</p></div><button class="primary big" tabindex="-1">' + icon('plus', 16) + 'New project</button></header>' +
    '<div class="ov-priority"><section class="ov-pane"><header class="ov-pane-head"><h2>Needs you today</h2><span class="ov-count">2</span><a class="textlink">All follow-ups</a></header><ul class="ov-rows">' +
    '<li><span class="due today">' + icon('calendar', 14) + 'Today</span><a class="ov-row-main"><b>Reply to inquiry</b><small>Mara Ellis · Mara & Jon — Elopement film</small></a>' + icon('chevron', 16) + '</li>' +
    '<li><span class="due overdue">' + icon('calendar', 14) + 'Overdue</span><a class="ov-row-main"><b>Confirm shoot location</b><small>Summit Outfitters · Summit Outfitters launch</small></a>' + icon('chevron', 16) + '</li></ul></section>' +
    '<section class="ov-pane"><header class="ov-pane-head"><h2>Galleries in draft</h2><span class="ov-count">2</span><a class="textlink">All galleries</a></header><ul class="ov-rows">' +
    '<li><a class="ov-thumb"><img alt="" src="/demo/interview.jpg"></a><a class="ov-row-main"><b>Cinematic Interview</b><small>Abittan · 5 files ready to place</small></a><a class="secondary small">Build gallery</a></li>' +
    '<li><a class="ov-thumb"><img alt="" src="/demo/nyc-street.jpg"></a><a class="ov-row-main"><b>Ava & Leo, Big Sur</b><small>Ava Reyes · Live · unpublished changes</small>' + credit('/demo/nyc-street.jpg') + '</a><a class="secondary small">Publish changes</a></li></ul></section></div>' +
    numbersHtml() +
    '<section class="ov-recent"><div class="section-title"><h2>Recent projects</h2><a class="textlink">View all</a></div><div class="project-grid overview-grid">' +
    ([['Cinematic Interview', 'Abittan', '/demo/interview.jpg', false, 31, -12], ['Ava & Leo, Big Sur', 'Ava Reyes', '/demo/nyc-street.jpg', true, 214, -40], ['The 911, Restored', 'Northbound Garage', '/demo/porsche-garage.jpg', true, 48, -64]] as [string, string, string, boolean, number, number][])
      .map(([t, c, img, live, n, d]) => '<a class="project-card"><div class="project-art"><img src="' + img + '" alt=""><span class="status ' + (live ? 'live' : '') + '">' + (live ? 'Published' : 'Private') + '</span></div><div class="project-meta"><h3>' + esc(t) + '</h3><p>' + esc(c) + '</p>' + credit(img) + '<div><span>' + icon('file', 14) + n + ' files</span><span>' + dateText(plusDays(d)) + '</span></div></div></a>').join('') +
    '</div></section></div>'
}

// ---------- screens, crops and the little scripted moments ----------
// A crop picks the canvas width the screen lays out at (so the product's own grid reflows) and how far to scale it.
// "rw" as a range means: lay out between min and max, aiming for ~0.84 scale. "scale" pins the scale instead.
type Crop = { rw: number | [number, number], scale?: number, focus?: string, focusX?: string, focusEnd?: string }
type Screen = { app: boolean, url: string, html: () => string, crop: { d: Crop, m: Crop }, play?: (el: HTMLElement, f: Frame) => void, settle?: (el: HTMLElement, f: Frame) => void }

const SCREENS: Record<string, Screen> = {
  overview: { app: true, url: 'Studio · <b>Overview</b>', html: overviewHtml, crop: { d: { rw: [640, 860] }, m: { rw: 430, scale: 0.84 } } },
  copy: {
    app: true, url: 'Cinematic Interview · <b>Gallery builder</b>', html: () => builderHtml({ featured: true, published: true }),
    crop: { d: { rw: 940, scale: 0.92, focusEnd: '.share-box', focusX: '.delivery' }, m: { rw: 400, scale: 0.9, focusEnd: '.share-box' } },
    play: (el, f) => {
      f.at(900, () => press(el.querySelector('[data-copy]')))
      f.at(1050, () => f.toast('Gallery link copied'))
      f.at(2500, () => f.show('client'))
    },
  },
  numbers: { app: true, url: 'Studio · <b>Overview</b>', html: overviewHtml, crop: { d: { rw: 740, scale: 0.86, focus: '.ov-metrics' }, m: { rw: 430, scale: 0.84, focus: '.ov-metrics' } } },
  client: { app: false, url: 'Private link <b>/g/cinematic-interview</b>', html: () => clientHtml(sampleStudio), crop: { d: { rw: [620, 820] }, m: { rw: 430, scale: 0.84 } } },
  privacy: { app: false, url: 'Private link <b>/g/cinematic-interview</b>', html: () => clientHtml(sampleStudio), crop: { d: { rw: [620, 820], focus: '.featured' }, m: { rw: 430, scale: 0.84, focus: '.featured' } } },
  off: { app: false, url: 'Private link <b>/g/cinematic-interview</b>', html: offHtml, crop: { d: { rw: [620, 820] }, m: { rw: 430, scale: 0.84 } } },
  crm: {
    app: true, url: 'Clients · <b>Pipeline</b>', html: crmHtml, crop: { d: { rw: 1000, scale: 0.9 }, m: { rw: 1000, scale: 0.8 } },
    play: (el, f) => f.at(700, () => moveCard(el, f)),
    settle: el => moveCard(el, null),
  },
  upload: {
    app: true, url: 'Cinematic Interview · <b>Project files</b>', html: () => filesHtml('Raw Footage', queueHtml(18)), crop: { d: { rw: [640, 860] }, m: { rw: 430, scale: 0.84 } },
    play: (el, f) => f.at(500, () => runUpload(el, f)),
    settle: el => { el.querySelector('#upload-queue')!.innerHTML = queueHtml(64) },
  },
  folders: {
    app: true, url: 'Cinematic Interview · <b>Project files</b>', html: () => filesHtml('Raw Footage'), crop: { d: { rw: [640, 860] }, m: { rw: 430, scale: 0.84 } },
    play: (el, f) => { f.at(1300, () => pickFolder(el, f, 'Working Edits')); f.at(2700, () => pickFolder(el, f, 'Final Deliverables')) },
    settle: (el, f) => pickFolder(el, f, 'Final Deliverables'),
  },
  deliver: {
    app: true, url: 'Cinematic Interview · <b>Gallery builder</b>', html: () => builderHtml({ featured: false, published: false }),
    crop: { d: { rw: [700, 900] }, m: { rw: 420, scale: 0.84, focus: '.builder-section' } },
    play: (el, f) => {
      f.at(700, () => press(el.querySelector('[data-flag="film"]')))
      f.at(950, () => rebuild(el, f, { featured: true, published: false }, '.builder-section'))
      f.at(1900, () => { el.dataset.focusEnd = '[data-publish]'; delete el.dataset.focus; f.layout(el, true) })
      f.at(2500, () => press(el.querySelector('[data-publish]')))
      f.at(2750, () => rebuild(el, f, { featured: true, published: true }, '.share-box'))
      f.at(3700, () => press(el.querySelector('[data-copy]')))
      f.at(3850, () => f.toast('Gallery link copied'))
    },
    settle: (el, f) => rebuild(el, f, { featured: true, published: true }, '.share-box'),
  },
}

function press(b: Element | null) { if (!b) return; b.classList.remove('pv-press'); void (b as HTMLElement).offsetWidth; b.classList.add('pv-press') }
function rebuild(el: HTMLElement, f: Frame, st: BuildState, focus: string) {
  el.querySelector('.pv-canvas')!.innerHTML = builderHtml(st)
  // The share box is shown bottom-aligned (it sits under the publish button); other focus points top-aligned.
  if (focus === '.share-box') { delete el.dataset.focus; el.dataset.focusEnd = focus } else if (f.mobile()) el.dataset.focus = focus
  f.layout(el, true)
}
function pickFolder(el: HTMLElement, f: Frame, folder: string) {
  const canvas = el.querySelector('.pv-canvas')!
  canvas.innerHTML = filesHtml(folder)
  canvas.querySelectorAll('.file-row').forEach((r, i) => { r.classList.add('pv-new'); (r as HTMLElement).style.animationDelay = i * 60 + 'ms' })
  f.layout(el, false)
}
function runUpload(el: HTMLElement, f: Frame) {
  const bar = el.querySelector('progress')!, text = el.querySelector('[data-up-text]')!
  const start = performance.now(), from = 18, ms = 2400
  const step = (t: number) => {
    if (!el.isConnected || !el.classList.contains('on')) return
    const k = Math.min(1, (t - start) / ms), pct = from + (100 - from) * (1 - Math.pow(1 - k, 2))
    bar.value = pct; text.textContent = 'Uploading · ' + (UPLOAD.size * pct / 100).toFixed(1) + ' GB / ' + UPLOAD.size + ' GB'
    if (k < 1) { f.raf = requestAnimationFrame(step); return }
    el.querySelector('#upload-queue')!.innerHTML = queueHtml(100)
    el.querySelector('[data-rows]')!.insertAdjacentHTML('afterbegin', fileRow({ name: UPLOAD.name, meta: '12:02 · Landscape 3840×2160 · 8.4 GB · Preparing preview', poster: '/demo/interview.jpg' }, true))
    el.querySelector('[data-files-count]')!.textContent = (COUNTS['Raw Footage'] + 1) + ' files'
    el.querySelector('.folders .selected small')!.textContent = String(COUNTS['Raw Footage'] + 1)
  }
  f.raf = requestAnimationFrame(step)
}
// The inquiry slides from "New inquiry" to "In conversation", and its follow-up turns into the next step.
function moveCard(el: HTMLElement, f: Frame | null) {
  const card = el.querySelector<HTMLElement>('.pv-mover')!, from = el.querySelector<HTMLElement>('[data-col=new]')!, to = el.querySelector<HTMLElement>('[data-col=conversation]')!
  const canvas = el.querySelector<HTMLElement>('.pv-canvas')!
  const finish = () => {
    const cards = [...el.querySelectorAll<HTMLElement>('.job-card')], before = new Map(cards.map(c => [c, offsetIn(c, canvas).y]))
    card.style.transition = 'none'; card.style.transform = ''
    to.querySelector('header')!.after(card)
    card.querySelector('.job-next span')!.textContent = 'Today · Send estimate'
    card.querySelector('select')!.value = 'conversation'
    card.classList.replace('stage-new', 'stage-conversation')
    from.querySelector('[data-count]')!.textContent = colCount(from)
    to.querySelector('[data-count]')!.textContent = colCount(to)
    if (!f) return
    card.classList.add('pv-arrived')
    cards.forEach(c => { if (c === card) return; const d = before.get(c)! - offsetIn(c, canvas).y; if (!d) return; c.style.transition = 'none'; c.style.transform = 'translateY(' + d + 'px)'; void c.offsetWidth; c.style.transition = 'transform .5s var(--ease)'; c.style.transform = '' })
  }
  if (!f) { finish(); return }
  const a = offsetIn(card, canvas), head = to.querySelector('header')!, b = offsetIn(head, canvas)
  card.classList.add('pv-moving')
  card.style.transform = 'translate(' + (b.x - offsetIn(from.querySelector('header')!, canvas).x) + 'px,' + (b.y + head.offsetHeight + 10 - a.y) + 'px)'
  f.at(950, finish)
}
const colCount = (col: HTMLElement) => { const cards = col.querySelectorAll('.job-card'), sum = [...cards].reduce((n, c) => n + Number(c.querySelector('.money')!.textContent!.replace(/\D/g, '')), 0); return cards.length + (cards.length ? ' · $' + sum.toLocaleString('en-US') : '') }
function offsetIn(el: HTMLElement, root: HTMLElement) { let x = 0, y = 0, n: HTMLElement | null = el; while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null } return { x, y } }

export const screenHtml = (keys: string[]) => keys.map(k => '<div class="pv-screen" data-screen="' + k + '"><div class="pv-canvas' + (SCREENS[k].app ? ' pv-app' : '') + '">' + SCREENS[k].html() + '</div></div>').join('')

// ---------- a frame: one window, several screens, one shown at a time ----------
export class Frame {
  key = ''; timers: number[] = []; raf = 0; visible = true
  el: HTMLElement; win: HTMLElement; url: HTMLElement; toastEl: HTMLElement; motion: () => boolean; paused: () => boolean
  constructor(el: HTMLElement, motion: () => boolean, paused: () => boolean) {
    this.el = el; this.motion = motion; this.paused = paused
    this.win = el.querySelector('.pv-window')!; this.url = el.querySelector('[data-url]')!; this.toastEl = el.querySelector('.pv-toast')!
    if ('ResizeObserver' in window) new ResizeObserver(() => this.layoutAll()).observe(this.win)
    this.win.querySelectorAll('img').forEach(i => { if (!i.complete) i.addEventListener('load', () => this.layoutAll(), { once: true }) })
  }
  has(key: string) { return !!this.win.querySelector('[data-screen="' + key + '"]') }
  mobile() { return this.win.clientWidth < 480 }
  at(ms: number, fn: () => void) { this.timers.push(window.setTimeout(fn, ms)) }
  stop() { this.timers.forEach(clearTimeout); this.timers = []; cancelAnimationFrame(this.raf); this.toastEl.classList.remove('show') }
  toast(text: string) { this.toastEl.textContent = text; this.toastEl.classList.remove('show'); void this.toastEl.offsetWidth; this.toastEl.classList.add('show'); this.at(1500, () => this.toastEl.classList.remove('show')) }
  show(key: string, replay = false) {
    if (!this.has(key) || (key === this.key && !replay)) return
    this.stop(); this.key = key
    const def = SCREENS[key]
    this.win.querySelectorAll<HTMLElement>('.pv-screen').forEach(s => {
      const on = s.dataset.screen === key
      s.classList.toggle('on', on)
      if (on && def.app) { s.querySelector('.pv-canvas')!.innerHTML = def.html(); delete s.dataset.focus; delete s.dataset.focusEnd }
    })
    const el = this.current()!
    this.url.innerHTML = def.url
    this.layout(el, false)
    if (this.motion() && !this.paused() && def.play) def.play(el, this)
    else if (def.settle) def.settle(el, this)
    this.syncMedia()
  }
  current() { return this.win.querySelector<HTMLElement>('.pv-screen.on') }
  layoutAll() { this.win.querySelectorAll<HTMLElement>('.pv-screen').forEach(s => this.layout(s, false)) }
  // Lay the screen out at its crop width, scale it to the window, and pan to its focus element.
  layout(el: HTMLElement, pan: boolean) {
    const W = this.win.clientWidth; if (!W) return
    const c = SCREENS[el.dataset.screen!].crop[W < 480 ? 'm' : 'd'], canvas = el.querySelector<HTMLElement>('.pv-canvas')!
    let rw: number, s: number
    if (typeof c.rw === 'number') { rw = c.rw; s = c.scale || W / rw } else { rw = Math.min(c.rw[1], Math.max(c.rw[0], W / 0.84)); s = W / rw }
    canvas.style.width = rw + 'px'
    let x = 0, y = 0
    const focus = el.dataset.focus || c.focus
    const target = focus ? canvas.querySelector<HTMLElement>(focus) : null
    if (target) y = Math.max(0, offsetIn(target, canvas).y - 16)
    const endSel = el.dataset.focusEnd || (!el.dataset.focus && c.focusEnd), end = endSel ? canvas.querySelector<HTMLElement>(endSel) : null
    if (end) y = Math.max(0, offsetIn(end, canvas).y + end.offsetHeight + 24 - this.win.clientHeight / s)
    const fx = c.focusX ? canvas.querySelector<HTMLElement>(c.focusX) : null
    if (fx) { const o = offsetIn(fx, canvas); x = Math.max(0, Math.min(rw - W / s, o.x + fx.offsetWidth + 20 - W / s)) }
    canvas.style.transition = pan && this.motion() ? 'transform .8s cubic-bezier(.23,1,.32,1)' : 'none'
    canvas.style.transform = 'scale(' + s + ') translate(' + -x + 'px,' + -y + 'px)'
    if (el.classList.contains('on')) this.win.style.setProperty('--pv-s', String(Math.max(0.75, s)))
  }
  syncMedia() {
    this.win.querySelectorAll('video').forEach(v => {
      const play = this.visible && !this.paused() && this.motion() && v.closest('.pv-screen.on')
      if (play) { if (v.preload === 'none') v.preload = 'auto'; void v.play().catch(() => {}) } else v.pause()
    })
  }
}

// Studio switcher: every client-view preview takes on the chosen studio, the way the real gallery would.
export function applyStudio(root: HTMLElement, s: SampleStudio) {
  root.querySelectorAll<HTMLElement>('.pv-client').forEach(g => {
    g.style.setProperty('--accent', s.accent)
    const set = (sel: string, text: string) => { const n = g.querySelector(sel); if (n) n.textContent = text }
    set('[data-s-initial]', initials(s.name)); set('[data-s-name]', s.name); set('[data-s-title]', s.title)
    set('[data-s-line]', s.name + ' · ' + dateText(s.date)); set('[data-s-film]', s.film); set('[data-s-foot]', 'Delivered by ' + s.name)
    g.querySelector<HTMLImageElement>('[data-s-cover]')!.src = s.cover
    const by = g.querySelector<HTMLElement>('[data-s-credit]')
    if (by) { by.textContent = creditText(s.cover); by.hidden = !creditText(s.cover) }
  })
}
export const STEP_KEYS = ['crm', 'upload', 'folders', 'deliver']
export const STEP_MS = [4200, 4000, 4400, 5400]
