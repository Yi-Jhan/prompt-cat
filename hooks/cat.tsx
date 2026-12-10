import type { ClientModule, ClientSurface } from 'claude-code'

import { PH, PW, SNOW_EDGE, SNOW_SINK, SNOW_TAPER, clamp, round } from './geometry'
import {
  BALL,
  CATCHER,
  COLORS,
  DH,
  DOT,
  FH,
  FLY_H,
  FPH,
  FPW,
  FW,
  HH,
  INITIAL_VIEW,
  RES,
  STAR,
  TICK_MS,
  ballRectsAt,
  dotFrame,
  dustFrame,
  flyFrame,
  frameOf,
  heartFrame,
  paintRects,
  rectsOf,
  starFrame,
} from './frame'
import type { Code, Rect, View } from './frame'
import { MID, createCat } from './sim'
import type { CatProps } from './sim'

// The latest props, set on every draw; there is one cat.
let latest: CatProps = {
  busy: false,
  done: 0,
  typing: 0,
  oops: 0,
  pass: 0,
  fail: 0,
  snow: false,
}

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
  latest = {
    busy: props.busy === true,
    done: typeof props.done === 'number' ? props.done : 0,
    typing: typeof props.typing === 'number' ? props.typing : 0,
    oops: typeof props.oops === 'number' ? props.oops : 0,
    pass: typeof props.pass === 'number' ? props.pass : 0,
    fail: typeof props.fail === 'number' ? props.fail : 0,
    snow: props.snow === true,
  }
  if (surface.state === undefined) start(surface)

  const { Box } = surface.elements
  const v = surface.state ?? INITIAL_VIEW
  const { g, isFace, dx, paint } = frameOf(v, surface.isMotionReduced)

  // Everything is placed up from the region's bottom edge, which stays put as
  // the region grows or shrinks: placed from the top, a frame drawn with the
  // old height showed the cat rows off for a moment, a ghost above it.
  // base: where the grid's bottom is, rows above the edge; n: the grid's rows.
  const cell = (r: Rect, left: number, base: number, n: number, pw: number, ph: number, c: Code = r.c) => (
    <Box
      position="absolute"
      left={round(left + r.x * pw)}
      bottom={round(base + (n - r.y - r.h) * ph)}
      width={round(r.w * pw + 0.02)}
      height={round(r.h * ph + 0.02)}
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
      height={round(SNOW_SINK * PH + 0.02)}
      backgroundColor={COLORS.A}
    />
  ) : null

  if (isFace) {
    const left = clamp(v.x + MID - (FW * FPW) / 2, 0, Math.max(0, surface.columns - FW * FPW))
    return (
      <Box width="100%" height="100%">
        {rectsOf(g).map(r => cell(r, left, 0, FH, FPW, FPH))}
        {sunk}
      </Box>
    )
  }

  const ball = v.ball
  const dot = v.dot ?? null
  const fly = v.fly ?? null
  // Running over snow kicks up snow.
  const puff = isSnowy ? 'A' : 'D'
  return (
    <Box width="100%" height="100%" backgroundColor={CATCHER}>
      {(v.dust ?? []).flatMap(d => rectsOf(dustFrame(d.s)).map(r => cell(r, d.x, d.y, DH, PW, PH, puff)))}
      {paint
        ? paintRects(paint).map(r => (
            <Box
              position="absolute"
              left={round(v.x + dx * PW + (r.x * PW) / RES)}
              bottom={round((v.lift ?? 0) + ((g.length - r.y - r.h) * PH) / RES)}
              width={round((r.w * PW) / RES + 0.02)}
              height={round((r.h * PH) / RES + 0.02)}
              backgroundColor={r.c}
            />
          ))
        : rectsOf(g).map(r => cell(r, v.x + dx * PW, v.lift ?? 0, g.length, PW / RES, PH / RES))}
      {sunk}
      {ball && ballRectsAt(ball.spin).map(r => cell(r, ball.x, ball.y, BALL, PW, PH))}
      {(v.hearts ?? []).flatMap(h => rectsOf(heartFrame(h.s)).map(r => cell(r, h.x, h.y, HH, PW, PH)))}
      {dot && rectsOf(dotFrame(dot.glow)).map(r => cell(r, dot.x, dot.y, DOT, PW, PH))}
      {fly && rectsOf(flyFrame(fly.isOpen)).map(r => cell(r, fly.x, fly.y, FLY_H, PW, PH))}
      {(v.stars ?? []).flatMap(st => rectsOf(starFrame(st.s)).map(r => cell(r, st.x, st.y, STAR, PW, PH)))}
    </Box>
  )
}
export default cat
