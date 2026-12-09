// Next.js answers a method the API route doesn't export with an empty 405, before Rosette's code runs.
// The local server passes every method through, so only this check catches a missing export.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

test('the API route exports every method the client sends', () => {
  const route = readFileSync('app/api/[...path]/route.ts', 'utf8')
  const exported = new Set([...route.matchAll(/export const (GET|POST|PATCH|PUT|DELETE)=handle/g)].map(m => m[1]))
  const used = new Set<string>(['GET'])
  for (const f of readdirSync('client').filter(f => f.endsWith('.ts')))
    for (const m of readFileSync('client/' + f, 'utf8').matchAll(/api\([^)]*?,\s*'(POST|PATCH|PUT|DELETE)'/g)) used.add(m[1])
  for (const m of readFileSync('client/files.ts', 'utf8').matchAll(/method:\s*'(PUT)'/g)) used.add(m[1])
  assert.ok(used.has('DELETE'), 'the scan should find the project delete call')
  for (const m of used) assert.ok(exported.has(m), m + ' is sent by the client but not exported by app/api/[...path]/route.ts')
})
