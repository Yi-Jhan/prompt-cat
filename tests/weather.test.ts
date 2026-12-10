import { expect, test } from 'claude-code/testing'

import { SKIES, monthOf, seedAt, skyOf, snowLies } from '../hooks/weather'
import type { Sky } from '../hooks/weather'

const HOUR = 3_600_000
const DAY = 24 * HOUR
// 00:00 UTC on 1 January 2026.
const Y2026 = 1767225600000
// Noon UTC on the 15th of each month of 2026, by the month (1 to 12).
const MID: number[] = []
for (let day = Y2026; MID.length < 13; day += DAY) {
  if (MID.length === 0) MID.push(0)
  if (monthOf(day) === MID.length) MID.push(day + 14 * DAY + 12 * HOUR)
}
// 00:00 UTC on 24 December 2026.
const EVE = 1796083200000 + 23 * DAY

// Three thousand conversations' seeds.
const SEEDS = Array.from({ length: 3000 }, (_, i) => 1 + i * 7919)

test('the month of a day, by the calendar', () => {
  expect(monthOf(Y2026)).toBe(1)
  expect(monthOf(Y2026 + 58 * DAY)).toBe(2)
  expect(monthOf(Y2026 + 59 * DAY)).toBe(3)
  // 29 February 2028, and the day after.
  expect(monthOf(Y2026 + (730 + 59) * DAY)).toBe(2)
  expect(monthOf(Y2026 + (730 + 60) * DAY)).toBe(3)
  expect(monthOf(Y2026 + 364 * DAY)).toBe(12)
  for (let month = 1; month <= 12; month++) expect(monthOf(MID[month]!)).toBe(month)
  expect(monthOf(EVE)).toBe(12)
})

test('every month has its shares of snow and of rain, no more than every conversation between them', () => {
  for (let month = 1; month <= 12; month++) {
    const [snow, rain] = SKIES[month]!
    expect(snow).toBeGreaterThanOrEqual(0)
    expect(rain).toBeGreaterThanOrEqual(0)
    expect(snow + rain).toBeLessThanOrEqual(100)
  }
})

// The skies of the conversations begun at a time, by their share in a hundred.
const skiesAt = (ms: number) => {
  const skies = SEEDS.map(seed => skyOf(ms, seed))
  const share = (sky: Sky) => (skies.filter(s => s === sky).length / skies.length) * 100
  return { snow: share('snow'), rain: share('rain'), clear: share('clear') }
}

test('each month has about its shares of snowy and of rainy conversations, and none of a sky it has no share of', () => {
  for (let month = 1; month <= 12; month++) {
    const [snow, rain] = SKIES[month]!
    const seen = skiesAt(MID[month]!)
    // Within five in a hundred of each share.
    expect(Math.abs(seen.snow - snow)).toBeLessThan(5)
    expect(Math.abs(seen.rain - rain)).toBeLessThan(5)
    if (snow === 0) expect(seen.snow).toBe(0)
    if (rain === 0) expect(seen.rain).toBe(0)
  }
})

test('in winter it snows in most conversations; of the rest, more are clear than rainy, and some are rainy', () => {
  for (const month of [12, 1, 2]) {
    const seen = skiesAt(MID[month]!)
    expect(seen.snow).toBeGreaterThan(50)
    expect(seen.clear).toBeGreaterThan(seen.rain)
    expect(seen.rain).toBeGreaterThan(5)
  }
})

test('from March to November it never snows, and each month has its rainy conversations and more clear ones', () => {
  for (let month = 3; month <= 11; month++) {
    const seen = skiesAt(MID[month]!)
    expect(seen.snow).toBe(0)
    expect(seen.rain).toBeGreaterThan(0)
    expect(seen.clear).toBeGreaterThan(seen.rain)
  }
})

test('a conversation keeps its sky all through a month: its seed draws it, not the day or the hour', () => {
  for (const seed of SEEDS.slice(0, 300)) {
    const sky = skyOf(MID[7]!, seed)
    for (const later of [1, HOUR, DAY, 10 * DAY]) expect(skyOf(MID[7]! + later, seed)).toBe(sky)
  }
})

test('a conversation has a seed of its own, from when it began: whole, never 0, the same for the same time', () => {
  for (const at of [0, 1, Y2026, MID[7]!, MID[7]! + 0.5, EVE]) {
    expect(Number.isInteger(seedAt(at))).toBe(true)
    expect(seedAt(at)).toBeGreaterThan(0)
    expect(seedAt(at)).toBe(seedAt(at))
  }
  expect(seedAt(MID[7]! + 1)).not.toBe(seedAt(MID[7]!))
})

test('conversations begun on one day have skies of their own, whether a second, a minute or an hour apart', () => {
  for (const apart of [1000, 60_000, HOUR]) {
    const skies = Array.from({ length: 600 }, (_, i) => MID[6]! + i * apart).map(at => skyOf(at, seedAt(at)))
    expect(skies.includes('rain')).toBe(true)
    expect(skies.includes('clear')).toBe(true)
    // Each is drawn apart from the one before it.
    const same = skies.filter((sky, i) => i > 0 && sky === skies[i - 1]).length
    expect(same).toBeLessThan(skies.length * 0.7)
  }
})

test('on 24 and 25 December it always snows, wherever the person is', () => {
  // All of both days by UTC.
  for (let at = EVE; at < EVE + 2 * DAY; at += HOUR) {
    for (const seed of SEEDS.slice(0, 200)) expect(skyOf(at, seed)).toBe('snow')
  }
  // And while it is one of those days anywhere: from the 24th beginning
  // furthest east (UTC+14) to the 25th ending furthest west (UTC-12).
  for (const at of [EVE - 14 * HOUR, EVE - 1, EVE + 2 * DAY, EVE + 2 * DAY + 12 * HOUR - 1]) {
    for (const seed of SEEDS.slice(0, 200)) expect(skyOf(at, seed)).toBe('snow')
  }
  // Before and after, a conversation may be clear, as on any winter day.
  for (const at of [EVE - 14 * HOUR - 1, EVE + 2 * DAY + 12 * HOUR]) {
    expect(SEEDS.slice(0, 200).some(seed => skyOf(at, seed) === 'clear')).toBe(true)
  }
})

test('snow lies while it snows, and in winter under a clear sky too; rain leaves none, and out of winter a clear sky has none', () => {
  for (let month = 1; month <= 12; month++) {
    const isWinter = [12, 1, 2].includes(month)
    expect(snowLies(MID[month]!, 'snow')).toBe(true)
    expect(snowLies(MID[month]!, 'clear')).toBe(isWinter)
    expect(snowLies(MID[month]!, 'rain')).toBe(false)
  }
})
