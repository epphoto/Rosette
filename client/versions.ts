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
  if (!live) return { live: null, draft: count(d), added: zero(), removed: zero(), reordered: false, edited: false, pending: false }
  const l = ids(live), inLive = new Set(l), inDraft = new Set(d)
  // Order: the files both versions share, read in sequence with the section each sits in.
  const place = (v: Version, keep: Set<string>) => v.sections.flatMap(s => s.items.filter(id => keep.has(id)).map(id => s.name + '\u0000' + id)).join('\u0001')
  const shared = new Set(d.filter(id => inLive.has(id)))
  const reordered = place(live, shared) !== place(draft, shared)
  const look = (v: Version) => JSON.stringify([v.message || '', v.featured || '', v.coverFile || '', v.coverFocus || null, v.sections.map(s => s.name)])
  const edited = look(live) !== look(draft)
  const added = count(d.filter(id => !inLive.has(id))), removed = count(l.filter(id => !inDraft.has(id)))
  const pending = JSON.stringify(live) !== JSON.stringify(draft)
  return { live: count(l), draft: count(d), added, removed, reordered, edited, pending }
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
  if (s.edited) diff.push(diff.length ? 'other edits' : 'text or cover edited')
  const only = diff.length === 1 && total(s.added) > 0
  return head + ' · ' + (only ? diff[0] + ' to draft' : diff.length ? diff.join(', ') + ' in draft' : 'draft has unpublished edits')
}
