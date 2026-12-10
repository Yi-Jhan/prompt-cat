import type { ClientModule } from 'claude-code'

import { startFall } from './fall'
import type { Fall } from './fall'
import { hash } from './field'
import { LEAF, PH, PW, PLANTED, SEAM, SNOW_EDGE, leafTop, plantedTop, round } from './geometry'
import { RAIN_DEFAULTS, propsOf } from './props'
import { REGION_ROWS } from './region'
import type { RainProps } from './props'

// ---------------------------------------------------------------------------
// Rain: drops slanting down over the prompt's edge, and a little splash where
// a near one lands.
//
// Drawn by a Client of its own under the cat's, as the snow is (snow.tsx), so
// the drops falling redraw the rain alone and never the cat.
// ---------------------------------------------------------------------------

// Asleep with nobody near, the rain is redrawn once in this many ticks: it
// falls fast, and in longer steps it would only flicker.
const IDLE_EVERY = 2
// Drops start this far over the region's usual rows, and only those rows show
// them, so the rain does not reach higher while the region grows.
const RAIN_TOP = REGION_ROWS + 0.3
// Columns of the region to each drop.
const RAIN_SPREAD = 1.6
// The most drops there are, however wide the region: past 400 columns they
// spread thinner, and the drawing stays well inside what the engine draws.
const MAX_DROPS = 250
// How far a drop goes left for each row it falls, in columns: a sprite pixel
// across to five down.
const SLANT = PW / (5 * PH)
// A drop's length in sprite pixels, near and far: a streak, as it falls fast.
const NEAR_DROP = 8
const FAR_DROP = 5
// The least of a drop that shows, in sprite pixels, as it comes in at the top
// and goes into the ground.
const MIN_DROP = 2
// A near drop's splash lasts this many ticks.
const SPLASH_TICKS = 3

// Far drops; near drops and their splashes. Blues that read on a dark theme
// and on a light one.
const FAR = '#6f8db8'
const NEAR = '#8fb0dc'

/** A box of the rain: left edge in columns, bottom in rows, its size, its colour. */
type Wet = { x: number; y: number; w: number; h: number; c: string }

// A place across, on the sprite's pixels.
const across = (columns: number) => Math.floor(columns / PW) * PW

// A splash at a tick of its short life, about the sprite pixel a drop landed
// on: a dab on the ground, two specks thrown up and out, then down further
// out, fainter. base: how high what it landed on is (rows).
function splash(x: number, age: number, base = 0): Wet[] {
  if (age === 0) return [{ x: x - PW, y: base, w: 3 * PW, h: PH, c: NEAR }]
  const out = age + 1
  const up = base + (age === 1 ? PH : 0)
  const c = NEAR + (age === 1 ? 'c0' : '70')
  return [
    { x: x - out * PW, y: up, w: PW, h: PH, c },
    { x: x + out * PW, y: up, w: PW, h: PH, c },
  ]
}

// The leaf the cat holds over itself (LEAF, geometry.ts), its middle at
// column `shelter`, the cat facing `facing`: how high its top is where a drop
// bound for `landing` crosses it (rows), or -1 where the drop passes it by.
// The leaf leans, lower away from its stalk, which is on the cat's left as
// it faces right: so which way it faces says which side is the low one. The
// drop slants, so it is over the leaf a little to the right of where it
// would have landed. planted: the leaf is stuck in the ground over the cat
// as it sleeps (PLANTED): the other way round, its stalk on the cat's right
// as it faces right, and lower. dip: held up and tipped to pour, its tip end
// that much lower.
export function roofAt(landing: number, shelter: number, facing = 1, planted = false, dip = 0): number {
  if (shelter < 0) return -1
  const crown = planted ? LEAF.up - PLANTED.drop : LEAF.up
  const off = ((landing + crown * PH * SLANT - shelter) / (LEAF.rx * PW)) * (facing < 0 ? -1 : 1)
  if (Math.abs(off) >= 1) return -1
  return Math.round(planted ? plantedTop(off) : leafTop(off, dip)) * PH
}

// The rain runs off the tip of a leaf stuck in the ground: a drop every so
// many ticks. It gathers under the tip first, a bead so many ticks before it
// falls and full so many before; then it falls (rows a tick, a tick), and
// splashes where it lands.
export const TIP_DRIP = 16
export const TIP_BEAD = [6, 3] as const
const TIP_FALL = 0.04

// What shows of that at a tick: the drop let go this time round, falling or
// splashing, and the next one gathering. Drawn here, not by the cat: asleep,
// the cat is drawn again only to breathe. The tip is on the side the cat's
// head is, its left as it faces right.
function tipDrip(t: number, columns: number, shelter: number, facing: number): Wet[] {
  const x = shelter + (PLANTED.tipX - PLANTED.cx) * PW * (facing < 0 ? -1 : 1)
  // Only where the rain falls.
  if (x < SNOW_EDGE || x > columns - SNOW_EDGE) return []
  const tip = PLANTED.tipUp * PH
  const age = ((t % TIP_DRIP) + TIP_DRIP) % TIP_DRIP
  const out: Wet[] = []
  // From where the bead hung, full.
  const hung = tip - 2 * PH
  const fallen = (TIP_FALL * age * (age + 1)) / 2
  if (fallen < hung) out.push({ x: x - PW, y: Math.round((hung - fallen) / PH) * PH, w: 2 * PW, h: 2 * PH, c: NEAR })
  else {
    const landed = Math.ceil((Math.sqrt(1 + (8 * hung) / TIP_FALL) - 1) / 2)
    if (age - landed < SPLASH_TICKS) out.push(...splash(across(x), age - landed))
  }
  if (age >= TIP_DRIP - TIP_BEAD[0]) {
    const size = age >= TIP_DRIP - TIP_BEAD[1] ? 2 : 1
    out.push({ x: x - (size * PW) / 2, y: tip - size * PH, w: size * PW, h: size * PH, c: NEAR })
  }
  return out
}

// What shows of the rain at a tick, over a region so many columns by rows.
// Each drop falls at its own pace, slanting, to somewhere new every time
// round; a near one is longer and faster, and where it lands it splashes.
// Worked out from the tick alone. shelter: the middle of the cat's leaf
// (column), -1 for none: a drop that comes down on it ends there, a near one
// with its splash on the leaf, and is not seen again until its next time
// round, which comes when it would have. facing: which way the cat under it
// faces, 1 right or -1 left; planted: the leaf is stuck in the ground over it, not held up, and the rain
// runs off its tip.
export function rainAt(t: number, columns: number, rows: number, shelter = -1, facing = 1, planted = false, dip = 0): Wet[] {
  const out: Wet[] = []
  // Only over the message box: none lands past its sides.
  const room = columns - 2 * SNOW_EDGE
  if (room <= 0) return out
  const count = Math.min(MAX_DROPS, Math.round(columns / RAIN_SPREAD))
  for (let i = 0; i < count; i++) {
    const isNear = hash(i, 0) < 0.4
    const length = (isNear ? NEAR_DROP : FAR_DROP) * PH
    const speed = isNear ? 0.36 + hash(i, 1) * 0.08 : 0.26 + hash(i, 1) * 0.06
    const fall = Math.ceil(RAIN_TOP / speed)
    const cycle = fall + (isNear ? SPLASH_TICKS : 0)
    const begun = t + Math.floor(hash(i, 2) * cycle)
    const lap = Math.floor(begun / cycle)
    const age = begun - lap * cycle
    const landing = across(SNOW_EDGE + hash(i, 5 + lap) * room)
    const roof = roofAt(landing, shelter, facing, planted, dip)
    if (roof >= 0) {
      // On the leaf: it lands sooner, and higher.
      const hit = Math.ceil((RAIN_TOP - roof) / speed)
      if (age >= hit) {
        if (isNear && age < hit + SPLASH_TICKS) out.push(...splash(across(landing + roof * SLANT), age - hit, roof))
        continue
      }
    } else if (age >= fall) {
      out.push(...splash(landing, age - fall))
      continue
    }
    // The drop's foot, on the sprite's pixels; what of it is over the ground,
    // or the leaf, and inside the rows shows, unless that is a stub of it: a
    // drop is longer than a splash is high.
    const foot = Math.round((RAIN_TOP - (age + 1) * speed) / PH) * PH
    const bottom = Math.max(roof, 0, foot)
    const top = Math.min(rows, foot + length)
    if (top - bottom < MIN_DROP * PH) continue
    out.push({ x: across(landing + bottom * SLANT), y: bottom, w: PW, h: top - bottom, c: isNear ? NEAR : FAR })
  }
  if (planted && shelter >= 0) out.push(...tipDrip(t, columns, shelter, facing))
  return out
}

// The latest props, set on every draw; there is one rain.
let latest: RainProps = RAIN_DEFAULTS

const rain: ClientModule<RainProps, Fall> = (props, surface) => {
  latest = propsOf(RAIN_DEFAULTS, props)
  if (surface.state === undefined) startFall(surface, () => (latest.idle ? IDLE_EVERY : 1))

  const { Box } = surface.elements
  const { columns } = surface
  // Asked for less motion, nothing falls: there is no rain to see.
  if (columns <= 0 || surface.isMotionReduced) return <Box width="100%" height="100%" />

  // Placed up from the region's bottom edge, which stays put as the region
  // grows or shrinks. Far drops first, the near ones and their splashes over
  // them. The cat is drawn over all of it, by its own Client.
  const wet = rainAt(surface.state?.t ?? 0, columns, REGION_ROWS, latest.shelter, latest.facing, latest.planted, latest.dip)
  const box = (b: Wet) => (
    <Box
      position="absolute"
      left={round(b.x)}
      bottom={round(b.y)}
      width={round(b.w + SEAM)}
      height={round(b.h + SEAM)}
      backgroundColor={b.c}
    />
  )
  return (
    <Box width="100%" height="100%">
      {wet.filter(b => b.c === FAR).map(box)}
      {wet.filter(b => b.c !== FAR).map(box)}
    </Box>
  )
}

export default rain
