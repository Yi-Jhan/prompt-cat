import type { ClientModule, ClientSurface, RenderElement } from 'claude-code'

import { REGION_ROWS, RENEW_MS, ask, rowsFor } from './region'

// ---------------------------------------------------------------------------
// Geometry. One sprite pixel, in monospaced cells.
// ---------------------------------------------------------------------------

// A cell's width over its height on screen. The surface does not say, so it
// is measured: about 0.49 in the desktop app (0.4 would be a terminal's).
// Pixels are made square for it; if the cat looks stretched, tune this.
const CELL_ASPECT = 0.49
const PH = 0.064
const PW = PH / CELL_ASPECT
const CW = 54
const CH = 40
const TICK_MS = 100

// The easter-egg face uses coarser pixels so its many rows stay cheap.
const FPH = 0.128
const FPW = FPH / CELL_ASPECT
const FW = 72
const FH = 54

const BALL = 9
// A float's blank parts pass the pointer on to what is under them; a
// background keeps it. Nearly clear, so the strip still shows through but
// clicks on its empty space reach the cat and drop a ball.
const CATCHER = 'rgba(0, 0, 0, 0.01)'

// A dust puff's pixel box, and its size over its short life: it swells,
// then thins away.
const DW = 16
const DH = 9
const DUST_SIZES = [0.45, 0.75, 1, 1, 0.85, 0.6, 0.35]

// A heart's pixel box. Its life in ticks: small, full for most of it, then
// small and a dot as it goes.
const HW = 5
const HH = 4
const HEART_LIFE = 10

// The laser dot's pixel box: a 3×3 dot in a flickering halo.
const DOT = 5

// The butterfly's pixel box.
const FLY_W = 7
const FLY_H = 5

// A star from a happy spin: its pixel box and its life in ticks.
const STAR = 3
const STAR_LIFE = 10

// The snow field's depth in sprite pixels: its drifts lie between these.
const SNOW_MIN = 3
const SNOW_MAX = 8
// How far the cat's feet sink into it.
const SNOW_SINK = 1
// Field pixels per sprite pixel. One: each step up is half white, which
// smooths the slopes, and finer would make the tree too large to draw (the
// engine unmounts a Client whose tree serializes past 100,000 characters).
const SNOW_FINE = 1
// The white along its top, in sprite pixels.
const SNOW_CREST = 1
// Flakes fall through this many rows, the tallest the region gets. Only the
// region's usual rows show them, so the snow does not reach higher while the
// region grows (for the pointer over the cat, ready to pick it up).
const SNOW_FALL = 7.5
// Columns of the region to each flake.
const SNOW_SPREAD = 1.7
// The region runs a little past the message box on each side, about two
// columns, and the box's corners round off over the next one or two: the
// field stops this many columns in, clear of the corners, and over the next
// ones its banks slope down to nothing.
const SNOW_EDGE = 3.5
const SNOW_TAPER = 3

type Code =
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
  | 'J'
  | 'U'
type Grid = (Code | null)[][]
type Point = readonly [number, number]

// Black silhouette, a light rim and seams so it reads on a dark theme.
const COLORS: Record<Code, string> = {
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
  // Snow, tinted blue so it still reads on a light theme: the field, the
  // shade in its drifts and on far flakes, and near flakes.
  A: '#d3dfee',
  I: '#a9bcd6',
  // The field's top edge where a pixel is only half snow, so its slopes
  // read smooth instead of stepped.
  U: 'rgba(255, 255, 255, 0.55)',
  J: '#c6d5e9',
}

// ---------------------------------------------------------------------------
// Rasterising shapes onto a grid (pixel centres sampled).
// ---------------------------------------------------------------------------

function grid(w: number, h: number): Grid {
  return Array.from({ length: h }, () => Array<Code | null>(w).fill(null))
}

// The cat is drawn finer than its shapes are measured: each sprite pixel of
// the shapes becomes RES×RES grid pixels, so curves come out smoother.
// 1 is the original pixel look. A grid pixel should not be smaller than a
// screen pixel, or the screen drops some and the two eyes come out unlike:
// a sprite pixel is about 1.5 screen pixels in the desktop app, so 1.5.
const RES = 1.5
// Grid pixels per shape unit while shapes are drawn: RES inside compose,
// 1 for everything else (the ball, dust, the big face).
let scale = 1

function at(g: Grid, x: number, y: number): Code | null {
  return g[y]?.[x] ?? null
}

function put(g: Grid, x: number, y: number, c: Code) {
  const row = g[y]
  if (row && x >= 0 && x < row.length) row[x] = c
}

function paint(
  g: Grid,
  box: readonly [number, number, number, number],
  isInside: (px: number, py: number) => boolean,
  c: Code,
  only?: Code,
) {
  const k = scale
  const w = g[0]?.length ?? 0
  const y1 = Math.min(g.length - 1, Math.ceil(box[3] * k))
  const x1 = Math.min(w - 1, Math.ceil(box[2] * k))
  for (let y = Math.max(0, Math.floor(box[1] * k)); y <= y1; y++) {
    for (let x = Math.max(0, Math.floor(box[0] * k)); x <= x1; x++) {
      if (only !== undefined && at(g, x, y) !== only) continue
      if (isInside((x + 0.5) / k, (y + 0.5) / k)) put(g, x, y, c)
    }
  }
}

function ellipse(g: Grid, cx: number, cy: number, rx: number, ry: number, c: Code, only?: Code) {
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

function capsule(g: Grid, a: Point, b: Point, r: number, c: Code, only?: Code) {
  paint(
    g,
    [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r],
    (px, py) => segmentDistance(px, py, a, b) <= r,
    c,
    only,
  )
}

function path(g: Grid, points: readonly Point[], r: number, c: Code, only?: Code) {
  for (let i = 1; i < points.length; i++) capsule(g, points[i - 1]!, points[i]!, r, c, only)
}

function triangle(g: Grid, a: Point, b: Point, c: Point, code: Code) {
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
function limb(g: Grid, a: Point, b: Point, r: number, open = LIMB_OPEN) {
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

function pad(g: Grid, cx: number, cy: number, rx: number, ry: number) {
  ellipse(g, cx, cy, rx + 0.9, ry + 0.9, 'L', 'B')
  ellipse(g, cx, cy, rx, ry, 'B')
}

function seam(g: Grid, points: readonly Point[]) {
  path(g, points, 0.55, 'L', 'B')
}

const SOLID = new Set<Code>(['B', 'L', 'W', 'P', 'H', 'N', 'E', 'T', 'G', 'C'])

// The light rim: every empty pixel touching the drawing, `width` pixels
// thick (a finer grid needs more of them for the same rim).
function rim(g: Grid, width = 1) {
  const h = g.length
  const w = g[0]?.length ?? 0
  for (let pass = 0; pass < width; pass++) {
    const edge: Point[] = []
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (at(g, x, y)) continue
        const near = [at(g, x - 1, y), at(g, x + 1, y), at(g, x, y - 1), at(g, x, y + 1)]
        if (near.some(c => c !== null && (SOLID.has(c) || (pass > 0 && c === 'o')))) edge.push([x, y])
      }
    }
    for (const [x, y] of edge) put(g, x, y, 'o')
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
  /** Seen from behind: no face. */
  isBack?: boolean
  /** The whole head tipped over about its centre (radians, clockwise). */
  tilt?: number
  /** Side on, facing the sprite's right: one eye, a muzzle; turn is unused. */
  isProfile?: boolean
  /** Side on only: the tongue out under the nose, licking. */
  isTongueOut?: boolean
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
function tiltedEllipse(g: Grid, cx: number, cy: number, rx: number, ry: number, angle: number, c: Code, only?: Code) {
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

function eye(g: Grid, ex: number, ey: number, rx: number, ry: number, h: HeadSpec) {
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

// The head side on, facing the sprite's right: the far ear peeking out ahead
// of the near one, a round skull with a short muzzle, one eye, the nose at
// the muzzle's tip.
function profileHead(g: Grid, h: HeadSpec) {
  const { cx, cy, s } = h
  const tilt = h.tilt ?? 0
  const at = (dx: number, dy: number): Point => turnAbout([cx + dx * s, cy + dy * s], cx, cy, tilt)
  triangle(g, at(-1, -8.5), at(4.5, -7.2), at(2.2, -14.6), 'B')
  const ear: [Point, Point, Point] = [at(-7, -5), at(1.5, -8.6), at(-2.8, -16.2)]
  triangle(g, ...ear, 'B')
  const [a, b, c] = ear
  const mx = (a[0] + b[0] + c[0]) / 3
  const my = (a[1] + b[1] + c[1]) / 3
  const inner = (p: Point): Point => [mx + (p[0] - mx) * EAR_INNER, my + (p[1] - my) * EAR_INNER]
  triangle(g, inner(a), inner(b), inner(c), 'E')
  const [qx, qy] = at(8.4, 3.4)
  if (h.isSeamed) {
    tiltedEllipse(g, cx, cy, 10 * s + 0.9, 9 * s + 0.9, tilt, 'L', 'B')
    tiltedEllipse(g, qx, qy, 4.8 * s + 0.9, 3.7 * s + 0.9, tilt, 'L', 'B')
  }
  tiltedEllipse(g, cx, cy, 10 * s, 9 * s, tilt, 'B')
  tiltedEllipse(g, qx, qy, 4.8 * s, 3.7 * s, tilt, 'B')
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

function head(g: Grid, h: HeadSpec) {
  if (h.isProfile) return profileHead(g, h)
  const { cx, cy, s } = h
  const up = h.isFlipped ? -1 : 1
  const shift = h.turn * 2.8 * s
  const earShift = h.turn * 1.2 * s
  const tilt = h.tilt ?? 0
  // Startled: both ears turn out and back, flat to the sides.
  const isFlat = h.eyes === 'shock'
  for (const side of [-1, 1]) {
    const ex = cx + earShift
    const isFlicked = h.isTwitching === true && side === -1
    let ear: Point[] = [
      [ex + side * 11.6 * s, cy - up * 1.5 * s],
      [ex + side * 2.2 * s, cy - up * 7.8 * s],
      isFlicked ? [ex + side * 14 * s, cy - up * 11.5 * s] : [ex + side * 10.2 * s, cy - up * 15.5 * s],
    ]
    if (isFlat) {
      // Turned about where the ear meets the head, tip outward.
      const px = ex + side * 7 * s
      const py = cy - up * 6 * s
      const angle = side * up * EAR_FLAT_ANGLE
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      ear = ear.map(([x, y]): Point => {
        const dx = x - px
        const dy = y - py
        return [px + dx * cos - dy * sin, py + dx * sin + dy * cos]
      })
    }
    const [a, b, c] = ear.map(p => turnAbout(p, cx, cy, tilt)) as [Point, Point, Point]
    triangle(g, a, b, c, 'B')
    if (h.isBack) continue
    // The inside of the ear: the same shape drawn smaller about its middle,
    // leaving a black edge. The head, drawn next, covers its lower part.
    const mx = (a[0] + b[0] + c[0]) / 3
    const my = (a[1] + b[1] + c[1]) / 3
    const inner = (p: Point): Point => [mx + (p[0] - mx) * EAR_INNER, my + (p[1] - my) * EAR_INNER]
    triangle(g, inner(a), inner(b), inner(c), 'E')
  }
  if (h.isSeamed) tiltedEllipse(g, cx, cy, 11.8 * s + 0.9, 9.6 * s + 0.9, tilt, 'L', 'B')
  tiltedEllipse(g, cx, cy, 11.8 * s, 9.6 * s, tilt, 'B')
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

type Kind =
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

type View = {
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
  /** Tick of the snowfall; -1 for the field with nothing falling; null out of season. */
  snow: number | null
}

const INITIAL_VIEW: View = {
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
  snow: null,
}

// ---------------------------------------------------------------------------
// Poses, drawn facing right; each returns where its head's centre is.
// ---------------------------------------------------------------------------

type PoseArgs = { g: Grid; v: View; ox: number }

function sit({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  // Licking, the head turns side on toward the sprite's right, so the tail
  // curls round the other side, out of the way of the paw and tongue.
  const isLicking = v.paw === 'lick'
  const tail: Point[] = [[34, 38], [40, 36.5], [43.5, 32], [43.5 + p, 27], [41.5 + p * 2, 23.5]]
  // Startled, the tail bristles to a bottle brush.
  path(g, isLicking ? tail.map(([x, y]): Point => [54 - x, y]) : tail, v.isPuffed ? 2.8 : 1.7, 'B')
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
  head(g, { cx: hx, cy: hy, s: 0.95, turn: v.turn, eyes: v.eyes, ox, oy: v.oy })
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
const GALLOP: Gallop[] = [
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
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.75, eyes: v.eyes, ox, oy: v.oy })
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
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.45, eyes: v.eyes, ox, oy: v.oy })
  return [hx, hy]
}

// A filled box, by pixel centres.
function box(g: Grid, x0: number, y0: number, x1: number, y1: number, c: Code) {
  const k = scale
  for (let y = Math.ceil(y0 * k - 0.5); y + 0.5 <= y1 * k; y++) {
    for (let x = Math.ceil(x0 * k - 0.5); x + 0.5 <= x1 * k; x++) put(g, x, y, c)
  }
}

// At the laptop: sitting square to it, head down at the screen, the lid's
// back toward us with the screen's glow along its top, paws on the keys
// taking turns (pawT); the glow flickers (legs).
function laptop({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  path(g, [[34, 38], [40, 36.5], [43.5, 32], [43.5 + p, 27], [41.5 + p * 2, 23.5]], 1.7, 'B')
  ellipse(g, 27, 31.5, 9.6, 9.8, 'B')
  const hx = 27
  const hy = 16.5 + v.headDy
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, eyes: v.eyes, ox, oy: v.oy })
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
  head(g, { cx: 27, cy: 15.8, s: 1, turn: 0, eyes: 'open', ox: 0, oy: 0, isBack: true })
  return [27, 15.8]
}

// Fur on end: spikes stand out all round the silhouette.
// On a finer grid (k > 1) the fur is fine strands instead: see fineFur.
function puff(g: Grid, k = 1) {
  if (k > 1) return fineFur(g, k)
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

// Fur on a grid of k pixels per sprite pixel: thin strands standing straight
// out from the outline, of uneven length.
function fineFur(g: Grid, k: number) {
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
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.6, eyes: v.eyes, ox, oy: v.oy })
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
  head(g, { cx: hx, cy: hy, s: 0.95, turn: 0.5, eyes: v.eyes, ox, oy: v.oy })
  return [hx, hy]
}

// The bow: rump high on straight hind legs, the back sloping down to a chest
// near the ground, fore legs flat out in front, the head low over them in
// profile, chin tucked, eyes shut.
function stretch({ g, v, ox }: PoseArgs): Point {
  const p = v.tail
  path(g, [[8, 12], [5.5, 6.5], [8, 2.4], [12.5 + p, 1.8], [16 + p, 3.8]], 1.7, 'B')
  capsule(g, [14, 21], [15.5, 39.2], 2, 'B')
  capsule(g, [26, 36.8], [48, 39], 1.8, 'B')
  ellipse(g, 10.5, 16.5, 7.2, 6.8, 'B')
  capsule(g, [11.5, 18], [27, 31], 5.3, 'B')
  ellipse(g, 27.5, 32.8, 5.8, 4.8, 'B')
  limb(g, [9.5, 21], [10.5, 39.2], 2)
  const hx = 34.5
  const hy = 28.2
  head(g, { cx: hx, cy: hy, s: 0.85, turn: 0, tilt: 0.18, eyes: 'closed', ox, oy: v.oy, isSeamed: true, isProfile: true })
  limb(g, [27, 36], [51.5, 38.5], 1.8)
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
  })
  return [hx, hy]
}

function peek({ g, v, ox }: PoseArgs): Point {
  const hx = 27
  const hy = 32 + v.peekY
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, eyes: v.eyes, ox, oy: v.oy })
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
// as the region before it grows, so it shows whole even there. The canvas is
// centred on the standard frame; the scruff it hangs from is at its top middle.
const HANG_W = 90
// Blank rows over the drawing, for the ears as it swings.
const HANG_TOP = 4
const HANG_H = 50 + HANG_TOP
const HANG_DX = -(HANG_W - CW) / 2
// The scruff: across in the standard frame, down in the hanging canvas.
const SCRUFF_X = CW / 2
const SCRUFF_Y = 5 + HANG_TOP

// Dangling, hunched: the head sunk low into the shoulders and turned a
// little, a round body under it, fore paws limp in front of the belly, short
// hind legs and the tail hanging. The whole cat turns about the scruff by
// v.swing. Held, the pinched skin is a small bump at the top of the head and
// the tail droops out to one side; let go and falling, the scruff is smooth,
// the hind legs part and the tail hangs straight down between them.
function dangle(g: Grid, v: View, isHeld: boolean): Point {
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
  head(g, { cx: hx, cy: hy, s: 1, turn: 0.2, eyes: v.eyes, ox: 0, oy: 0, tilt: angle })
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
  head(g, { cx: hx, cy: hy, s: 1, turn: 0, eyes: v.eyes, ox: 0, oy: 0, isSeamed: true })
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
 * g is `res` grid pixels per sprite pixel; eye is in sprite pixels. dx is
 * where the frame's left edge is against the standard frame's, h its height,
 * both in sprite pixels.
 */
type Frame = { g: Grid; eye: Point; isFace: boolean; res: number; dx: number; h: number; paint?: Paint }

// Anti-aliasing: the cat is drawn SS times finer still, then each SS×SS
// block becomes one grid pixel, its colour the blend of what is in it and
// its opacity how much of it is filled. Edges come out smooth on a screen
// whose pixels the grid already matches.
const SS = 2
type Paint = (string | null)[][]
// Each grid pixel takes the colour of what fills most of it, at the opacity
// of how much is filled: the few colours that gives keep the tree small, as
// runs of one colour merge into one box.
function downsample(fine: Grid, w: number, h: number): { g: Grid; paint: Paint } {
  const g = grid(w, h)
  const paint: Paint = Array.from({ length: h }, () => Array<string | null>(w).fill(null))
  const full = SS * SS
  const counts = new Map<Code, number>()
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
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
      for (const [c, k] of counts) {
        if (k > topN) {
          top = c
          topN = k
        }
      }
      if (!top) continue
      // The plain grid, for hit tests: what fills over half of it.
      if (n * 2 > full) g[y]![x] = top
      paint[y]![x] = n === full ? COLORS[top] : COLORS[top] + ALPHA[n]!
    }
  }
  return { g, paint }
}
// Two hex digits of opacity for 0 to 4 quarters filled.
const ALPHA = ['00', '40', '80', 'bf', 'ff']

type PaintRect = { x: number; y: number; w: number; h: number; c: string }
// A frame's rectangles, kept as long as the frame is: frames come round
// again from the frame cache, and each is merged into boxes only once.
const paintedRects = new WeakMap<Paint, PaintRect[]>()
function paintRects(p: Paint): PaintRect[] {
  const kept = paintedRects.get(p)
  if (kept) return kept
  const open = new Map<string, PaintRect>()
  const out: PaintRect[] = []
  p.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const c = row[x]
      if (!c) {
        x++
        continue
      }
      let end = x
      while (end + 1 < row.length && row[end + 1] === c) end++
      const key = `${x},${end},${c}`
      const prev = open.get(key)
      if (prev && prev.y + prev.h === y) prev.h++
      else {
        const r = { x, y, w: end - x + 1, h: 1, c }
        open.set(key, r)
        out.push(r)
      }
      x = end + 1
    }
  })
  paintedRects.set(p, out)
  return out
}

function compose(v: View): Frame {
  const isHanging = v.kind === 'hang' || v.kind === 'fall'
  const w = isHanging ? HANG_W : CW
  const h = isHanging ? HANG_H : CH
  const K = RES * SS
  let g = grid(w * K, h * K)
  // Mirroring flips the pupils, so a left-facing frame gets them pre-flipped.
  const pose = (): Point => {
    scale = K
    try {
      return POSES[v.kind]({ g, v, ox: v.ox * v.facing })
    } finally {
      scale = 1
    }
  }
  let [ex, ey] = pose()
  if (v.isPuffed) puff(g, K)
  if (v.sink > 0) {
    g = [...grid(w * K, Math.round(Math.min(h, v.sink) * K)), ...g].slice(0, h * K)
    ey += v.sink
  }
  if (v.facing === -1) {
    for (const row of g) row.reverse()
    ex = w - ex
  }
  rim(g, Math.round(RES) * SS)
  const out = downsample(g, w * RES, h * RES)
  return { g: out.g, paint: out.paint, eye: [ex, ey], isFace: false, res: RES, dx: isHanging ? HANG_DX : 0, h }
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
const FACE_TICKS = DUCK + GRIP + RISE + HOLD + DROP + GRIP + CLIMB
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

function bigFace(v: View, dy: number, pawDy: number, hold: number): Frame {
  const g = grid(FW, FH)
  const cy = FACE_CY + dy
  const eyes: Eyes = hold === 12 || hold === 13 ? 'blink' : 'open'
  head(g, { cx: FACE_CX, cy, s: 2.3, turn: 0, eyes, ox: v.ox, oy: v.oy })
  // Paws hooked over the prompt's top edge, toes parted by seams.
  for (const px of [6.5, FW - 6.5]) {
    const py = FH - 3.6 + pawDy
    pad(g, px, py, 5.6, 4.2)
    for (const dx of [-2.2, 0, 2.2]) seam(g, [[px + dx, py + 0.8], [px + dx, py + 4.2]])
  }
  rim(g)
  return { g, eye: [FACE_CX, cy], isFace: true, res: 1, dx: 0, h: FH }
}

function ballFrame(spin: number): Grid {
  const g = grid(BALL, BALL)
  ellipse(g, 4.5, 4.5, 3.9, 3.9, 'B')
  for (const k of [0, 1.2]) {
    const dx = Math.cos(spin + k) * 3
    const dy = Math.sin(spin + k) * 3
    path(g, [[4.5 - dx, 4.5 - dy], [4.5 + dx, 4.5 + dy]], 0.5, 'L', 'B')
  }
  rim(g)
  return g
}

// A puff: three round lumps sitting on the ground, scaled by its life stage.
const dustFrames = new Map<number, Grid>()
function dustFrame(stage: number): Grid {
  const cached = dustFrames.get(stage)
  if (cached) return cached
  const s = DUST_SIZES[stage] ?? 0
  const g = grid(DW, DH)
  const mid = DW / 2
  ellipse(g, mid - 3.6 * s, DH - 2.4 * s, 2.5 * s, 2.3 * s, 'D')
  ellipse(g, mid + 3.4 * s, DH - 2.2 * s, 2.3 * s, 2.1 * s, 'D')
  ellipse(g, mid, DH - 3.4 * s, 3.1 * s, 2.9 * s, 'D')
  dustFrames.set(stage, g)
  return g
}

// Hearts are drawn from fixed patterns, each anchored bottom-centre in the
// HW×HH box: at a few pixels, scaling a shape only smudges it.
const HEART_PATTERNS = [
  ['.#.#.', '#####', '.###.', '..#..'],
  ['.....', '.#.#.', '.###.', '..#..'],
  ['.....', '.....', '.....', '..#..'],
]
const heartFrames = HEART_PATTERNS.map(rows => rows.map(row => [...row].map(c => (c === '#' ? 'R' : null))) as Grid)
function heartFrame(stage: number): Grid {
  // Small as it appears, full for most of its life, small then a dot as it goes.
  const i = stage < 1 ? 1 : stage < HEART_LIFE - 2 ? 0 : stage < HEART_LIFE - 1 ? 1 : 2
  return heartFrames[i]!
}

// The laser dot, with or without the glow round it.
const dotFrames = [
  ['.....', '.XXX.', '.XXX.', '.XXX.', '.....'],
  ['.YYY.', 'YXXXY', 'YXXXY', 'YXXXY', '.YYY.'],
].map(rows => rows.map(row => [...row].map(c => (c === '.' ? null : c))) as Grid)
function dotFrame(glow: boolean): Grid {
  return dotFrames[glow ? 1 : 0]!
}

// The butterfly, wings spread and wings folded up.
const flyFrames = [
  ['..K.K..', '..FKF..', '..FKF..', '...K...', '.......'],
  ['..K.K..', 'FF.K.FF', 'FFFKFFF', '.FFKFF.', '.F.K.F.'],
].map(rows => rows.map(row => [...row].map(c => (c === '.' ? null : c))) as Grid)
function flyFrame(isOpen: boolean): Grid {
  return flyFrames[isOpen ? 1 : 0]!
}

// A star: a little cross, then a dot as it fades.
const starFrames = [
  ['.S.', 'SSS', '.S.'],
  ['...', '.S.', '...'],
].map(rows => rows.map(row => [...row].map(c => (c === '.' ? null : c))) as Grid)
function starFrame(stage: number): Grid {
  return starFrames[stage < STAR_LIFE - 3 ? 0 : 1]!
}

// ---------------------------------------------------------------------------
// Snow: a field along the prompt's edge, and flakes drifting down onto it.
// ---------------------------------------------------------------------------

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

// The field over a region so many fine pixels wide, in fine pixels: white
// along its top. Kept, as it only changes on a resize.
let fieldKey = ''
let fieldRects: Rect[] = []
function snowField(w: number, seed: number, columns: number): Rect[] {
  const key = `${w},${seed},${columns}`
  if (key === fieldKey) return fieldRects
  const h = SNOW_MAX * SNOW_FINE
  const g = grid(w, h)
  for (let x = 0; x < w; x++) {
    const depth = fieldDepth((x + 0.5) / SNOW_FINE, seed, columns) * SNOW_FINE
    // Whole pixels of snow, and how much of the one above them is snow too:
    // that one is drawn part white, by quarters.
    let full = Math.floor(depth)
    const part = Math.round((depth - full) * 2)
    if (part === 2) full++
    const top = h - full
    for (let y = top; y < h; y++) put(g, x, y, y < top + SNOW_CREST * SNOW_FINE ? 'H' : 'A')
    // One half-white step between levels: neighbours share it, so it stays
    // a few long boxes rather than one per column.
    if (part === 1 && top > 0) put(g, x, top - 1, 'U')
  }
  fieldKey = key
  fieldRects = rects(g)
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
  const count = Math.round(columns / SNOW_SPREAD)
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

// A grid's rectangles, kept as long as the grid is: the big face's frames,
// and the fixed pictures of hearts, stars, the dot, the butterfly and dust,
// which are the same grids every time.
const gridRects = new WeakMap<Grid, Rect[]>()
function rectsOf(g: Grid): Rect[] {
  let kept = gridRects.get(g)
  if (!kept) {
    kept = rects(g)
    gridRects.set(g, kept)
  }
  return kept
}

// The ball's rectangles at its last spin: it is drawn afresh only as it turns.
let ballSpin = Number.NaN
let ballRects: Rect[] = []
function ballRectsAt(spin: number): Rect[] {
  if (spin !== ballSpin) {
    ballSpin = spin
    ballRects = rects(ballFrame(spin))
  }
  return ballRects
}

// A frame is needed for drawing, hit tests and aiming the eyes: keep the last.
// The snow's tick moves on every time and changes nothing of the cat.
let memoKey = ''
let memo: Frame | null = null
function frameOf(v: View, isStill: boolean): Frame {
  const key = JSON.stringify({ ...v, snow: null, x: v.face < 0 ? 0 : v.x, lift: 0, ball: null, dust: [], hearts: [], dot: null, fly: null, stars: [] }) + String(isStill)
  if (memo && key === memoKey) return memo
  memoKey = key
  // Frames come round again (tail, blink, walk cycle): keep the recent ones.
  const kept = frameCache.get(key)
  if (kept) {
    frameCache.delete(key)
    frameCache.set(key, kept)
    memo = kept
    return kept
  }
  memo = composeFrame(v, isStill)
  frameCache.set(key, memo)
  if (frameCache.size > 96) frameCache.delete(frameCache.keys().next().value!)
  return memo
}
const frameCache = new Map<string, Frame>()
function composeFrame(v: View, isStill: boolean): Frame {
  let memo: Frame
  if (v.face < 0) {
    memo = compose(v)
    return memo
  }
  const phase = facePhase(v.face, isStill)
  memo = phase.isCat
    ? compose({ ...INITIAL_VIEW, x: v.x, facing: v.facing, ox: v.ox, oy: v.oy, sink: phase.sink })
    : bigFace(v, phase.dy, phase.pawDy, phase.hold)
  return memo
}

type Rect = { x: number; y: number; w: number; h: number; c: Code }

function rects(g: Grid): Rect[] {
  const open = new Map<string, Rect>()
  const out: Rect[] = []
  g.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const c = row[x]
      if (!c) {
        x++
        continue
      }
      let end = x
      while (end + 1 < row.length && row[end + 1] === c) end++
      const key = `${x},${end},${c}`
      const prev = open.get(key)
      if (prev && prev.y + prev.h === y) {
        prev.h++
      } else {
        const r = { x, y, w: end - x + 1, h: 1, c }
        open.set(key, r)
        out.push(r)
      }
      x = end + 1
    }
  })
  return out
}

// ---------------------------------------------------------------------------
// Behaviour.
// ---------------------------------------------------------------------------

type CatProps = {
  busy: boolean
  done: number
  /** Main-loop tools that change things, running now. */
  typing: number
  /** Counts of main-loop tool errors, and of test runs passed and failed. */
  oops: number
  pass: number
  fail: number
  /** Winter: a snow field under the cat, and snow falling. */
  snow: boolean
  /** The seed the field's rises and dips come from: one to a conversation. */
  terrain: number
}

// The latest props, set on every draw; there is one cat.
let latest: CatProps = {
  busy: false,
  done: 0,
  typing: 0,
  oops: 0,
  pass: 0,
  fail: 0,
  snow: false,
  terrain: 0,
}

type Pose =
  | 'sit'
  | 'lick'
  | 'bob'
  | 'stretch'
  | 'walk'
  | 'stand'
  | 'yarn'
  | 'peek'
  | 'wave'
  | 'sleep'
  | 'wake'
  // Petting: purring where it sits, or after a long pet now and then a
  // grumpy tail flick before it walks off.
  | 'pet'
  | 'flick'
  // The laser dot: after it while it shows, then a look round for it.
  | 'laser'
  | 'search'
  // A butterfly visiting.
  | 'bug'
  // Claude at work: at the laptop, startled by an error, a spin for passing
  // tests.
  | 'type'
  | 'startle'
  | 'spin'
  // Picked up by the scruff and dragged; let go, it falls, lands squashed
  // flat and shakes its fur out.
  | 'carry'
  | 'drop'
  | 'land'
  | 'shake'

type Sim = {
  x: number
  facing: 1 | -1
  pose: Pose
  t: number
  dur: number
  clock: number
  idle: number
  blink: number
  blinkIn: number
  ox: number
  oy: number
  lookHold: number
  target: number
  seed: number
  quiet: number
}

type Yarn = {
  ballX: number
  /** Height of the ball's bottom above the prompt's edge, in rows. */
  ballY: number
  v: number
  vy: number
  spin: number
  bounces: number
  bats: number
  phase: 'fall' | 'bat' | 'roll'
  pt: number
  isMoving: boolean
  /** Dropped by a click: the cat runs for it and nothing else interrupts. */
  isThrown: boolean
}

/**
 * The laser dot, while the pointer is held down after a drag from empty
 * space, and the cat's chase of it: run up, stalk, leap, pin or miss.
 */
type Laser = {
  /** The dot's centre: columns across, rows above the prompt's edge. */
  x: number
  y: number
  /** Held down still; once let go the dot is gone and a leap finishes. */
  isOn: boolean
  /** watch: only following it with its eyes (a butterfly out of play). */
  phase: 'chase' | 'crouch' | 'leap' | 'pin' | 'miss' | 'watch'
  pt: number
  /** The leap: from and to (columns), and its height (rows). */
  from: number
  to: number
  height: number
  /** Where the stalk was aimed: the dot moving far off it calls it off. */
  aim: number
  /** Ticks before the next leap. */
  cool: number
  isRunning: boolean
  isMoving: boolean
}

// A press on empty space turns into a drag past this far: a laser dot,
// not a ball.
const DRAG_X = 1
const DRAG_Y = 0.5
// Where the fore paws come down, in the sprite's pixels from its left.
const LASER_PAW = 46
// Further than this (columns), it runs; nearer, it stalks and leaps.
const LEAP_MAX = 6
const CROUCH_TICKS = 8
const LEAP_TICKS = 4
const LEAP_COOL = 5
const MISS_TICKS = 6
const SEARCH_TICKS = 15
// The dot is caught if it lies this near the paws (columns) and this low.
const PIN_NEAR = 1.2
const GROUND_DOT = 0.6
// How high the fore paws reach mid-leap, standing (rows), and the most a
// leap rises.
const PAW_ROWS = 0.83
const REACH = 1

/**
 * A butterfly visiting: it plays round the cat, which stalks and leaps at it;
 * caught, it slips out from under the paws; or it rests on a sleeping cat's
 * head. Then it flies off.
 */
type Fly = {
  /** Centre: columns across, rows above the prompt's edge. */
  x: number
  y: number
  /** The height it drifts toward. */
  baseY: number
  vx: 1 | -1
  t: number
  /**
   * play: fluttering round the cat. dodge: up out of reach of a leap that
   * misses. held: still in the air under a leap that will catch it. caught:
   * under the paws. toPerch, perch: to and on a sleeping cat's head. leave:
   * off the side.
   */
  phase: 'play' | 'dodge' | 'held' | 'caught' | 'toPerch' | 'perch' | 'leave'
  pt: number
  hover: number
  pounces: number
  /** Ticks it has played near the cat: its stay counts from arriving. */
  stay: number
}

const FLY_SPEED = 0.3
// Further than this from the cat (columns), it comes at twice the speed.
const FLY_FAR = 7
// A stalk of a butterfly holds while it drifts this far (columns) from the aim.
const FLY_AIM = 3
const FLY_LEAVE_SPEED = 0.5
// Ticks it plays before leaving, leaps it waits out, the share of leaps
// that catch it.
const FLY_STAY = 150
const FLY_POUNCES = 3
const FLY_CATCH = 0.4
// Columns away within which the cat goes after it.
const FLY_NOTICE = 15
const FLY_HELD = 10
const FLY_DODGE = 15
const FLY_PERCH = 45
// A visit to a sleeping cat, per tick asleep: about one in five minutes.
const SLEEP_FLY_CHANCE = 1 / 3000

// Claude at work. The laptop stays out this long after the last tool that
// changes things; a startle, then none for a while (failing tests aside);
// a spin for passing tests.
const TYPING_LINGER = 30
// Fur on end and ears flat this long (ticks), then a shake of the head.
const STARTLE_SHOCK = 9
const STARTLE_TICKS = STARTLE_SHOCK + 3
const STARTLE_COOL = 300
const SPIN_TICKS = 15
// What the laptop takes over: the cat's own idle doings while Claude works.
const TYPE_OVER = new Set<Pose>(['sit', 'lick', 'bob', 'walk', 'stand', 'stretch', 'peek', 'yarn', 'bug'])
// While the person plays with it, pets it or it sleeps, work goes unremarked.
const NO_REACT = new Set<Pose>(['pet', 'flick', 'sleep', 'wake', 'search', 'laser', 'carry', 'drop', 'land', 'shake'])

// A press on the cat dragged this far picks it up by the scruff; less is a click.
const CARRY_X = 0.6
const CARRY_Y = 0.3
// The swing as it is carried, a damped pendulum about the scruff: the pull
// back to hanging straight, the damping, how hard the hand's moves (columns a
// tick) push it, and the most it swings (radians, about 23°). Moved steadily
// it leans back from the way it goes.
const SWING_PULL = 0.3
const SWING_DAMP = 0.2
const SWING_PUSH = 0.1
const SWING_MAX = 0.4
// Swings shown in steps this fine (radians).
const SWING_STEP = 0.04
// The tail swings after the body, looser: the same, for the tail's angle, and
// how far its tip goes (sprite pixels for each radian it trails, and at most).
const TAIL_PULL = 0.3
const TAIL_DAMP = 0.1
const TAIL_PUSH = 0.08
const TAIL_REACH = 10
const TAIL_MAX = 5
// Let go: it hangs on a moment as it starts to drop, then falls (rows a tick,
// a tick) with its legs out, lands squashed flat, shakes its fur out (the
// shake, then a pleased squint), then stays where it was put a while before
// wandering again.
const LET_GO_TICKS = 2
const FALL = 0.1
const LAND_TICKS = 3
const SHAKE_FUR_TICKS = 7
const SHAKE_TICKS = SHAKE_FUR_TICKS + 3
// How far the body sways in the shake (columns) and the head the other way.
const SHAKE_SWAY = 0.15
const SHAKE_HEAD = 1.5
const PUT_DOWN_IDLE: [number, number] = [200, 400]
// The region is made tall for carrying while the pointer is over the cat, and
// this long after (ticks): the desktop does not resize it mid-drag, so it has
// to be tall before the press.
const READY_TICKS = 10

const NEAR = 12
const RUN_STEP = 1.2
const WALK_STEP = 0.2
const GRAVITY = 0.06
const BOUNCE = 0.45
const ROLL = 0.3
const SLEEP_TICKS = 1800
const CLICK_WAIT = 4
const HAPPY_TICKS = 5
const EYE_ROWS = 1.4
const MID = (CW / 2) * PW
const PAW_TIP = 44
// Petting. A stroke is the pointer turning back over the cat after moving
// at least this far one way (columns across, rows up and down); this many
// turns within the window, and the cat is being petted until a short while
// after the last turn.
const STROKE_X = 0.3
const STROKE_Y = 0.15
const STROKE_TURNS = 3
const STROKE_WINDOW = 15
const PET_HOLD = 12
// Petted this long without a break: it purrs on, or now and then is fed up.
const PET_LONG = 60
const PURR_ON_CHANCE = 0.7
// Fed up: a tail flick, a walk off, then only flicks for this long.
const FLICK_TICKS = 12
const GRUMPY_TICKS = 100
// A heart every so many ticks: sitting, asleep.
const HEART_EVERY = 7
const SLEEP_HEART_EVERY = 14
const TWITCH_TICKS = 3
// Asleep with nobody near, the snow is redrawn once in this many ticks.
const SNOW_IDLE_EVERY = 4
// While the cat needs a taller region it asks again this often (ticks).
const RENEW_TICKS = RENEW_MS / TICK_MS
const TAIL_SEQ = [0, 1, 1, 0, -1, -1]
const BOB = [0, 1, 1, 0, 0, -1, -1, 0]

const round = (n: number) => Math.round(n * 1000) / 1000
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const clampUnit = (n: number) => clamp(n, -1, 1)

function start(surface: ClientSurface<View>) {
  const sim: Sim = {
    x: 0,
    facing: 1,
    pose: 'sit',
    t: 0,
    dur: 0,
    clock: 0,
    idle: 80,
    blink: 0,
    blinkIn: 30,
    ox: 0,
    oy: 0,
    lookHold: 0,
    target: 0,
    seed: 20261208,
    quiet: 0,
  }
  let last = ''
  let shown: View = INITIAL_VIEW
  let pointerX: number | null = null
  let yarnState: Yarn | null = null
  /** Dust puffs: centre column, rise in rows, ticks lived (below 0: not yet). */
  let dust: { x: number; y: number; age: number; drift: number }[] = []
  let faceT = -1
  let happyT = 0
  let clicks = 0
  let clickWait = 0
  let lastDone = latest.done
  let lastOops = latest.oops
  let lastPass = latest.pass
  let lastFail = latest.fail
  let typingHold = 0
  let startleCool = 0
  /** Stars from a happy spin: centre column, rows up, velocity, ticks lived. */
  let stars: { x: number; y: number; vx: number; vy: number; age: number }[] = []
  let wasBusy = latest.busy

  // Petting. now: ticks since start, for timing strokes.
  let now = 0
  let strokeTurns: number[] = []
  let lastPx: number | null = null
  let lastPy = 0
  let legX = 0
  let legY = 0
  let petHold = 0
  let petT = 0
  let grumpyT = 0
  let flickT = 0
  let twitchT = 0
  let wasNear = false
  /** Hearts: centre column, bottom in rows, ticks lived, wobble phase. */
  let hearts: { x: number; y: number; age: number; phase: number }[] = []
  // The rows last asked of the region, and the tick they were asked at.
  let askedRows = REGION_ROWS
  let askedAt = 0

  // A press on empty space, until it is let go (a ball) or dragged (a dot).
  let press: { x: number; y: number } | null = null
  let laser: Laser | null = null
  /** Rows the cat is off the ground mid-leap. */
  let lift = 0
  let fly: Fly | null = null
  /** The cat's stalk of the butterfly. */
  let hunt: Laser | null = null
  // A press on the cat, until it is dragged far enough to pick it up.
  let grab: { x: number; y: number } | null = null
  // Held by the scruff: the hand (columns across, rows above the prompt's
  // edge) and the swing at the feet with its speed.
  // ta and tva: the tail's own angle and speed.
  let carry: { x: number; h: number; lastX: number; a: number; va: number; ta: number; tva: number } | null = null
  // Falling once let go: rows above the edge, and speed.
  let fallLift = 0
  let fallVy = 0
  // Ticks the region stays ready to carry: the pointer was over the cat.
  let readyT = 0

  const rand = () => {
    sim.seed = (Math.imul(sim.seed, 1664525) + 1013904223) >>> 0
    return sim.seed / 4294967296
  }
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
  const room = () => Math.max(0, surface.columns - CW * PW)
  const ballRoom = () => Math.max(0, surface.columns - BALL * PW)
  const rows = () => surface.rows || REGION_ROWS
  const isLooking = () => sim.lookHold > 0 || pointerX !== null

  // Where the ball sits against the batting paw, and the reverse.
  const ballAtPaw = (x: number, dir: 1 | -1) => (dir === 1 ? x + PAW_TIP * PW : x + (CW - PAW_TIP - BALL) * PW)
  const catForBall = (ballX: number, dir: 1 | -1) =>
    dir === 1 ? ballX - PAW_TIP * PW : ballX - (CW - PAW_TIP - BALL) * PW
  const ballSide = (y: Yarn): 1 | -1 => (y.ballX + (BALL * PW) / 2 >= sim.x + MID ? 1 : -1)

  // Duck behind the prompt's edge, peek over it looking both ways, climb out.
  const peekView = (v: View): View => {
    const t = sim.t
    const look = (ox: number): View => ({
      ...v,
      kind: 'peek',
      ox: isLooking() ? v.ox : ox,
      oy: isLooking() ? v.oy : 0,
    })
    if (t <= 5) return { ...v, sink: t * 8 }
    if (t <= 14) return { ...v, sink: CH }
    if (t <= 20) return { ...look(0), peekY: (20 - t) * 4 }
    if (t <= 28) return look(-1)
    if (t <= 36) return look(1)
    if (t <= 40) return look(0)
    return { ...v, sink: Math.max(0, (46 - t) * 3) }
  }

  // Pupils on the ball, as seen on screen.
  const eyesOnBall = (y: Yarn) => {
    const dx = y.ballX + (BALL * PW) / 2 - (sim.x + MID)
    const height = y.ballY + (BALL * PH) / 2
    return {
      ox: Math.abs(dx) < 0.6 ? 0 : Math.sign(dx),
      oy: height > EYE_ROWS + 0.4 ? -1 : height < EYE_ROWS - 0.4 ? 1 : 0,
    }
  }

  // Pupils on a spot (columns across, rows up), as seen on screen.
  const eyesOn = (x: number, height: number) => {
    const dx = x - (sim.x + MID)
    return {
      ox: Math.abs(dx) < 0.6 ? 0 : Math.sign(dx),
      oy: height > EYE_ROWS + 0.4 ? -1 : height < EYE_ROWS - 0.4 ? 1 : 0,
    }
  }

  // A stalk, of the laser dot or a butterfly: running or edging up, the
  // crouch, the leap, pinning it.
  const stalkView = (v: View, l: Laser): View => {
    const t = sim.t
    switch (l.phase) {
      case 'leap':
        return { ...v, kind: 'run', legs: 2, lift: round(lift) }
      case 'crouch':
        // The rump wiggles, the tail tip twitches.
        return { ...v, kind: 'crouch', pawT: Math.floor(l.pt / 2) % 2, tail: sim.clock % 2 === 0 ? 1 : -1 }
      case 'pin':
        // Looking down at the paws, in front of it.
        return { ...v, kind: 'pin', ox: sim.facing, oy: 1 }
      case 'miss':
      case 'watch':
        return v
      default:
        if (l.isRunning) return { ...v, kind: 'run', legs: t % 4 }
        if (l.isMoving) return { ...v, kind: 'side', turn: 0.6, legs: Math.floor(t / 2) % 4 }
        return v
    }
  }

  const poseView = (v: View): View => {
    const t = sim.t
    switch (sim.pose) {
      case 'bob':
        return { ...v, headDx: BOB[Math.floor(t / 2) % BOB.length] ?? 0 }
      case 'lick':
        return { ...v, headDy: 1, eyes: 'happy', paw: 'lick', pawT: Math.floor(t / 4) % 2 }
      case 'wave':
        return { ...v, paw: 'wave', pawT: Math.floor(t / 2) % 2 }
      case 'walk':
        return { ...v, kind: 'side', turn: 0.6, legs: Math.floor(t / 2) % 4 }
      case 'stand':
        return { ...v, kind: 'side', turn: 0.1 }
      case 'stretch':
      case 'wake': {
        const isBowing = t >= 3 && t < sim.dur - 3
        return { ...v, kind: isBowing ? 'stretch' : 'side', turn: 0.3 }
      }
      case 'yarn': {
        const y = yarnState
        if (!y) return v
        const look = eyesOnBall(y)
        if (y.isMoving) {
          // A thrown ball gets a gallop; following its own batted ball, a walk.
          if (y.isThrown && y.bats === 0) return { ...v, ...look, kind: 'run', legs: t % 4 }
          return { ...v, ...look, kind: 'side', turn: 0.6, legs: Math.floor(t / 2) % 4 }
        }
        const isBatting = y.phase === 'bat' && y.pt >= 2 && y.pt <= 4
        return { ...v, ...look, kind: 'yarn', paw: isBatting ? 'bat' : 'none' }
      }
      case 'peek':
        return peekView(v)
      case 'sleep':
        return {
          ...v,
          kind: 'sleep',
          eyes: 'closed',
          // Curled up, neither the tail nor where the eyes point is drawn:
          // left to change, each would redraw the same picture.
          tail: 0,
          ox: 0,
          oy: 0,
          breath: surface.isMotionReduced ? 0 : Math.floor(sim.clock / 15) % 2,
          isSmiling: petHold > 0,
          isTwitching: twitchT > 0,
        }
      case 'pet': {
        // Head tipped toward the hand, a purring shiver, a slow tail.
        const lean = pointerX === null ? 0 : clampUnit((pointerX - (sim.x + MID)) / 3)
        return {
          ...v,
          eyes: 'happy',
          turn: round(lean * 0.35 * sim.facing),
          headDx: round(lean * 1.5 * sim.facing + (sim.clock % 2)),
          tail: TAIL_SEQ[Math.floor(sim.clock / 6) % TAIL_SEQ.length] ?? 0,
        }
      }
      case 'laser':
        return laser ? stalkView(v, laser) : v
      case 'bug': {
        const f = fly
        if (!hunt || !f) return v
        // Eyes on the butterfly, wherever the pointer is.
        return stalkView({ ...v, ...eyesOn(f.x, f.y) }, hunt)
      }
      case 'type':
        // Eyes down on the screen, paws taking turns, the glow now and then
        // flickering.
        return {
          ...v,
          kind: 'laptop',
          ox: 0,
          oy: 1,
          pawT: Math.floor(t / 2) % 2,
          legs: sim.clock % 23 < 2 ? 1 : 0,
        }
      case 'startle': {
        // Up off the ground with its fur on end, then a shake of the head.
        const isShocked = t < STARTLE_SHOCK
        return {
          ...v,
          eyes: isShocked ? 'shock' : v.eyes,
          isPuffed: isShocked,
          lift: t < 5 ? round(0.5 * Math.sin((Math.PI * t) / 5)) : 0,
          headDx: t >= STARTLE_SHOCK ?(t % 2 === 0 ? 1.5 : -1.5) : 0,
        }
      }
      case 'spin': {
        // Round once, hopping: front, side, back, the other side, front.
        const lift = round(0.35 * Math.abs(Math.sin((Math.PI * t) / 3)))
        switch (Math.min(4, Math.floor(t / 3))) {
          case 1:
            return { ...v, kind: 'side', facing: 1, turn: 0.6, lift, eyes: 'happy' }
          case 2:
            return { ...v, kind: 'back', lift }
          case 3:
            return { ...v, kind: 'side', facing: -1, turn: 0.6, lift, eyes: 'happy' }
          default:
            return { ...v, eyes: 'happy', lift }
        }
      }
      case 'search': {
        // Where did it go? A look one way, the other, and back.
        const look = t < 5 ? -1 : t < 10 ? 1 : -1
        return { ...v, ox: look, oy: 0, turn: round(look * 0.3 * sim.facing) }
      }
      case 'carry':
        return carry
          ? {
              ...v,
              kind: 'hang',
              lift: round(carriedLift(carry)),
              swing: surface.isMotionReduced ? 0 : round(Math.round(carry.a / SWING_STEP) * SWING_STEP),
              // The tip, across the screen from the body's line, as drawn.
              tail:
                sim.facing *
                clamp(Math.round(v.tail * 0.5 + (carry.ta - carry.a) * TAIL_REACH), -TAIL_MAX, TAIL_MAX),
              ox: 0,
              oy: 0,
            }
          : v
      case 'drop':
        return { ...v, kind: t < LET_GO_TICKS ? 'hang' : 'fall', lift: round(fallLift), ox: 0, oy: 0 }
      case 'land':
        return { ...v, kind: 'land', eyes: 'blink', ox: 0, oy: 0 }
      case 'shake': {
        if (t >= SHAKE_FUR_TICKS) return { ...v, eyes: 'happy' }
        // Fur on end, the body swaying one way and the head the other.
        const way = t % 2 === 0 ? 1 : -1
        return {
          ...v,
          x: round(v.x + way * SHAKE_SWAY),
          headDx: -way * SHAKE_HEAD,
          tail: way * 2,
          eyes: 'blink',
          isPuffed: t < SHAKE_FUR_TICKS - 1,
        }
      }
      default:
        return v
    }
  }

  // Bobbing as it flies, still where it rests; wings beating fast in the air,
  // slowly at rest, folded under the paws.
  const flyView = (f: Fly): NonNullable<View['fly']> => {
    const isStill = f.phase === 'perch' || f.phase === 'held' || f.phase === 'caught'
    const y = clamp(f.y + (isStill ? 0 : Math.sin(f.t * 0.6) * 0.25), 0.2, rows() - 0.2)
    const isOpen = f.phase === 'caught' ? false : f.phase === 'perch' ? Math.floor(f.t / 4) % 2 === 0 : f.t % 2 === 0
    return { x: round(f.x - (FLY_W * PW) / 2), y: round(y - (FLY_H * PH) / 2), isOpen }
  }

  // The tick the snow is drawn at. Asleep with nobody near, the snow is the
  // one thing moving, and every tick of it redraws the whole region: then it
  // is shown only every few ticks, the flakes where they would be anyway.
  const snowTick = () => {
    const isIdle = sim.pose === 'sleep' && pointerX === null
    return isIdle ? now - (now % SNOW_IDLE_EVERY) : now
  }

  const view = (): View => {
    const busy = latest.busy
    const y = yarnState
    const base: View = {
      ...INITIAL_VIEW,
      x: round(sim.x),
      facing: sim.facing,
      // Busy and not following the pointer: eyes up on the conversation.
      ox: isLooking() ? sim.ox : 0,
      oy: isLooking() ? sim.oy : busy ? -1 : 0,
      tail: surface.isMotionReduced
        ? 0
        : (TAIL_SEQ[Math.floor(sim.clock / (busy ? 2 : 3)) % TAIL_SEQ.length] ?? 0),
      eyes: sim.blink > 0 ? 'blink' : 'open',
      ball: y ? { x: round(y.ballX), y: round(y.ballY), spin: round(y.spin) } : null,
      dust: dust
        .filter(d => d.age >= 0)
        .map(d => ({ x: round(d.x - (DW * PW) / 2), y: round(d.y), s: d.age })),
      hearts: hearts.map(h => ({
        x: round(h.x + Math.sin(h.phase + h.age * 0.9) * 0.25 - (HW * PW) / 2),
        y: round(h.y),
        s: h.age,
      })),
      dot: laser?.isOn
        ? {
            x: round(clamp(laser.x, 0, surface.columns) - (DOT * PW) / 2),
            y: round(Math.max(0, laser.y - (DOT * PH) / 2)),
            glow: sim.clock % 4 < 2,
          }
        : null,
      fly: fly ? flyView(fly) : null,
      stars: stars.map(st => ({
        x: round(st.x - (STAR * PW) / 2),
        y: round(Math.max(0, st.y - (STAR * PH) / 2)),
        s: st.age,
      })),
      face: faceT,
      // Asked for less motion, the field lies there and nothing falls.
      snow: latest.snow ? (surface.isMotionReduced ? -1 : snowTick()) : null,
    }
    let v = poseView(base)
    // Fed up: the tail lashes side to side.
    if ((sim.pose === 'flick' || flickT > 0) && v.kind !== 'sleep') v = { ...v, tail: sim.clock % 2 === 0 ? 2 : -2 }
    // A click on the cat: a short, pleased squint over whatever it is doing.
    return happyT > 0 && v.eyes !== 'closed' ? { ...v, eyes: 'happy' } : v
  }

  const push = () => {
    const v = view()
    const key = JSON.stringify(v)
    if (key === last) return
    last = key
    shown = v
    surface.setState(v)
  }

  const begin = (pose: Pose, dur: number) => {
    if (pose !== 'yarn') yarnState = null
    if (pose !== 'bug') hunt = null
    if (pose !== 'laser' && pose !== 'bug') lift = 0
    sim.pose = pose
    sim.t = 0
    sim.dur = dur
  }

  const settle = () => {
    begin('sit', 0)
    sim.idle = between(60, 150) * (latest.busy ? 2 : 1)
  }

  const newYarn = (ballX: number, ballY: number, phase: Yarn['phase'], isThrown: boolean): Yarn => ({
    ballX,
    ballY,
    v: 0,
    vy: 0,
    spin: 0,
    bounces: 0,
    bats: 0,
    phase,
    pt: 0,
    isMoving: false,
    isThrown,
  })

  const startYarn = () => {
    const dir: 1 | -1 = sim.x < room() / 2 ? 1 : -1
    sim.facing = dir
    begin('yarn', 0)
    yarnState = newYarn(ballAtPaw(sim.x, dir), 0, 'bat', false)
  }

  // A click on empty space: a ball drops from there and the cat runs for it.
  const throwBall = (px: number, py: number) => {
    const x = clamp(px - (BALL * PW) / 2, 0, ballRoom())
    const height = clamp(rows() - py - (BALL * PH) / 2, 0, Math.max(0, rows() - BALL * PH))
    sim.quiet = 0
    leaveFly()
    begin('yarn', 0)
    yarnState = newYarn(x, height, 'fall', true)
    sim.facing = ballSide(yarnState)
  }

  const walkSomewhere = () => {
    const space = room()
    let target = rand() * space
    if (Math.abs(target - sim.x) < 5) target = sim.x < space / 2 ? space : 0
    sim.target = target
    sim.facing = target > sim.x ? 1 : -1
    begin('walk', 0)
  }

  const next = () => {
    const r = rand()
    const canWalk = room() > 6
    if (latest.busy) {
      // Walking and the yarn ball are equally likely.
      if (r < 0.325 && canWalk) walkSomewhere()
      else if (r < 0.65) startYarn()
      else if (r < 0.825) begin('lick', 32)
      else begin('bob', 24)
      return
    }
    // Walking and the yarn ball are equally likely; the rest, a butterfly
    // among them, share what is left.
    if (r < 0.32 && canWalk) {
      walkSomewhere()
    } else if (r < 0.38) {
      begin('lick', 32)
    } else if (r < 0.44) {
      begin('bob', 24)
    } else if (r < 0.5) {
      sim.facing = rand() < 0.5 ? 1 : -1
      begin('stretch', 26)
    } else if (r < 0.56) {
      begin('peek', 46)
    } else if (r < 0.88) {
      startYarn()
    } else if (r < 0.94 && !fly) {
      startBug()
    } else {
      sim.facing = rand() < 0.5 ? 1 : -1
      begin('stretch', 26)
    }
  }

  const wake = () => {
    sim.quiet = 0
    // It wakes with a stretch, whatever petting was going on as it slept.
    petHold = 0
    strokeTurns = []
    // A butterfly resting on its head takes off.
    leaveFly()
    begin('wake', 22)
  }

  // Gravity and two shrinking bounces in the air; on the ground it rolls on
  // and slows down, bouncing back off the ends.
  const moveBall = (y: Yarn) => {
    if (y.ballY > 0 || y.vy !== 0) {
      y.vy += GRAVITY
      y.ballY -= y.vy
      y.spin += 0.25
      if (y.ballY <= 0) {
        y.ballY = 0
        if (y.bounces < 2 && y.vy > 0.08) {
          y.vy = -y.vy * BOUNCE
          y.bounces++
        } else {
          y.vy = 0
        }
      }
    }
    if (y.phase === 'fall' && y.ballY === 0 && y.vy === 0) {
      // Landed: roll on a little, away from the cat.
      y.phase = 'roll'
      y.v = ROLL * ballSide(y)
    }
    if (y.v !== 0) {
      const hi = ballRoom()
      y.ballX += y.v
      y.spin += y.v * 2.5
      y.v *= 0.86
      if (y.ballX < 0 || y.ballX > hi) {
        y.ballX = clamp(y.ballX, 0, hi)
        y.v = -y.v * 0.5
      }
      if (Math.abs(y.v) < 0.03) y.v = 0
    }
  }

  // The hind feet push off in the gallop's second frame: two puffs kick up
  // behind them, the second a tick later and further back.
  const kickDust = () => {
    const footPx = GALLOP[1]!.feet[1][0]
    const foot = sim.x + (sim.facing === 1 ? footPx : CW - footPx) * PW
    const back = -sim.facing
    dust.push({ x: foot, y: 0, age: 0, drift: 0.12 * back })
    dust.push({ x: foot + 1.1 * back, y: 0.05, age: -1, drift: 0.18 * back })
  }

  // Puffs drift back and up a little, then are gone.
  const stepDust = () => {
    if (dust.length === 0) return
    for (const d of dust) {
      d.age++
      if (d.age > 0) {
        d.x += d.drift
        d.y += 0.04
      }
    }
    dust = dust.filter(d => d.age < DUST_SIZES.length)
  }

  const stepYarn = () => {
    const y = yarnState
    if (!y) return settle()
    moveBall(y)
    if (y.phase === 'bat') {
      y.pt++
      if (y.pt === 3) {
        y.v = 0.55 * sim.facing
        y.bats++
      }
      if (y.pt >= 6) y.phase = 'roll'
      return
    }
    const dir = ballSide(y)
    const want = clamp(catForBall(y.ballX, dir), 0, room())
    const d = want - sim.x
    const step = y.isThrown && y.bats === 0 ? RUN_STEP : WALK_STEP
    if (Math.abs(d) > step) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += step * sim.facing
      y.isMoving = true
      if (step === RUN_STEP && sim.t % 4 === 1) kickDust()
      return
    }
    sim.x = want
    y.isMoving = false
    sim.facing = dir
    if (y.phase === 'fall' || y.v !== 0) return
    if (y.bats >= 3) return settle()
    y.phase = 'bat'
    y.pt = 0
  }

  const startFace = () => {
    if (sim.pose === 'sleep') settle()
    sim.quiet = 0
    dust = []
    hearts = []
    petHold = 0
    laser = null
    press = null
    lift = 0
    fly = null
    hunt = null
    faceT = 0
    askRoom()
  }

  // A heart rises from the top of the head, wherever the head is.
  const addHeart = () => {
    const [ex, ey] = frameOf(shown, surface.isMotionReduced).eye
    hearts.push({
      x: shown.x + ex * PW + (rand() - 0.5) * 1.2,
      y: Math.max(0, (CH - (ey - 9)) * PH),
      age: 0,
      phase: rand() * 6,
    })
  }

  const stepHearts = () => {
    if (hearts.length === 0) return
    for (const h of hearts) {
      h.age++
      h.y += 0.1
    }
    hearts = hearts.filter(h => h.age < HEART_LIFE)
  }

  // The rows the cat needs now, for everything it is up to at once.
  const neededRows = () => {
    const isLeapingAt = (l: Laser | null) => l !== null && (l.phase === 'crouch' || l.phase === 'leap')
    const isLeaping = isLeapingAt(laser) || isLeapingAt(hunt)
    const isHopping = sim.pose === 'startle' || sim.pose === 'spin'
    return rowsFor({
      face: faceT >= 0,
      // Carried or falling, it needs the room above the prompt; so it does
      // while a press or the pointer over it may pick it up.
      carry: carry !== null || sim.pose === 'drop' || grab !== null || readyT > 0,
      // Hearts rise or petting may make more; a leap, a hop, stars.
      tall: hearts.length > 0 || petHold > 0 || isLeaping || isHopping || stars.length > 0,
    })
  }

  // Asks the region for the rows the cat needs: once as the need changes,
  // and again now and then while it is more than the region's own. The
  // region goes back down on its own if the word stops.
  const askRoom = () => {
    const rows = neededRows()
    const isDue = rows > REGION_ROWS && now - askedAt >= RENEW_TICKS
    if (rows === askedRows && !isDue) return
    askedRows = rows
    askedAt = now
    surface.post(ask(rows))
  }

  // Held by the scruff: the scruff at the hand, the feet no lower than the
  // prompt's edge, the head no higher than the region's top.
  // Feet no lower than the prompt's edge, the frame no higher than the region.
  const carriedLift = (c: NonNullable<typeof carry>) =>
    clamp(c.h - (HANG_H - SCRUFF_Y) * PH, 0, Math.max(0, rows() - HANG_H * PH))

  const moveCarried = (px: number, py: number) => {
    if (!carry) return
    carry.x = px
    carry.h = rows() - py
    sim.x = clamp(px - SCRUFF_X * PW, 0, room())
  }

  // Picked up: whatever it was playing at stops, and it hangs from the hand.
  const startCarry = (px: number, py: number) => {
    grab = null
    press = null
    laser = null
    clicks = 0
    clickWait = 0
    happyT = 0
    petHold = 0
    petT = 0
    grumpyT = 0
    flickT = 0
    strokeTurns = []
    lastPx = null
    leaveFly()
    sim.quiet = 0
    sim.blink = 0
    begin('carry', 0)
    carry = { x: px, h: 0, lastX: px, a: 0, va: 0, ta: 0, tva: 0 }
    moveCarried(px, py)
    askRoom()
  }

  // Put down where it is: a little stay before it wanders off again.
  const putDown = () => {
    settle()
    sim.idle = between(...PUT_DOWN_IDLE)
  }

  // Let go: it falls from where it hung, or is simply set down.
  const dropCarry = () => {
    const c = carry
    if (!c) return
    carry = null
    const height = carriedLift(c)
    if (surface.isMotionReduced) return putDown()
    // Set down on the ground: no fall, only the landing.
    if (height <= 0) return begin('land', LAND_TICKS)
    fallLift = height
    fallVy = 0
    begin('drop', 0)
  }

  // The swing: the hand's moves push the feet the other way, and they swing
  // back and settle.
  const stepCarry = () => {
    const c = carry
    if (!c) return settle()
    // A fling counts no more than a brisk move.
    const moved = clamp(c.x - c.lastX, -2, 2)
    c.lastX = c.x
    c.va = clamp(c.va - SWING_PULL * c.a - SWING_DAMP * c.va - SWING_PUSH * moved, -SWING_MAX, SWING_MAX)
    const a = c.a + c.va
    // Out as far as it goes: it stops there and swings back.
    if (Math.abs(a) > SWING_MAX) c.va = 0
    c.a = clamp(a, -SWING_MAX, SWING_MAX)
    // The tail trails the body, and the hand's moves flick it too.
    c.tva = clamp(c.tva - TAIL_PULL * (c.ta - c.a) - TAIL_DAMP * c.tva - TAIL_PUSH * moved, -1, 1)
    const trail = c.ta + c.tva - c.a
    const most = TAIL_MAX / TAIL_REACH
    if (Math.abs(trail) > most) c.tva = 0
    c.ta = c.a + clamp(trail, -most, most)
  }

  // Down, and on landing a puff of dust at each side of its feet.
  const stepDrop = () => {
    if (sim.t <= LET_GO_TICKS) return
    fallVy += FALL
    fallLift -= fallVy
    if (fallLift > 0) return
    fallLift = 0
    for (const side of [-1, 1]) {
      dust.push({ x: sim.x + (27 + side * 6) * PW, y: 0, age: 0, drift: 0.12 * side })
    }
    begin('land', LAND_TICKS)
  }

  // Fed up: off a few columns, away from the hand.
  const walkAway = () => {
    const away: 1 | -1 = pointerX !== null && pointerX > sim.x + MID ? -1 : 1
    let target = clamp(sim.x + away * between(3, 6), 0, room())
    if (Math.abs(target - sim.x) < 1) target = clamp(sim.x - away * between(3, 6), 0, room())
    if (Math.abs(target - sim.x) < 1) return settle()
    sim.target = target
    sim.facing = target > sim.x ? 1 : -1
    begin('walk', 0)
  }

  // A toy it is after: a thrown ball or the laser dot. Nothing else (petting,
  // the wave on a long turn) interrupts that.
  const isPlaying = () => yarnState?.isThrown === true || sim.pose === 'laser'

  // Whether petting reaches the cat now.
  const isHandled = () => sim.pose === 'carry' || sim.pose === 'drop' || sim.pose === 'land' || sim.pose === 'shake'
  const canPet = () => !isPlaying() && !isHandled()

  // Claude at work. Counters seen while the cat could not react are taken as
  // read, so nothing old turns up later.
  const syncWork = () => {
    lastOops = latest.oops
    lastPass = latest.pass
    lastFail = latest.fail
    typingHold = 0
    stars = []
  }

  const startle = () => {
    startleCool = STARTLE_COOL
    begin('startle', STARTLE_TICKS)
  }

  // Before the sleep branch, so counters move on even while it sleeps. What
  // the person is doing with it comes first: those go unremarked, not queued.
  const workStep = () => {
    if (latest.typing > 0) typingHold = TYPING_LINGER
    else if (typingHold > 0) typingHold--
    if (startleCool > 0) startleCool--
    const canReact = !isPlaying() && !NO_REACT.has(sim.pose)
    const isOops = latest.oops > lastOops
    const isPass = latest.pass > lastPass
    const isFail = latest.fail > lastFail
    lastOops = latest.oops
    lastPass = latest.pass
    lastFail = latest.fail
    if (!canReact) return
    // Failing tests always startle; any other error, once in a while.
    if (isFail || (isOops && startleCool === 0)) startle()
    else if (isPass) begin('spin', SPIN_TICKS)
    else if (typingHold > 0 && TYPE_OVER.has(sim.pose) && !(sim.pose === 'yarn' && yarnState?.isThrown)) {
      sim.ox = 0
      sim.oy = 0
      sim.lookHold = 0
      begin('type', 0)
    }
  }

  // Stars thrown off by a happy spin, drifting out and falling back.
  const addStars = () => {
    const height = (CH * PH) / 2 + lift
    for (const dir of [-1, 1]) {
      stars.push({ x: sim.x + MID, y: height, vx: dir * (0.25 + rand() * 0.25), vy: 0.08 + rand() * 0.06, age: 0 })
    }
  }

  const stepStars = () => {
    if (stars.length === 0) return
    for (const st of stars) {
      st.age++
      st.x += st.vx
      st.y = Math.max(0, st.y + st.vy)
      st.vy -= 0.01
    }
    // Off the region's edges, gone.
    const half = (STAR * PW) / 2
    stars = stars.filter(st => st.age < STAR_LIFE && st.x >= half && st.x <= surface.columns - half)
  }

  // Where the fore paws come down, and where the cat stands to bring them
  // down on a spot.
  const pawX = () => sim.x + (sim.facing === 1 ? LASER_PAW : CW - LASER_PAW) * PW
  const catForSpot = (x: number, dir: 1 | -1) => (dir === 1 ? x - LASER_PAW * PW : x - (CW - LASER_PAW) * PW)
  const dotHeight = (py: number) => clamp(rows() - py, 0, rows())

  const newStalk = (x: number, y: number): Laser => ({
    x,
    y,
    isOn: true,
    phase: 'chase',
    pt: 0,
    from: 0,
    to: 0,
    height: 0,
    aim: 0,
    cool: 0,
    isRunning: false,
    isMoving: false,
  })

  const startLaser = (px: number, py: number) => {
    sim.quiet = 0
    petHold = 0
    leaveFly()
    // The ball goes; a sleeping cat is up and after it, no stretch.
    begin('laser', 0)
    laser = newStalk(px, dotHeight(py))
  }

  // Let go: the dot is gone. A leap in the air lands first.
  const endLaser = () => {
    if (laser) laser.isOn = false
  }

  const toSearch = () => {
    laser = null
    lift = 0
    begin('search', SEARCH_TICKS)
  }

  const isOnPaws = (l: Laser) => Math.abs(l.x - pawX()) <= PIN_NEAR && l.y <= GROUND_DOT

  // Leaps, the laser dot's and the butterfly's: up off the crouch toward
  // where the paws should come down, an arc as high as the target needs.
  const beginLeap = (l: Laser, want: number) => {
    l.phase = 'leap'
    l.pt = 0
    l.from = sim.x
    // Forward only: a spot just behind the paws is a leap straight up.
    const reach = clamp(want - sim.x, -LEAP_MAX, LEAP_MAX)
    l.to = Math.sign(reach) === -sim.facing ? sim.x : sim.x + reach
    l.height = l.y <= GROUND_DOT ? 0.5 : clamp(l.y - PAW_ROWS, 0.3, REACH)
  }

  // One tick of a leap; true once it has landed.
  const advanceLeap = (l: Laser): boolean => {
    l.pt++
    const u = Math.min(1, l.pt / LEAP_TICKS)
    sim.x = l.from + (l.to - l.from) * u
    lift = l.height * 4 * u * (1 - u)
    if (u < 1) return false
    lift = 0
    l.cool = LEAP_COOL
    l.pt = 0
    return true
  }

  // Off the side, away from the cat: scared off, or done playing.
  const leaveFly = () => {
    const f = fly
    if (!f || f.phase === 'leave') return
    f.phase = 'leave'
    f.pt = 0
    f.vx = f.x < sim.x + MID ? -1 : 1
  }

  // Where a butterfly rests on a sleeping cat: on top of its head.
  const perchSpot = (): Point => {
    const [ex, ey] = frameOf(shown, surface.isMotionReduced).eye
    return [shown.x + ex * PW, (CH - (ey - 8)) * PH + (FLY_H * PH) / 2]
  }

  const startBug = () => {
    const isFromLeft = rand() < 0.5
    fly = {
      x: isFromLeft ? -1 : surface.columns + 1,
      y: 1.8,
      baseY: 1 + rand() * 1.5,
      vx: isFromLeft ? 1 : -1,
      t: 0,
      phase: 'play',
      pt: 0,
      hover: 0,
      pounces: 0,
      stay: 0,
    }
    begin('bug', 0)
    hunt = newStalk(fly.x, fly.y)
  }

  const startPerch = () => {
    // In from the nearer side, so it is not long on its way.
    const isFromLeft = sim.x + MID < surface.columns / 2
    fly = {
      x: isFromLeft ? -1 : surface.columns + 1,
      y: 2,
      baseY: 2,
      vx: isFromLeft ? 1 : -1,
      t: 0,
      phase: 'toPerch',
      pt: 0,
      hover: 0,
      pounces: 0,
      stay: 0,
    }
  }

  // The butterfly's own flight, every tick it is here, whatever the cat does.
  const stepFly = () => {
    const f = fly
    if (!f) return
    f.t++
    f.pt++
    const catC = sim.x + MID
    switch (f.phase) {
      case 'play': {
        const isFar = Math.abs(f.x - catC) > FLY_FAR
        if (isFar) {
          // Coming in: straight for the cat, quicker.
          f.vx = f.x < catC ? 1 : -1
          f.x += f.vx * FLY_SPEED * 2
        } else if (f.hover > 0) {
          f.hover--
        } else {
          // Round and about the cat, now and then turning or hanging still;
          // dawdling while the cat crouches for it.
          if (rand() < 0.04) f.vx = f.vx === 1 ? -1 : 1
          f.x += f.vx * FLY_SPEED * (hunt?.phase === 'crouch' ? 0.3 : 1)
          if (rand() < 0.02) f.hover = between(5, 10)
        }
        if (rand() < 0.03) f.baseY = 0.6 + rand() * 1.9
        if (Math.abs(f.x - catC) <= FLY_NOTICE && ++f.stay > FLY_STAY) leaveFly()
        break
      }
      case 'dodge':
        f.x += f.vx * FLY_SPEED * 1.5
        f.baseY = 2.6
        if (f.pt >= FLY_DODGE) {
          f.phase = 'play'
          f.pt = 0
          f.baseY = 1 + rand() * 1.5
        }
        break
      case 'held':
        break
      case 'caught':
        if (f.pt >= FLY_HELD) leaveFly()
        break
      case 'toPerch': {
        const [hx, hy] = perchSpot()
        const dx = hx - f.x
        const speed = Math.abs(dx) > FLY_FAR ? FLY_SPEED * 2 : FLY_SPEED
        f.x += Math.sign(dx) * Math.min(Math.abs(dx), speed)
        f.baseY = hy
        if (Math.abs(dx) <= 0.05 && Math.abs(f.y - hy) < 0.15) {
          f.phase = 'perch'
          f.pt = 0
          twitchT = TWITCH_TICKS
        }
        break
      }
      case 'perch': {
        const [hx, hy] = perchSpot()
        f.x = hx
        f.y = hy
        if (f.pt >= FLY_PERCH) leaveFly()
        break
      }
      case 'leave':
        f.x += f.vx * FLY_LEAVE_SPEED
        f.baseY = 2.7
        if (f.x < -1.5 || f.x > surface.columns + 1.5) fly = null
        break
    }
    if (fly && f.phase !== 'held' && f.phase !== 'caught' && f.phase !== 'perch') f.y += (f.baseY - f.y) * 0.12
  }

  // The cat's side of a visit: watch it, edge closer, stalk and leap.
  const stepBug = () => {
    const f = fly
    const l = hunt
    if (!f || !l) {
      hunt = null
      lift = 0
      return settle()
    }
    if (l.cool > 0) l.cool--
    l.isRunning = false
    l.isMoving = false
    l.x = f.x
    l.y = f.y
    const dir: 1 | -1 = f.x >= sim.x + MID ? 1 : -1

    if (l.phase === 'leap') {
      if (!advanceLeap(l)) return
      if (f.phase === 'held') {
        // Caught: under the paws, to slip out in a moment.
        f.phase = 'caught'
        f.pt = 0
        f.x = pawX()
        f.y = 0.2
        l.phase = 'pin'
      } else {
        l.phase = 'miss'
        if (f.pounces >= FLY_POUNCES) leaveFly()
      }
      return
    }
    if (l.phase === 'pin') {
      if (f.phase === 'caught') return
      l.phase = 'watch'
    }
    if (l.phase === 'miss') {
      if (++l.pt < MISS_TICKS) return
      l.phase = 'chase'
    }
    // Leaving, or up out of reach: watch it.
    if (f.phase !== 'play') {
      if (f.phase === 'leave') l.phase = 'watch'
      sim.facing = dir
      return
    }
    l.phase = l.phase === 'watch' ? 'chase' : l.phase
    // Too far off to bother with yet: watch it come.
    if (Math.abs(f.x - (sim.x + MID)) > FLY_NOTICE) {
      sim.facing = dir
      return
    }

    const want = clamp(catForSpot(f.x, dir), 0, room())
    const d = want - sim.x
    const isInReach = f.y <= PAW_ROWS + REACH + 0.3

    if (l.phase === 'crouch') {
      if (Math.abs(want - l.aim) > FLY_AIM || !isInReach) {
        l.phase = 'chase'
      } else {
        if (++l.pt < CROUCH_TICKS) return
        beginLeap(l, want)
        f.pounces++
        // Caught or not is settled as it springs: held still, or darting up.
        if (rand() < FLY_CATCH) {
          f.phase = 'held'
        } else {
          f.phase = 'dodge'
          f.vx = rand() < 0.5 ? -1 : 1
        }
        f.pt = 0
        return
      }
    }
    if (Math.abs(d) <= LEAP_MAX && isInReach && l.cool === 0 && f.pounces < FLY_POUNCES) {
      sim.facing = dir
      l.phase = 'crouch'
      l.pt = 0
      l.aim = want
      return
    }
    // Edge closer, quietly: no running at a butterfly.
    if (Math.abs(d) > 0.3) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += 2 * WALK_STEP * sim.facing
      l.isMoving = true
    } else {
      sim.facing = dir
    }
  }

  const stepLaser = () => {
    const l = laser
    if (!l) return settle()
    if (l.cool > 0) l.cool--
    l.isRunning = false
    l.isMoving = false

    if (l.phase === 'leap') {
      if (!advanceLeap(l)) return
      if (!l.isOn) return toSearch()
      l.phase = isOnPaws(l) ? 'pin' : 'miss'
      return
    }
    if (!l.isOn) return toSearch()
    if (l.phase === 'pin') {
      if (isOnPaws(l)) return
      l.phase = 'chase'
    }
    if (l.phase === 'miss') {
      if (++l.pt < MISS_TICKS) return
      l.phase = 'chase'
    }

    const dir: 1 | -1 = l.x >= sim.x + MID ? 1 : -1
    const want = clamp(catForSpot(l.x, dir), 0, room())
    const d = want - sim.x
    const isInReach = l.y <= PAW_ROWS + REACH + 0.3

    if (l.phase === 'crouch') {
      // Moved well off where it was aimed, or out of reach: after it again.
      if (Math.abs(want - l.aim) > 1.5 || !isInReach) {
        l.phase = 'chase'
      } else {
        if (++l.pt < CROUCH_TICKS) return
        beginLeap(l, want)
        return
      }
    }

    // Far off: run for it, kicking up dust.
    if (Math.abs(d) > LEAP_MAX) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += RUN_STEP * sim.facing
      l.isRunning = true
      if (sim.t % 4 === 1) kickDust()
      return
    }
    // Near and low enough: stalk it.
    if (isInReach && l.cool === 0) {
      sim.facing = dir
      l.phase = 'crouch'
      l.pt = 0
      l.aim = want
      return
    }
    // Near but too high, or just landed: edge under it and watch.
    if (Math.abs(d) > 0.3) {
      sim.facing = d > 0 ? 1 : -1
      sim.x += 2 * WALK_STEP * sim.facing
      l.isMoving = true
    } else {
      sim.facing = dir
    }
  }

  const petStep = () => {
    if (petHold === 0 || !canPet()) return
    if (grumpyT > 0) {
      flickT = 4
      return
    }
    // Waving after a long turn finishes first; then it is petted.
    if (sim.pose !== 'pet' && sim.pose !== 'flick' && sim.pose !== 'wave') {
      begin('pet', 0)
      petT = 0
    }
  }

  // A stroke: the pointer moving over the cat turns back after going far
  // enough one way, across or up and down.
  const stroke = (px: number, py: number) => {
    if (lastPx === null || !isOnCat(px, py)) {
      lastPx = isOnCat(px, py) ? px : null
      lastPy = py
      legX = 0
      legY = 0
      return
    }
    const dx = px - lastPx
    const dy = py - lastPy
    lastPx = px
    lastPy = py
    let isTurn = false
    if (dx !== 0) {
      if (legX === 0 || Math.sign(dx) === Math.sign(legX)) legX += dx
      else {
        isTurn = Math.abs(legX) >= STROKE_X
        legX = dx
      }
    }
    if (dy !== 0) {
      if (legY === 0 || Math.sign(dy) === Math.sign(legY)) legY += dy
      else {
        isTurn = isTurn || Math.abs(legY) >= STROKE_Y
        legY = dy
      }
    }
    if (!isTurn) return
    strokeTurns = [...strokeTurns.filter(t => now - t <= STROKE_WINDOW), now]
    if (strokeTurns.length >= STROKE_TURNS) {
      petHold = PET_HOLD
      sim.quiet = 0
      // Petting it scares a butterfly off.
      leaveFly()
    }
  }

  const blinkStep = () => {
    if (sim.blink > 0) sim.blink--
    else if (--sim.blinkIn <= 0) {
      sim.blink = 2
      sim.blinkIn = between(25, 60)
    }
  }

  // No isWindowFocused gate: clicking the cat moves focus into its own region,
  // which reads as the window losing focus and froze the cat mid-motion.
  const tick = () => {
    now++
    sim.x = Math.min(sim.x, room())
    if (sim.lookHold > 0 && --sim.lookHold === 0) {
      sim.ox = 0
      sim.oy = 0
    }
    if (happyT > 0) happyT--
    if (readyT > 0) readyT--
    if (clickWait > 0 && --clickWait === 0) clicks = 0
    if (faceT >= 0) {
      if (++faceT >= FACE_TICKS) faceT = -1
      syncWork()
      askRoom()
      return push()
    }
    if (surface.isMotionReduced) {
      // Still sat, or held up without a swing.
      if (sim.pose !== 'sit' && !(sim.pose === 'carry' && carry)) settle()
      dust = []
      hearts = []
      petHold = 0
      laser = null
      press = null
      lift = 0
      fly = null
      hunt = null
      syncWork()
      askRoom()
      return push()
    }
    sim.clock++
    sim.t++
    stepDust()
    stepHearts()
    stepFly()
    stepStars()
    if (petHold > 0) petHold--
    if (grumpyT > 0) grumpyT--
    if (flickT > 0) flickT--

    const busy = latest.busy
    const isBusyPlaying = isPlaying()
    if (busy !== wasBusy) {
      wasBusy = busy
      if (busy && sim.pose === 'sleep') wake()
      // Claude starting work sends a butterfly off.
      if (busy) leaveFly()
    }
    workStep()
    if (latest.done !== lastDone) {
      const isNew = latest.done > lastDone
      lastDone = latest.done
      if (isNew && sim.pose !== 'sleep' && sim.pose !== 'wake' && !isBusyPlaying && !isHandled()) {
        sim.facing = 1
        begin('wave', 24)
      }
    }
    sim.quiet = busy || pointerX !== null ? 0 : sim.quiet + 1

    if (sim.pose === 'sleep') {
      // A hand coming near only flicks an ear; petting it, it sleeps on,
      // smiling. A click or Claude starting work wakes it.
      const isNear = pointerX !== null && Math.abs(pointerX - (sim.x + MID)) <= NEAR
      if (isNear && !wasNear) twitchT = TWITCH_TICKS
      else if (twitchT > 0) twitchT--
      wasNear = isNear
      if (petHold > 0 && sim.clock % SLEEP_HEART_EVERY === 0) addHeart()
      // Now and then a butterfly comes to rest on its head.
      if (!fly && !busy && rand() < SLEEP_FLY_CHANCE) startPerch()
      askRoom()
      return push()
    }
    wasNear = false
    twitchT = 0

    if (sim.pose !== 'lick') blinkStep()
    else sim.blink = 0

    petStep()
    switch (sim.pose) {
      case 'pet':
        if (petHold === 0) {
          petT = 0
          settle()
          break
        }
        if (sim.t % HEART_EVERY === 1) addHeart()
        if (++petT >= PET_LONG) {
          petT = 0
          if (rand() >= PURR_ON_CHANCE) {
            grumpyT = GRUMPY_TICKS
            begin('flick', FLICK_TICKS)
          }
        }
        break
      case 'flick':
        if (sim.t >= sim.dur) walkAway()
        break
      case 'sit':
        if (!busy && sim.quiet >= SLEEP_TICKS) begin('sleep', 0)
        else if (--sim.idle <= 0) next()
        break
      case 'walk':
        if (Math.abs(sim.target - sim.x) <= WALK_STEP) {
          sim.x = sim.target
          begin('stand', 10)
        } else {
          sim.x += WALK_STEP * sim.facing
        }
        break
      case 'yarn':
        stepYarn()
        break
      case 'laser':
        stepLaser()
        break
      case 'bug':
        stepBug()
        break
      case 'type':
        if (typingHold === 0) settle()
        break
      case 'spin':
        if (sim.t % 3 === 1) addStars()
        if (sim.t >= sim.dur) settle()
        break
      case 'carry':
        stepCarry()
        break
      case 'drop':
        stepDrop()
        break
      case 'land':
        if (sim.t >= sim.dur) begin('shake', SHAKE_TICKS)
        break
      case 'shake':
        if (sim.t >= sim.dur) putDown()
        break
      default:
        if (sim.t >= sim.dur) settle()
    }
    askRoom()
    push()
  }

  const eyeCell = (): Point => {
    const f = frameOf(shown, surface.isMotionReduced)
    if (f.isFace) {
      const left = clamp(shown.x + MID - (FW * FPW) / 2, 0, Math.max(0, surface.columns - FW * FPW))
      return [left + (f.eye[0] + 0.5) * FPW, rows() - FH * FPH + (f.eye[1] + 0.5) * FPH]
    }
    return [shown.x + (f.dx + f.eye[0] + 0.5) * PW, rows() - f.h * PH - shown.lift + (f.eye[1] + 0.5) * PH]
  }

  const isOnCat = (px: number, py: number): boolean => {
    const { g, res, dx, h } = frameOf(shown, surface.isMotionReduced)
    const cx = Math.floor((px - shown.x - dx * PW) / (PW / res))
    const cy = Math.floor((py - (rows() - h * PH - shown.lift)) / (PH / res))
    // Grid pixels are looked up by whole index, so a fractional res rounds.
    const reach = Math.ceil(3 * res)
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (at(g, x, y)) return true
      }
    }
    return false
  }

  const onDown = (px: number, py: number) => {
    // The easter egg owns every click while it runs.
    if (faceT >= 0) return
    // Empty space: a ball once let go, or the laser dot if it is dragged.
    if (!isOnCat(px, py)) {
      if (!surface.isMotionReduced) press = { x: px, y: py }
      return
    }
    // Dragged, this picks it up; let go where it is, a click.
    grab = { x: px, y: py }
    clicks++
    clickWait = CLICK_WAIT
    if (clicks >= 3) {
      clicks = 0
      clickWait = 0
      happyT = 0
      return startFace()
    }
    if (sim.pose === 'sleep') return wake()
    happyT = HAPPY_TICKS
  }

  surface.onPointer(e => {
    if (e.type === 'leave') {
      sim.lookHold = surface.isMotionReduced ? 1 : 15
      pointerX = null
      lastPx = null
      press = null
      grab = null
      readyT = 0
      endLaser()
      dropCarry()
      askRoom()
      return
    }
    const px = e.fine?.x ?? e.x + 0.5
    const py = e.fine?.y ?? e.y + 0.5
    pointerX = px
    // Over the cat, the region gets ready to carry it.
    if (!carry && faceT < 0 && (e.type === 'move' || e.type === 'enter') && isOnCat(px, py)) {
      readyT = READY_TICKS
      askRoom()
    }
    if (e.type === 'down') onDown(px, py)
    if (e.type === 'move' && carry) {
      moveCarried(px, py)
      return push()
    }
    if (e.type === 'move' && grab && faceT < 0) {
      if (Math.abs(px - grab.x) >= CARRY_X || Math.abs(py - grab.y) >= CARRY_Y) {
        startCarry(px, py)
        return push()
      }
    } else if (e.type === 'move') {
      if (press && (Math.abs(px - press.x) >= DRAG_X || Math.abs(py - press.y) >= DRAG_Y)) {
        press = null
        if (faceT < 0) startLaser(px, py)
      }
      if (laser?.isOn) {
        laser.x = px
        laser.y = dotHeight(py)
      } else if (faceT < 0 && !surface.isMotionReduced) {
        stroke(px, py)
      }
    }
    if (e.type === 'up') {
      if (press && faceT < 0) throwBall(press.x, press.y)
      press = null
      grab = null
      endLaser()
      dropCarry()
    }
    const [ex, ey] = eyeCell()
    const isFace = frameOf(shown, surface.isMotionReduced).isFace
    const dx = (px - ex) / (isFace ? FPW : PW)
    const dy = (py - ey) / (isFace ? FPH : PH)
    const len = Math.hypot(dx, dy)
    sim.lookHold = 0
    sim.ox = len < 4 ? 0 : clampUnit(Math.round((dx / len) * 1.3))
    sim.oy = len < 4 ? 0 : clampUnit(Math.round((dy / len) * 1.3))
    push()
  })

  surface.every(TICK_MS, tick)
  push()
}

// ---------------------------------------------------------------------------
// Drawing.
// ---------------------------------------------------------------------------

// The snow field's boxes, and the rectangles they were drawn from.
let fieldDrawnFrom: Rect[] | null = null
let fieldDrawn: RenderElement[] | null = null

const cat: ClientModule<CatProps, View> = (props, surface) => {
  latest = {
    busy: props.busy === true,
    done: typeof props.done === 'number' ? props.done : 0,
    typing: typeof props.typing === 'number' ? props.typing : 0,
    oops: typeof props.oops === 'number' ? props.oops : 0,
    pass: typeof props.pass === 'number' ? props.pass : 0,
    fail: typeof props.fail === 'number' ? props.fail : 0,
    snow: props.snow === true,
    terrain: typeof props.terrain === 'number' ? props.terrain : 0,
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

  // Snow, back to front: the field, far flakes, the cat, a strip of the field
  // its feet sink into, and near flakes over everything.
  const snow = v.snow ?? null
  const isSnowy = snow !== null && surface.columns > 0
  // The field's pixels, stretched a hair so they end at the region's edge.
  const fieldW = Math.floor((surface.columns / PW) * SNOW_FINE)
  const fieldRows = isSnowy ? snowField(fieldW, latest.terrain, surface.columns) : null
  // Its boxes too, as they only change with the field.
  if (fieldRows !== fieldDrawnFrom) {
    fieldDrawnFrom = fieldRows
    fieldDrawn = fieldRows?.map(r => cell(r, 0, 0, SNOW_MAX * SNOW_FINE, surface.columns / fieldW, PH / SNOW_FINE)) ?? null
  }
  const field = fieldDrawn
  // Not out to the field's ends, where it is thinner than this.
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
  const flakes =
    isSnowy && snow !== null && snow >= 0
      ? snowFlakes(snow, surface.columns, REGION_ROWS, latest.terrain)
      : []
  const flake = (f: Flake) => (
    <Box
      position="absolute"
      left={round(f.x)}
      bottom={round(f.y)}
      width={round(f.size * PW + 0.02)}
      height={round(f.size * PH + 0.02)}
      backgroundColor={COLORS[f.size === 2 ? 'J' : 'I']}
    />
  )
  const far = flakes.filter(f => f.size === 1).map(flake)
  const near = flakes.filter(f => f.size === 2).map(flake)

  if (isFace) {
    const left = clamp(v.x + MID - (FW * FPW) / 2, 0, Math.max(0, surface.columns - FW * FPW))
    return (
      <Box width="100%" height="100%">
        {field}
        {far}
        {rectsOf(g).map(r => cell(r, left, 0, FH, FPW, FPH))}
        {sunk}
        {near}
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
      {field}
      {far}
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
      {near}
    </Box>
  )
}

export default cat
