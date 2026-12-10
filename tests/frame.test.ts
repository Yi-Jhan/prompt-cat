import { expect, test } from 'claude-code/testing'

import { INITIAL_VIEW, frameOf } from '../hooks/frame'
import type { Kind } from '../hooks/frame'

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
