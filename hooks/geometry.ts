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
