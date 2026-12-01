// Self-check for the trade scan post-processing. Run: node --experimental-strip-types build/check-trade-scan.mjs
import assert from 'node:assert/strict'
import { fuzzRatio, parseTradeScan, TradeScanError } from '../src/shared/tradeScan.ts'

// fuzz.ratio parity with rapidfuzz
assert.equal(fuzzRatio('abc', 'abc'), 100)
assert.equal(fuzzRatio('', ''), 100)
assert.equal(Math.round(fuzzRatio('vehicle', 'vehicel')), 86)
assert.equal(fuzzRatio('abc', 'xyz'), 0)

const det = (text, x, y, w = 120, h = 20, conf = 0.9) => ({ x0: x, y0: y, x1: x + w, y1: y + h, text, conf })
const catalog = [
  { id: 222, name: 'Torpedo', type: 'Vehicle' },
  { id: 170, name: 'Javelin', type: 'Vehicle' },
  { id: 549, name: 'HyperBlue Level 3', type: 'HyperChrome' },
  { id: 9, name: 'Torpedo Engine', type: 'Engine' }
]

// Two labels on top (offering), one at the bottom (requesting); UI noise and below-window text ignored.
const result = parseTradeScan(
  [
    det('Vehicle', 100, 100),
    det('TORPEDO', 100, 125),
    det('HyperChrome', 300, 100),
    det('HYPERBLUE LEVEL 3', 300, 125),
    det('Vehicle', 100, 400),
    det('JAVELN', 100, 425),
    det('trade chat', 500, 300),
    det('Accept', 100, 600),
    det('Decline', 300, 600),
    det('TORPEDO', 100, 900)
  ],
  1000,
  catalog
)
assert.deepEqual(
  result.offering.map((i) => i.id),
  [222, 549]
)
assert.deepEqual(
  result.requesting.map((i) => i.id),
  [170]
)

const oneRow = (y) => [
  ...[0, 1, 2, 3].flatMap((i) => [det('Vehicle', 50 + i * 116, y + (i % 2) * 6, 60), det('TORPEDO', 50 + i * 116, y + 25, 90)]),
  det('EXIT', 740, 570, 45, 27),
  det('READY', 868, 570, 67, 27)
]
const bottomOnly = parseTradeScan(oneRow(368), 1080, catalog)
assert.deepEqual([bottomOnly.offering.length, bottomOnly.requesting.length], [0, 4])
const topOnly = parseTradeScan(oneRow(132), 1080, catalog)
assert.deepEqual([topOnly.offering.length, topOnly.requesting.length], [4, 0])

// Accept/Decline alone isn't the trade menu; Exit or Ready is.
assert.equal(result.inTradeMenu, false)
assert.equal(parseTradeScan([det('Vehicle', 100, 100), det('TORPEDO', 100, 125), det('Ready', 100, 600)], 1000, catalog).inTradeMenu, true)
assert.equal(parseTradeScan([det('Exit (3)', 100, 600)], 1000, catalog).inTradeMenu, true)

// Pipe-split + too many regions
assert.throws(
  () => parseTradeScan(Array.from({ length: 51 }, (_, i) => det('a | b', 0, i * 10)), 1000, catalog),
  (e) => e instanceof TradeScanError && e.code === 'too_many_text_regions'
)

// Lowercase names never pair; skipped categories never match.
assert.deepEqual(parseTradeScan([det('Vehicle', 100, 100), det('torpedo', 100, 125)], 1000, catalog).offering, [])


// Pity banner, as read from a real bonus roll (OCR reads "TO" as "T0").
import { parsePityScan } from '../src/shared/tradeScan.ts'
const pityDet = (text, conf = 0.97) => ({ x0: 0, y0: 0, x1: 1, y1: 1, text, conf })
assert.deepEqual(
  parsePityScan([pityDet('JEWELRY STORE ROBBERY BONUS ROLL'), pityDet('CASH'), pityDet('100.1% T0 GUARANTEED HYPERCHROME')]),
  { color: 'HyperDiamond', pity: 100 }
)
assert.deepEqual(parsePityScan([pityDet('POWER PLANT ROBBERY BONUS ROLL'), pityDet('42.5% TO GUARANTEED HYPERCHROME')]), {
  color: 'HyperPurple',
  pity: 42.5
})
assert.equal(parsePityScan([pityDet('JEWELRY STORE ROBBERY BONUS ROLL')]), null)
assert.equal(parsePityScan([pityDet('BANK TRUCK ROBBERY BONUS ROLL'), pityDet('50% TO GUARANTEED HYPERCHROME')]), null)
assert.equal(parsePityScan([pityDet('Robbery Success: $500'), pityDet('100.1% TO GUARANTEED HYPERCHROME', 0.3)]), null)

console.log('trade scan checks passed')
