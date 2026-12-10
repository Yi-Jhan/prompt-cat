import type { ClientModule, ClientSurface } from 'claude-code'

import { PH, PW, SEAM, SNOW_EDGE, SNOW_SINK, SNOW_TAPER, clamp, round } from './geometry'
import {
  BALL,
  CATCHER,
  COLORS,
  DH,
  DOT,
  FLY_H,
  FPH,
  FPW,
  FW,
  HH,
  INITIAL_VIEW,
  RES,
  STAR,
  TICK_MS,
  TREE_BOXES,
  ballRectsAt,
  boxesWithin,
  dotFrame,
  dustFrame,
  flyFrame,
  frameOf,
  heartFrame,
  rectsOf,
  starFrame,
} from './frame'
import type { Code, Rect, View } from './frame'
import { CAT_DEFAULTS, propsOf } from './props'
import type { CatProps } from './props'
import { MID, createCat } from './sim'

// The latest props, set on every draw; there is one cat.
let latest: CatProps = CAT_DEFAULTS

// Runs the cat's behaviour on the surface: its clock and the pointer in,
// the view it shows and the words it says out.
function start(surface: ClientSurface<View>) {
  const cat = createCat({
    size: () => ({ columns: surface.columns, rows: surface.rows }),
    isMotionReduced: () => surface.isMotionReduced,
    props: () => latest,
    show: view => surface.setState(view),
    tell: message => surface.post(message),
  })
  surface.onPointer(cat.pointer)
  surface.every(TICK_MS, cat.tick)
}

// ---------------------------------------------------------------------------
// Drawing.
// ---------------------------------------------------------------------------

const cat: ClientModule<CatProps, View> = (props, surface) => {
  latest = propsOf(CAT_DEFAULTS, props)
  if (surface.state === undefined) start(surface)

  const { Box } = surface.elements
  const v = surface.state ?? INITIAL_VIEW
  const frame = frameOf(v, surface.isMotionReduced)
  const { g, isFace, dx } = frame

  // Everything is placed up from the region's bottom edge, which stays put as
  // the region grows or shrinks: placed from the top, a frame drawn with the
  // old height showed the cat rows off for a moment, a ghost above it.
  // base: where the grid's bottom is, rows above the edge; n: the grid's rows.
  const cell = (r: Rect, left: number, base: number, n: number, pw: number, ph: number, c: Code = r.c) => (
    <Box
      position="absolute"
      left={round(left + r.x * pw)}
      bottom={round(base + (n - r.y - r.h) * ph)}
      width={round(r.w * pw + SEAM)}
      height={round(r.h * ph + SEAM)}
      backgroundColor={COLORS[c]}
    />
  )

  // The snow field and the flakes lie under the cat, in a Client of their
  // own (snow.tsx); over the cat goes only the strip of the field its feet
  // sink into, not out to the field's ends, where it is thinner than this.
  const isSnowy = v.snow === true && surface.columns > 0
  const sunkIn = SNOW_EDGE + SNOW_TAPER * 0.1
  const sunk = isSnowy ? (
    <Box
      position="absolute"
      left={round(sunkIn)}
      bottom={0}
      width={round(Math.max(0, surface.columns - 2 * sunkIn))}
      height={round(SNOW_SINK * PH + SEAM)}
      backgroundColor={COLORS.A}
    />
  ) : null

  // The frame's boxes, at the best quality that leaves the drawing no more
  // than `room` of them: each of its pixels pw by ph, its left edge at `left`.
  const drawn = (room: number, left: number, base: number, pw: number, ph: number) =>
    boxesWithin(frame, room).map(r => (
      <Box
        position="absolute"
        left={round(left + r.x * pw)}
        bottom={round(base + (g.length - r.y - r.h) * ph)}
        width={round(r.w * pw + SEAM)}
        height={round(r.h * ph + SEAM)}
        backgroundColor={r.c}
      />
    ))

  if (isFace) {
    const left = clamp(v.x + MID - (FW * FPW) / 2, 0, Math.max(0, surface.columns - FW * FPW))
    return (
      <Box width="100%" height="100%">
        {drawn(TREE_BOXES - 1, left, 0, FPW, FPH)}
        {sunk}
      </Box>
    )
  }

  const ball = v.ball
  const dot = v.dot ?? null
  const fly = v.fly ?? null
  // Running over snow kicks up snow.
  const puff = isSnowy ? 'A' : 'D'
  // What is about the cat, under it and over it: the cat is drawn with the
  // boxes these leave it.
  const under = (v.dust ?? []).flatMap(d => rectsOf(dustFrame(d.s)).map(r => cell(r, d.x, d.y, DH, PW, PH, puff)))
  const over = [
    ...(ball ? ballRectsAt(ball.spin).map(r => cell(r, ball.x, ball.y, BALL, PW, PH)) : []),
    ...(v.hearts ?? []).flatMap(h => rectsOf(heartFrame(h.s)).map(r => cell(r, h.x, h.y, HH, PW, PH))),
    ...(dot ? rectsOf(dotFrame(dot.glow)).map(r => cell(r, dot.x, dot.y, DOT, PW, PH)) : []),
    ...(fly ? rectsOf(flyFrame(fly.isOpen)).map(r => cell(r, fly.x, fly.y, FLY_H, PW, PH)) : []),
    ...(v.stars ?? []).flatMap(st => rectsOf(starFrame(st.s)).map(r => cell(r, st.x, st.y, STAR, PW, PH))),
  ]
  const room = TREE_BOXES - under.length - over.length - 1
  return (
    <Box width="100%" height="100%" backgroundColor={CATCHER}>
      {under}
      {drawn(room, v.x + dx * PW, v.lift ?? 0, PW / RES, PH / RES)}
      {sunk}
      {over}
    </Box>
  )
}
export default cat
