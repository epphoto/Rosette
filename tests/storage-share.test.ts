// Storage shares never contradict each other: no 100% while another project has a positive share.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { share } from '../client/storage.ts'

test('storage shares', () => {
  assert.equal(share(0, 0), '')                       // nothing stored: no percentage
  assert.equal(share(500, 500), '100%')               // one project holds everything
  assert.deepEqual([share(500, 1000), share(500, 1000)], ['50%', '50%'])
  const big = 256.7e6, small = 496.8e3, total = big + small
  assert.deepEqual([share(big, total), share(small, total)], ['>99%', '<1%'])
})
