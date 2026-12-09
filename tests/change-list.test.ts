// "Review changes": the list names exactly what publishing would change, and nothing else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeList, shortLine, summarize, versionLine, type Version } from '../client/versions.ts'

const names: Record<string, string> = { a: 'EDP06121.jpg', b: 'EDP06131.jpg', c: 'EDP06388.jpg', d: 'EDP06400.jpg', v: 'film.mp4' }
const info = (id: string) => names[id] ? { name: names[id], kind: id === 'v' ? 'video' as const : 'photo' as const } : undefined
const kind = (id: string) => id === 'v' ? 'video' as const : 'photo' as const
const v = (items: string[], extra: Partial<Version> = {}): Version => ({ message: '', featured: '', sections: [{ name: 'Photos', items }], ...extra })
const live = v(['a', 'c'])

test('an added photo is named, and the short line says so', () => {
  const draft = v(['a', 'b', 'c'])
  assert.deepEqual(changeList(live, draft, info), ['Added photo: EDP06131.jpg'])
  const s = summarize(live, draft, kind)
  assert.equal(versionLine(s), '2 photos live · 1 photo added to draft')
  assert.equal(shortLine(s), '2 live · 1 added to draft')
})
test('removal, replacement and reorder are each named', () => {
  assert.deepEqual(changeList(live, v(['a']), info), ['Removed photo: EDP06388.jpg'])
  assert.deepEqual(changeList(live, v(['a', 'd']), info), ['Replaced photo: EDP06388.jpg → EDP06400.jpg'])
  assert.deepEqual(changeList(live, v(['c', 'a']), info), ['New order: EDP06388.jpg, EDP06121.jpg'])
})
test('cover, cover position and welcome message are named, not "other edits"', () => {
  const covered = v(['a', 'c'], { coverFile: 'a', coverFocus: { x: 50, y: 50 } })
  assert.deepEqual(changeList(live, covered, info), ['Cover added: EDP06121.jpg'])
  assert.deepEqual(changeList(covered, { ...covered, coverFocus: { x: 50, y: 20 } }, info), ['Cover position adjusted'])
  assert.deepEqual(changeList(live, v(['a', 'c'], { message: 'Thanks!' }), info), ['Welcome message added'])
  const s = summarize(live, v(['a', 'b', 'c'], { message: 'Thanks!' }), kind)
  assert.equal(versionLine(s), '2 photos live · 1 photo added, message added in draft')
  assert.ok(!versionLine(s).includes('other edits'))
})
test('sections: renamed, new, and files moved between them', () => {
  assert.deepEqual(changeList(live, { ...live, sections: [{ name: 'Selects', items: ['a', 'c'] }] }, info), ['Renamed section: Photos → Selects'])
  const two: Version = { message: '', featured: '', sections: [{ name: 'Photos', items: ['a'] }, { name: 'Details', items: ['c'] }] }
  assert.deepEqual(changeList(live, two, info), ['Moved photo: EDP06388.jpg to Details', 'New section: Details'])
})
test('reverting an edit removes it from the list', () => {
  const edited = v(['a', 'c'], { message: 'Hi' })
  assert.equal(changeList(live, edited, info).length, 1)
  assert.deepEqual(changeList(live, { ...edited, message: '' }, info), [])
  assert.equal(summarize(live, { ...edited, message: '' }, kind).pending, false)
})
