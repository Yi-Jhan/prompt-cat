import { PW, SNOW_EDGE, SNOW_TAPER, clamp } from './geometry'

// ---------------------------------------------------------------------------
// The snow field's shape: how deep it lies at each sprite pixel across, from
// a seed. Shared by the snow's drawing (snow.tsx), which draws the field,
// and the snowman's (snowman.tsx), which stands in it.
// ---------------------------------------------------------------------------

// The field's depth in sprite pixels: its drifts lie between these.
const SNOW_MIN = 3
const SNOW_MAX = 8
// Under a clear sky, what fell has settled: its drifts stand this much of
// their height over the least, between 3 and 4.5 sprite pixels. No shallower:
// the cat's feet and the snowman's foot are sunk in it as in any field.
const SETTLED = 0.3

// A number in [0, 1) from two whole numbers, the same every time.
export function hash(a: number, b: number): number {
  let n = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// A terrain's waves: each a length (sprite pixels to a radian), a height and
// a phase. A long swell with a shorter one riding it, and nothing shorter:
// the field is smooth. All from the seed, so a seed is a terrain.
type Wave = readonly [length: number, height: number, phase: number]
let wavesSeed = -1
let waves: readonly Wave[] = []
function wavesOf(seed: number): readonly Wave[] {
  if (seed === wavesSeed) return waves
  wavesSeed = seed
  waves = [
    [26 + hash(seed, 1) * 16, 1.2 + hash(seed, 2) * 0.6, hash(seed, 3) * 6.28],
    [11 + hash(seed, 4) * 7, 0.4 + hash(seed, 5) * 0.4, hash(seed, 6) * 6.28],
  ]
  return waves
}

// The field's depth in sprite pixels, at a sprite pixel across.
function snowDepth(x: number, seed: number): number {
  let depth = (SNOW_MIN + SNOW_MAX) / 2
  for (const [length, height, phase] of wavesOf(seed)) depth += Math.sin(x / length + phase) * height
  return clamp(depth, SNOW_MIN, SNOW_MAX)
}

// How much of the field stands at a column across a region so many columns
// wide: none past its ends, rising on a quarter circle over the taper, all of
// it between.
function snowBank(column: number, columns: number): number {
  const e = clamp(Math.min(column - SNOW_EDGE, columns - SNOW_EDGE - column) / SNOW_TAPER, 0, 1)
  return Math.sqrt(1 - (1 - e) * (1 - e))
}

// The field's depth in sprite pixels, at a sprite pixel across a region so
// many columns wide, its ends sloping away; settled, under a clear sky.
export function fieldDepth(x: number, seed: number, columns: number, isSettled = false): number {
  const depth = snowDepth(x, seed)
  return (isSettled ? SNOW_MIN + (depth - SNOW_MIN) * SETTLED : depth) * snowBank(x * PW, columns)
}
