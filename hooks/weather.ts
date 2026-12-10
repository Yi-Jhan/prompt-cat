import { hash } from './field'

// ---------------------------------------------------------------------------
// The weather: what the sky does over a conversation. Each month has its
// shares of snowy and of rainy conversations, and each conversation draws its
// lot from its own seed: another conversation may have another sky, and a
// reload keeps the one it has. Months and days are UTC's: the hooks module is
// not told the person's time zone.
// ---------------------------------------------------------------------------

export type Sky = 'clear' | 'snow' | 'rain'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

/**
 * Out of a hundred conversations begun in each month (1 to 12), how many it
 * snows in and how many it rains in; the rest are clear. In winter it snows
 * in most, and now and then a cold rain falls instead. Out of winter it
 * never snows, and it rains now and then: most in the plum rains of May and
 * June, least in October and November.
 */
export const SKIES: Readonly<Record<number, readonly [snow: number, rain: number]>> = {
  1: [60, 15],
  2: [60, 15],
  3: [0, 30],
  4: [0, 30],
  5: [0, 45],
  6: [0, 45],
  7: [0, 25],
  8: [0, 25],
  9: [0, 30],
  10: [0, 20],
  11: [0, 20],
  12: [60, 15],
}

// What a conversation's lot is drawn with, beside its seed: the snow field
// takes the numbers below it (field.ts), and the snowman's place the one
// above (snowman.tsx).
const LOT = 7
// How many seeds there are to draw from.
const SEEDS = 2_000_000_000

/**
 * The seed of a conversation begun at a time: what its sky and its snow field
 * are drawn from. Whole, and never 0, which is no seed yet.
 */
export const seedAt = (ms: number): number => 1 + (Math.floor(ms) % SEEDS)

// The month (1 to 12) and the day of it (UTC) of a time in milliseconds since
// the epoch, by arithmetic on the day count: the proleptic Gregorian calendar.
const dateOf = (ms: number): { month: number; day: number } => {
  const z = Math.floor(ms / DAY_MS) + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  return { month: mp < 10 ? mp + 3 : mp - 9, day: doy - Math.floor((153 * mp + 2) / 5) + 1 }
}

/** The month (1 to 12, UTC) of a time in milliseconds since the epoch. */
export const monthOf = (ms: number): number => dateOf(ms).month

// Christmas Eve and Christmas Day somewhere: with no time zone to go by, the
// two days at their widest, from the 24th beginning furthest east (UTC+14) to
// the 25th ending furthest west (UTC-12).
const isChristmas = (ms: number): boolean =>
  [ms + 14 * HOUR_MS, ms - 12 * HOUR_MS].some(at => {
    const { month, day } = dateOf(at)
    return month === 12 && (day === 24 || day === 25)
  })

// The months snow lies in whenever it is not raining: winter.
const WINTER = new Set([12, 1, 2])

/**
 * Whether snow lies on the ground at a time, under such a sky: while it
 * snows; and in winter under a clear sky too, what fell before, thinner.
 * Rain leaves none.
 */
export const snowLies = (ms: number, sky: Sky): boolean => sky === 'snow' || (sky === 'clear' && WINTER.has(monthOf(ms)))

/**
 * The sky of the conversation with this seed, at a time in milliseconds since
 * the epoch: its lot against the shares of the month it is. At Christmas it
 * always snows.
 */
export const skyOf = (ms: number, seed: number): Sky => {
  if (isChristmas(ms)) return 'snow'
  const [snow, rain] = SKIES[monthOf(ms)] ?? [0, 0]
  const lot = hash(seed, LOT) * 100
  return lot < snow ? 'snow' : lot < snow + rain ? 'rain' : 'clear'
}
