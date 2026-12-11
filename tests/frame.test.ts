import { expect, test } from 'claude-code/testing'

import {
  CAP_STAGES,
  COLORS,
  DUST_SIZES,
  FACE_RES,
  FACE_TICKS,
  FH,
  FRESH_FRAMES,
  FW,
  INITIAL_VIEW,
  RES,
  TREE_BOXES,
  ballAt,
  boxesWithin,
  capRise,
  dustAt,
  frameOf,
  propBoxes,
} from '../hooks/frame'
import type { Kind, View } from '../hooks/frame'
import { LEAF, LEAF_DIP, PH, PLANTED, leafFoot, leafTop, plantedFoot, plantedTop, tipDip } from '../hooks/geometry'
import { REGION_ROWS } from '../hooks/region'
import { LEAF_DUCK, MAX_PRINTS } from '../hooks/sim'

// What holds of every pose whatever its shapes are tuned to, so a sprite can
// be redrawn without these changing. Every pose is listed: a new one does not
// compile until it is here.
const KINDS: Record<Kind, true> = {
  sit: true,
  side: true,
  run: true,
  crouch: true,
  pin: true,
  stretch: true,
  sleep: true,
  peek: true,
  yarn: true,
  laptop: true,
  back: true,
  hang: true,
  fall: true,
  land: true,
}

const drawn = (kind: Kind, facing: 1 | -1) => frameOf({ ...INITIAL_VIEW, kind, facing }, false)

for (const kind of Object.keys(KINDS) as Kind[]) {
  test(`${kind}: drawn each way round, its eye in the frame`, () => {
    for (const facing of [1, -1] as const) {
      const f = drawn(kind, facing)
      const w = (f.g[0]?.length ?? 0) / f.res
      expect(f.g.flat().some(c => c !== null)).toBe(true)
      expect(f.eye[0]).toBeGreaterThan(0)
      expect(f.eye[0]).toBeLessThan(w)
      expect(f.eye[1]).toBeGreaterThan(0)
      expect(f.eye[1]).toBeLessThan(f.h)
    }
  })

  // The outline is what a click lands on; inside it, the pupils and the
  // shading at the edges are drawn for the way it faces, not mirrored.
  test(`${kind}: facing left is facing right mirrored, outline and eye`, () => {
    const right = drawn(kind, 1)
    const left = drawn(kind, -1)
    const outline = (g: typeof right.g) => g.map(row => row.map(c => (c === null ? '.' : '#')).join(''))
    const mirrored = outline(right.g).map(row => [...row].reverse().join(''))
    expect(outline(left.g)).toEqual(mirrored)
    const w = (right.g[0]?.length ?? 0) / right.res
    expect(Math.abs(left.eye[0] - (w - right.eye[0]))).toBeLessThan(1e-9)
    expect(left.eye[1]).toBe(right.eye[1])
  })
}

// ---------------------------------------------------------------------------
// What a frame is drawn with: boxes, at the best quality that fits the room.
// ---------------------------------------------------------------------------

// The engine's bound on a Client's tree, and the most one box takes of it:
// its place and size to a thousandth of a cell (below the region's edge, as
// the rim of a ball on the ground is), its colour with its opacity.
const TREE_LIMIT = 100_000
const WIDEST_BOX =
  '{"type":"Box","props":{"position":"absolute","left":599.999,"bottom":-0.999,"width":0.999,"height":0.999,"backgroundColor":"#8d909cbf"}},'
// The Box that holds them all.
const HOLDER =
  '{"type":"Box","props":{"width":"100%","height":"100%","backgroundColor":"rgba(0, 0, 0, 0.01)"},"children":[]}'

test('as many boxes as a drawing may have serialize within what the engine draws', () => {
  expect(TREE_BOXES * WIDEST_BOX.length + HOLDER.length).toBeLessThan(TREE_LIMIT)
})

const SOLID = new Set(Object.values(COLORS))
// A colour between two of the cat's own: an edge drawn smooth.
const isBlend = (c: string) => c.length === 7 && !SOLID.has(c)

for (const kind of Object.keys(KINDS) as Kind[]) {
  // Hatted, the most boxes a pose takes.
  test(`${kind}: with nothing about it, drawn whole at its best, edges blended`, () => {
    for (const facing of [1, -1] as const) {
      const f = frameOf({ ...INITIAL_VIEW, kind, facing, hat: true, swing: 0.4 }, false)
      const best = boxesWithin(f, TREE_BOXES - 1)
      expect(best.length).toBeLessThanOrEqual(TREE_BOXES - 1)
      expect(best.some(r => isBlend(r.c))).toBe(true)
    }
  })

  test(`${kind}: with less room it is drawn plainer, never with more boxes than fit`, () => {
    const f = frameOf({ ...INITIAL_VIEW, kind, hat: true }, false)
    const best = boxesWithin(f, TREE_BOXES - 1)
    // One box short of its best: the next quality down, with fewer boxes.
    const less = boxesWithin(f, best.length - 1)
    expect(less.length).toBeLessThan(best.length)
    // No room at all: the plainest, no colour of it between two others.
    const plain = boxesWithin(f, 0)
    expect(plain.length).toBeLessThanOrEqual(less.length)
    expect(plain.some(r => isBlend(r.c))).toBe(false)
  })
}

// The outline's part-filled pixels are boxes of the rim's colour, part
// opaque, one over another: laid under the rest, they come first.
test('the outline is part-opaque boxes of the rim, drawn before the rest', () => {
  const boxes = boxesWithin(frameOf({ ...INITIAL_VIEW }, false), TREE_BOXES)
  const firstSolid = boxes.findIndex(r => r.c.length === 7)
  const outline = boxes.filter(r => r.c.length === 9)
  expect(outline.length).toBeGreaterThan(20)
  expect(outline.every(r => r.c.startsWith(COLORS.o))).toBe(true)
  expect(boxes.slice(0, firstSolid).every(r => r.c.length === 9)).toBe(true)
  expect(boxes.slice(firstSolid).every(r => r.c.length === 7)).toBe(true)
})

// The big face. Its pixels are twice a sprite pixel, three of those the cat
// is drawn in: blended at that size its edges were a blur three pixels wide.

const PURE = new Set(Object.values(COLORS))

// Tick 40 of the big face: risen, and held up.
test("the big face is drawn in pixels the size of the cat's own, not blended inside", () => {
  // A face pixel is two sprite pixels, and the cat's are RES to a sprite pixel.
  expect(FACE_RES).toBe(2 * RES)
  for (const hat of [false, true]) {
    const f = frameOf({ ...INITIAL_VIEW, face: 40, hat }, false)
    expect(f.isFace).toBe(true)
    expect(f.res).toBe(FACE_RES)
    expect([f.g[0]!.length, f.g.length]).toEqual([FW * FACE_RES, FH * FACE_RES])
    const boxes = boxesWithin(f, TREE_BOXES - 1)
    // No colour between two: every box is one of the cat's colours, whole or part-opaque.
    for (const r of boxes) expect(PURE.has(r.c.slice(0, 7))).toBe(true)
  }
})

test('the big face bare has its outline part-opaque; hatted, it is hard-edged', () => {
  const bare = boxesWithin(frameOf({ ...INITIAL_VIEW, face: 40 }, false), TREE_BOXES - 1)
  expect(bare.some(r => r.c.length === 9 && r.c.startsWith(COLORS.o))).toBe(true)
  const hatted = boxesWithin(frameOf({ ...INITIAL_VIEW, face: 40, hat: true }, false), TREE_BOXES - 1)
  expect(hatted.every(r => r.c.length === 7)).toBe(true)
})

test('the big face fits its boxes at every tick of its rise and fall, and held up wherever it looks', { timeoutMs: 120_000 }, () => {
  // One box is the snow its paws sink into.
  const fits = (view: Partial<View>) => {
    const f = frameOf({ ...INITIAL_VIEW, ...view }, false)
    if (f.isFace) expect(boxesWithin(f, TREE_BOXES - 1).length).toBeLessThanOrEqual(TREE_BOXES - 1)
    return f.isFace
  }
  for (const hat of [false, true]) {
    let faces = 0
    for (let face = 0; face < FACE_TICKS; face++) if (fits({ face, hat })) faces++
    expect(faces).toBeGreaterThan(FACE_TICKS / 2)
    // Tick 40: risen, and held up.
    for (const [ox, oy] of [[1, 0.6], [-1, -0.6], [0.6, 1], [-0.6, -1]] as const) fits({ face: 40, hat, ox, oy })
  }
})

// ---------------------------------------------------------------------------
// Nothing is cut off at the frame's edge: a pose's canvas has a margin, and
// what reaches past the frame (a galloping tail, paws flat out in front, the
// tips of the ears, fur on end, the rim round them) lies whole inside it.
// The bottom edge is the ground, where legs do end.
// ---------------------------------------------------------------------------

// Each pose at the ends of what moves in it.
const REACHES: Partial<View>[] = [
  ...[0, 1, 2, 3].flatMap(legs => [-2, 0, 2].map(tail => ({ legs, tail }))),
  { headDy: -1 },
  { pawT: -2 },
  { pawT: 2 },
  { swing: 0.7 },
  { swing: -0.7 },
  { isTwitching: true },
  { paw: 'wave', pawT: 1 },
  { paw: 'lick', pawT: 1 },
  { paw: 'bat' },
]
// Sitting only: its fur on end, startled or shaking itself, the head thrown
// to one side.
const SITTING: Partial<View>[] = [
  { eyes: 'shock', isPuffed: true },
  { isPuffed: true, headDx: 1.5, tail: 2 },
  { isPuffed: true, headDx: -1.5, tail: -2 },
]

for (const kind of Object.keys(KINDS) as Kind[]) {
  test(`${kind}: nothing of it reaches the frame's left, right or top edge`, () => {
    for (const hat of [false, true]) {
      for (const reach of kind === 'sit' ? [...REACHES, ...SITTING] : REACHES) {
        const { g } = frameOf({ ...INITIAL_VIEW, kind, hat, ...reach }, false)
        const w = g[0]?.length ?? 0
        expect(g[0]?.some(c => c !== null)).toBe(false)
        expect(g.some(row => row[0] !== null || row[w - 1] !== null)).toBe(false)
      }
    }
  })
}

// ---------------------------------------------------------------------------
// The boxes are the picture: laid one over another in their order, they give
// back every pixel of it, whatever way they were merged to be few.
// ---------------------------------------------------------------------------

// What the boxes paint: each pixel's solid colour, if any, and how much shows
// through the part-opaque boxes laid on it.
function painted(boxes: { x: number; y: number; w: number; h: number; c: string }[], w: number, h: number) {
  const solid = Array.from({ length: h }, () => Array<string | null>(w).fill(null))
  const through = Array.from({ length: h }, () => Array<number>(w).fill(1))
  const tint = Array.from({ length: h }, () => Array<string | null>(w).fill(null))
  for (const r of boxes) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (r.c.length === 7) {
          solid[y]![x] = r.c
        } else {
          through[y]![x]! *= 1 - parseInt(r.c.slice(7), 16) / 255
          tint[y]![x] = r.c.slice(0, 7)
        }
      }
    }
  }
  return { solid, through, tint }
}

// The pixels where the boxes of a frame's picture differ from it, at each of
// its qualities: with room for the best, for less than the best takes, and
// for none. The boxes say which picture they are of: they are kept beside it.
function amiss(f: ReturnType<typeof frameOf>): string[] {
  const best = boxesWithin(f, TREE_BOXES * 9)
  const seen = new Set<number>()
  const out: string[] = []
  for (const boxes of [best, boxesWithin(f, best.length - 1), boxesWithin(f, 0)]) {
    const quality = f.picture.boxes.indexOf(boxes)
    seen.add(quality)
    out.push(...amissOf(f.picture.paints[quality]!, boxes))
  }
  // Every quality the picture has was drawn.
  if (seen.size !== f.picture.paints.length) out.push(`qualities drawn: ${[...seen].join(',')} of ${f.picture.paints.length}`)
  return out
}

// The pixels where boxes differ from the picture they are of.
function amissOf(paint: (string | null)[][], boxes: { x: number; y: number; w: number; h: number; c: string }[]): string[] {
  const h = paint.length
  const w = paint[0]?.length ?? 0
  const { solid, through, tint } = painted(boxes, w, h)
  const out: string[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const want = paint[y]![x] ?? null
      const at = `${x},${y}: wanted ${String(want)}, got ${String(solid[y]![x])} through ${through[y]![x]!.toFixed(3)}`
      if (want === null) {
        if (solid[y]![x] !== null || through[y]![x] !== 1) out.push(at)
      } else if (want.length === 7) {
        if (solid[y]![x] !== want) out.push(at)
      } else {
        const opacity = parseInt(want.slice(7), 16) / 255
        if (solid[y]![x] !== null || tint[y]![x] !== want.slice(0, 7) || Math.abs(1 - through[y]![x]! - opacity) > 0.01) out.push(at)
      }
    }
  }
  return out
}

for (const kind of Object.keys(KINDS) as Kind[]) {
  test(`${kind}: its boxes, laid in order, are its picture pixel for pixel, at every quality`, () => {
    for (const facing of [1, -1] as const) {
      for (const hat of [false, true]) {
        const f = frameOf({ ...INITIAL_VIEW, kind, facing, hat, legs: 2, tail: 1, swing: 0.4, ox: 0.5, oy: -0.5 }, false)
        expect(f.picture.paints.length).toBe(3)
        expect(amiss(f)).toEqual([])
      }
    }
  })
}

// A frame is kept once it is drawn: the recent ones whole, the ones before
// them stowed small, without their paints.
test('a frame come round again after more others than are kept whole is the frame it was: its pixels, its eye and the boxes it had; asked for plainer boxes than it had, it is drawn for them again', () => {
  const view: View = { ...INITIAL_VIEW, kind: 'side', facing: -1, hat: true, legs: 2, tail: 1, cap: 2 }
  const first = frameOf(view, false)
  const best = boxesWithin(first, TREE_BOXES - 1)
  // As many others as are kept whole and one more, each another frame: a
  // sleeping cat's breath, a little further every time.
  for (let i = 1; i <= FRESH_FRAMES + 1; i++) frameOf({ ...INITIAL_VIEW, kind: 'sleep', breath: i / 100 }, false)
  const again = frameOf(view, false)
  // Back from being stowed, not drawn afresh: it has the boxes it had made,
  // before any are asked of it, and none of the others.
  expect(again).not.toBe(first)
  expect(again.picture.boxes).toEqual([best, undefined, undefined])
  expect(again.g).toEqual(first.g)
  expect([again.eye, again.isFace, again.res, again.dx, again.h]).toEqual([first.eye, first.isFace, first.res, first.dx, first.h])
  expect(boxesWithin(again, TREE_BOXES - 1)).toEqual(best)
  // Its paints are the ones it was drawn with, and its boxes theirs, at
  // every quality.
  expect(again.picture.paints).toEqual(first.picture.paints)
  expect(amiss(again)).toEqual([])
  // Asked for again at once, it is that frame.
  expect(frameOf(view, false)).toBe(again)
})

test('the big face and a startled cat: their boxes are their pictures too', () => {
  for (const view of [{ face: 40, hat: true }, { face: 40 }, { face: 43 }, { face: 20, hat: true }, { eyes: 'shock', isPuffed: true, hat: true }, { paw: 'lick', pawT: 1, hat: true }] as Partial<View>[]) {
    const f = frameOf({ ...INITIAL_VIEW, ...view }, false)
    expect(amiss(f)).toEqual([])
  }
})

// ---------------------------------------------------------------------------
// The ball and the dust: round, so smooth as the cat is, and plain beside a
// cat that would not be drawn at its best otherwise.
// ---------------------------------------------------------------------------

const SPINS = Array.from({ length: 63 }, (_, i) => i / 10)
const isPart = (c: string) => c.length === 9

test('the ball: smooth, its rim part-opaque and its yarn blended; plain, its three colours only', () => {
  for (const spin of SPINS) {
    const ball = ballAt(spin)
    const smooth = propBoxes(ball, false)
    const plain = propBoxes(ball, true)
    expect(amissOf(ball.picture.paints[0]!, smooth)).toEqual([])
    expect(amissOf(ball.picture.paints[1]!, plain)).toEqual([])
    // The rim is the cat's: part-opaque boxes of its colour, under the rest.
    expect(smooth.some(r => isPart(r.c) && r.c.startsWith(COLORS.o))).toBe(true)
    expect(isPart(smooth[0]!.c)).toBe(true)
    expect(new Set(plain.map(r => r.c))).toEqual(new Set([COLORS.B, COLORS.L]))
    expect(plain.length).toBeLessThan(smooth.length)
  }
})

test('the ball is in the cat\'s pixels, its rim whole inside its canvas', () => {
  for (const spin of SPINS) {
    const ball = ballAt(spin)
    const paint = ball.picture.paints[0]!
    expect(ball.res).toBe(1.5)
    expect(paint.length).toBe(ball.rows)
    expect(Number.isInteger(ball.rows)).toBe(true)
    // Nothing on the canvas' outermost pixels: the rim is not cut off.
    const w = paint[0]!.length
    for (let i = 0; i < w; i++) {
      expect([paint[0]![i], paint[ball.rows - 1]![i]]).toEqual([null, null])
    }
    for (const row of paint) expect([row[0], row[w - 1]]).toEqual([null, null])
  }
})

test('a puff, of dust, of snow and of water: smooth, its edge part-opaque in its own colour; plain, the one colour', () => {
  for (const [of, colour] of [['D', COLORS.D], ['A', COLORS.A], ['I', COLORS.I]] as const) {
    for (let stage = 0; stage < DUST_SIZES.length; stage++) {
      const puff = dustAt(stage, of)
      const smooth = propBoxes(puff, false)
      const plain = propBoxes(puff, true)
      expect(amissOf(puff.picture.paints[0]!, smooth)).toEqual([])
      expect(amissOf(puff.picture.paints[1]!, plain)).toEqual([])
      for (const r of smooth) expect(r.c.startsWith(colour)).toBe(true)
      for (const r of plain) expect(r.c).toBe(colour)
      expect(smooth.some(r => isPart(r.c))).toBe(true)
      expect(plain.length).toBeLessThanOrEqual(smooth.length)
    }
  }
})

test('all that may be about a galloping cat at once, smooth, is counted: a ball and four puffs', () => {
  const ball = Math.max(...SPINS.map(spin => propBoxes(ballAt(spin), false).length))
  const puff = Math.max(...DUST_SIZES.map((_, stage) => propBoxes(dustAt(stage, 'D'), false).length))
  expect(ball).toBeLessThanOrEqual(80)
  expect(puff).toBeLessThanOrEqual(16)
  // Plain, they leave the cat what they did before they were smooth, or more.
  const plainBall = Math.max(...SPINS.map(spin => propBoxes(ballAt(spin), true).length))
  const plainPuff = Math.max(...DUST_SIZES.map((_, stage) => propBoxes(dustAt(stage, 'D'), true).length))
  expect(plainBall + 4 * plainPuff).toBeLessThanOrEqual(80)
})

// ---------------------------------------------------------------------------
// Snow gathered on the head.
// ---------------------------------------------------------------------------

// White as the snow is: on a cat with its eyes shut, nothing else.
const whites = (v: Partial<View>) => frameOf({ ...INITIAL_VIEW, eyes: 'closed', ...v }, false).g.flat().filter(c => c === 'H').length

// Every way a head is drawn that keeps its snow (sim.ts), the side-on head of a lick among them.
const CAPPED: [string, Partial<View>][] = [
  ['sit', {}],
  ['licking', { paw: 'lick', headDy: 1 }],
  ['side', { kind: 'side', turn: 0.6 }],
  ['sleep', { kind: 'sleep' }],
  ['yarn', { kind: 'yarn' }],
  ['laptop', { kind: 'laptop' }],
  ['crouch', { kind: 'crouch' }],
]

for (const [name, pose] of CAPPED) {
  test(`${name}: snow on its head, more of it at each stage, bare-headed and hatted, each way round`, () => {
    for (const hat of [false, true]) {
      for (const facing of [1, -1] as const) {
        let last = whites({ ...pose, hat, facing })
        expect(last).toBe(0)
        for (let cap = 1; cap <= CAP_STAGES; cap++) {
          const now = whites({ ...pose, hat, facing, cap })
          expect(now).toBeGreaterThan(last)
          last = now
        }
      }
    }
  })

  // The most a capped cat is drawn with: hatted, eyes open, a full trail of
  // prints and the clumps of a shed about it.
  test(`${name}: capped and hatted, with a full trail of prints, it is still drawn at its best`, () => {
    for (let cap = 1; cap <= CAP_STAGES; cap++) {
      const f = frameOf({ ...INITIAL_VIEW, ...pose, hat: true, cap }, false)
      const room = TREE_BOXES - 1 - MAX_PRINTS - (CAP_STAGES + 1)
      expect(boxesWithin(f, room).length).toBe(boxesWithin(f, Infinity).length)
      expect(boxesWithin(f, room).length).toBeLessThanOrEqual(room)
    }
  })
}

// Hatted, the snow is where it is bare-headed: on the middle of the crown,
// over the brim's end, not moved aside for the hat or up onto its tip.
for (const [name, pose] of CAPPED) {
  test(`${name}: hatted, the snow lies on the middle of its head as it does bare-headed`, () => {
    for (const facing of [1, -1] as const) {
      for (let cap = 1; cap <= CAP_STAGES; cap++) {
        const snow = (hat: boolean) => {
          const g = frameOf({ ...INITIAL_VIEW, eyes: 'closed', ...pose, facing, hat, cap }, false).g
          const at = g.flatMap((row, y) => row.flatMap((c, x) => (c === 'H' ? [[x, y] as const] : [])))
          const mean = (i: 0 | 1) => at.reduce((sum, p) => sum + p[i], 0) / at.length
          return { n: at.length, x: mean(0), y: mean(1), top: Math.min(...at.map(p => p[1])) }
        }
        const bare = snow(false)
        const hatted = snow(true)
        // The same mound, but for a pixel here and there along the hat's edge.
        expect(Math.abs(hatted.n - bare.n)).toBeLessThanOrEqual(Math.max(2, bare.n * 0.15))
        expect(Math.abs(hatted.x - bare.x)).toBeLessThan(0.75)
        expect(Math.abs(hatted.y - bare.y)).toBeLessThan(0.75)
        expect(Math.abs(hatted.top - bare.top)).toBeLessThanOrEqual(1)
      }
    }
  })
}

test('the snow stands over the top of the head, higher at each stage, and the head under it is as it was', () => {
  const top = (cap: number) => frameOf({ ...INITIAL_VIEW, cap }, false).g.findIndex(row => row.some(c => c === 'H' || c === 'B'))
  const bare = frameOf({ ...INITIAL_VIEW }, false)
  let last = Number.POSITIVE_INFINITY
  for (let cap = 1; cap <= CAP_STAGES; cap++) {
    const f = frameOf({ ...INITIAL_VIEW, cap }, false)
    // The snow's top: no lower than the stage before, and under the ears' tips.
    const snowTop = f.g.findIndex(row => row.includes('H'))
    expect(snowTop).toBeLessThanOrEqual(last)
    expect(snowTop).toBeGreaterThan(top(0))
    last = snowTop
    expect(capRise(cap)).toBeGreaterThan(capRise(cap - 1))
    // Its eye where it was, and every pixel of the cat but its crown's as it was.
    expect(f.eye).toEqual(bare.eye)
    const changed = f.g.flatMap((row, y) => row.map((c, x) => (c !== bare.g[y]![x] ? y : -1)).filter(y => y >= 0))
    expect(Math.max(...changed)).toBeLessThan(bare.eye[1] * f.res)
  }
  expect(capRise(0)).toBe(0)
})

// The leaf a sitting cat holds over itself in the rain.
const leafOf = (over: Partial<View>) => {
  const f = frameOf({ ...INITIAL_VIEW, rain: true, headDy: 1, ...over }, false)
  const green = f.g.flatMap((row, y) => row.flatMap((c, x) => (c === 'g' ? [[x, y] as const] : [])))
  const xs = green.map(p => p[0])
  const ys = green.map(p => p[1])
  return { f, green, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

test('the leaf is a wide oval over the head, wider than it and leaning away from its stalk, the stalk up close by the side of the head, inside the rows the region has', () => {
  expect(leafOf({ leaf: 0 }).green.length).toBe(0)
  for (const hat of [false, true]) {
    const { f, green, left, right, top, bottom } = leafOf({ leaf: 2, hat })
    expect(green.length).toBeGreaterThan(300)
    // Where LEAF says it is: the rain ends on it there.
    const px = (n: number) => n / f.res
    const rows = f.g.length
    expect(Math.abs(px((left + right + 1) / 2) + f.dx - LEAF.cx)).toBeLessThan(1)
    expect(Math.abs(px(right - left + 1) - 2 * LEAF.rx)).toBeLessThan(1.5)
    // Its edges, a way along it: neither is level, and it is lower away from
    // the stalk.
    const edges = [-0.7, -0.35, 0, 0.35, 0.7].map(off => {
      const x = Math.round((LEAF.cx + off * LEAF.rx - f.dx) * f.res)
      const ys = green.filter(p => p[0] === x).map(p => p[1])
      const upper = px(rows - Math.min(...ys))
      const lower = px(rows - Math.max(...ys) - 1)
      expect(Math.abs(upper - leafTop(off))).toBeLessThan(1.5)
      expect(Math.abs(lower - leafFoot(off))).toBeLessThan(1.5)
      return upper
    })
    expect(edges[0]! - edges[4]!).toBeGreaterThan(LEAF.lean)
    // Its tip, the lowest of it, on the side away from the stalk: where the
    // cat says the rain runs off.
    const at = (x: number, up: number) => f.g[rows - 1 - Math.floor(up * f.res)]?.[Math.floor((x - f.dx) * f.res)]
    expect(at(LEAF.tipX, LEAF.tipUp + 1)).toBe('g')
    expect(at(LEAF.tipX, LEAF.tipUp - 1.2) == null).toBe(true)
    expect(Math.abs(px(rows - bottom - 1) - LEAF.tipUp)).toBeLessThan(1.5)
    expect(LEAF.tipX).toBeGreaterThan(LEAF.cx + 0.7 * LEAF.rx)
    // Rain pooled on it.
    expect(f.g.flat().filter(c => c === 'w').length).toBeGreaterThan(5)
    // Over the head all of it is clear of the skull, and it is out past the
    // head on both sides.
    const over = green.filter(p => Math.abs(px(p[0]) - f.eye[0]) < 8)
    expect(Math.max(...over.map(p => px(p[1])))).toBeLessThan(f.eye[1] - 9.6)
    expect(px(left)).toBeLessThan(f.eye[0] - 11.8)
    expect(px(right)).toBeGreaterThan(f.eye[0] + 11.8)
    // Its veins and its stalk, a deeper green: veins inside the oval, and the
    // stalk down from it past the side of the head to the chest.
    const deep = f.g.flatMap((row, y) => row.flatMap((c, x) => (c === 'r' ? [[x, y] as const] : [])))
    expect(deep.filter(p => p[1] <= bottom).length).toBeGreaterThan(30)
    const stalk = deep.filter(p => p[1] > bottom)
    expect(Math.max(...stalk.map(p => px(p[1])))).toBeGreaterThan(f.eye[1] + 9.6)
    const beside = stalk.filter(p => px(p[1]) > f.eye[1] - 8 && px(p[1]) < f.eye[1])
    expect(beside.length).toBeGreaterThan(20)
    // By the head's edge: nowhere near the eye on that side.
    expect(beside.every(p => px(p[0]) < f.eye[0] - 10.5)).toBe(true)
    expect(beside.some(p => px(p[0]) > f.eye[0] - 14)).toBe(true)
    // Under the region's top, all of the frame.
    const first = f.g.findIndex(row => row.some(c => c !== null))
    expect(first).toBe(top)
    expect(px(rows - first) * PH).toBeLessThan(REGION_ROWS)
    // Drawn at its best, with room to spare.
    expect(boxesWithin(f, TREE_BOXES - 12).length).toBe(boxesWithin(f, Infinity).length)
  }
})

test('facing the other way the leaf is the other way round, its stalk on the other side', () => {
  const right = leafOf({ leaf: 2 })
  const left = leafOf({ leaf: 2, facing: -1 })
  const w = right.f.g[0]!.length
  expect(left.left).toBe(w - 1 - right.right)
  expect(left.right).toBe(w - 1 - right.left)
  expect(left.top).toBe(right.top)
})

// The leaf stuck in the ground over a cat asleep in the rain.
const plantedOf = (over: Partial<View>) => {
  const f = frameOf({ ...INITIAL_VIEW, kind: 'sleep', eyes: 'closed', rain: true, ...over }, false)
  const cells = (code: string) => f.g.flatMap((row, y) => row.flatMap((c, x) => (c === code ? [[x, y] as const] : [])))
  const green = cells('g')
  const xs = green.map(p => p[0])
  const ys = green.map(p => p[1])
  return { f, cells, green, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

test('asleep in the rain the leaf is stuck in the ground by its rump and bent over all of it: where PLANTED says, clear of the cat, the frame no bigger for it', () => {
  expect(plantedOf({}).green.length).toBe(0)
  for (const hat of [false, true]) {
    const bare = plantedOf({ hat })
    const { f, cells, green, left, right, bottom } = plantedOf({ leaf: 3, hat })
    expect(green.length).toBeGreaterThan(300)
    const px = (n: number) => n / f.res
    const rows = f.g.length
    // The frame is the sleeping cat's own: it does not jump as the leaf goes in.
    expect(rows).toBe(bare.f.g.length)
    expect(f.g[0]!.length).toBe(bare.f.g[0]!.length)
    // Where PLANTED says it is: the rain ends on it there.
    expect(Math.abs(px((left + right + 1) / 2) + f.dx - PLANTED.cx)).toBeLessThan(1)
    expect(Math.abs(px(right - left + 1) - 2 * LEAF.rx)).toBeLessThan(1.5)
    for (const off of [-0.7, -0.35, 0, 0.35, 0.7]) {
      const x = Math.round((PLANTED.cx + off * LEAF.rx - f.dx) * f.res)
      const ys = green.filter(p => p[0] === x).map(p => p[1])
      expect(Math.abs(px(rows - Math.min(...ys)) - plantedTop(off))).toBeLessThan(1.5)
      expect(Math.abs(px(rows - Math.max(...ys) - 1) - plantedFoot(off))).toBeLessThan(1.5)
    }
    // Its tip the lowest of it, past the cat's head: where the rain runs off.
    expect(Math.abs(px(rows - bottom - 1) - PLANTED.tipUp)).toBeLessThan(1.5)
    expect(PLANTED.tipX).toBeLessThan(f.eye[0] + f.dx - 8)
    // Over all of the cat and clear of it: the cat under it is the cat as
    // it sleeps with none, but where the stalk stands by its rump.
    const black = bare.cells('B')
    expect(Math.min(...black.map(p => p[0]))).toBeGreaterThan(left)
    expect(Math.max(...black.map(p => p[0]))).toBeLessThan(right + 2 * f.res)
    expect(bottom).toBeLessThan(Math.min(...black.map(p => p[1])))
    const under = black.filter(p => px(p[0]) + f.dx < PLANTED.cx + LEAF.rx)
    expect(under.every(p => f.g[p[1]]![p[0]] === 'B')).toBe(true)
    // The stalk: up out of the ground beside the cat, to the leaf.
    const stalk = cells('r').filter(p => p[1] > bottom)
    expect(Math.max(...stalk.map(p => p[1]))).toBeGreaterThan(rows - 2 * f.res)
    expect(stalk.every(p => px(p[0]) + f.dx > PLANTED.cx + LEAF.rx)).toBe(true)
    // Veins on it, and rain beaded on it.
    expect(cells('r').filter(p => p[1] <= bottom).length).toBeGreaterThan(40)
    expect(cells('w').length).toBeGreaterThan(6)
    expect(boxesWithin(f, TREE_BOXES - 40).length).toBe(boxesWithin(f, Infinity).length)
  }
  // It stands still as the cat breathes under it.
  expect(plantedOf({ leaf: 3, breath: 1 }).top).toBe(plantedOf({ leaf: 3 }).top)
  expect(plantedOf({ leaf: 3, breath: 1 }).green.length).toBe(plantedOf({ leaf: 3 }).green.length)
  // Facing the other way it is the other way round, to a pixel: the frame
  // is an odd number of them across.
  const right = plantedOf({ leaf: 3 })
  const turned = plantedOf({ leaf: 3, facing: -1 })
  const w = right.f.g[0]!.length
  expect(Math.abs(turned.left - (w - 1 - right.right))).toBeLessThanOrEqual(1)
  expect(Math.abs(turned.right - (w - 1 - right.left))).toBeLessThanOrEqual(1)
})

test('the rain pooled on the leaf is more by stages; tipped to pour, the leaf is lower at its tip and where it was at its stalk, the pool run down towards the tip, the frame no bigger than the engine draws', () => {
  const held = (over: Partial<View>) => frameOf({ ...INITIAL_VIEW, leaf: 2, headDy: LEAF_DUCK, ...over }, false)
  type Frame = ReturnType<typeof held>
  const cells = (f: Frame, code: string) =>
    f.g.flatMap((row, y) => row.flatMap((c, x) => (c === code ? [{ x: x / f.res + f.dx, up: (f.g.length - 1 - y) / f.res }] : [])))
  const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / all.length
  // More of it, a stage at a time; a little from the first.
  const water = ([0, 1, 2, 3] as const).map(pool => cells(held({ pool }), 'w').length)
  expect(water[0]!).toBeGreaterThan(3)
  water.forEach((n, i) => i > 0 && expect(n).toBeGreaterThan(water[i - 1]! + 3))

  const level = held({ pool: 3 })
  const column = (f: Frame, x: number) => cells(f, 'g').filter(c => Math.abs(c.x - x) < 0.5).map(c => c.up)
  const stalkEnd = LEAF.cx - 0.9 * LEAF.rx
  const tipEnd = LEAF.cx + 0.8 * LEAF.rx
  for (const pour of [1, 2] as const) {
    const f = held({ pool: 3, pour })
    const dip = LEAF_DIP[pour]
    // Where it was at the stalk's end, and lower towards the tip by what geometry.ts says.
    expect(Math.abs(Math.max(...column(f, stalkEnd)) - Math.max(...column(level, stalkEnd)))).toBeLessThan(1)
    const lower = Math.max(...column(level, tipEnd)) - Math.max(...column(f, tipEnd))
    expect(Math.abs(lower - dip * 0.9)).toBeLessThan(1)
    expect(Math.abs(tipDip(dip) - dip * ((LEAF.tipX - LEAF.cx) / LEAF.rx + 1) * 0.5)).toBeLessThan(1e-9)
    // The pool is run down the leaf, towards its tip: further over than on its way.
    expect(mean(cells(f, 'w').map(c => c.x))).toBeGreaterThan(mean(cells(level, 'w').map(c => c.x)) + (pour === 1 ? 2 : 6))
    for (const hat of [false, true]) expect(boxesWithin(held({ pool: 3, pour, hat }), Infinity).length).toBeLessThanOrEqual(TREE_BOXES - 12)
  }
  for (const hat of [false, true]) expect(boxesWithin(held({ pool: 3, hat }), Infinity).length).toBeLessThanOrEqual(TREE_BOXES - 12)
  // Tipped back up with the pool off it: no streak, only the little left.
  expect(cells(held({ pool: 0, pour: 1 }), 'w').length).toBeLessThanOrEqual(water[0]! + 2)
})

test('batting at the bead, the paw that held the stalk is up on the low side of the leaf: part way, and then under the tip, where the bead hangs; the frame no bigger than the engine draws', () => {
  const held = (over: Partial<View>) => frameOf({ ...INITIAL_VIEW, leaf: 2, headDy: LEAF_DUCK, ...over }, false)
  type Frame = ReturnType<typeof held>
  const at = (f: Frame, x: number, up: number) => f.g[f.g.length - 1 - Math.floor(up * f.res)]?.[Math.floor((x - f.dx) * f.res)]
  // Just under where the bead hangs, full: nothing there with no paw up, or with it part way.
  const under: [number, number] = [LEAF.tipX, LEAF.tipUp - 4.5]
  expect(at(held({}), ...under) == null).toBe(true)
  expect(at(held({ bat: 1 }), ...under) == null).toBe(true)
  expect(at(held({ bat: 2 }), ...under)).toBe('B')
  // Clear of the leaf, and of the bead: the paw is under it, not through it.
  expect(at(held({ bat: 2 }), LEAF.tipX, LEAF.tipUp - 1.5) == null).toBe(true)
  // Part way, it is lower and nearer the cat.
  const part: [number, number] = [LEAF.tipX - 3, LEAF.tipUp - 13.5]
  expect(at(held({ bat: 1 }), ...part)).toBe('B')
  expect(at(held({}), ...part)).not.toBe('B')
  expect(at(held({ bat: 2 }), ...part)).not.toBe('B')
  // The leaf is as it was.
  const green = (f: Frame) => f.g.flat().filter(c => c === 'g').length
  expect(green(held({ bat: 2 }))).toBe(green(held({})))
  for (const bat of [1, 2] as const) {
    // As it is drawn then: its head craned up after the paw.
    for (const hat of [false, true]) {
      for (const facing of [1, -1] as const) {
        expect(boxesWithin(held({ bat, hat, facing, pool: 3, headDy: LEAF_DUCK - bat }), Infinity).length).toBeLessThanOrEqual(TREE_BOXES - 12)
      }
    }
  }
})

test('laid back, its ears are lower and further out to the sides, the more the further, their roots where they were: no corner of one stands up out of the crown, laid back or startled; under a hat only the bare one turns; walking or running', () => {
  const cells = (over: Partial<View>, code: string) => {
    const f = frameOf({ ...INITIAL_VIEW, ...over }, false)
    return f.g.flatMap((row, y) => row.flatMap((c, x) => (c === code ? [{ x: x / f.res + f.dx, up: (f.g.length - 1 - y) / f.res }] : [])))
  }
  // The top of the cat over a place across it (sprite pixels): how high.
  const top = (over: Partial<View>, x: number) => {
    const f = frameOf({ ...INITIAL_VIEW, ...over }, false)
    const col = Math.floor((x - f.dx) * f.res)
    const y = f.g.findIndex(row => row[col] != null)
    // Nothing of the cat there: 0, the ground.
    return y < 0 ? 0 : (f.g.length - 1 - y) / f.res
  }
  // Side on at a walk or a stand, the head's middle is here (frame.ts's side).
  const HEAD = 38.5
  for (const turn of [0.6, 0.1]) {
    for (const way of [-1, 1]) {
      // From the middle of the crown out towards an ear the head falls away,
      // as a bare crown does: the ear's edge comes up out of it further out.
      const laid = { kind: 'side', turn, legs: 1, earsBack: 0.7 } as const
      expect(top(laid, HEAD + way * 5)).toBeLessThan(top(laid, HEAD + way * 2.5))
      expect(top(laid, HEAD + way * 13)).toBeGreaterThan(top(laid, HEAD + way * 5) + 1)
      // Startled, the same: its ears flat, out past the sides of its head, and no corner up out of the crown.
      const shocked = { kind: 'side', turn, legs: 1, eyes: 'shock' } as const
      expect(top(shocked, HEAD + way * 5)).toBeLessThan(top(shocked, HEAD + way * 2.5))
      expect(top(shocked, HEAD + way * 14)).toBeGreaterThan(top({ kind: 'side', turn, legs: 1 }, HEAD + way * 14) + 3)
      expect(top(shocked, HEAD + way * 9)).toBeLessThan(top(laid, HEAD + way * 9))
    }
  }
  for (const pose of [{ kind: 'side', turn: 0.6, legs: 1 }, { kind: 'run', legs: 1 }] as const) {
    // The pink of the ears: how high it reaches, and how wide it is spread.
    const ears = (earsBack: number, over: Partial<View> = {}) => {
      const pink = cells({ ...pose, earsBack, ...over }, 'E')
      const xs = pink.map(c => c.x)
      return { n: pink.length, top: Math.max(...pink.map(c => c.up)), wide: Math.max(...xs) - Math.min(...xs) }
    }
    const [up, part, back, flat] = [0, 0.4, 0.7, 1].map(far => ears(far)) as [ReturnType<typeof ears>, ReturnType<typeof ears>, ReturnType<typeof ears>, ReturnType<typeof ears>]
    expect(up.n).toBeGreaterThan(8)
    expect(back.n).toBeGreaterThan(8)
    expect(part.top).toBeLessThan(up.top - 0.5)
    expect(back.top).toBeLessThan(part.top - 0.5)
    expect(flat.top).toBeLessThanOrEqual(back.top)
    expect(back.wide).toBeGreaterThan(up.wide + 3)
    // Under a hat there is one bare ear, and it turns.
    const bare = ears(0, { hat: true })
    const laid = ears(0.7, { hat: true })
    expect(bare.n).toBeLessThan(up.n)
    expect(laid.top).toBeLessThan(bare.top - 0.5)
    expect(boxesWithin(frameOf({ ...INITIAL_VIEW, ...pose, earsBack: 0.7, hat: true }, false), Infinity).length).toBeLessThanOrEqual(TREE_BOXES - 12)
  }
})

test('sat, nodding, at its ball or at the laptop, its ears are laid back as they are on its feet: lower, and further out to the sides', () => {
  for (const over of [{}, { headDx: 1.5 }, { kind: 'yarn' }, { kind: 'laptop' }, { leaf: 1 }] as Partial<View>[]) {
    const pink = (earsBack: number) => {
      const f = frameOf({ ...INITIAL_VIEW, ...over, earsBack }, false)
      const cells = f.g.flatMap((row, y) => row.flatMap((c, x) => (c === 'E' ? [{ x: x / f.res + f.dx, up: (f.g.length - 1 - y) / f.res }] : [])))
      const xs = cells.map(c => c.x)
      return { n: cells.length, top: Math.max(...cells.map(c => c.up)), wide: Math.max(...xs) - Math.min(...xs) }
    }
    const up = pink(0)
    const back = pink(0.85)
    expect(up.n).toBeGreaterThan(8)
    expect(back.n).toBeGreaterThan(8)
    expect(back.top).toBeLessThan(up.top - 1)
    expect(back.wide).toBeGreaterThan(up.wide + 3)
  }
})

test('under its leaf its head is ducked far enough that its ears are all but whole under the leaf’s edge; ducked less, the leaf hides far more of them', () => {
  const frame = (over: Partial<View>) => frameOf({ ...INITIAL_VIEW, ...over }, false)
  const at = (f: ReturnType<typeof frame>, x: number, up: number) => f.g[f.g.length - 1 - Math.floor(up * f.res)]?.[Math.floor((x - f.dx) * f.res)]
  const LEAVES = new Set(['g', 'r', 'w', 'H'])
  // How much of the ear away from the stalk is behind the leaf, the head
  // ducked so far: places that are the cat's with no leaf, and the leaf's with it.
  const hidden = (headDy: number) => {
    const bare = frame({ headDy })
    const held = frame({ leaf: 2, headDy })
    let n = 0
    for (let x = 29; x <= 42; x += 0.5) {
      for (let up = 27; up <= 40; up += 0.5) {
        const under = at(held, x, up)
        if (at(bare, x, up) != null && under != null && LEAVES.has(under)) n++
      }
    }
    return n
  }
  expect(hidden(0)).toBeGreaterThan(hidden(2))
  expect(hidden(2)).toBeGreaterThan(20)
  expect(hidden(LEAF_DUCK)).toBeLessThan(hidden(2) / 2)
  expect(LEAF_DUCK).toBeGreaterThan(2)
})

test('on its way up the leaf is held out to the side, standing, and no higher than when it is up', () => {
  const rising = leafOf({ leaf: 1, headDy: 0 })
  const up = leafOf({ leaf: 2 })
  expect(rising.green.length).toBeGreaterThan(40)
  // Narrow and tall, to one side of the head.
  expect(rising.right - rising.left).toBeLessThan(rising.bottom - rising.top)
  expect(rising.right / rising.f.res + rising.f.dx).toBeLessThan(rising.f.eye[0] - 4 + rising.f.dx)
  // The frames are as tall as each other: the cat does not jump as it comes up.
  expect(rising.f.g.length).toBe(up.f.g.length)
  expect(rising.f.g.length - rising.top).toBeLessThanOrEqual(up.f.g.length - up.top + 2)
})
