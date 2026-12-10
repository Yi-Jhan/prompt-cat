import { expect, test } from 'claude-code/testing'

import { COLORS, INITIAL_VIEW, TREE_BOXES, boxesWithin, frameOf } from '../hooks/frame'
import type { Kind, View } from '../hooks/frame'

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
// its place and size to a thousandth of a cell, its colour with its opacity.
const TREE_LIMIT = 100_000
const WIDEST_BOX =
  '{"type":"Box","props":{"position":"absolute","left":599.999,"bottom":6.999,"width":0.999,"height":0.999,"backgroundColor":"#8d909cbf"}},'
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

// Tick 40 of the big face: risen, and held up.
test('the big face is drawn with its edges blended too', () => {
  const f = frameOf({ ...INITIAL_VIEW, face: 40, hat: true }, false)
  expect(f.isFace).toBe(true)
  const boxes = boxesWithin(f, TREE_BOXES - 1)
  expect(boxes.length).toBeLessThanOrEqual(TREE_BOXES - 1)
  expect(boxes.some(r => isBlend(r.c))).toBe(true)
  expect(boxes.some(r => r.c.length === 9)).toBe(true)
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

// The pixels where the boxes of a frame's picture, at one quality, differ
// from it.
function amiss(f: ReturnType<typeof frameOf>, quality: number): string[] {
  const paint = f.picture.paints[quality]!
  // Room for the best, for the next one down only, and for none: the three qualities.
  const best = boxesWithin(f, TREE_BOXES * 9)
  const boxes = quality === 0 ? best : quality === 1 ? boxesWithin(f, best.length - 1) : boxesWithin(f, 0)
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
        for (const quality of [0, 1, 2]) expect(amiss(f, quality)).toEqual([])
      }
    }
  })
}

test('the big face and a startled cat: their boxes are their pictures too', () => {
  for (const view of [{ face: 40, hat: true }, { face: 43 }, { eyes: 'shock', isPuffed: true, hat: true }, { paw: 'lick', pawT: 1, hat: true }] as Partial<View>[]) {
    const f = frameOf({ ...INITIAL_VIEW, ...view }, false)
    for (const quality of [0, 1, 2]) expect(amiss(f, quality)).toEqual([])
  }
})
