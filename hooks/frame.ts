import { CELL_ASPECT, LEAF, LEAF_DIP, PLANTED, SNOW_FIELD, clamp, leafFoot, leafTop, mergeRuns, plantedFoot, plantedTop } from './geometry'
import type { Run } from './geometry'

// How the cat looks: its shapes, each pose and prop drawn onto a grid of
// pixels, and those grids kept for drawing, hit tests and aiming the eyes.
// Both the behaviour (sim.ts) and the drawing (cat.tsx) read it.

// ---------------------------------------------------------------------------
// Geometry. One sprite pixel (PW × PH, geometry.ts), in monospaced cells.
// ---------------------------------------------------------------------------

export const CW = 54
export const CH = 40
export const TICK_MS = 100

// The easter-egg face uses coarser pixels so its many rows stay cheap.
export const FPH = 0.128
export const FPW = FPH / CELL_ASPECT
export const FW = 72
export const FH = 54

export const BALL = 9
// A float's blank parts pass the pointer on to what is under them; a
// background keeps it. Nearly clear, so the strip still shows through but
// clicks on its empty space reach the cat and drop a ball. Over the cat's
// own rows only (region.ts): the rows above them are the conversation's,
// but for where the cat is drawn in them. Once pressed the cat has the
// pointer until it is let go, wherever it goes, so held up it needs no more.
export const CATCHER = 'rgba(0, 0, 0, 0.01)'

// A dust puff's pixel box, and its size over its short life: it swells,
// then thins away.
export const DW = 16
export const DH = 9
export const DUST_SIZES = [0.45, 0.75, 1, 1, 0.85, 0.6, 0.35]

// A heart's pixel box. Its life in ticks: small, full for most of it, then
// small and a dot as it goes.
export const HW = 5
export const HH = 4
export const HEART_LIFE = 10

// The laser dot's pixel box: a 3×3 dot in a flickering halo.
export const DOT = 5

// The butterfly's pixel box.
export const FLY_W = 7
export const FLY_H = 5

// A star from a happy spin: its pixel box and its life in ticks.
export const STAR = 3
export const STAR_LIFE = 10

// A paw print in the snow, of a near foot and of a far one, further back and
// so higher and smaller: how wide and tall its dent is, and how far up from
// the region's bottom edge it lies, in sprite pixels. The near ones are in
// the strip the cat's feet sink into, in front of it; the far ones over the
// strip, behind the cat, and no higher than the field is deep at its
// shallowest.
export const PRINT_ROWS = [
  { w: 3, h: 0.85, y: 0.15 },
  { w: 2.4, h: 0.8, y: 1.6 },
] as const
// A print's colour as it fills in: fresh, a shade deeper than the field's
// own; then fainter, twice.
export const PRINT_SHADES = ['#93a9c8', '#93a9c8a6', '#93a9c859'] as const

// Snow gathered on the head, at each stage it gathers in: how far it lies to
// each side, how high it stands, and how high its middle is over the head's,
// in the head's pixels. A dusting on the crown, then a mound between the
// ears, then one that fills the dip between them.
const CAPS = [
  [2.8, 1.1, 9.3],
  [3.8, 1.9, 9.6],
  [4.8, 3.2, 10.2],
] as const
/** The most snow a head gathers: its last stage. */
export const CAP_STAGES = CAPS.length
// A head's top over its middle, front on, in its pixels.
const CROWN = 9.6
/** How far gathered snow stands over the top of a head, in sprite pixels. */
export const capRise = (stage: number): number => {
  const cap = CAPS[stage - 1]
  return cap ? cap[1] + cap[2] - CROWN : 0
}

export type Code =
  | 'B'
  | 'L'
  | 'W'
  | 'P'
  | 'H'
  | 'N'
  | 'E'
  | 'T'
  | 'o'
  | 'D'
  | 'R'
  | 'X'
  | 'Y'
  | 'F'
  | 'K'
  | 'G'
  | 'C'
  | 'S'
  | 'A'
  | 'I'
  | 'M'
  | 'U'
  | 'Q'
  | 'J'
  | 'V'
  | 'Z'
  | 'g'
  | 'r'
  | 'w'
type Grid = (Code | null)[][]
export type Point = readonly [number, number]

// Black silhouette, a light rim and seams so it reads on a dark theme.
export const COLORS: Record<Code, string> = {
  B: '#0e0e12',
  L: '#8d909c',
  W: '#f4f2ec',
  P: '#0e0e12',
  H: '#ffffff',
  N: '#8d909c',
  // Inside the ears: a soft pink.
  E: '#c98a9a',
  // The tongue, licking: a brighter pink than the ears.
  T: '#e97f98',
  o: '#8d909c',
  // Dust: a warm, dusty gray that reads on dark and light themes.
  D: '#a89f8e',
  // Hearts.
  R: '#ff7a9a',
  // The laser dot and its glow.
  X: '#ff3b30',
  Y: '#ff8a80',
  // The butterfly: pale yellow wings, a dark brown body.
  F: '#ffd76a',
  K: '#4a3b2a',
  // The laptop, and its screen's glow.
  G: '#5d616c',
  C: '#9ad0ff',
  // Stars from a happy spin.
  S: '#ffe066',
  // Snow: the strip the feet sink into, what running over it kicks up, and
  // the clumps that fall off its head. The field and the flakes are the
  // snow's own drawing (snow.tsx).
  A: SNOW_FIELD,
  // Water: what running in the rain kicks up and what falls and flies from a
  // wet cat, the blue of the near drops
  // (rain.tsx).
  I: '#8fb0dc',
  // The Santa hat: red felt, and the fur of its brim and bobble.
  M: '#d6303c',
  U: '#f4f2ec',
  // The snowman: a carrot for a nose; twigs for arms, light enough a brown
  // to show on a dark theme; the line round it, as its snow is white and its
  // hat black, and one or the other is nothing on a theme without it; and
  // the green its scarf is striped with. Its shade is the field's blue, its
  // coal and its hat the cat's black, its red the Santa hat's felt.
  Q: '#f08a2e',
  J: '#9b7a55',
  V: '#a9bcd6',
  Z: '#3f9e4a',
  // The leaf it holds over itself in the rain: its blade; its stalk and its
  // veins, a deeper green; the rain pooled on it, paler than the rain.
  g: '#45b84c',
  r: '#2b8a3a',
  w: '#a9c9ef',
}

// ---------------------------------------------------------------------------
// Rasterising shapes onto a grid (pixel centres sampled).
// ---------------------------------------------------------------------------

function grid(w: number, h: number): Grid {
  return Array.from({ length: h }, () => Array<Code | null>(w).fill(null))
}

// A grid shapes are drawn on, with how many of its pixels make one unit of
// the shapes' measure: shapes are measured in sprite pixels whatever grid
// they land on. Only a canvas takes shapes, so none lands on a grid at a
// scale it was not made for. left, top: the margin it has to its left and
// over it, in sprite pixels; shapes are placed from inside the margin, so one
// that reaches past the frame it was drawn for is not cut off there.
type Canvas = Grid & { readonly k: number; readonly left: number; readonly top: number }

function canvas(w: number, h: number, k: number, left = 0, top = 0): Canvas {
  return Object.assign(grid(w, h), { k, left, top })
}

// The cat is drawn finer than its shapes are measured: each sprite pixel of
// the shapes becomes RES×RES grid pixels, so curves come out smoother.
// 1 is the original pixel look. A grid pixel should not be smaller than a
// screen pixel, or the screen drops some and the two eyes come out unlike:
// a sprite pixel is about 1.5 screen pixels in the desktop app, so 1.5.
export const RES = 1.5

export function at(g: Grid, x: number, y: number): Code | null {
  return g[y]?.[x] ?? null
}

function put(g: Grid, x: number, y: number, c: Code) {
  const row = g[y]
  if (row && x >= 0 && x < row.length) row[x] = c
}

function paint(
  g: Canvas,
  box: readonly [number, number, number, number],
  isInside: (px: number, py: number) => boolean,
  c: Code,
  only?: Code,
) {
  const { k, left, top } = g
  const w = g[0]?.length ?? 0
  const y1 = Math.min(g.length - 1, Math.ceil((box[3] + top) * k))
  const x1 = Math.min(w - 1, Math.ceil((box[2] + left) * k))
  for (let y = Math.max(0, Math.floor((box[1] + top) * k)); y <= y1; y++) {
    for (let x = Math.max(0, Math.floor((box[0] + left) * k)); x <= x1; x++) {
      if (only !== undefined && at(g, x, y) !== only) continue
      if (isInside((x + 0.5) / k - left, (y + 0.5) / k - top)) put(g, x, y, c)
    }
  }
}

function ellipse(g: Canvas, cx: number, cy: number, rx: number, ry: number, c: Code, only?: Code) {
  paint(
    g,
    [cx - rx, cy - ry, cx + rx, cy + ry],
    (px, py) => ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1,
    c,
    only,
  )
}

function segmentDistance(px: number, py: number, a: Point, b: Point): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2))
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

function capsule(g: Canvas, a: Point, b: Point, r: number, c: Code, only?: Code) {
  paint(
    g,
    [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r],
    (px, py) => segmentDistance(px, py, a, b) <= r,
    c,
    only,
  )
}

function path(g: Canvas, points: readonly Point[], r: number, c: Code, only?: Code) {
  for (let i = 1; i < points.length; i++) capsule(g, points[i - 1]!, points[i]!, r, c, only)
}

// A smooth bow from a to b, drawn toward c as it leaves a and toward d as it
// comes to b: the points along it, close enough to be drawn as a path with
// no corner showing.
function bowed(a: Point, c: Point, d: Point, b: Point, steps = 20): Point[] {
  return Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = i / steps
    const u = 1 - t
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const
    return [w[0] * a[0] + w[1] * c[0] + w[2] * d[0] + w[3] * b[0], w[0] * a[1] + w[1] * c[1] + w[2] * d[1] + w[3] * b[1]]
  })
}

function triangle(g: Canvas, a: Point, b: Point, c: Point, code: Code) {
  const side = (p: Point, q: Point, r: Point) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1])
  paint(
    g,
    [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1])],
    (px, py) => {
      const p: Point = [px, py]
      const d1 = side(p, a, b)
      const d2 = side(p, b, c)
      const d3 = side(p, c, a)
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))
    },
    code,
  )
}

// How much of a limb, from its root, gets no seam: the limb grows out of the
// body there, with no line closing it off.
const LIMB_OPEN = 0.5

// A leg or paw in front of black: a light seam where it crosses black away
// from its root (a, the end on the body), then the limb itself.
// open: the part of the limb from a, 0..1, left without a seam.
function limb(g: Canvas, a: Point, b: Point, r: number, open = LIMB_OPEN) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const R = r + 0.9
  paint(
    g,
    [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R],
    (px, py) => {
      const t = len2 === 0 ? 1 : ((px - a[0]) * dx + (py - a[1]) * dy) / len2
      return t >= open && segmentDistance(px, py, a, b) <= R
    },
    'L',
    'B',
  )
  capsule(g, a, b, r, 'B')
}

function pad(g: Canvas, cx: number, cy: number, rx: number, ry: number) {
  ellipse(g, cx, cy, rx + 0.9, ry + 0.9, 'L', 'B')
  ellipse(g, cx, cy, rx, ry, 'B')
}

function seam(g: Canvas, points: readonly Point[]) {
  path(g, points, 0.55, 'L', 'B')
}

const SOLID = new Set<Code>(['B', 'L', 'W', 'P', 'H', 'N', 'E', 'T', 'G', 'C', 'M', 'U'])

// The light rim: every empty pixel within `width` pixels of the drawing (a
// finer grid needs more of them for the same rim). Measured straight, not
// step by step along the sides, so the rim is as thick along a slope as along
// a side: grown a step at a time, a slope's rim came out thinner, and uneven.
// as: the rim's colour. round: the colours it goes round.
function rim(g: Grid, width = 1, as: Code = 'o', round: ReadonlySet<Code> = SOLID) {
  const h = g.length
  const w = g[0]?.length ?? 0
  const reach: Point[] = []
  for (let dy = -width; dy <= width; dy++) {
    for (let dx = -width; dx <= width; dx++) {
      if ((dx !== 0 || dy !== 0) && dx * dx + dy * dy <= width * width) reach.push([dx, dy])
    }
  }
  const solid = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = g[y]!
    for (let x = 0; x < w; x++) {
      const c = row[x]
      if (c && round.has(c)) solid[y * w + x] = 1
    }
  }
  const isSolid = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && solid[y * w + x] === 1
  // The empty pixels in reach of a solid pixel on the drawing's edge (the
  // nearest solid pixel to any empty one is on the edge): found first, then
  // filled, so the rim grows no rim.
  const isRim = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid[y * w + x]) continue
      if (isSolid(x - 1, y) && isSolid(x + 1, y) && isSolid(x, y - 1) && isSolid(x, y + 1)) continue
      for (const [dx, dy] of reach) {
        const rx = x + dx
        const ry = y + dy
        if (rx >= 0 && rx < w && g[ry]?.[rx] === null) isRim[ry * w + rx] = 1
      }
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (isRim[y * w + x]) put(g, x, y, as)
  }
}

// ---------------------------------------------------------------------------
// The head, shared by every pose and the big face.
// ---------------------------------------------------------------------------

// shock: wide, with a pinprick pupil.
type Eyes = 'open' | 'blink' | 'happy' | 'closed' | 'shock'

type HeadSpec = {
  cx: number
  cy: number
  s: number
  /** -1..1: how far the face turns toward the right of the sprite. */
  turn: number
  eyes: Eyes
  ox: number
  oy: number
  /** Upside down, for lying on its back. */
  isFlipped?: boolean
  /** A light seam round the head where it lies over the body. */
  isSeamed?: boolean
  /** A small ω mouth under the nose: content, being petted. */
  isSmiling?: boolean
  /** The sprite-left ear flicks outward. */
  isTwitching?: boolean
  /** Both ears laid back, their tips out to the sides: 0 up, to 1 flat. */
  back?: number
  /** Seen from behind: no face. */
  isBack?: boolean
  /** The whole head tipped over about its centre (radians, clockwise). */
  tilt?: number
  /** Side on, facing the sprite's right: one eye, a muzzle; turn is unused. */
  isProfile?: boolean
  /** Side on only: the tongue out under the nose, licking. */
  isTongueOut?: boolean
  /** A Santa hat, worn over the sprite-left ear (side on, the near one). */
  isHatted?: boolean
  /** Snow gathered on it: the stage, 0 for none. */
  cap?: number
}

// Turns a point about (cx, cy) by angle (radians, clockwise on screen).
function turnAbout(p: Point, cx: number, cy: number, angle: number): Point {
  if (!angle) return p
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dx = p[0] - cx
  const dy = p[1] - cy
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]
}

// An ellipse turned by angle (radians, clockwise on screen).
function tiltedEllipse(g: Canvas, cx: number, cy: number, rx: number, ry: number, angle: number, c: Code, only?: Code) {
  if (!angle) return ellipse(g, cx, cy, rx, ry, c, only)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const r = Math.max(rx, ry)
  paint(
    g,
    [cx - r, cy - r, cx + r, cy + r],
    (px, py) => {
      const dx = px - cx
      const dy = py - cy
      return ((dx * cos + dy * sin) / rx) ** 2 + ((-dx * sin + dy * cos) / ry) ** 2 <= 1
    },
    c,
    only,
  )
}

// Eye size against the head: 1 is the original, lower is smaller.
const EYE_SCALE = 0.8

function eye(g: Canvas, ex: number, ey: number, rx: number, ry: number, h: HeadSpec) {
  const s = h.s * EYE_SCALE
  if (h.eyes === 'shock') {
    ellipse(g, ex, ey, rx * 1.08, ry * 1.08, 'W')
    ellipse(g, ex, ey, 1.1 * s, 1.1 * s, 'P', 'W')
    return
  }
  if (h.eyes === 'open') {
    ellipse(g, ex, ey, rx, ry, 'W')
    const pr = 2.75 * s
    const px = ex + h.ox * 1.35 * s
    const py = ey + h.oy * 1.35 * s
    ellipse(g, px, py, Math.min(pr, rx * 0.8), pr, 'P', 'W')
    const shine = Math.max(0.75, 0.95 * s)
    ellipse(g, px - 1.1 * s, py - 1.1 * s, shine, shine, 'H', 'P')
    if (h.s >= 1.5) ellipse(g, px + 1.3 * s, py + 1.3 * s, 0.45 * s, 0.45 * s, 'H', 'P')
    return
  }
  // An upside-down head turns its curves over too, so happy still reads happy.
  const bend = (h.eyes === 'closed' ? 1 : h.eyes === 'happy' ? -1 : 0) * (h.isFlipped ? -1 : 1)
  const points: Point[] = []
  for (let i = 0; i <= 6; i++) {
    const u = -1 + i / 3
    const p: Point = [ex + u * rx * 0.8, ey + bend * ((1 - u * u) * 1.4 - 0.4) * s]
    points.push(turnAbout(p, ex, ey, h.tilt ?? 0))
  }
  path(g, points, 0.55 * Math.max(1, s * 0.8), 'L')
}

// The inner ear's size against the ear: lower leaves a wider black edge.
const EAR_INNER = 0.55
// How far a startled ear turns out (radians): about 60°.
const EAR_FLAT_ANGLE = Math.PI / 3
// How far of that a startled ear's tip goes: not all the way, so the pink of
// the ear still shows past the fur on end.
const EAR_SHOCK = 0.9

// A Santa hat, worn over one ear in that ear's place: a red cone standing on
// a fur brim, its tip bent over and hanging to the outside, a fur bobble on
// the end. brim: the brim's two ends, where the ear met the head; bend: the
// cone's top, where the tip turns over; bob: the bobble.
type Hat = { brim: [Point, Point]; bend: Point; bob: Point }

function hat(g: Canvas, s: number, { brim: [a, b], bend, bob }: Hat) {
  const r = 1.5 * s
  // The cone's sides run from the brim's ends to touch the round turn of the
  // tip, each on its outside, and the cone ends there, round. It was a
  // triangle to a point past the turn: the point stood out of the round, a
  // spike on the hat's top, plain to see on the big face.
  const touch = (p: Point, other: Point): Point => {
    const dx = bend[0] - p[0]
    const dy = bend[1] - p[1]
    const d = Math.hypot(dx, dy)
    if (d <= r) return bend
    // Where the two lines from p that touch the turn touch it: the one on
    // the side of p's line to the turn's middle that `other` is not on.
    const toward = Math.atan2(-dy, -dx)
    const open = Math.acos(r / d)
    const isOtherLeft = dx * (other[1] - p[1]) - dy * (other[0] - p[0]) > 0
    const angle = toward + (isOtherLeft ? open : -open)
    return [bend[0] + r * Math.cos(angle), bend[1] + r * Math.sin(angle)]
  }
  const ta = touch(a, b)
  const tb = touch(b, a)
  triangle(g, a, b, ta, 'M')
  triangle(g, b, tb, ta, 'M')
  capsule(g, bend, bob, r, 'M')
  capsule(g, a, b, 1.5 * s, 'U')
  ellipse(g, bob[0], bob[1], 2 * s, 2 * s, 'U')
}

// Snow gathered on a head: a mound on the middle of its crown, all of it that
// stands over the skull. Drawn last, over the ears and over a hat: hatted it
// lies where it does bare-headed, on the head and the brim alike. On the turn
// of the hat's tip and beside the brim, as it was, it read as part of the hat.
// across: where its middle is from the head's, to the sprite's right; skullX,
// skullY: how far the skull reaches from its middle, across and up. All in
// the head's pixels.
function snowCap(g: Canvas, h: HeadSpec, across: number, skullX: number, skullY: number) {
  const cap = CAPS[(h.cap ?? 0) - 1]
  if (!cap || h.isFlipped) return
  const [rx, ry, rise] = cap
  const { cx, cy, s } = h
  const tilt = h.tilt ?? 0
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  // As high over this skull's top as over the top of a head front on.
  const [mx, my] = turnAbout([cx + across * s, cy - (rise - CROWN + skullY) * s], cx, cy, tilt)
  const isIn = (px: number, py: number, ox: number, oy: number, a: number, b: number) => {
    const dx = px - ox
    const dy = py - oy
    return ((dx * cos + dy * sin) / (a * s)) ** 2 + ((-dx * sin + dy * cos) / (b * s)) ** 2 <= 1
  }
  const r = Math.max(rx, ry) * s
  paint(g, [mx - r, my - r, mx + r, my + r], (px, py) => isIn(px, py, mx, my, rx, ry) && !isIn(px, py, cx, cy, skullX, skullY), 'H')
}

// The head side on, facing the sprite's right: the far ear peeking out ahead
// of the near one, a round skull with a short muzzle, one eye, the nose at
// the muzzle's tip.
function profileHead(g: Canvas, h: HeadSpec) {
  const { cx, cy, s } = h
  const tilt = h.tilt ?? 0
  const at = (dx: number, dy: number): Point => turnAbout([cx + dx * s, cy + dy * s], cx, cy, tilt)
  triangle(g, at(-1, -8.5), at(4.5, -7.2), at(2.2, -14.6), 'B')
  if (!h.isHatted) {
    const ear: [Point, Point, Point] = [at(-7, -5), at(1.5, -8.6), at(-2.8, -16.2)]
    triangle(g, ...ear, 'B')
    const [a, b, c] = ear
    const mx = (a[0] + b[0] + c[0]) / 3
    const my = (a[1] + b[1] + c[1]) / 3
    const inner = (p: Point): Point => [mx + (p[0] - mx) * EAR_INNER, my + (p[1] - my) * EAR_INNER]
    triangle(g, inner(a), inner(b), inner(c), 'E')
  }
  const [qx, qy] = at(8.4, 3.4)
  if (h.isSeamed) {
    tiltedEllipse(g, cx, cy, 10 * s + 0.9, 9 * s + 0.9, tilt, 'L', 'B')
    tiltedEllipse(g, qx, qy, 4.8 * s + 0.9, 3.7 * s + 0.9, tilt, 'L', 'B')
  }
  tiltedEllipse(g, cx, cy, 10 * s, 9 * s, tilt, 'B')
  tiltedEllipse(g, qx, qy, 4.8 * s, 3.7 * s, tilt, 'B')
  if (h.isHatted) {
    hat(g, s, { brim: [at(-8.4, -4.2), at(2.4, -9.3)], bend: at(-3.2, -13.4), bob: at(-9.6, -11.8) })
  }
  snowCap(g, h, 0.6, 10, 9)
  if (h.isTongueOut) {
    const [tx, ty] = at(11.2, 6.3)
    tiltedEllipse(g, tx, ty, 1.6 * s, 1.15 * s, tilt, 'T')
  }
  const es = s * EYE_SCALE
  const [ex, ey] = at(5.3, 0)
  eye(g, ex, ey, 4.3 * es * 0.7, 4.6 * es, h)
  const [nx, ny] = at(11.6, 2.2)
  ellipse(g, nx, ny, Math.max(0.7, 0.9 * s), Math.max(0.5, 0.6 * s), 'N')
}

function head(g: Canvas, h: HeadSpec) {
  if (h.isProfile) return profileHead(g, h)
  const { cx, cy, s } = h
  const up = h.isFlipped ? -1 : 1
  const shift = h.turn * 2.8 * s
  const earShift = h.turn * 1.2 * s
  const tilt = h.tilt ?? 0
  // Startled: the tips of both ears go out and back, flat to the sides.
  const isFlat = h.eyes === 'shock'
  // How far the ears' tips are turned: startled, or as far as they are laid back.
  const laid = isFlat ? EAR_SHOCK : (h.back ?? 0)
  // The hat, where it is worn: drawn once the head is, its brim over the brow.
  let worn: Hat | null = null
  for (const side of [-1, 1]) {
    const ex = cx + earShift
    const isFlicked = h.isTwitching === true && side === -1
    // A point of the ear: how far out to its side, how far up, in the head's
    // pixels; turned with a startled ear (isTurned), then with the head.
    const place = (out: number, rise: number, turned = laid): Point => {
      let p: Point = [ex + side * out * s, cy - up * rise * s]
      // The tip of a startled or laid-back ear: turned about where the ear meets the head, outward.
      if (turned !== 0) p = turnAbout(p, ex + side * 7 * s, cy - up * 6 * s, side * up * EAR_FLAT_ANGLE * turned)
      return turnAbout(p, cx, cy, tilt)
    }
    if (h.isHatted && side === -1) {
      // The hat stays on as the ear under it turns flat, where its brim would
      // lie across the eye; a flick or a fright tosses the bobble up and out.
      const on = (out: number, rise: number) => place(out, rise, 0)
      const [bx, by] = isFlicked || isFlat ? on(16.4, 12.4) : on(15.6, 10.4)
      // The bobble whole inside the canvas: the big face fills it side to side.
      const room = 2 * s + 1
      worn = {
        brim: [on(12.4, 2.3), on(1.5, 10)],
        bend: on(9.4, 13.2),
        bob: [clamp(bx, room - g.left, (g[0]?.length ?? 0) / g.k - g.left - room), by],
      }
      continue
    }
    // Startled or laid back, the ear's root stays where it is on the head
    // and only its tip goes over: turned whole, the inner corner of the root
    // would stand up out of the crown.
    const [a, b, c] = [place(11.6, 1.5, 0), place(2.2, 7.8, 0), isFlicked ? place(14, 11.5) : place(10.2, 15.5)]
    triangle(g, a, b, c, 'B')
    if (h.isBack) continue
    // The inside of the ear: the same shape drawn smaller about its middle,
    // leaving a black edge. The head, drawn next, covers its lower part.
    const mx = (a[0] + b[0] + c[0]) / 3
    const my = (a[1] + b[1] + c[1]) / 3
    const inner = (p: Point): Point => [mx + (p[0] - mx) * EAR_INNER, my + (p[1] - my) * EAR_INNER]
    triangle(g, inner(a), inner(b), inner(c), 'E')
  }
  if (h.isSeamed) tiltedEllipse(g, cx, cy, 11.8 * s + 0.9, CROWN * s + 0.9, tilt, 'L', 'B')
  tiltedEllipse(g, cx, cy, 11.8 * s, CROWN * s, tilt, 'B')
  if (worn) hat(g, s, worn)
  // Between the ears, where they are, hatted or not.
  snowCap(g, h, h.turn * 1.2, 11.8, CROWN)
  if (h.isBack) return
  for (const side of [-1, 1]) {
    const isFar = h.turn !== 0 && side === Math.sign(h.turn)
    const es = s * EYE_SCALE
    const [ex, ey] = turnAbout([cx + side * 5.6 * s + shift, cy + up * 1.2 * s], cx, cy, tilt)
    eye(g, ex, ey, 4.3 * es * (isFar ? 0.82 : 1), 4.6 * es, h)
  }
  const nx = cx + shift * 1.15
  const ny = cy + up * 5.4 * s
  const [tnx, tny] = turnAbout([nx, ny], cx, cy, tilt)
  ellipse(g, tnx, tny, Math.max(0.7, 0.9 * s), Math.max(0.5, 0.6 * s), 'N')
  if (h.isSmiling) {
    const m = (dx: number, dy: number): Point => turnAbout([nx + dx * s, ny + up * dy * s], cx, cy, tilt)
    path(g, [m(-2.4, 1.2), m(-1.2, 2.3), m(0, 1.3), m(1.2, 2.3), m(2.4, 1.2)], 0.5, 'L')
  }
}

// ---------------------------------------------------------------------------
// What a frame shows.
// ---------------------------------------------------------------------------

export type Kind =
  | 'sit'
  | 'side'
  | 'run'
  | 'crouch'
  | 'pin'
  | 'stretch'
  | 'sleep'
  | 'peek'
  | 'yarn'
  | 'laptop'
  | 'back'
  | 'hang'
  | 'fall'
  | 'land'
type Paw = 'none' | 'lick' | 'wave' | 'bat'

export type View = {
  x: number
  facing: 1 | -1
  kind: Kind
  headDx: number
  headDy: number
  turn: number
  eyes: Eyes
  /** Pupil offset as seen on screen, -1..1. */
  ox: number
  oy: number
  tail: number
  paw: Paw
  pawT: number
  legs: number
  breath: number
  /** Pixels the whole sprite has sunk behind the prompt's edge. */
  sink: number
  peekY: number
  /** The yarn ball: left edge in columns, height above the edge in rows. */
  ball: { x: number; y: number; spin: number } | null
  /** Dust puffs: left edge in columns, rise in rows, life stage. */
  dust: { x: number; y: number; s: number }[]
  /** Hearts while petted: left edge in columns, bottom in rows, life stage. */
  hearts: { x: number; y: number; s: number }[]
  /** The laser dot: left edge in columns, bottom in rows, halo showing. */
  dot: { x: number; y: number; glow: boolean } | null
  /** Rows the whole sprite is raised off the edge, mid-leap. */
  lift: number
  /** Carried by the scruff: how far it swings about it (radians, + puts the feet right on screen). */
  swing: number
  /** The butterfly: left edge in columns, bottom in rows, wings spread. */
  fly: { x: number; y: number; isOpen: boolean } | null
  /** Fur on end, startled. */
  isPuffed: boolean
  /** Stars from a happy spin: left edge in columns, bottom in rows, life stage. */
  stars: { x: number; y: number; s: number }[]
  /** The ω mouth, for a sleeping cat being petted. */
  isSmiling: boolean
  /** One ear flicked, for a sleeping cat the pointer comes near. */
  isTwitching: boolean
  /** Tick of the big face, -1 when it is not up. */
  face: number
  /** Snow lies, falling or settled: the cat sits in it (the snow itself is snow.tsx's). */
  snow: boolean
  /** A rainy day: its running kicks up water (the rain itself is rain.tsx's). */
  rain: boolean
  /** December: the cat wears a Santa hat. */
  hat: boolean
  /** Snow gathered on its head: the stage, 0 for none. */
  cap: number
  /** Paw prints in the snow: middle in columns, the near feet's row or the far, how far filled in. */
  prints: { x: number; row: 0 | 1; s: number }[]
  /** Snow falling off its head, or in the rain the drops off a wet cat: left edge in columns, bottom in rows, side in sprite pixels. */
  clumps: { x: number; y: number; size: 1 | 2 }[]
  /** In the rain, its leaf: 0 none; sitting, 1 on its way up or down, 2 up over it; 3 asleep, stuck in the ground and bent over it. */
  leaf: 0 | 1 | 2 | 3
  /** The rain pooled on the leaf it holds up: 0 a little, to 3 brimming. */
  pool: 0 | 1 | 2 | 3
  /** Tipping the leaf to pour that off: 0 not, 1 on its way over or back, 2 over. */
  pour: 0 | 1 | 2
  /** A paw up to the bead under the leaf's tip: 0 not, 1 on its way up or down, 2 at it. */
  bat: 0 | 1 | 2
  /** Its ears laid back, out in the rain with no leaf over it: 0 up, to 1 flat. */
  earsBack: number
}

export const INITIAL_VIEW: View = {
  x: 0,
  facing: 1,
  kind: 'sit',
  headDx: 0,
  headDy: 0,
  turn: 0,
  eyes: 'open',
  ox: 0,
  oy: 0,
  tail: 0,
  paw: 'none',
  pawT: 0,
  legs: 1,
  breath: 0,
  sink: 0,
  peekY: 0,
  ball: null,
  dust: [],
  hearts: [],
  dot: null,
  lift: 0,
  swing: 0,
  fly: null,
  isPuffed: false,
  stars: [],
  isSmiling: false,
  isTwitching: false,
  face: -1,
  snow: false,
  rain: false,
  hat: false,
  cap: 0,
  prints: [],
  clumps: [],
  leaf: 0,
  pool: 0,
  pour: 0,
  bat: 0,
  earsBack: 0,
}

// ---------------------------------------------------------------------------
// Poses, drawn facing right; each returns where its head's centre is.
// ---------------------------------------------------------------------------

type PoseArgs = { g: Canvas; v: View; ox: number }

// The veins of the leaf, out from where they meet to its edge: how far along
// it each ends (-1 the stalk's side, 1 the tip), and on which edge, the far
// (1) or the near (-1).
const VEINS: readonly (readonly [number, 1 | -1])[] = [[-0.97, 1], [0.97, -1], [-0.52, -1]]

// Half the stalk's thickness (sprite pixels).
const STALK = 1
// The paw up to the bead under the leaf's tip: from the shoulder, to where
// it is on its way, and to where it is at the bead.
const BAT_FROM: Point = [33.5, 30.5]
const BAT_TO: readonly Point[] = [[41.5, 21.5], [44.4, 12.2]]
// The rain pooled on the leaf, by how much there is: half its width and half
// its height as it is seen.
const POOLS: readonly (readonly [number, number])[] = [[1.5, 0.7], [2.8, 1.1], [4.2, 1.6], [5.6, 2]]

// The leaf a sitting cat holds over itself in the rain, like an umbrella: a
// big leaf on a slender stalk, the stalk in both paws before its chest and up
// close by the side of its head, all but straight, to under the leaf. Up (2): the
// leaf over its head, its top face tipped toward us, round on the stalk's
// side and drooping to a tip on the other, its near edge in lobes (LEAF,
// geometry.ts: the rain ends on it); veins out from its middle, and a little
// rain pooled there. On its way up or down (1): held the same, the leaf on
// edge beside its head. No rim round it: it is not black. Drawn once the
// head is, hat and all: where they meet, the leaf and its stalk are over the
// hat.
function leaf(g: Canvas, stage: 1 | 2, pool: number, pour: number, bat: number) {
  // The paws that hold it, the near one over the stalk and the far one under.
  // Batting at the bead under the leaf's tip, the near one is let go of the
  // stalk and up on that side, past the head: part way, or at the bead.
  const paws = () => {
    if (bat === 0) limb(g, [27.5, 33.5], [22.6, 30.6], 2)
    limb(g, [23.5, 33.5], [19.2, 28.8], 2.1)
    if (bat !== 0) limb(g, BAT_FROM, BAT_TO[bat - 1] ?? BAT_TO[0]!, 2, 0.3)
  }
  if (stage === 1) {
    path(g, bowed([20.8, 33.5], [16, 28], [13.4, 21], [12.8, 14.5]), STALK, 'r')
    tiltedEllipse(g, 10.6, 7.4, 9.2, 3.3, 1.25, 'g')
    capsule(g, [13.2, 13.6], [8.4, 1.6], 0.4, 'r', 'g')
    paws()
    return
  }
  const { cx, rx } = LEAF
  const off = (px: number) => (px - cx) / rx
  // Tipped to pour, its tip end is lower.
  const dip = LEAF_DIP[pour] ?? 0
  const top = (along: number) => CH - leafTop(along, dip)
  const foot = (along: number) => CH - leafFoot(along, dip)
  // The stalk first: the leaf lies over where it comes up under it. All
  // but straight, a slight bow in it, close by the side of the head.
  // Just outside the head's rim: over the end of a hat's brim, all of it.
  path(g, bowed([20.8, 33.5], [13.6, 27], [11.2, 10], [16.5, 1.5]), STALK, 'r')
  const box = [cx - rx, CH - LEAF.up - LEAF.ry - LEAF.lean - 1, cx + rx, CH - LEAF.up + LEAF.lean + LEAF.droop + dip + 2] as const
  paint(g, box, (px, py) => Math.abs(off(px)) < 1 && py >= top(off(px)) && py <= foot(off(px)), 'g')
  const middle = (along: number): Point => [cx + along * rx, (top(along) + foot(along)) / 2]
  const hub: Point = [cx - 2.5, middle(-0.11)[1] - 0.6]
  for (const [along, edge] of VEINS) {
    capsule(g, hub, [cx + along * rx, edge === 1 ? top(along) : foot(along)], 0.3, 'r', 'g')
  }
  // Rain pooled where the veins meet, a glint on it: more of it the longer
  // the leaf has been up (POOLS). Tipped, it runs down the leaf to its tip
  // and off, a streak: part way there on the way over, and at the tip once
  // over; what is left behind is little.
  const [rx0, ry0] = (pour === 0 ? POOLS[pool] : null) ?? POOLS[0]!
  ellipse(g, hub[0] + 2.6, hub[1] - 0.2, rx0, ry0, 'w', 'g')
  if (pour === 0 && pool > 0) ellipse(g, hub[0] + 2.6 - rx0 * 0.3, hub[1] - 0.2 - ry0 * 0.3, rx0 * 0.26, ry0 * 0.3, 'H', 'w')
  if (pour !== 0 && pool > 0) {
    const [from, to] = pour === 1 ? [0.08, 0.5] : [0.45, 0.93]
    capsule(g, middle(from), middle(to), pour === 1 ? 1.5 : 1.1, 'w', 'g')
  }
  paws()
}

// The leaf as the cat sleeps in the rain: stuck in the ground by its rump,
// the stalk standing with a slight bow in it, and the leaf bent over all of
// the cat, head and all, its tip hanging past the cat's nose (PLANTED,
// geometry.ts: the rain ends on it, and runs off its tip). The leaf it held,
// seen side on: a midrib along it from the stalk, veins off that, and rain
// beaded on it. It stands still: the cat breathes under it.
function planted(g: Canvas) {
  const { cx } = PLANTED
  const { rx } = LEAF
  const off = (px: number) => (px - cx) / rx
  const top = (along: number) => CH - plantedTop(along)
  const foot = (along: number) => CH - plantedFoot(along)
  const rib = (along: number): Point => [cx + along * rx, (top(along) + foot(along)) / 2]
  // The stalk first, up out of the ground: the leaf lies over its top.
  path(g, bowed([cx + rx + 4.5, CH], [cx + rx + 6.4, CH - 13], [cx + rx + 5.6, CH - 27], rib(0.84)), STALK, 'r')
  paint(g, [cx - rx, top(0.5) - 3, cx + rx, foot(-0.9) + 2], (px, py) => Math.abs(off(px)) < 1 && py >= top(off(px)) && py <= foot(off(px)), 'g')
  path(g, [0.9, 0.6, 0.3, 0, -0.3, -0.6, -0.9].map(rib), 0.4, 'r', 'g')
  // Veins off it toward the tip, to the far edge and to the near, no two
  // alike: where each leaves the midrib, and how far along it ends.
  for (const [from, up, down] of [[0.58, 0.22, 0.14], [0.16, 0.16, 0.24], [-0.3, 0.2, 0.12]] as const) {
    capsule(g, rib(from), [cx + (from - up) * rx, top(from - up)], 0.3, 'r', 'g')
    capsule(g, rib(from - 0.06), [cx + (from - 0.06 - down) * rx, foot(from - 0.06 - down)], 0.3, 'r', 'g')
  }
  // Rain beaded on it.
  for (const [along, lift] of [[0.42, 0.7], [-0.12, 0.72], [-0.5, 0.66]] as const) {
    ellipse(g, cx + along * rx, top(along) * lift + foot(along) * (1 - lift), 1.3, 0.75, 'w', 'g')
  }
}

// Half the thickness of a sitting cat's tail, and of one bristled.
const SIT_TAIL = 1.9
const SIT_TAIL_PUFFED = 2.9

// A sitting cat's tail, an S beside it: out along the ground from behind its
// haunch and up, in toward its body, and its tip curled out again; all of a
// thickness, its end round. Wagging (p), the upper bend and the tip go over,
// the tip the further.
function sitTail(p: number): Point[] {
  const bend: Point = [44, 31]
  return [...bowed([34, 37.5], [40, 39], [45.5, 36.5], bend), ...bowed(bend, [42.8, 26.5], [41.5 + p * 0.8, 23.5], [45 + p * 1.5, 21])]
}

function sit({ g, v, ox }: PoseArgs): Point {
  // Licking, the head turns side on toward the sprite's right, so the tail
  // curls round the other side, out of the way of the paw and tongue.
  const isLicking = v.paw === 'lick'
  const tail = sitTail(v.tail)
  // Startled, the tail bristles to a bottle brush.
  path(g, isLicking ? tail.map(([x, y]): Point => [54 - x, y]) : tail, v.isPuffed ? SIT_TAIL_PUFFED : SIT_TAIL, 'B')
  ellipse(g, 27, 31.5, 9.6, 9.8, 'B')
  seam(g, [[24.5, 33], [24.5, 39.6]])
  seam(g, [[29.5, 33], [29.5, 39.6]])
  const hx = 27 + v.headDx
  const hy = 15.8 + v.headDy
  // Licking, the head turns side on and dips to the paw, tongue out, a seam
  // round it to part the chin from the chest.
  head(g, {
    cx: hx,
    cy: hy,
    s: 1,
    turn: v.turn,
    eyes: v.eyes,
    ox,
    oy: v.oy,
    isHatted: v.hat, cap: v.cap, back: v.earsBack,
    ...(isLicking ? { isProfile: true, isTongueOut: true, isSeamed: true, tilt: 0.25 } : {}),
  })
  switch (v.paw) {
    case 'lick':
      // Raised to the mouth: up to the tongue and back as it licks.
      limb(g, [30.5, 31.5], [38.8, 28.3 - v.pawT * 1.2], 2.1)
      break
    case 'wave':
      limb(g, [21.5, 29], [15.5 + v.pawT * 1.5, 20.5], 2.1)
      break
    default:
      if (v.leaf === 1 || v.leaf === 2) leaf(g, v.leaf, v.pool, v.pour, v.bat)
      break
  }
  return [hx, hy]
}

const WALK = [
  [-2, 2, 2, -2],
  [0, 0, 0, 0],
  [2, -2, -2, 2],
  [0, 0, 0, 0],
]
const LEG_X = [14, 20, 29, 35]

function side({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  path(g, [[13, 25], [8, 22.5], [6, 17.5], [7 + p, 12.5], [10 + p * 1.5, 10]], 1.7, 'B')
  const off = WALK[v.legs % 4] ?? WALK[1]!
  const leg = (i: number): [Point, Point] => [
    [LEG_X[i]!, 29],
    [LEG_X[i]! + (off[i] ?? 0), 39.2],
  ]
  for (const i of [0, 2]) capsule(g, ...leg(i), 1.9, 'B')
  ellipse(g, 25, 27, 13, 6.6, 'B')
  for (const i of [1, 3]) limb(g, ...leg(i), 1.9)
  ellipse(g, 34, 22.5, 5.5, 5, 'B')
  const hx = 38.5
  const hy = 15.5 + v.headDy
  head(g, { cx: hx, cy: hy, s: 0.95, turn: v.turn, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

// A cartoon gallop in four frames, squashed and stretched:
//   0 gathered: body balled up, all four feet bunched and crossed under it
//   1 push:     hind legs kick far back, fore legs reach high and long
//   2 flight:   body stretched long and thrown up, legs flung out flat
//   3 landing:  fore feet slam down, body squashes, hind legs swing in
// Body is its centre and radii; feet are [hind far, hind near, fore far,
// fore near]; headY is the head's centre; tail is the tip's [x, y].
type Gallop = {
  body: [number, number, number, number]
  feet: [Point, Point, Point, Point]
  headY: number
  tail: Point
}
export const GALLOP: Gallop[] = [
  { body: [26, 28.5, 10.5, 7.2], feet: [[27, 39.2], [30, 39.2], [21, 39.2], [24, 39.2]], headY: 18.5, tail: [5, 12] },
  { body: [24, 26.5, 14, 6], feet: [[3, 36], [6, 38.5], [43, 35.5], [46, 34.5]], headY: 17, tail: [1, 18] },
  { body: [24, 23.5, 16.5, 4.8], feet: [[3, 30], [6, 31.5], [46, 32.5], [49, 31.5]], headY: 16, tail: [1, 22] },
  { body: [26, 28, 12.5, 6.8], feet: [[15, 32], [18, 34], [38, 39.2], [41, 39.2]], headY: 19, tail: [3, 14] },
]

function run({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  const {
    body: [cx, cy, rx, ry],
    feet,
    headY,
    tail,
  } = GALLOP[v.legs % 4] ?? GALLOP[0]!
  const rump: Point = [cx - rx + 2, cy - 1.5]
  const [tx, ty] = tail
  path(g, [rump, [(rump[0] + tx) / 2 + 1, (rump[1] + ty) / 2 - 1], [tx, ty + p]], 1.4, 'B')
  const hip: Point = [cx - rx * 0.62, cy + 2]
  const shoulder: Point = [cx + rx * 0.62, cy + 2]
  capsule(g, hip, feet[0], 1.9, 'B')
  capsule(g, shoulder, feet[2], 1.8, 'B')
  ellipse(g, cx, cy, rx, ry, 'B')
  limb(g, hip, feet[1], 1.9)
  limb(g, shoulder, feet[3], 1.8)
  ellipse(g, shoulder[0] + 2, cy - 3, 5.5, 4.8, 'B')
  // Head low and pushed forward, bobbing against the body.
  const hx = Math.min(41, shoulder[0] + 7.5)
  const hy = headY + v.headDy
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.75, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

function yarn({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  path(g, [[12, 27], [7, 25], [5, 20], [6 + p, 15.5], [9 + p, 13]], 1.7, 'B')
  capsule(g, [15, 31], [14, 39.2], 1.9, 'B')
  capsule(g, [31, 31], [32, 39.2], 1.9, 'B')
  ellipse(g, 23, 29.5, 12.5, 6.3, 'B')
  limb(g, [19, 31], [19, 39.2], 1.9)
  if (v.paw === 'bat') limb(g, [33, 30], [44, 36.5], 1.9)
  else limb(g, [34, 31], [36, 39.2], 1.9)
  ellipse(g, 32, 25, 5.5, 5, 'B')
  const hx = 37.5
  const hy = 20
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.45, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

// A filled box, by pixel centres.
function box(g: Canvas, x0: number, y0: number, x1: number, y1: number, c: Code) {
  const { k, left, top } = g
  for (let y = Math.ceil((y0 + top) * k - 0.5); y + 0.5 <= (y1 + top) * k; y++) {
    for (let x = Math.ceil((x0 + left) * k - 0.5); x + 0.5 <= (x1 + left) * k; x++) put(g, x, y, c)
  }
}

// At the laptop: sitting square to it, head down at the screen, the lid's
// back toward us with the screen's glow along its top, paws on the keys
// taking turns (pawT); the glow flickers (legs).
function laptop({ g, v, ox }: PoseArgs): Point {
  path(g, sitTail(v.tail), SIT_TAIL, 'B')
  ellipse(g, 27, 31.5, 9.6, 9.8, 'B')
  const hx = 27
  const hy = 16.5 + v.headDy
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  box(g, 16.5, 37.5, 37.5, 39.6, 'G')
  box(g, 18, 28.5, 36, 37.5, 'G')
  box(g, 18.5, 27.6, 35.5, 28.6, v.legs === 1 ? 'W' : 'C')
  box(g, 26, 31.8, 28, 33.6, 'L')
  const left = v.pawT === 0 ? 1.2 : 0
  const right = v.pawT === 1 ? 1.2 : 0
  for (const [px, up] of [[21.5, left], [32.5, right]] as const) {
    pad(g, px, 27 - up, 2.3, 1.7)
    seam(g, [[px - 0.9, 27.4 - up], [px - 0.9, 28.6 - up]])
    seam(g, [[px + 0.9, 27.4 - up], [px + 0.9, 28.6 - up]])
  }
  return [hx, hy]
}

// From behind, for the turn in a happy spin: no face, the tail up its back.
function back({ g, v }: PoseArgs): Point {
  const p = v.tail
  ellipse(g, 27, 31.5, 9.6, 9.8, 'B')
  const tail: Point[] = [[27, 39], [31, 38.2], [34, 34.5], [34.5 + p, 29.5], [33 + p * 1.5, 26]]
  path(g, tail, 2.6, 'L', 'B')
  path(g, tail, 1.7, 'B')
  head(g, { cx: 27, cy: 15.8, s: 1, turn: 0, eyes: 'open', ox: 0, oy: 0, isBack: true, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [27, 15.8]
}

// Fur on end: spikes stand out all round the silhouette.
// On a finer canvas (k > 1) the fur is fine strands instead: see fineFur.
function puff(g: Canvas) {
  if (g.k > 1) return fineFur(g)
  const first: Point[] = []
  g.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c || (x * 7 + y * 3) % 3 !== 0) return
      const near = [at(g, x - 1, y), at(g, x + 1, y), at(g, x, y - 1), at(g, x, y + 1)]
      if (near.includes('B')) first.push([x, y])
    }),
  )
  for (const [x, y] of first) put(g, x, y, 'B')
  for (const [x, y] of first) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const nx = x + dx
      const ny = y + dy
      if (!at(g, nx, ny) && (nx + ny) % 2 === 0) put(g, nx, ny, 'B')
    }
  }
}

// How far a strand of fur stands out, in sprite pixels: the shortest, and
// how much longer the longest may be.
const FUR_LENGTH = 1.6
const FUR_SPREAD = 1.2
// About one strand in this many grid pixels along the outline.
const FUR_EVERY = 8

// Fur on a canvas of more than one pixel per sprite pixel: thin strands
// standing straight out from the outline, of uneven length.
function fineFur(g: Canvas) {
  const k = g.k
  const strands: { x: number; y: number; nx: number; ny: number; len: number }[] = []
  g.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c) return
      const near = [at(g, x - 1, y), at(g, x + 1, y), at(g, x, y - 1), at(g, x, y + 1)]
      if (!near.includes('B')) return
      const hash = (x * 73 + y * 151) % 97
      if (hash % FUR_EVERY !== 0) return
      // Outward: away from the fur round this point.
      let nx = 0
      let ny = 0
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (at(g, x + dx, y + dy) === 'B') {
            nx -= dx
            ny -= dy
          }
        }
      }
      const n = Math.hypot(nx, ny)
      if (n === 0) return
      // None from underneath, where it sits on the ground.
      if (ny / n > 0.6) return
      const len = (FUR_LENGTH + (FUR_SPREAD * (hash % 7)) / 6) * k
      strands.push({ x, y, nx: nx / n, ny: ny / n, len })
    }),
  )
  for (const s of strands) {
    for (let t = 0; t <= s.len; t += 0.5) {
      // Two pixels wide at the root, one at the tip.
      const half = t < s.len * 0.5 ? 0.5 : 0
      for (const side of half > 0 ? [-half, half] : [0]) {
        const px = Math.round(s.x + s.nx * t - s.ny * side)
        const py = Math.round(s.y + s.ny * t + s.nx * side)
        if (!at(g, px, py)) put(g, px, py, 'B')
      }
    }
  }
}

// Stalking: chest and fore legs flat on the ground, rump up and wiggling
// (pawT shifts it), the tail's tip twitching (tail).
function crouch({ g, v, ox }: PoseArgs): Point {
  const w = v.pawT
  const tip = v.tail
  path(g, [[10 + w, 27], [5 + w, 24], [3 + w, 19.5], [4.5 + w + tip, 15.5]], 1.6, 'B')
  capsule(g, [13 + w, 31], [11 + w, 39.2], 2, 'B')
  ellipse(g, 14 + w, 29, 7, 6.5, 'B')
  capsule(g, [14 + w, 30.5], [35, 34.5], 4.8, 'B')
  limb(g, [17 + w, 32.5], [18 + w, 39.2], 2)
  capsule(g, [32, 36], [43, 38.7], 1.8, 'B')
  limb(g, [34, 36.5], [45.5, 39.2], 1.8)
  const hx = 39
  const hy = 26 + v.headDy
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.6, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

// Pinned it: low, both fore paws together on the spot, looking down at them.
function pin({ g, v, ox }: PoseArgs): Point {
  const tip = v.tail
  path(g, [[10, 31], [5, 30], [2.5, 27], [3 + tip, 23]], 1.6, 'B')
  capsule(g, [12, 33], [11, 39.2], 2, 'B')
  ellipse(g, 14, 31, 7, 6.5, 'B')
  capsule(g, [14, 32], [33, 35], 4.8, 'B')
  limb(g, [17, 34], [18, 39.2], 2)
  capsule(g, [32, 36], [45, 38.6], 1.8, 'B')
  limb(g, [33.5, 37], [47, 39.2], 1.8)
  const hx = 36.5
  const hy = 24.5 + v.headDy
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.5, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

// The bow: rump high on straight hind legs, the back sloping down to a chest
// near the ground, fore legs flat out in front, the head low over them in
// profile, chin tucked, eyes shut.
function stretch({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  path(g, [[10, 16.5], [7.5, 11], [10, 6.9], [14.5 + p, 6.3], [18 + p, 8.3]], 1.7, 'B')
  capsule(g, [16, 26], [17, 39.2], 1.9, 'B')
  capsule(g, [26.5, 37], [48, 39], 1.8, 'B')
  ellipse(g, 12.5, 21.3, 7, 6.6, 'B')
  capsule(g, [13.5, 22.5], [26.5, 32], 6, 'B')
  ellipse(g, 27, 33, 5.8, 5, 'B')
  limb(g, [11, 26], [11.5, 39.2], 1.9)
  const hx = 35
  const hy = 27.6
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, tilt: 0.18, eyes: 'closed', ox, oy: v.oy, isSeamed: true, isProfile: true, isHatted: v.hat, cap: v.cap })
  limb(g, [27.5, 36.2], [51.5, 38.6], 1.8)
  return [hx, hy]
}

function sleep({ g, v }: PoseArgs): Point {
  const b = v.breath
  ellipse(g, 31, 31.5 - b * 0.4, 16, 8.5 + b * 0.5, 'B')
  seam(g, [[46, 32.5], [42.5, 36.8], [35, 39], [26, 38.8]])
  const hx = 17.5
  const hy = 30
  head(g, {
    cx: hx,
    cy: hy,
    s: 0.85,
    turn: -0.2,
    eyes: 'closed',
    ox: 0,
    oy: 0,
    isSeamed: true,
    isSmiling: v.isSmiling,
    isTwitching: v.isTwitching,
    isHatted: v.hat, cap: v.cap,
  })
  if (v.leaf === 3) planted(g)
  return [hx, hy]
}

function peek({ g, v, ox }: PoseArgs): Point {
  const hx = 27
  const hy = 32 + v.peekY
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, eyes: v.eyes, ox, oy: v.oy, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  if (v.peekY <= 2) {
    for (const px of [18.5, 35.5]) {
      pad(g, px, 39.3, 3.2, 2.2)
      seam(g, [[px - 1, 38.4], [px - 1, 39.8]])
      seam(g, [[px + 1, 38.4], [px + 1, 39.8]])
    }
  }
  return [hx, hy]
}

// The hanging cat gets a wider canvas, with room either side to swing: the
// head as big as when it sits, hunched down into a round body. About as tall
// as the cat's own rows, so set down it shows whole in them. The canvas is
// centred on the standard frame; the scruff it hangs from is at its top middle.
const HANG_W = 90
// Blank rows over the drawing, for the ears as it swings.
const HANG_TOP = 4
export const HANG_H = 50 + HANG_TOP
const HANG_DX = -(HANG_W - CW) / 2
// The scruff: across in the standard frame, down in the hanging canvas.
export const SCRUFF_X = CW / 2
export const SCRUFF_Y = 5 + HANG_TOP

// Dangling, hunched: the head sunk low into the shoulders and turned a
// little, a round body under it, fore paws limp in front of the belly, short
// hind legs and the tail hanging. The whole cat turns about the scruff by
// v.swing. Held, the pinched skin is a small bump at the top of the head and
// the tail droops out to one side; let go and falling, the scruff is smooth,
// the hind legs part and the tail hangs straight down between them.
function dangle(g: Canvas, v: View, isHeld: boolean): Point {
  const cx = HANG_W / 2
  // Drawn facing right and mirrored after, so a left-facing cat turns the
  // other way here to swing the same way on screen.
  const angle = -v.swing * v.facing
  // y as drawn upright, below the blank rows.
  const place = (dx: number, y: number): Point => turnAbout([cx + dx, y + HANG_TOP], cx, SCRUFF_Y, angle)
  const oval = (dx: number, y: number, rx: number, ry: number) => {
    const [x, oy] = place(dx, y)
    tiltedEllipse(g, x, oy, rx, ry, angle, 'B')
  }
  const p = v.tail
  if (isHeld) {
    oval(0.5, 7.6, 2.6, 3)
    // The root goes with the body; the rest hangs down from it, whichever way
    // the body leans.
    const [rx, ry] = place(7, 40)
    path(g, [[rx, ry], [rx + 3.5, ry + 2.3], [rx + 5 + p * 0.5, ry + 4.6], [rx + 4.8 + p, ry + 6.6]], 1.6, 'B')
  } else {
    path(g, [place(0, 41), place(0.3 + p * 0.3, 44.5), place(p * 0.8, 47.4)], 1.6, 'B')
  }
  oval(0, 32, 9.6, 9.5)
  oval(0, 36, 10.4, 6.8)
  const spread = isHeld ? 5.4 : 7.6
  capsule(g, place(-5, 40), place(-spread, 47.4), 2.3, 'B')
  capsule(g, place(5, 40), place(spread, 47.4), 2.3, 'B')
  // Limp: hanging down over the belly, the paws curling in at the wrist. Under
  // the head, so their tops do not show.
  for (const side of [-1, 1]) {
    const x = side * 4.4
    const arm = [place(x, 25), place(x - side * 0.2, 34), place(x - side * 1.4, 36.4)]
    path(g, arm, 2.1 + 0.9, 'L', 'B')
    path(g, arm, 2.1, 'B')
  }
  const [hx, hy] = place(0.5, 18.5)
  head(g, { cx: hx, cy: hy, s: 1, turn: 0.2, eyes: v.eyes, ox: 0, oy: 0, tilt: angle, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

// Held up by the scruff.
function hang({ g, v }: PoseArgs): Point {
  return dangle(g, v, true)
}

// Let go, on the way down: still dangling as it was held.
function fall({ g, v }: PoseArgs): Point {
  return dangle(g, v, false)
}

// The moment it lands: squashed flat, legs bent out under it, the tail down
// on the ground, eyes screwed shut.
function land({ g, v }: PoseArgs): Point {
  const p = v.tail
  path(g, [[34, 37.5], [40, 38.4], [45 + p, 38.6]], 1.6, 'B')
  ellipse(g, 27, 34, 11.6, 6, 'B')
  for (const side of [-1, 1]) {
    pad(g, 27 + side * 8.5, 38.6, 3.2, 1.6)
    pad(g, 27 + side * 3.2, 38.9, 2.6, 1.3)
  }
  const hx = 27
  const hy = 22
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, eyes: v.eyes, ox: 0, oy: 0, isSeamed: true, isHatted: v.hat, cap: v.cap, back: v.earsBack })
  return [hx, hy]
}

const POSES: Record<Kind, (a: PoseArgs) => Point> = {
  sit,
  side,
  run,
  crouch,
  pin,
  stretch,
  sleep,
  peek,
  yarn,
  laptop,
  back,
  hang,
  fall,
  land,
}

/**
 * g is `res` grid pixels per sprite pixel; eye is in sprite pixels, from
 * g's top left. dx is where g's left edge is against the standard frame's, h
 * its height, both in sprite pixels: a pose's g has a margin round its frame,
 * so dx is under 0 and h over the frame's. g's bottom is the frame's.
 * picture: what it is drawn with (boxesWithin).
 */
type Frame = { g: Grid; eye: Point; isFace: boolean; res: number; dx: number; h: number; picture: Picture }

// A frame's picture at each quality, best first, and each one's boxes once
// they have been asked for: a place for each quality, empty until then.
type Picture = { paints: Paint[]; boxes: (PaintRect[] | undefined)[] }

// The picture these paints are, best first, none of its boxes asked for yet.
const pictureOf = (paints: Paint[]): Picture => ({ paints, boxes: paints.map(() => undefined) })

// Anti-aliasing: the cat is drawn SS times finer still, then each SS×SS
// block becomes one grid pixel, its colour the blend of what is in it and
// its opacity how much of it is filled. Edges come out smooth on a screen
// whose pixels the grid already matches: the outline against the theme, and
// the edges inside it too, the rim against the black, the eyes, the ears.
const SS = 2
type Paint = (string | null)[][]

// Each colour's red, green and blue.
const RGB = Object.fromEntries(
  Object.entries(COLORS).map(([c, hex]) => [c, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))]),
) as Record<Code, number[]>
const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0')

// paint: each pixel the blend of what fills it. half: blended only where no
// colour fills three quarters of it, so an edge has one step between its two
// colours, not three. plain: the colour that fills most of it. Each makes
// fewer colours than the one before and so fewer boxes, for a frame the one
// before would draw with too many. All at the opacity of how much is filled.
function downsample(fine: Grid, w: number, h: number): { g: Grid; paint: Paint; half: Paint; plain: Paint } {
  const g = grid(w, h)
  const blank = () => Array.from({ length: h }, () => Array<string | null>(w).fill(null))
  const paint: Paint = blank()
  const half: Paint = blank()
  const plain: Paint = blank()
  const full = SS * SS
  const counts = new Map<Code, number>()
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // All of one colour, as most pixels are: no counting.
      const first = fine[y * SS]?.[x * SS] ?? null
      let isOne = true
      for (let sy = 0; sy < SS && isOne; sy++) {
        const row = fine[y * SS + sy]
        for (let sx = 0; sx < SS; sx++) {
          if ((row?.[x * SS + sx] ?? null) !== first) {
            isOne = false
            break
          }
        }
      }
      if (isOne) {
        if (first) {
          g[y]![x] = first
          paint[y]![x] = half[y]![x] = plain[y]![x] = COLORS[first]
        }
        continue
      }
      counts.clear()
      let n = 0
      for (let sy = 0; sy < SS; sy++) {
        const row = fine[y * SS + sy]
        if (!row) continue
        for (let sx = 0; sx < SS; sx++) {
          const c = row[x * SS + sx]
          if (!c) continue
          n++
          counts.set(c, (counts.get(c) ?? 0) + 1)
        }
      }
      if (n === 0) continue
      let top: Code | null = null
      let topN = 0
      const mix = [0, 0, 0]
      for (const [c, k] of counts) {
        if (k > topN) {
          top = c
          topN = k
        }
        RGB[c].forEach((v, i) => (mix[i]! += v * k))
      }
      if (!top) continue
      // The plain grid, for hit tests: what fills over half of it.
      if (n * 2 > full) g[y]![x] = top
      const alpha = n === full ? '' : ALPHA[n]!
      const pure = COLORS[top] + alpha
      const blend = counts.size === 1 ? pure : '#' + mix.map(v => hex2(v / n)).join('') + alpha
      paint[y]![x] = blend
      half[y]![x] = topN * 4 >= n * 3 ? pure : blend
      plain[y]![x] = pure
    }
  }
  return { g, paint, half, plain }
}
// Two hex digits of opacity for 0 to 4 quarters filled.
const ALPHA = ['00', '40', '80', 'bf', 'ff']

type PaintRect = Run<string>

// How opaque the box of each quarter of a part-filled pixel is, for a pixel
// that many quarters filled to come out that opaque under its quarters' boxes,
// one over another: a quarter, then a third of what is left, then a half.
const QUARTER = [0, 1 / 4, 1 / 3, 1 / 2]

// The outline's part-filled pixels in the rim's colour, which is nearly all of
// them: one box for each quarter, under everything, from the first pixel that
// quarter fills to the last, through the solid pixels between, which cover it
// again. So a row whose two ends are as full takes one box, not one an end;
// quarters that reach as far share a box, as opaque as the two together. A
// run is carried down while the rows below repeat it.
function outlineOf(p: Paint, rim: string): PaintRect[] {
  const open = new Map<string, PaintRect>()
  const out: PaintRect[] = []
  p.forEach((row, y) => {
    // How many quarters of each pixel are filled: 4 for a solid one, 0 for an
    // empty one or one part filled with another colour.
    const k = row.map(c => (!c ? 0 : c.length === 7 ? 4 : c.startsWith(rim) ? ALPHA.indexOf(c.slice(7)) : 0))
    // Each run's clear part: what shows through it where no box lies yet.
    const clear = new Map<string, number>()
    for (let j = 1; j <= 3; j++) {
      let x = 0
      while (x < k.length) {
        if (k[x]! < j) {
          x++
          continue
        }
        let end = x
        while (end + 1 < k.length && k[end + 1]! >= j) end++
        // Only as far as its own pixels: solid ones at its ends need no box.
        let a = x
        let b = end
        while (a <= b && k[a] === 4) a++
        while (b >= a && k[b] === 4) b--
        if (a <= b) clear.set(`${a},${b}`, (clear.get(`${a},${b}`) ?? 1) * (1 - QUARTER[j]!))
        x = end + 1
      }
    }
    for (const [span, through] of clear) {
      const [a, b] = span.split(',').map(Number) as [number, number]
      const c = rim + hex2((1 - through) * 255)
      const key = `${span},${c}`
      const prev = open.get(key)
      if (prev && prev.y + prev.h === y) {
        prev.h++
      } else {
        const r = { x: a, y, w: b - a + 1, h: 1, c }
        open.set(key, r)
        out.push(r)
      }
    }
  })
  return out
}

// A picture as boxes, drawn back to front, each colour's boxes over the ones
// before. The outline's part-filled pixels go first (outlineOf). Then a solid
// colour goes on in the order of how far it spreads, widest first, and its
// boxes may run over the solid colours still to come, which cover them again
// (coverOf): the rim is boxes from side to side, the black ones over them,
// not a box for each piece the eyes leave. Part-filled pixels of any other colour go
// last, as only the theme may show through them. `rim`: the colour the
// picture's outline is, the cat's light rim unless it is said.
function boxesOf(p: Paint, rim: string = COLORS.o): PaintRect[] {
  const spread = new Map<string, [number, number, number, number]>()
  p.forEach((row, y) =>
    row.forEach((c, x) => {
      if (!c || c.length !== 7) return
      const b = spread.get(c)
      if (b) spread.set(c, [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)])
      else spread.set(c, [x, y, x, y])
    }),
  )
  const area = ([x0, y0, x1, y1]: readonly number[]) => (x1! - x0! + 1) * (y1! - y0! + 1)
  const order = [...spread].sort((a, b) => area(b[1]) - area(a[1])).map(([c]) => c)
  const ahead = new Set(order)
  const out = outlineOf(p, rim)
  for (const c of order) {
    ahead.delete(c)
    out.push(...coverOf(p, c, ahead, spread.get(c)!))
  }
  out.push(...mergeRuns(p.map(row => row.map(c => (c && c.length !== 7 && !c.startsWith(rim) ? c : null)))))
  return out
}

// The engine unmounts a Client whose tree serializes past 100,000 characters.
// A box takes 136 of them at most (its place and size to a thousandth of a
// cell, its colour with its opacity), so this many boxes, with a little over
// for the Box that holds them, are all a drawing may have: the cat and
// whatever is about it (the ball, dust, hearts, stars, the dot, the butterfly).
export const TREE_BOXES = 728

/**
 * A frame's boxes: at the best quality that takes no more than `room` of
 * them, or at the plainest if none does.
 */
export function boxesWithin(f: Frame, room: number): PaintRect[] {
  const { picture } = f
  let b: PaintRect[] = []
  // The paints are read only for boxes not yet made: a frame back from being
  // stowed (frameOf) has its boxes, and its paints only if they are asked for.
  for (let i = 0; i < picture.boxes.length; i++) {
    b = picture.boxes[i] ??= boxesOf(picture.paints[i]!)
    if (b.length <= room) break
  }
  return b
}

// One colour's boxes: rectangles of its own pixels and of the colours
// `ahead`, which cover them again, and of nothing else. Few of them: every
// rectangle that grows no further from one of the colour's pixels is a
// candidate (grown wide then tall, and tall then wide), and the one holding
// the most pixels still unpainted is taken, again and again, until none is
// left. A row's run carried down while the rows below repeat it, as this
// was, took a box a row along every slope; this takes about a tenth fewer
// boxes for the whole cat. `within`: the colour's bounds, [x0, y0, x1, y1].
function coverOf(p: Paint, c: string, ahead: ReadonlySet<string>, within: readonly number[]): PaintRect[] {
  const [x0, y0, x1, y1] = within as [number, number, number, number]
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  // may: where a box of this colour may lie. need: where it has yet to.
  const may = new Uint8Array(w * h)
  const need = new Uint8Array(w * h)
  let left = 0
  for (let y = 0; y < h; y++) {
    const row = p[y0 + y]!
    for (let x = 0; x < w; x++) {
      const v = row[x0 + x]
      if (v === c) {
        may[y * w + x] = need[y * w + x] = 1
        left++
      } else if (v && ahead.has(v)) {
        may[y * w + x] = 1
      }
    }
  }
  // How far `may` runs on from each pixel, itself counted: to the right, to
  // the left, down and up.
  const east = new Uint16Array(w * h)
  const west = new Uint16Array(w * h)
  const south = new Uint16Array(w * h)
  const north = new Uint16Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!may[i]) continue
      west[i] = (x > 0 ? west[i - 1]! : 0) + 1
      north[i] = (y > 0 ? north[i - w]! : 0) + 1
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x
      if (!may[i]) continue
      east[i] = (x < w - 1 ? east[i + 1]! : 0) + 1
      south[i] = (y < h - 1 ? south[i + w]! : 0) + 1
    }
  }
  // The colour's pixels still unpainted before each column of each row, kept
  // as boxes are taken: a rectangle's count is a subtraction a row, not a
  // walk over it. The big face's black is twenty thousand pixels.
  const before = new Int32Array((w + 1) * h)
  const tally = (y: number) => {
    let n = 0
    for (let x = 0; x < w; x++) {
      n += need[y * w + x]!
      before[y * (w + 1) + x + 1] = n
    }
  }
  for (let y = 0; y < h; y++) tally(y)
  const count = (a: number, t: number, b: number, d: number) => {
    let n = 0
    for (let y = t; y <= d; y++) n += before[y * (w + 1) + b + 1]! - before[y * (w + 1) + a]!
    return n
  }
  // The candidates: [left, top, right, bottom, pixels of the colour unpainted
  // when last counted], each once.
  const candidates: [number, number, number, number, number][] = []
  const known = new Set<number>()
  const add = (a: number, t: number, b: number, d: number) => {
    const key = a + w * (b + w * (t + h * d))
    if (known.has(key)) return
    known.add(key)
    candidates.push([a, t, b, d, count(a, t, b, d)])
  }
  // Every pixel of a row's run grows to the same wide rectangle, and of a
  // column's run to the same tall one: each is grown once, from the run's
  // first pixel of the colour. across: where this row's run so grown ends;
  // down[x]: where column x's does.
  const down = new Int32Array(w).fill(-1)
  for (let y = 0; y < h; y++) {
    let across = -1
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!need[i]) continue
      if (x > across) {
        // Wide, then as tall as that width goes.
        const a = x - west[i]! + 1
        const b = x + east[i]! - 1
        let t = y
        let d = y
        while (t > 0 && east[(t - 1) * w + a]! > b - a) t--
        while (d < h - 1 && east[(d + 1) * w + a]! > b - a) d++
        add(a, t, b, d)
        across = b
      }
      if (y > down[x]!) {
        // Tall, then as wide as that height goes.
        const t = y - north[i]! + 1
        const d = y + south[i]! - 1
        let a = x
        let b = x
        while (a > 0 && south[t * w + a - 1]! > d - t) a--
        while (b < w - 1 && south[t * w + b + 1]! > d - t) b++
        add(a, t, b, d)
        down[x] = d
      }
    }
  }
  // A heap of them, the one last counted with the most on top: counts only
  // fall, so once the top one's count is found still true no other can hold
  // more.
  const heap = candidates
  const sink = (from: number) => {
    const k = heap[from]!
    let i = from
    for (;;) {
      let j = 2 * i + 1
      if (j >= heap.length) break
      if (j + 1 < heap.length && heap[j + 1]![4] > heap[j]![4]) j++
      if (heap[j]![4] <= k[4]) break
      heap[i] = heap[j]!
      i = j
    }
    heap[i] = k
  }
  for (let i = (heap.length >> 1) - 1; i >= 0; i--) sink(i)
  const out: PaintRect[] = []
  while (left > 0) {
    const best = heap[0]!
    const [a, t, b, d] = best
    const n = count(a, t, b, d)
    if (n < best[4]) {
      best[4] = n
      sink(0)
      continue
    }
    // Taken: its bounds drawn in to the pixels it paints.
    let ra = b
    let rb = a
    let rt = d
    let rd = t
    for (let y = t; y <= d; y++) {
      if (before[y * (w + 1) + b + 1] === before[y * (w + 1) + a]) continue
      if (y < rt) rt = y
      rd = y
      for (let x = a; x <= b; x++) {
        if (!need[y * w + x]) continue
        if (x < ra) ra = x
        if (x > rb) rb = x
      }
    }
    for (let y = rt; y <= rd; y++) {
      need.fill(0, y * w + ra, y * w + rb + 1)
      tally(y)
    }
    left -= n
    best[4] = 0
    sink(0)
    out.push({ x: x0 + ra, y: y0 + rt, w: rb - ra + 1, h: rd - rt + 1, c })
  }
  return out
}

// The margin a pose's canvas has past its frame, either side and over it, in
// sprite pixels: a galloping tail, paws flat out in front, the tips of the
// ears, fur on end and the rim round them all reach past the frame, and were
// cut off at its edge. A whole number of grid pixels (even, at RES 1.5).
const MARGIN = 4
// The margin over a frame with the leaf in it, which lies over the ears.
const LEAF_MARGIN = 8

function compose(v: View): Frame {
  const isHanging = v.kind === 'hang' || v.kind === 'fall'
  // The frame the pose is drawn for, and the canvas with its margin.
  const w = isHanging ? HANG_W : CW
  const h = isHanging ? HANG_H : CH
  const over = v.leaf === 1 || v.leaf === 2 ? LEAF_MARGIN : MARGIN
  const W = w + 2 * MARGIN
  const H = h + over
  const K = RES * SS
  const drawn = canvas(W * K, H * K, K, MARGIN, over)
  // Mirroring flips the pupils, so a left-facing frame gets them pre-flipped.
  const [px, py] = POSES[v.kind]({ g: drawn, v, ox: v.ox * v.facing })
  let ex = px + MARGIN
  let ey = py + over
  if (v.isPuffed) puff(drawn)
  // Sunk, blank rows go on top: no shapes are drawn past here. Sunk as far as
  // the frame is tall, all of it is gone, what is in the margin over it too.
  let g: Grid = drawn
  if (v.sink > 0) {
    const down = v.sink >= h ? H : v.sink
    g = [...grid(W * K, Math.round(down * K)), ...g].slice(0, H * K)
    ey += v.sink
  }
  if (v.facing === -1) {
    for (const row of g) row.reverse()
    ex = W - ex
  }
  rim(g, Math.round(RES) * SS)
  const out = downsample(g, W * RES, H * RES)
  const picture = pictureOf([out.paint, out.half, out.plain])
  return { g: out.g, picture, eye: [ex, ey], isFace: false, res: RES, dx: (isHanging ? HANG_DX : 0) - MARGIN, h: H }
}

// The easter egg, in ticks: the cat ducks behind the prompt, two paws grip
// its top edge, the head rises slowly, holds, sinks, the paws let go and the
// cat climbs back up.
const DUCK = 6
const GRIP = 5
const RISE = 20
const HOLD = 25
const DROP = 16
const CLIMB = 6
export const FACE_TICKS = DUCK + GRIP + RISE + HOLD + DROP + GRIP + CLIMB
// How far below its full height the head starts, in face pixels.
const HIDDEN = 52
const FACE_CX = FW / 2
const FACE_CY = FH - 14

type FacePhase = { isCat: true; sink: number } | { isCat: false; dy: number; pawDy: number; hold: number }

const smooth = (u: number) => u * u * (3 - 2 * u)

function facePhase(t: number, isStill: boolean): FacePhase {
  if (isStill) {
    const isUp = t >= DUCK && t < FACE_TICKS - CLIMB
    return isUp ? { isCat: false, dy: 0, pawDy: 0, hold: t - DUCK } : { isCat: true, sink: 0 }
  }
  let k = t
  if (k < DUCK) return { isCat: true, sink: Math.min(CH, (k + 1) * 7) }
  k -= DUCK
  if (k < GRIP) return { isCat: false, dy: HIDDEN, pawDy: (GRIP - 1 - k) * 2.5, hold: -1 }
  k -= GRIP
  if (k < RISE) return { isCat: false, dy: HIDDEN * (1 - smooth((k + 1) / RISE)), pawDy: 0, hold: -1 }
  k -= RISE
  if (k < HOLD) return { isCat: false, dy: 0, pawDy: 0, hold: k }
  k -= HOLD
  if (k < DROP) return { isCat: false, dy: HIDDEN * smooth((k + 1) / DROP), pawDy: 0, hold: -1 }
  k -= DROP
  if (k < GRIP) return { isCat: false, dy: HIDDEN, pawDy: (k + 1) * 2.5, hold: -1 }
  k -= GRIP
  return { isCat: true, sink: Math.max(0, CH - (k + 1) * 7) }
}

// The big face's pixels to a face pixel. A face pixel is three of the cat's
// own, which are about a pixel of the screen: drawn at that size, an edge
// blended as the cat's are was three pixels of blur, and one not blended was
// three pixels of stairs. So it is drawn in the cat's pixels, where a step
// is a pixel and needs no blending inside; there are too many of them to
// blend (twice the boxes a drawing may have).
export const FACE_RES = 3

function bigFace(v: View, dy: number, pawDy: number, hold: number): Frame {
  const k = FACE_RES * SS
  const g = canvas(FW * k, FH * k, k)
  const cy = FACE_CY + dy
  const eyes: Eyes = hold === 12 || hold === 13 ? 'blink' : 'open'
  head(g, { cx: FACE_CX, cy, s: 2.3, turn: 0, eyes, ox: v.ox, oy: v.oy, isHatted: v.hat, cap: v.cap })
  // Paws hooked over the prompt's top edge, toes parted by seams.
  for (const px of [6.5, FW - 6.5]) {
    const py = FH - 3.6 + pawDy
    pad(g, px, py, 5.6, 4.2)
    for (const dx of [-2.2, 0, 2.2]) seam(g, [[px + dx, py + 0.8], [px + dx, py + 4.2]])
  }
  rim(g, k)
  const out = downsample(g, FW * FACE_RES, FH * FACE_RES)
  // Each pixel the one colour most of it is, its outline's opacity how much
  // of it is filled; or hard-edged, the pixels more than half filled, whole.
  // The hat is more than the first leaves boxes for once the face is up: a
  // hatted face is hard-edged from the start, not blended until it is half
  // risen, and its boxes are not worked out twice a frame after that.
  const hard = out.g.map(row => row.map(c => (c ? COLORS[c] : null)))
  const picture = pictureOf(v.hat ? [hard] : [out.plain, hard])
  return { g: out.g, picture, eye: [FACE_CX, cy], isFace: true, res: FACE_RES, dx: 0, h: FH }
}

// ---------------------------------------------------------------------------
// The ball and the dust: round things, drawn smooth as the cat is, SS times
// finer than their pixels and brought down to them, their edges blended.
// ---------------------------------------------------------------------------

/**
 * A round prop's picture, smooth and plain, in pixels `res` to a sprite
 * pixel, on a canvas `rows` of them tall with a margin of `margin` sprite
 * pixels round the prop's own box, for what reaches past it (the ball's rim).
 * `edge`: the colour its outline is.
 */
export type Prop = { picture: Picture; edge: string; res: number; margin: number; rows: number }

function prop(w: number, h: number, res: number, margin: number, edge: string, draw: (g: Canvas) => void): Prop {
  const k = res * SS
  const W = w + 2 * margin
  const H = h + 2 * margin
  const g = canvas(W * k, H * k, k, margin, margin)
  draw(g)
  const out = downsample(g, W * res, H * res)
  // Plain: the pixels more than half filled, whole, in the colour most of
  // each is. No part-opaque edge, which is most of a small thing's boxes.
  const hard = out.g.map(row => row.map(c => (c ? COLORS[c] : null)))
  return { picture: pictureOf([out.paint, hard]), edge, res, margin, rows: H * res }
}

/**
 * A prop's boxes: with its edges blended, or plain, hard-edged, each pixel
 * the colour most of it is or nothing, which takes a third of the boxes.
 */
export function propBoxes(p: Prop, isPlain: boolean): PaintRect[] {
  const i = isPlain ? 1 : 0
  return (p.picture.boxes[i] ??= boxesOf(p.picture.paints[i]!, p.edge))
}

// The ball is drawn in the cat's own pixels, with the cat's rim. Its box is
// an odd number of sprite pixels: half a pixel more margin than the rim
// needs makes its canvas a whole number of the cat's pixels.
const BALL_MARGIN = 1.5

// The ball at its last spin: it is drawn afresh only as it turns.
let ballSpin = Number.NaN
let ball: Prop | null = null
export function ballAt(spin: number): Prop {
  if (ball && spin === ballSpin) return ball
  ballSpin = spin
  ball = prop(BALL, BALL, RES, BALL_MARGIN, COLORS.o, g => {
    ellipse(g, 4.5, 4.5, 3.9, 3.9, 'B')
    for (const k of [0, 1.2]) {
      const dx = Math.cos(spin + k) * 3
      const dy = Math.sin(spin + k) * 3
      path(g, [[4.5 - dx, 4.5 - dy], [4.5 + dx, 4.5 + dy]], 0.5, 'L', 'B')
    }
    rim(g, Math.round(RES) * SS)
  })
  return ball
}

// A puff: three round lumps sitting on the ground, scaled by its life stage;
// of dust (D), of snow where the cat runs over snow (A), or of water where it
// runs in the rain (I). Drawn in sprite pixels, its edge part filled: a puff
// is soft, and there may be four about at once.
const dusts = new Map<string, Prop>()
export function dustAt(stage: number, c: 'D' | 'A' | 'I'): Prop {
  const key = `${stage},${c}`
  let kept = dusts.get(key)
  if (!kept) {
    const s = DUST_SIZES[stage] ?? 0
    const mid = DW / 2
    kept = prop(DW, DH, 1, 0, COLORS[c], g => {
      // Each lump's foot is under the ground, which cuts it flat: resting
      // on it by a point, its bottom row was part filled from end to end, a
      // pale line under the puff.
      ellipse(g, mid - 3.6 * s, DH - 1.7 * s, 2.5 * s, 2.3 * s, c)
      ellipse(g, mid + 3.4 * s, DH - 1.5 * s, 2.3 * s, 2.1 * s, c)
      ellipse(g, mid, DH - 2.7 * s, 3.1 * s, 2.9 * s, c)
    })
    dusts.set(key, kept)
  }
  return kept
}

// Hearts are drawn from fixed patterns, each anchored bottom-centre in the
// HW×HH box: at a few pixels, scaling a shape only smudges it.
const HEART_PATTERNS = [
  ['.#.#.', '#####', '.###.', '..#..'],
  ['.....', '.#.#.', '.###.', '..#..'],
  ['.....', '.....', '.....', '..#..'],
]
const heartFrames = HEART_PATTERNS.map(rows => rows.map(row => [...row].map(c => (c === '#' ? 'R' : null))) as Grid)
export function heartFrame(stage: number): Grid {
  // Small as it appears, full for most of its life, small then a dot as it goes.
  const i = stage < 1 ? 1 : stage < HEART_LIFE - 2 ? 0 : stage < HEART_LIFE - 1 ? 1 : 2
  return heartFrames[i]!
}

// The laser dot, with or without the glow round it.
const dotFrames = [
  ['.....', '.XXX.', '.XXX.', '.XXX.', '.....'],
  ['.YYY.', 'YXXXY', 'YXXXY', 'YXXXY', '.YYY.'],
].map(rows => rows.map(row => [...row].map(c => (c === '.' ? null : c))) as Grid)
export function dotFrame(glow: boolean): Grid {
  return dotFrames[glow ? 1 : 0]!
}

// The butterfly, wings spread and wings folded up.
const flyFrames = [
  ['..K.K..', '..FKF..', '..FKF..', '...K...', '.......'],
  ['..K.K..', 'FF.K.FF', 'FFFKFFF', '.FFKFF.', '.F.K.F.'],
].map(rows => rows.map(row => [...row].map(c => (c === '.' ? null : c))) as Grid)
export function flyFrame(isOpen: boolean): Grid {
  return flyFrames[isOpen ? 1 : 0]!
}

// A star: a little cross, then a dot as it fades.
const starFrames = [
  ['.S.', 'SSS', '.S.'],
  ['...', '.S.', '...'],
].map(rows => rows.map(row => [...row].map(c => (c === '.' ? null : c))) as Grid)
export function starFrame(stage: number): Grid {
  return starFrames[stage < STAR_LIFE - 3 ? 0 : 1]!
}

// ---------------------------------------------------------------------------
// The snowman, standing in the snow field wherever one lies (snowman.tsx
// places it).
// ---------------------------------------------------------------------------

/** The snowman's box, in sprite pixels: it stands on the box's bottom edge. */
export const SNOWMAN_W = 28
export const SNOWMAN_H = 36

// What the line goes round: all of it but its arms.
const SNOWMAN_LINED = new Set<Code>(['H', 'A', 'B', 'M', 'Z', 'Q'])

// A head on a body, two balls of white snow, each shaded with the field's
// blue along its lower right. A black top hat with a red band, worn at a
// tilt; coal for eyes, a smile and three buttons; a carrot pointing the way
// the cat usually is; twigs held up for arms; a scarf striped red and green,
// its two ends down its front. Drawn once, in the cat's pixels.
let snowmanKept: Prop | null = null
export function snowman(): Prop {
  snowmanKept ??= prop(SNOWMAN_W, SNOWMAN_H, RES, 0, COLORS.V, g => {
    const mid = SNOWMAN_W / 2
    // The arms first, behind the body: each a twig held up and out, forked.
    for (const side of [-1, 1]) {
      const at = (out: number, y: number): Point => [mid + side * out, y]
      path(g, [at(5.5, 24), at(12, 19)], 0.5, 'J')
      path(g, [at(9.6, 20.9), at(12.3, 21.6)], 0.45, 'J')
      path(g, [at(10, 20.5), at(9.9, 17.6)], 0.45, 'J')
    }
    // A ball: the shade, then white over all of it but its lower right.
    const ball = (cy: number, rx: number, ry: number) => {
      ellipse(g, mid, cy, rx, ry, 'A')
      ellipse(g, mid - 0.8, cy - 1.1, rx, ry, 'H', 'A')
    }
    ball(27.7, 8.4, 8.1)
    ball(15.1, 5.8, 5.6)

    // The scarf: a band round its neck striped across, and two ends down its
    // front striped the other way.
    const neck = 20.1
    capsule(g, [mid - 4.3, neck], [mid + 4.3, neck], 1.35, 'M')
    for (const dx of [-3.4, -0.6, 2.2]) capsule(g, [mid + dx, neck - 1.4], [mid + dx, neck + 1.4], 0.65, 'Z', 'M')
    const ends: [Point, Point][] = [
      [[mid + 0.7, neck + 1], [mid + 0.2, neck + 4.6]],
      [[mid + 2.9, neck + 1], [mid + 3.8, neck + 4]],
    ]
    for (const [from, to] of ends) {
      capsule(g, from, to, 1.2, 'M')
      for (const u of [0.45, 0.95]) {
        const x = from[0] + (to[0] - from[0]) * u
        const y = from[1] + (to[1] - from[1]) * u
        capsule(g, [x - 1.2, y], [x + 1.2, y], 0.55, 'Z', 'M')
      }
    }

    // Coal eyes, a carrot, a smile under it, and three coal buttons.
    for (const dx of [-2.2, 1.6]) ellipse(g, mid + dx, 14.3, 0.9, 0.9, 'B')
    triangle(g, [mid - 0.3, 15.4], [mid - 0.3, 16.8], [mid - 5.6, 16.6], 'Q')
    path(g, [[mid - 2.7, 17.4], [mid - 1.3, 18.2], [mid + 0.4, 18.2], [mid + 1.8, 17.4]], 0.4, 'B')
    for (const y of [26.6, 29.3, 32]) ellipse(g, mid - 0.5, y, 0.8, 0.8, 'B')

    // The hat, tilted: across its brim and up its crown from the middle of
    // the brim, which lies on the head's top a little to the left.
    const tilt = -0.22
    const on = (across: number, up: number): Point => [
      mid - 0.7 + across * Math.cos(tilt) + up * Math.sin(tilt),
      10.3 + across * Math.sin(tilt) - up * Math.cos(tilt),
    ]
    const slab = (left: number, right: number, flare: number, from: number, to: number, c: Code) => {
      triangle(g, on(left, from), on(right, from), on(right + flare, to), c)
      triangle(g, on(left, from), on(right + flare, to), on(left - flare, to), c)
    }
    slab(-3.7, 3.7, 0.9, 0.3, 6.8, 'B')
    slab(-3.8, 3.8, 0.2, 1.1, 2.7, 'M')
    capsule(g, on(-6.3, 0), on(6.3, 0), 0.95, 'B')

    rim(g, g.k, 'V', SNOWMAN_LINED)
  })
  return snowmanKept
}

// A grid's rectangles, kept as long as the grid is: the fixed pictures of
// hearts, stars, the dot and the butterfly, which are the same grids every
// time.
const gridRects = new WeakMap<Grid, Rect[]>()
export function rectsOf(g: Grid): Rect[] {
  let kept = gridRects.get(g)
  if (!kept) {
    kept = mergeRuns(g)
    gridRects.set(g, kept)
  }
  return kept
}

// A frame is needed for drawing, hit tests and aiming the eyes: keep the last.
// The snow, the rain, the props, the prints and the cat's place change nothing
// of the frame.
let memoKey = ''
let memo: Frame | null = null
export function frameOf(v: View, isStill: boolean): Frame {
  // What of the view a frame is drawn from, and nothing else of it.
  const of: View = { ...v, snow: false, rain: false, x: v.face < 0 ? 0 : v.x, lift: 0, ball: null, dust: [], hearts: [], dot: null, fly: null, stars: [], prints: [], clumps: [] }
  const key = JSON.stringify(of) + String(isStill)
  if (memo && key === memoKey) return memo
  // Frames come round again (tail, blink, walk cycle), and drawing one is the
  // most the cat's drawing does at a time: every one drawn is kept, the
  // recent ones whole and the ones before them stowed, small.
  let drawn = fresh.get(key)
  if (drawn) {
    fresh.delete(key)
  } else {
    const kept = stowed.get(key)
    stowed.delete(key)
    drawn = { frame: kept ? unstow(kept) : composeFrame(of, isStill), of, isStill }
  }
  fresh.set(key, drawn)
  // The one longest unasked for is stowed; and of those stowed, the one
  // longest so is let go.
  if (fresh.size > FRESH_FRAMES) {
    const [oldest, was] = fresh.entries().next().value!
    fresh.delete(oldest)
    stowed.set(oldest, stow(was))
    if (stowed.size > STOWED_FRAMES) stowed.delete(stowed.keys().next().value!)
  }
  memoKey = key
  memo = drawn.frame
  return memo
}

/**
 * How many frames are kept whole, as they were drawn, and how many more
 * stowed. Whole, a frame is some hundreds of kilobytes, its pixels four times
 * over and its boxes; stowed, some twenty: these take about what the hundred
 * whole ones kept before did. Two hours of a cat are some two thousand
 * different frames, and with a hundred kept, three of every four it drew it
 * had drawn before. A frame back from being stowed is a thirtieth of the work
 * of drawing it.
 */
export const FRESH_FRAMES = 32
export const STOWED_FRAMES = 1024

// A frame as it was drawn, and what it was drawn from.
type Drawn = { frame: Frame; of: View; isStill: boolean }
const fresh = new Map<string, Drawn>()
const stowed = new Map<string, Stowed>()

// A frame stowed: its pixels a byte each (0 none, else its code's place in
// CODES and one), across by rows; and the boxes it had been asked for, five
// numbers a box, its place, its size and its colour's place in SHADES. Not its
// paints, which are most of a frame and are only read to make boxes: asked
// for boxes it had not, it is drawn again for them, from what it was drawn
// from.
type Stowed = Omit<Drawn, 'frame'> &
  Omit<Frame, 'g' | 'picture'> & { across: number; rows: number; codes: Uint8Array; boxes: (Int32Array | undefined)[] }

const CODES = Object.keys(COLORS) as Code[]
const CODE_PLACES = Object.fromEntries(CODES.map((c, i) => [c, i + 1])) as Record<Code, number>
// Every colour a stowed box has had: few, the cat's own and the blends of
// two of them at an edge.
const SHADES: string[] = []
const SHADE_PLACES = new Map<string, number>()

function stow({ frame, of, isStill }: Drawn): Stowed {
  const { g, picture, ...rest } = frame
  const rows = g.length
  const across = g[0]?.length ?? 0
  const codes = new Uint8Array(across * rows)
  for (let y = 0; y < rows; y++) {
    const row = g[y]!
    for (let x = 0; x < across; x++) {
      const c = row[x]
      if (c) codes[y * across + x] = CODE_PLACES[c]
    }
  }
  const boxes = picture.boxes.map(list => {
    if (!list) return undefined
    const packed = new Int32Array(list.length * 5)
    list.forEach((r, i) => {
      let shade = SHADE_PLACES.get(r.c)
      if (shade === undefined) {
        shade = SHADES.push(r.c) - 1
        SHADE_PLACES.set(r.c, shade)
      }
      packed[i * 5] = r.x
      packed[i * 5 + 1] = r.y
      packed[i * 5 + 2] = r.w
      packed[i * 5 + 3] = r.h
      packed[i * 5 + 4] = shade
    })
    return packed
  })
  return { ...rest, of, isStill, across, rows, codes, boxes }
}

function unstow({ of, isStill, across, rows, codes, boxes, ...rest }: Stowed): Frame {
  const g = grid(across, rows)
  for (let y = 0; y < rows; y++) {
    const row = g[y]!
    for (let x = 0; x < across; x++) {
      const place = codes[y * across + x]!
      if (place !== 0) row[x] = CODES[place - 1]!
    }
  }
  let paints: Paint[] | undefined
  const picture: Picture = {
    boxes: boxes.map(packed => {
      if (!packed) return undefined
      const list: PaintRect[] = []
      for (let i = 0; i < packed.length; i += 5) {
        list.push({ x: packed[i]!, y: packed[i + 1]!, w: packed[i + 2]!, h: packed[i + 3]!, c: SHADES[packed[i + 4]!]! })
      }
      return list
    }),
    // Drawn again, the first time they are asked for.
    get paints() {
      return (paints ??= composeFrame(of, isStill).picture.paints)
    },
  }
  return { ...rest, g, picture }
}

function composeFrame(v: View, isStill: boolean): Frame {
  let memo: Frame
  if (v.face < 0) {
    memo = compose(v)
    return memo
  }
  const phase = facePhase(v.face, isStill)
  memo = phase.isCat
    ? compose({ ...INITIAL_VIEW, x: v.x, facing: v.facing, ox: v.ox, oy: v.oy, sink: phase.sink, hat: v.hat })
    : bigFace(v, phase.dy, phase.pawDy, phase.hold)
  return memo
}

export type Rect = Run<Code>
