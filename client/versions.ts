// What a gallery's client link opens compared with the creator's draft. Shared by the server (Galleries list,
// Overview) and the builder (which compares its unsaved draft as the creator edits), so every screen describes
// the two versions with the same words. Pure: no DOM, no database.
export type Kind = 'photo' | 'video' | 'file'
export interface Counts { photos: number, videos: number, files: number }
export interface Version { message?: string, featured?: string, sections: { name: string, items: string[] }[], coverFile?: string, coverFocus?: { x: number, y: number } }
export interface Summary {
  live: Counts | null      // what the client link opens; null when the gallery has never been published
  draft: Counts            // what the builder holds
  added: Counts            // in the draft, not live
  removed: Counts          // live, not in the draft
  reordered: boolean       // files in both versions sit in a different order or section
  edited: boolean          // welcome message, featured film, cover, or section names changed
  edits: string[]          // which of those changed, in short words: "new cover", "message edited"…
  pending: boolean         // the draft differs from the live version in any way
}

const VIDEO = /\.(mp4|m4v|mov|mxf|mkv|webm|avi|mts|m2ts)$/i, IMAGE = /\.(png|webp|jpe?g|heic|avif|tiff?|gif)$/i
export function kindOf(mime: string, name: string): Kind {
  if (mime.startsWith('video/') || VIDEO.test(name)) return 'video'
  if (mime.startsWith('image/') || IMAGE.test(name)) return 'photo'
  return 'file'
}
const zero = (): Counts => ({ photos: 0, videos: 0, files: 0 })
const add = (c: Counts, k: Kind) => { if (k === 'photo') c.photos++; else if (k === 'video') c.videos++; else c.files++ }
export const total = (c: Counts) => c.photos + c.videos + c.files
const ids = (v: Version) => v.sections.flatMap(s => s.items)

// kind(id) says what a file is; a file no longer in the project counts as a plain file.
export function summarize(live: Version | null, draft: Version, kind: (id: string) => Kind): Summary {
  const count = (list: string[]) => { const c = zero(); for (const id of list) add(c, kind(id)); return c }
  const d = ids(draft)
  if (!live) return { live: null, draft: count(d), added: zero(), removed: zero(), reordered: false, edited: false, edits: [], pending: false }
  const l = ids(live), inLive = new Set(l), inDraft = new Set(d)
  // Order: the files both versions share, read in sequence with the section each sits in.
  const place = (v: Version, keep: Set<string>) => v.sections.flatMap(s => s.items.filter(id => keep.has(id)).map(id => s.name + '\u0000' + id)).join('\u0001')
  const shared = new Set(d.filter(id => inLive.has(id)))
  const reordered = place(live, shared) !== place(draft, shared)
  const edits = editTags(live, draft), edited = edits.length > 0
  const added = count(d.filter(id => !inLive.has(id))), removed = count(l.filter(id => !inDraft.has(id)))
  const pending = JSON.stringify(live) !== JSON.stringify(draft)
  return { live: count(l), draft: count(d), added, removed, reordered, edited, edits, pending }
}

// "2 photos", "1 photo and 1 video", "3 photos, 1 video and 2 files".
export function countText(c: Counts, empty = 'nothing') {
  const parts = ([[c.photos, 'photo'], [c.videos, 'video'], [c.files, 'file']] as const).filter(([n]) => n > 0).map(([n, w]) => n + ' ' + w + (n === 1 ? '' : 's'))
  if (!parts.length) return empty
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]
}

// One line for a gallery row: what the link opens, then how the draft differs.
// "2 photos live · 1 photo added to draft", "3 photos live · new order in draft", "4 photos in draft".
export function versionLine(s: Summary) {
  if (!s.live) return countText(s.draft, 'Nothing') + ' in draft'
  const head = countText(s.live, 'Nothing') + ' live'
  if (!s.pending) return head
  const diff: string[] = []
  if (total(s.added)) diff.push(countText(s.added) + ' added')
  if (total(s.removed)) diff.push(countText(s.removed) + ' removed')
  if (s.reordered) diff.push('new order')
  diff.push(...(s.edits || []))
  const only = diff.length === 1 && total(s.added) > 0
  return head + ' · ' + (only ? diff[0] + ' to draft' : diff.length ? diff.join(', ') + ' in draft' : 'draft has unpublished edits')
}

const focusOf = (v: Version) => JSON.stringify(v.coverFocus || null)
// The non-file edits between two versions, in short words for one-line summaries.
function editTags(live: Version, draft: Version): string[] {
  const out: string[] = []
  if ((live.coverFile || '') !== (draft.coverFile || '')) out.push(draft.coverFile ? 'new cover' : 'cover removed')
  else if (draft.coverFile && focusOf(live) !== focusOf(draft)) out.push('cover moved')
  if ((live.message || '').trim() !== (draft.message || '').trim()) out.push(draft.message?.trim() ? (live.message?.trim() ? 'message edited' : 'message added') : 'message removed')
  if ((live.featured || '') !== (draft.featured || '')) out.push(draft.featured ? 'new featured film' : 'featured film removed')
  if (JSON.stringify(live.sections.map(s => s.name)) !== JSON.stringify(draft.sections.map(s => s.name))) out.push('sections changed')
  return out
}

// The Overview's short form: "2 live · 1 added to draft".
export function shortLine(s: Summary) {
  if (!s.live) return total(s.draft) + ' in draft'
  const head = total(s.live) + ' live'
  if (!s.pending) return head
  const parts: string[] = []
  if (total(s.added)) parts.push(total(s.added) + ' added')
  if (total(s.removed)) parts.push(total(s.removed) + ' removed')
  if (s.reordered) parts.push('reordered')
  const edits = s.edits || []
  if (edits.length) parts.push(edits.length === 1 ? edits[0] : edits.length + ' edits')
  if (!parts.length) return head + ' · edits in draft'
  return head + ' · ' + parts.join(', ') + (parts.length === 1 && total(s.added) ? ' to draft' : ' in draft')
}

export interface FileInfo { name: string, kind: Kind }
// Exactly what publishing would change for the client, one line each, from the last published version and the draft.
// Only changes that actually happened are listed; undoing an edit removes its line.
export function changeList(live: Version, draft: Version, info: (id: string) => FileInfo | undefined): string[] {
  const out: string[] = []
  const nameOf = (id: string) => info(id)?.name || 'a file no longer in the project'
  const noun = (id: string) => { const k = info(id)?.kind; return k === 'photo' ? 'photo' : k === 'video' ? 'video' : 'file' }
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1)
  const place = (v: Version) => { const m = new Map<string, { section: string, index: number }>(); v.sections.forEach(s => s.items.forEach((id, index) => m.set(id, { section: s.name, index }))); return m }
  const L = place(live), D = place(draft), many = draft.sections.filter(s => s.items.length).length > 1
  const added = ids(draft).filter(id => !L.has(id)), removed = ids(live).filter(id => !D.has(id))
  // A file taken out and another put in at the same spot reads as a replacement.
  const replaced: [string, string][] = []
  for (const r of removed) {
    const at = L.get(r)!, a = added.find(x => !replaced.some(p => p[1] === x) && D.get(x)!.section === at.section && D.get(x)!.index === at.index)
    if (a) replaced.push([r, a])
  }
  const addedOnly = added.filter(a => !replaced.some(p => p[1] === a)), removedOnly = removed.filter(r => !replaced.some(p => p[0] === r))
  const fileLines = (list: string[], verb: string, where: (id: string) => string) => {
    if (list.length > 5) { out.push(cap(verb) + ' ' + list.length + ' files'); return }
    for (const id of list) out.push(cap(verb) + ' ' + noun(id) + ': ' + nameOf(id) + where(id))
  }
  for (const [r, a] of replaced) out.push('Replaced ' + noun(r) + ': ' + nameOf(r) + ' → ' + nameOf(a))
  fileLines(addedOnly, 'added', id => many ? ' (in ' + D.get(id)!.section + ')' : '')
  fileLines(removedOnly, 'removed', () => '')
  // Sections: renamed in place, added, removed, or put in a new order. A renamed section is still the same section.
  const ln = live.sections.map(s => s.name), dn = draft.sections.map(s => s.name), renamed = new Map<string, string>()
  const sectionLines: string[] = []
  if (ln.join('\u0000') !== dn.join('\u0000')) {
    if (ln.length === dn.length && ln.every((n, i) => n === dn[i] || (!dn.includes(n) && !ln.includes(dn[i]))))
      ln.forEach((n, i) => { if (n !== dn[i]) { renamed.set(n, dn[i]); sectionLines.push('Renamed section: ' + n + ' → ' + dn[i]) } })
    else {
      for (const n of dn) if (!ln.includes(n)) sectionLines.push('New section: ' + n)
      for (const n of ln) if (!dn.includes(n)) sectionLines.push('Removed section: ' + n)
      if (dn.filter(n => ln.includes(n)).join('\u0000') !== ln.filter(n => dn.includes(n)).join('\u0000')) sectionLines.push('Sections in a new order')
    }
  }
  const was = (name: string) => renamed.get(name) || name
  // Files kept in both versions: moved between sections, or a new order within one.
  const shared = ids(draft).filter(id => L.has(id))
  const moved = shared.filter(id => was(L.get(id)!.section) !== D.get(id)!.section)
  if (moved.length > 5) out.push('Moved ' + moved.length + ' files between sections')
  else for (const id of moved) out.push('Moved ' + noun(id) + ': ' + nameOf(id) + ' to ' + D.get(id)!.section)
  for (const s of draft.sections) {
    const before = (live.sections.find(x => was(x.name) === s.name)?.items || []).filter(id => D.get(id)?.section === s.name)
    const after = s.items.filter(id => before.includes(id))
    if (after.length > 1 && after.join() !== before.join()) out.push('New order' + (draft.sections.length > 1 ? ' in ' + s.name : '') + ': ' + after.slice(0, 4).map(nameOf).join(', ') + (after.length > 4 ? '…' : ''))
  }
  out.push(...sectionLines)
  if ((live.coverFile || '') !== (draft.coverFile || '')) out.push(draft.coverFile ? (live.coverFile ? 'New cover: ' : 'Cover added: ') + nameOf(draft.coverFile) : 'Cover removed')
  else if (draft.coverFile && focusOf(live) !== focusOf(draft)) out.push('Cover position adjusted')
  const lm = (live.message || '').trim(), dm = (draft.message || '').trim()
  if (lm !== dm) out.push(dm ? (lm ? 'Welcome message edited' : 'Welcome message added') : 'Welcome message removed')
  if ((live.featured || '') !== (draft.featured || '')) out.push(draft.featured ? 'Featured film: ' + nameOf(draft.featured) : 'Featured film removed')
  return out
}

// What can still be added to a gallery, by the same rule the builder's picker uses: any finished upload not yet placed.
// Files still uploading can't be added; processing or failed previews can, and are counted so the wording is accurate.
export interface FileLite { id: string, mime: string, name: string, state: string }
export const addable = (f: { state: string }) => f.state !== 'uploading'
export interface Availability { counts: Counts, processing: number, failed: number, uploading: number }
export function availability(files: FileLite[], placed: Set<string>): Availability {
  const counts = zero(); let processing = 0, failed = 0, uploading = 0
  for (const f of files) {
    if (placed.has(f.id)) continue
    if (!addable(f)) { uploading++; continue }
    add(counts, kindOf(f.mime, f.name))
    if (f.state === 'processing') processing++
    if (f.state === 'failed') failed++
  }
  return { counts, processing, failed, uploading }
}
// For a gallery that hasn't been published: "0 photos added · 4 available", "3 photos in draft · 2 more available".
export function draftLine(s: Summary, a: Availability) {
  const n = total(a.counts), placed = total(s.draft)
  const kinds = [a.counts.photos, a.counts.videos, a.counts.files].filter(Boolean).length
  const word = kinds === 1 ? (a.counts.photos ? 'photos' : a.counts.videos ? 'videos' : 'files') : 'files'
  const extra = [a.processing ? a.processing + ' still processing' : '', a.failed ? a.failed + ' without a preview' : '', a.uploading ? a.uploading + ' uploading' : ''].filter(Boolean).join(', ')
  if (!placed) {
    if (!n) return a.uploading ? a.uploading + (a.uploading === 1 ? ' file' : ' files') + ' uploading · nothing to add yet' : 'No files yet · upload to start'
    return '0 ' + word + ' added · ' + (kinds === 1 ? String(n) : countText(a.counts)) + ' available' + (extra ? ' (' + extra + ')' : '')
  }
  return countText(s.draft) + ' in draft' + (n ? ' · ' + n + ' more available' : '') + (extra ? ' (' + extra + ')' : '')
}
