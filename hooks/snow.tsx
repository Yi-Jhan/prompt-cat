import type { ClientModule, ClientSurface, RenderElement } from 'claude-code'

import { PH, PW, SNOW_EDGE, SNOW_FIELD, SNOW_TAPER, clamp, mergeRuns, round } from './geometry'
import type { Run } from './geometry'
import { REGION_ROWS } from './region'

// ---------------------------------------------------------------------------
// Snow: a field along the prompt's edge, and flakes drifting down onto it.
//
// Drawn by a Client of its own under the cat's, so the flakes moving redraw
// the snow alone and never the cat, and neither drawing grows past what the
// engine draws however wide the region is.
// ---------------------------------------------------------------------------

const TICK_MS = 100
// Asleep with nobody near, the snow is redrawn once in this many ticks.
const IDLE_EVERY = 4

// The field's depth in sprite pixels: its drifts lie between these.
const SNOW_MIN = 3
const SNOW_MAX = 8
// The white along its top, in sprite pixels.
const SNOW_CREST = 1
// Flakes fall through this many rows, the tallest the region gets. Only the
// region's usual rows show them, so the snow does not reach higher while the
// region grows (for the pointer over the cat, ready to pick it up).
const SNOW_FALL = 7.5
// Columns of the region to each flake.
const SNOW_SPREAD = 1.7
// The most flakes there are, however wide the region: past some 600 columns
// they spread thinner, and the drawing stays well inside what the engine
// draws (a Client whose tree serializes past 100,000 characters unmounts).
const MAX_FLAKES = 350

// The field's white top, its top edge where a pixel is only half snow (so its
// slopes read smooth instead of stepped), far flakes and near flakes.
const CREST = '#ffffff'
const HALF = 'rgba(255, 255, 255, 0.55)'
const FAR = '#a9bcd6'
const NEAR = '#c6d5e9'

// A number in [0, 1) from two whole numbers, the same every time.
function hash(a: number, b: number): number {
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
// many columns wide, its ends sloping away.
function fieldDepth(x: number, seed: number, columns: number): number {
  return snowDepth(x, seed) * snowBank(x * PW, columns)
}

type Rect = Run<string>

// The field over a region so many pixels wide: white along its top. Kept, as
// it only changes on a resize.
let fieldKey = ''
let fieldRects: Rect[] = []
function snowField(w: number, seed: number, columns: number): Rect[] {
  const key = `${w},${seed},${columns}`
  if (key === fieldKey) return fieldRects
  const g = Array.from({ length: SNOW_MAX }, () => Array<string | null>(w).fill(null))
  for (let x = 0; x < w; x++) {
    const depth = fieldDepth(x + 0.5, seed, columns)
    // Whole pixels of snow, and how much of the one above them is snow too:
    // that one is drawn part white.
    let full = Math.floor(depth)
    const part = Math.round((depth - full) * 2)
    if (part === 2) full++
    const top = SNOW_MAX - full
    for (let y = top; y < SNOW_MAX; y++) g[y]![x] = y < top + SNOW_CREST ? CREST : SNOW_FIELD
    // One half-white step between levels: neighbours share it, so it stays
    // a few long boxes rather than one per column.
    if (part === 1 && top > 0) g[top - 1]![x] = HALF
  }
  fieldKey = key
  fieldRects = mergeRuns(g)
  return fieldRects
}

/** A flake: left edge in columns, bottom in rows, and its side in sprite pixels. */
type Flake = { x: number; y: number; size: 1 | 2 }

// The flakes showing at a tick, over a region so many columns by rows. Each
// falls at its own pace, swaying, from somewhere new every time round, and is
// gone where it meets the field. Near ones are larger and faster. Worked out
// from the tick alone, so the state carries a number, not every flake.
function snowFlakes(t: number, columns: number, rows: number, seed: number): Flake[] {
  const out: Flake[] = []
  const count = Math.min(MAX_FLAKES, Math.round(columns / SNOW_SPREAD))
  for (let i = 0; i < count; i++) {
    const isNear = hash(i, 0) < 0.35
    const size = isNear ? 2 : 1
    const speed = isNear ? 0.05 + hash(i, 1) * 0.015 : 0.028 + hash(i, 1) * 0.012
    const fallen = hash(i, 2) * SNOW_FALL + t * speed
    const lap = Math.floor(fallen / SNOW_FALL)
    const py = Math.floor((SNOW_FALL - (fallen - lap * SNOW_FALL)) / PH)
    if ((py + size) * PH > rows) continue
    const sway = Math.sin(t * (0.05 + hash(i, 3) * 0.05) + hash(i, 4) * 6.28) * (isNear ? 0.7 : 0.45)
    const px = Math.floor((hash(i, 5 + lap) * columns + sway) / PW)
    // Only over the field: none falls past the message box's sides.
    if (px * PW < SNOW_EDGE || (px + size) * PW > columns - SNOW_EDGE) continue
    if (py < fieldDepth(px, seed, columns)) continue
    out.push({ x: px * PW, y: py * PH, size })
  }
  return out
}

type SnowProps = {
  /** The seed the field's rises and dips come from: one to a conversation. */
  terrain: number
  /** The cat is asleep and nobody is near: the snow may fall in steps. */
  idle: boolean
}

/** The tick the flakes are drawn at. */
type SnowState = { t: number }

// The latest props, set on every draw; there is one snow.
let latest: SnowProps = { terrain: 0, idle: false }

function start(surface: ClientSurface<SnowState>) {
  // Ticks since the snow began.
  let now = 0
  surface.every(TICK_MS, () => {
    now++
    // Asked for less motion, the field lies there and nothing falls.
    if (surface.isMotionReduced) return
    const t = latest.idle ? now - (now % IDLE_EVERY) : now
    if (t !== surface.state?.t) surface.setState({ t })
  })
  surface.setState({ t: 0 })
}

// The field's boxes, and the rectangles they were drawn from.
let fieldDrawnFrom: Rect[] | null = null
let fieldDrawn: RenderElement[] = []

const snow: ClientModule<SnowProps, SnowState> = (props, surface) => {
  latest = {
    terrain: typeof props.terrain === 'number' ? props.terrain : 0,
    idle: props.idle === true,
  }
  if (surface.state === undefined) start(surface)

  const { Box } = surface.elements
  const { columns } = surface
  if (columns <= 0) return <Box width="100%" height="100%" />

  // Placed up from the region's bottom edge, which stays put as the region
  // grows or shrinks.
  const box = (left: number, bottom: number, width: number, height: number, color: string) => (
    <Box
      position="absolute"
      left={round(left)}
      bottom={round(bottom)}
      width={round(width + 0.02)}
      height={round(height + 0.02)}
      backgroundColor={color}
    />
  )

  // The field's pixels, stretched a hair so they end at the region's edge.
  const fieldW = Math.floor(columns / PW)
  const fieldRows = snowField(fieldW, latest.terrain, columns)
  if (fieldRows !== fieldDrawnFrom) {
    fieldDrawnFrom = fieldRows
    const pw = columns / fieldW
    fieldDrawn = fieldRows.map(r => box(r.x * pw, (SNOW_MAX - r.y - r.h) * PH, r.w * pw, r.h * PH, r.c))
  }

  const flakes = surface.isMotionReduced ? [] : snowFlakes(surface.state?.t ?? 0, columns, REGION_ROWS, latest.terrain)
  const flake = (f: Flake) => box(f.x, f.y, f.size * PW, f.size * PH, f.size === 2 ? NEAR : FAR)

  // Back to front: the field, far flakes, near flakes. The cat is drawn over
  // all of it, by its own Client.
  return (
    <Box width="100%" height="100%">
      {fieldDrawn}
      {flakes.filter(f => f.size === 1).map(flake)}
      {flakes.filter(f => f.size === 2).map(flake)}
    </Box>
  )
}

export default snow
