import assert from 'node:assert/strict'
import { applyTrackerUpdate } from '../src/renderer/src/lib/trackerUpdate.ts'

const entry = (id, timestamp) => ({ id, timestamp })
const ids = (list) => list.map(({ id }) => id)
const entries = new Map()

const first = applyTrackerUpdate(entries, {
  full: true,
  set: { a: entry('a', 1), c: entry('c', 3), b: entry('b', 2) },
  removed: []
})
assert.deepEqual(ids(first), ['c', 'b', 'a'])

const second = applyTrackerUpdate(entries, {
  full: false,
  set: { a: entry('a', 5), d: entry('d', 4) },
  removed: ['c', 'unknown']
})
assert.deepEqual(ids(second), ['a', 'd', 'b'])
assert.equal(second[2], first[1])
assert.notEqual(second, first)
assert.deepEqual(ids(first), ['c', 'b', 'a'])

assert.deepEqual(ids(applyTrackerUpdate(entries, { full: true, set: { e: entry('e', 1) }, removed: [] })), ['e'])
assert.deepEqual(applyTrackerUpdate(entries, { full: true, set: {}, removed: [] }), [])

console.log('tracker update OK')
