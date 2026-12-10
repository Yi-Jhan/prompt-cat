import { expect, mock, test } from 'claude-code/testing'

import { COLORS, PRINT_ROWS, PRINT_SHADES, TREE_BOXES } from '../hooks/frame'
import { PH } from '../hooks/geometry'
import { MAX_PRINTS, PRINT_EDGE } from '../hooks/sim'
import { when } from './sky'

// What the cat leaves in the snow and what the snow leaves on the cat, as the
// cat's own Client draws them: its paw prints, and the snow on its head. And
// what the rain leaves on it: the drops that fall from a wet cat.

const COLUMNS = 160
const ROWS = 3

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: COLUMNS, isWorking: false, view: {} },
} as const

// Conversations begun from 00:00 UTC on 10 January 2027: a snowy one and a
// clear one, the snow that fell lying on (no hat on either, so nothing of the
// cat is white but its eyes' shine and the snow on its head); and a clear one
// from 00:00 UTC on 1 July 2026.
const JANUARY = 1799539200000
const SNOWING = when('snow', JANUARY)
const THAW = when('clear', JANUARY)
const JULY = when('clear', 1782864000000)
const JULY_RAIN = when('rain', 1782864000000)

// The engine unmounts a Client whose tree serializes past this.
const TREE_LIMIT = 100_000

type Drawn = { props?: { backgroundColor?: string; left?: number; bottom?: number; width?: number; height?: number } }
type Mounted = {
  advance: (ms: number) => Promise<void>
  resize: (t: { columns: number; rows: number; in?: string }) => Promise<void>
  findAll: (q: { type: 'Box'; in: string }) => Promise<unknown>
}

const resizeAll = async (ui: Mounted) => {
  for (const key of ['cat', 'snow', 'snowman', 'rain']) await ui.resize({ columns: COLUMNS, rows: ROWS, in: key }).catch(() => undefined)
}
const catOf = async (ui: Mounted) => (await ui.findAll({ type: 'Box', in: 'cat' })) as Drawn[]
const SHADES: readonly string[] = PRINT_SHADES
const printsOf = (boxes: Drawn[]) => boxes.filter(b => SHADES.includes(b.props?.backgroundColor ?? ''))

for (const [name, now, isSnowy] of [
  ['while it snows', SNOWING, true],
  ['over the snow a clear winter sky leaves', THAW, true],
  ['in July', JULY, false],
] as const) {
  test(`a gallop ${name} leaves paw prints in the field: ${isSnowy}`, { timeoutMs: 60_000 }, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await resizeAll(ui)
    await ui.advance(500)
    expect(printsOf(await catOf(ui)).length).toBe(0)

    // A ball, far off: a gallop for it the length of the field.
    await ui.pointer({ type: 'down', x: 150, y: 1, fine: { x: 150.5, y: 1.5 }, button: 'left', in: 'cat' })
    await ui.pointer({ type: 'up', x: 150, y: 1, fine: { x: 150.5, y: 1.5 }, button: 'left', in: 'cat' })
    let most = 0
    let mostBoxes = 0
    let mostChars = 0
    const rows = new Set<number>()
    for (let i = 0; i < 80; i++) {
      await ui.advance(100)
      const boxes = await catOf(ui)
      const prints = printsOf(boxes)
      most = Math.max(most, prints.length)
      mostBoxes = Math.max(mostBoxes, boxes.length)
      mostChars = Math.max(mostChars, JSON.stringify(await ui.drawn({ in: 'cat' })).length)
      for (const p of prints) {
        // On the field, clear of its ends, and no higher than it is deep.
        expect(p.props?.left ?? -1).toBeGreaterThan(PRINT_EDGE - 1)
        expect((p.props?.left ?? 999) + (p.props?.width ?? 0)).toBeLessThan(COLUMNS - PRINT_EDGE + 1)
        expect(p.props?.bottom ?? -1).toBeGreaterThanOrEqual(0)
        expect((p.props?.bottom ?? 9) + (p.props?.height ?? 0)).toBeLessThan(2.6 * PH)
        rows.add(p.props?.bottom ?? -1)
      }
    }
    if (isSnowy) {
      // A full trail, the near feet's prints and the far feet's, and no more.
      expect(most).toBe(MAX_PRINTS)
      expect([...rows].sort()).toEqual(PRINT_ROWS.map(r => Math.round(r.y * PH * 1000) / 1000).sort())
    } else {
      expect(most).toBe(0)
    }
    // The boxes and the Box that holds them.
    expect(mostBoxes).toBeLessThanOrEqual(TREE_BOXES)
    expect(mostChars).toBeLessThan(TREE_LIMIT)
    await ui.unmount()
  })
}

for (const [name, now, gathers] of [
  ['while it snows', SNOWING, true],
  ['under a clear winter sky', THAW, false],
] as const) {
  test(`left alone ${name} the cat falls asleep, and snow gathers on its head: ${gathers}`, { timeoutMs: 120_000 }, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await resizeAll(ui)
    // Three minutes to fall asleep, and long enough again for a heap.
    for (let s = 0; s < 300; s++) await ui.advance(1_000)
    const boxes = await catOf(ui)
    // Asleep, its eyes shut: the snow on its head is all of it that is white.
    const white = boxes.filter(b => b.props?.backgroundColor === COLORS.H)
    if (gathers) {
      expect(white.length).toBeGreaterThan(0)
      // On its head: over the field, in the region's usual rows.
      for (const b of white) {
        expect(b.props?.bottom ?? 0).toBeGreaterThan(8 * PH)
        expect((b.props?.bottom ?? 9) + (b.props?.height ?? 0)).toBeLessThan(ROWS)
      }
    } else {
      expect(white.length).toBe(0)
    }
    await ui.unmount()
  })
}

for (const [name, now, drips] of [
  ['in the rain', JULY_RAIN, true],
  ['under a clear sky', JULY, false],
] as const) {
  test(`left alone ${name} for a minute, drops fall from the cat's head, the rain's colour: ${drips}`, { timeoutMs: 120_000 }, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await resizeAll(ui)
    let seen = 0
    let mostBoxes = 0
    for (let i = 0; i < 600; i++) {
      await ui.advance(100)
      const boxes = await catOf(ui)
      mostBoxes = Math.max(mostBoxes, boxes.length)
      // Off its head: well over the ground, where what a gallop kicks up is not.
      const drops = boxes.filter(b => b.props?.backgroundColor === COLORS.I && (b.props?.bottom ?? 0) > 8 * PH)
      for (const b of drops) {
        expect(b.props?.width ?? 9).toBeLessThan(0.4)
        expect((b.props?.bottom ?? 9) + (b.props?.height ?? 0)).toBeLessThan(ROWS)
      }
      seen += drops.length
    }
    if (drips) expect(seen).toBeGreaterThan(10)
    else expect(seen).toBe(0)
    expect(mostBoxes).toBeLessThanOrEqual(TREE_BOXES)
    await ui.unmount()
  })
}
