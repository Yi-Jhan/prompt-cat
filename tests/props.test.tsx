import { expect, mock, test } from 'claude-code/testing'

import { COLORS, TREE_BOXES } from '../hooks/frame'
import { when } from './sky'

const COLUMNS = 200
const ROWS = 3

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: COLUMNS, isWorking: false, view: {} },
} as const

// Conversations begun from 00:00 UTC on 1 July 2026: a clear one (no hat, no
// snow) and a rainy one; and from 00:00 UTC on 10 December 2026, a snowy one
// (hatted).
const JULY = when('clear', 1782864000000)
const RAINY = when('rain', 1782864000000)
const DECEMBER = when('snow', 1796860800000)

// The engine unmounts a Client whose tree serializes past this.
const TREE_LIMIT = 100_000

type Drawn = { props?: { backgroundColor?: string } }

for (const [name, now, puff] of [
  ['in July, over the ground', JULY, COLORS.D],
  ['in December, hatted, over snow', DECEMBER, COLORS.A],
  ['in the rain, over the wet', RAINY, COLORS.I],
] as const) {
  test(`a ball thrown far off ${name}: the puffs it kicks up galloping are smooth, and the drawing stays within its boxes`, { timeoutMs: 60_000 }, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await ui.resize({ columns: COLUMNS, rows: ROWS, in: 'cat' })
    await ui.resize({ columns: COLUMNS, rows: ROWS, in: 'snow' }).catch(() => undefined)
    await ui.resize({ columns: COLUMNS, rows: ROWS, in: 'rain' }).catch(() => undefined)
    await ui.advance(500)

    // A click on empty space, far from the cat: a ball, and a gallop for it.
    await ui.pointer({ type: 'down', x: 180, y: 1, fine: { x: 180.5, y: 1.5 }, button: 'left', in: 'cat' })
    await ui.pointer({ type: 'up', x: 180, y: 1, fine: { x: 180.5, y: 1.5 }, button: 'left', in: 'cat' })

    let mostBoxes = 0
    let mostChars = 0
    let smoothPuffs = 0
    let puffs = 0
    for (let i = 0; i < 80; i++) {
      await ui.advance(100)
      const boxes = (await ui.findAll({ type: 'Box', in: 'cat' })) as Drawn[]
      mostBoxes = Math.max(mostBoxes, boxes.length)
      mostChars = Math.max(mostChars, JSON.stringify(await ui.drawn({ in: 'cat' })).length)
      const colours = boxes.map(b => b.props?.backgroundColor ?? '')
      // A puff's edge: its colour, part-opaque. Nothing else of the cat's drawing is.
      if (colours.some(c => c.startsWith(puff) && c.length === 9)) smoothPuffs++
      if (colours.some(c => c.startsWith(puff) && c.length === 9) || colours.filter(c => c === puff).length > 1) puffs++
    }
    expect(puffs).toBeGreaterThan(0)
    expect(smoothPuffs).toBeGreaterThan(0)
    // The boxes and the Box that holds them.
    expect(mostBoxes).toBeLessThanOrEqual(TREE_BOXES)
    expect(mostChars).toBeLessThan(TREE_LIMIT)
    await ui.unmount()
  })
}
