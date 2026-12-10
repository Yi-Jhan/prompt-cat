import type { ClientModule, ClientSurface, RenderElement } from 'claude-code'

import { fieldDepth, hash } from './field'
import { PH, PW, SEAM, SNOW_EDGE, SNOW_FIELD, round } from './geometry'
import type { Run } from './geometry'
import { SNOW_DEFAULTS, propsOf } from './props'
import { MAX_ROWS, REGION_ROWS } from './region'
import type { SnowProps } from './props'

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

// The white along its top, in sprite pixels.
const SNOW_CREST = 1
// The field is drawn finer than a sprite pixel, and each of its pixels on an
// edge part filled, in as many steps as the boxes allow: the finest of these
// (pixels to a sprite pixel, steps to a pixel) whose boxes fit FIELD_BOXES.
// A wide region has more slopes, so it takes a coarser one.
const FIELD_FINENESS = [
  [1.5, 4],
  [1.5, 3],
  [1.5, 2],
  [1, 2],
  [1, 1],
] as const
// The most boxes the field may take: with the flakes, the snow's drawing
// stays well inside what the engine draws.
const FIELD_BOXES = 520
// Flakes fall through this many rows, from a little over the tallest the
// region gets. Only the region's usual rows show them, so the snow does not
// reach higher while the region grows (for the pointer over the cat, ready to
// pick it up).
const SNOW_FALL = MAX_ROWS + 0.5
// Columns of the region to each flake.
const SNOW_SPREAD = 1.7
// The most flakes there are, however wide the region: past some 600 columns
// they spread thinner, and the drawing stays well inside what the engine
// draws (a Client whose tree serializes past 100,000 characters unmounts).
const MAX_FLAKES = 350

// The field's white top, far flakes and near flakes.
const CREST = '#ffffff'
const FAR = '#a9bcd6'
const NEAR = '#c6d5e9'

type Rect = Run<string>

// Two hex digits of opacity.
const hex2 = (n: number) => Math.round(n * 255).toString(16).padStart(2, '0')

// Where across a row of heights each is at least `t`: [from, how many].
function spans(heights: readonly number[], t: number): [number, number][] {
  const out: [number, number][] = []
  let from = -1
  heights.forEach((h, x) => {
    if (h >= t) {
      if (from < 0) from = x
    } else if (from >= 0) {
      out.push([from, x - from])
      from = -1
    }
  })
  if (from >= 0) out.push([from, heights.length - from])
  return out
}

// A colour standing up from the bottom to a height at each pixel across,
// heights in `steps`ths of a pixel; y counts pixels up from the bottom. The
// top pixel at each is part filled: one box a step, over all that reaches
// that step, and the boxes of one pixel's steps lie over each other, each
// thinner the higher it goes, each as opaque as makes the stack as opaque as
// its steps. Then a solid box for each whole pixel's level. Rather than one
// box for each pixel's shade, one for each step a slope climbs: a field
// has few slopes, and they are gentle.
function stand(heights: readonly number[], steps: number, colour: string): Rect[] {
  const out: Rect[] = []
  const top = Math.max(0, ...heights)
  for (let t = 1; t <= top; t++) {
    const step = t % steps
    if (step === 0) continue
    const c = colour + hex2(1 / (steps - step + 1))
    for (const [x, w] of spans(heights, t)) out.push({ x, y: Math.floor(t / steps), w, h: 1, c })
  }
  for (let level = 1; level * steps <= top; level++) {
    for (const [x, w] of spans(heights, level * steps)) out.push({ x, y: 0, w, h: level, c: colour })
  }
  return out
}

// The field over a region so many columns wide, white along its top, in
// pixels `fine` to a sprite pixel: its boxes, and how many pixels across.
// Kept, as it only changes on a resize.
type Field = { rects: Rect[]; across: number; fine: number }
let fieldKey = ''
let field: Field = { rects: [], across: 0, fine: 1 }
function snowField(seed: number, columns: number): Field {
  const key = `${seed},${columns}`
  if (key === fieldKey) return field
  for (const [fine, steps] of FIELD_FINENESS) {
    const across = Math.floor((columns / PW) * fine)
    const depth = Array.from({ length: across }, (_, x) => fieldDepth((x + 0.5) / fine, seed, columns) * fine)
    // The white, then the field over it, its top the crest's depth down.
    const rects = [
      ...stand(depth.map(d => Math.round(d * steps)), steps, CREST),
      ...stand(depth.map(d => Math.max(0, Math.round((d - SNOW_CREST * fine) * steps))), steps, SNOW_FIELD),
    ]
    field = { rects, across, fine }
    if (rects.length <= FIELD_BOXES) break
  }
  fieldKey = key
  return field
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

/** The tick the flakes are drawn at. */
type SnowState = { t: number }

// The latest props, set on every draw; there is one snow.
let latest: SnowProps = SNOW_DEFAULTS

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
let fieldDrawnFrom: Field | null = null
let fieldDrawn: RenderElement[] = []

const snow: ClientModule<SnowProps, SnowState> = (props, surface) => {
  latest = propsOf(SNOW_DEFAULTS, props)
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
      width={round(width + SEAM)}
      height={round(height + SEAM)}
      backgroundColor={color}
    />
  )

  // The field's pixels, stretched a hair so they end at the region's edge.
  const fieldNow = snowField(latest.terrain, columns)
  if (fieldNow !== fieldDrawnFrom) {
    fieldDrawnFrom = fieldNow
    const pw = columns / fieldNow.across
    const ph = PH / fieldNow.fine
    fieldDrawn = fieldNow.rects.map(r => box(r.x * pw, r.y * ph, r.w * pw, r.h * ph, r.c))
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
