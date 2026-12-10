// ---------------------------------------------------------------------------
// What the cat's drawing (cat.tsx) shares with those under it, the snow's
// (snow.tsx), the snowman's (snowman.tsx) and the rain's (rain.tsx): the size
// of a sprite pixel, where the snow field lies, and how a grid of pixels is
// merged into boxes. They are drawn in the same region, one over another, so
// these must agree.
// ---------------------------------------------------------------------------

// A cell's width over its height on screen. The surface does not say, so it
// is measured: about 0.49 in the desktop app (0.4 would be a terminal's).
// Pixels are made square for it; if the cat looks stretched, tune this.
export const CELL_ASPECT = 0.49
// One sprite pixel, in rows and in columns.
export const PH = 0.064
export const PW = PH / CELL_ASPECT

// The region runs a little past the message box on each side, about two
// columns, and the box's corners round off over the next one or two: the
// field stops this many columns in, clear of the corners, and over the next
// ones its banks slope down to nothing.
export const SNOW_EDGE = 3.5
export const SNOW_TAPER = 3
// How far the cat's feet sink into the field, in sprite pixels.
export const SNOW_SINK = 1
// The field, tinted blue so it still reads on a light theme.
export const SNOW_FIELD = '#d3dfee'

// The leaf the cat holds over itself in the rain like an umbrella, in sprite
// pixels: the cat draws it (frame.ts) and says where it is and which way it
// faces (sim.ts), and the rain's drops end on it (rain.tsx). A big leaf, its
// top face tipped toward us, and no neat oval: round and deep on the side
// its stalk is, it leans down across the cat's head and droops to a blunt tip
// on the far side, where the rain runs off; its near edge comes down in lobes,
// and its far one has a fold in it. cx: its middle, from the left of a
// sitting cat's frame, the cat facing right; rx: half its width; ry: half
// its height as it is seen, where it is deepest; up: how high its middle is
// over the ground; lean: how much lower each side is than the one before;
// droop: how much further the tip hangs; tipX, tipUp: under the tip.
export const LEAF = { cx: 26, rx: 22, ry: 5.2, up: 40.4, lean: 3, droop: 4, tipX: 44.6, tipUp: 32.3 } as const
// The line through its middle, and half its height, `off` of the way from its
// middle to a side (-1 the stalk's side, 1 the tip).
// dip: tipped to pour the rain off it, how much lower its tip end is; the
// stalk's end stays where it is.
const leafMid = (off: number, dip = 0) => LEAF.up - LEAF.lean * off - LEAF.droop * Math.pow(Math.max(0, off), 2) - (dip * (off + 1)) / 2
// Narrower toward the tip, and the tip blunt: a rounded end, not a point.
const leafSpan = (off: number) => LEAF.ry * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(off), off > 0 ? 3 : 2))) * (off > 0 ? 1 - 0.35 * off * off : 1)
/** How high the leaf's far edge, its top as it is seen, is over the ground there: a fold in it, toward the stalk. */
export const leafTop = (off: number, dip = 0) => leafMid(off, dip) + leafSpan(off) * (1 - 0.28 * Math.exp(-Math.pow((off + 0.42) / 0.07, 2)))
/** How high its near edge, the lower as it is seen, is over the ground there: three lobes of it. */
export const leafFoot = (off: number, dip = 0) => leafMid(off, dip) - leafSpan(off) * (0.72 + 0.4 * Math.abs(Math.sin(Math.PI * (1.5 * off + 0.25))))

// Tipped to pour off the rain pooled on it, how much lower the leaf's tip
// end is (sprite pixels): not tipped, on its way over or back, and over.
export const LEAF_DIP = [0, 2, 4] as const
/** How much lower the place under its tip is, the leaf's tip end that much lower. */
export const tipDip = (dip: number) => (dip * ((LEAF.tipX - LEAF.cx) / LEAF.rx + 1)) / 2

// The same leaf as the cat sleeps in the rain: stuck in the ground by its
// rump, its stalk standing, and bent over all of the cat, its tip hanging
// past the cat's head. The leaf it held, the other way round and lower. cx:
// its middle, from the left of a sleeping cat's frame, the cat facing right;
// drop: how much lower it is than held up; tipX, tipUp: under its tip.
export const PLANTED = { cx: 25, drop: 6, tipX: 25 - (LEAF.tipX - LEAF.cx), tipUp: LEAF.tipUp - 6 } as const
/** How high the planted leaf's top is over the ground, `off` of the way from its middle to an end (-1 its tip, 1 its stalk). */
export const plantedTop = (off: number) => leafTop(-off, 0) - PLANTED.drop
/** How high its near edge is over the ground there. */
export const plantedFoot = (off: number) => leafFoot(-off, 0) - PLANTED.drop

// What each box runs past its size, so boxes that meet leave no gap where
// their edges are rounded (to 0.001 here, then to the screen's pixels). Kept
// far under a pixel: a box run half a pixel over, as 0.02 of a cell was,
// came out a whole pixel over or none, here and there along an edge.
export const SEAM = 0.004

export const round = (n: number) => Math.round(n * 1000) / 1000
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** A run of one colour, `h` rows of `w` pixels from (x, y). */
export type Run<C> = { x: number; y: number; w: number; h: number; c: C }

/**
 * A grid of pixels as few boxes as runs of one colour make: each row's runs,
 * a run carried down while the rows below repeat it.
 */
export function mergeRuns<C>(g: readonly (readonly (C | null)[])[]): Run<C>[] {
  const open = new Map<string, Run<C>>()
  const out: Run<C>[] = []
  g.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const c = row[x]
      if (c === null || c === undefined) {
        x++
        continue
      }
      let end = x
      while (end + 1 < row.length && row[end + 1] === c) end++
      const key = `${x},${end},${String(c)}`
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
