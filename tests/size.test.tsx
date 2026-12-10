import { expect, mock, test } from 'claude-code/testing'

import { when } from './sky'

// A snowy conversation, begun from 00:00 UTC on 10 December 2026.
const DECEMBER = when('snow', 1796860800000)

// The engine unmounts a Client whose tree serializes past this, and the cat
// is gone with all it was doing.
const TREE_LIMIT = 100_000

const beside = (columns: number) =>
  ({
    plugin: 'prompt-cat',
    surface: 'desktop',
    component: 'BesidePrompt',
    props: { maxColumns: 0, floatRows: 20, floatColumns: columns, isWorking: false, view: {} },
  }) as const

// The Clients drawn in the cell, by key: in winter the snow lies under the
// cat, and the snowman stands under the snow.
const CLIENTS = ['cat', 'snow', 'snowman']

// Every Client in the cell, at a size; those the cell does not hold are passed by.
const resizeAll = async (ui: { resize: (t: { columns: number; rows: number; in?: string }) => Promise<void> }, columns: number, rows: number) => {
  for (const key of CLIENTS) await ui.resize({ columns, rows, in: key }).catch(() => undefined)
}

// The largest tree any Client drew, or the fault of one that could not draw.
const largest = async (ui: { drawn: (s: { in: string }) => Promise<unknown> }, held: string[]) => {
  let most = 0
  for (const key of held) {
    const size = JSON.stringify(await ui.drawn({ in: key })).length
    most = Math.max(most, size)
  }
  return most
}

for (const columns of [120, 260, 330, 400, 600, 700, 900]) {
  test(`in winter at ${columns} columns, sitting or held up, every Client stays within what the engine draws`, { timeoutMs: 30_000 }, async ($, on) => {
    mock.clock(on, { now: DECEMBER })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(beside(columns))
    await resizeAll(ui, columns, 3)
    // The Clients this cell holds.
    const held: string[] = []
    for (const key of CLIENTS) {
      if (await ui.drawn({ in: key }).then(() => true, () => false)) held.push(key)
    }
    expect(held).toContain('cat')

    let most = 0
    // Sitting, for three seconds.
    for (let i = 0; i < 30; i++) {
      await ui.advance(100)
      most = Math.max(most, await largest(ui, held))
    }
    // Picked up and swung about, for three seconds.
    await ui.pointer({ type: 'down', x: 3, y: 2, fine: { x: 3.5, y: 2.5 }, button: 'left', in: 'cat' })
    await ui.pointer({ type: 'move', x: 4, y: 1, fine: { x: 4.5, y: 1.2 }, in: 'cat' })
    await resizeAll(ui, columns, 7)
    for (let i = 0; i < 30; i++) {
      await ui.pointer({ type: 'move', x: 4 + (i % 5), y: 1, fine: { x: 4.5 + (i % 5), y: 1.2 }, in: 'cat' })
      await ui.advance(100)
      most = Math.max(most, await largest(ui, held))
    }
    expect(most).toBeLessThan(TREE_LIMIT)
    await ui.unmount()
  })
}
