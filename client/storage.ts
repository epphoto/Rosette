// Storage usage: opened from the sidebar's usage line. Shows what's used, the plan's capacity and what's left,
// then projects from largest to smallest, each linking to its Files view.
import { api, bytes, dialog, errorBox, esc, icon, message } from './ui.ts'

interface Usage { used: number, reserved: number, limit: number, left: number | null, projects: { id: string, title: string, client: string, bytes: number, files: number }[], emptyProjects: number }

const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
// Share of the workspace's used storage, without rounding a real project down to 0%.
// Computed from bytes before formatting: 100% only when a project really holds everything, >99% when another project
// holds a sliver, <1% for a sliver; nothing is shown when nothing is stored.
export const share = (part: number, whole: number) => {
  if (!whole || part <= 0) return whole ? '0%' : ''
  if (part >= whole) return '100%'
  const p = part / whole * 100
  if (p < 1) return '<1%'
  if (p > 99) return '>99%'
  return Math.round(p) + '%'
}

export function storagePanel() {
  const d = dialog('Storage usage', '<div class="su" aria-live="polite"></div>')
  d.classList.add('drawer')
  const body = d.querySelector<HTMLElement>('.su')!

  async function load() {
    body.setAttribute('aria-busy', 'true')
    body.innerHTML = '<div class="su-skel su-skel-top"></div><div class="su-skel su-skel-bar"></div>' + '<div class="su-skel su-skel-row"></div>'.repeat(4)
    let u: Usage
    try { u = await api<Usage>('storage') }
    catch (e) {
      body.removeAttribute('aria-busy')
      body.innerHTML = errorBox('Storage usage didn’t load. ' + message(e)) + '<button type="button" class="secondary" data-retry>Try again</button>'
      body.querySelector<HTMLButtonElement>('[data-retry]')!.addEventListener('click', () => void load())
      body.querySelector<HTMLButtonElement>('[data-retry]')!.focus()
      return
    }
    // Shares are of what the listed projects hold, so they agree with each other.
    const listed = u.projects.reduce((n, p) => n + p.bytes, 0)
    body.removeAttribute('aria-busy')
    const taken = u.used + u.reserved, pct = u.limit ? Math.min(100, taken / u.limit * 100) : 0
    const level = !u.limit ? '' : pct >= 100 ? ' full' : pct >= 90 ? ' near' : ''
    const stat = (label: string, value: string, extra = '') => '<div class="su-stat' + extra + '"><dt>' + label + '</dt><dd>' + value + '</dd></div>'
    body.innerHTML =
      '<dl class="su-stats">' + stat('Used', bytes(u.used)) + stat('Plan', u.limit ? bytes(u.limit) : 'No limit') + (u.limit ? stat('Left', bytes(u.left || 0), level) : '') + '</dl>' +
      (u.limit ? '<div class="su-meter' + level + '" role="meter" aria-label="Storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct.toFixed(0) + '" aria-valuetext="' + esc(bytes(taken) + ' of ' + bytes(u.limit)) + '"><i style="width:' + Math.max(taken ? 0.6 : 0, pct).toFixed(2) + '%"></i></div>' : '') +
      (u.reserved ? '<p class="su-note">' + icon('upload', 14) + bytes(u.reserved) + ' is set aside for uploads in progress.</p>' : '') +
      (level ? '<p class="su-warn">' + (level === ' full' ? 'Your storage is full. Delete files you no longer need before uploading more.' : 'Only ' + bytes(u.left || 0) + ' left. Check the largest projects below before a big upload.') + '</p>' : '') +
      '<h3 class="su-title">By project</h3>' +
      (u.projects.length
        ? '<ol class="su-list">' + u.projects.map(p => '<li><a href="#project/' + esc(p.id) + '/files" class="su-row"><span class="su-name"><b>' + esc(p.title) + '</b><small>' + esc(p.client) + (p.client ? ' · ' : '') + plural(p.files, 'file') + '</small></span><span class="su-size"><b>' + bytes(p.bytes) + '</b><small>' + (share(p.bytes, listed) ? share(p.bytes, listed) + ' of used' : '') + '</small></span><span class="su-bar" aria-hidden="true"><i style="width:' + (p.bytes / u.projects[0].bytes * 100).toFixed(1) + '%"></i></span></a></li>').join('') + '</ol>' +
          (u.emptyProjects ? '<p class="su-note">' + plural(u.emptyProjects, 'project') + ' with no files yet.</p>' : '')
        : '<div class="su-empty">' + icon('folder', 28) + '<p><b>Nothing stored yet</b>' + (u.emptyProjects ? 'Upload footage to a project and it shows up here, largest first.' : 'Create a project and upload footage. Each project shows up here, largest first.') + '</p><a class="secondary small" href="#projects">Open projects</a></div>')
  }

  // Opening a project (or Projects) closes the panel straight away; the new view takes focus.
  body.addEventListener('click', e => { if ((e.target as Element).closest('a[href^="#"]')) { d.classList.add('instant'); d.close() } })
  void load()
  return d
}
