import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { MAX_ROWS, REGION_ROWS } from '../hooks/region'
import { CATCHER, FH, FPH, HANG_H } from '../hooks/frame'
import { PH } from '../hooks/geometry'
import { when } from './sky'

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: 120, isWorking: false, view: {} },
} as const

// Conversations begun from 00:00 UTC on 1 July 2026, the cat alone under a
// clear sky or in the rain, and from 00:00 UTC on 10 January 2027, in the snow.
const JULY = when('clear', 1782864000000)
const RAINY = when('rain', 1782864000000)
const SNOWY = when('snow', 1799539200000)

type Node = { type?: string; key?: unknown; props?: Record<string, unknown>; children?: unknown }

// Every Client's height by its key, as register.tsx drew them.
const clientRows = (tree: unknown, found: Record<string, number> = {}): Record<string, number> => {
  const n = tree as Node
  if (!n || typeof n !== 'object') return found
  if (Array.isArray(n)) {
    for (const k of n) clientRows(k, found)
    return found
  }
  if (n.type === 'Client') found[String(n.key ?? n.props?.key)] = n.props?.height as number
  const kids = n.props?.children ?? n.children
  for (const k of Array.isArray(kids) ? kids : [kids]) clientRows(k, found)
  return found
}

// ---------------------------------------------------------------------------
// The rows.
// ---------------------------------------------------------------------------

// The drawings' heights against the region's: tuning a sprite past its rows
// would cut it off at the region's top.
test('the big face and the cat held up each fit in the region, which is taller than the cat\'s own rows', () => {
  expect(FH * FPH).toBeLessThanOrEqual(MAX_ROWS)
  expect(HANG_H * PH).toBeLessThanOrEqual(MAX_ROWS)
  expect(REGION_ROWS).toBeLessThan(MAX_ROWS)
})

// ---------------------------------------------------------------------------
// The region as the hooks module draws it: the engine's clock moved on with
// the cat's own left where it is, so the cat says nothing of its own.
// ---------------------------------------------------------------------------

const mounted = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], now = JULY) => {
  const clock = mock.clock(on, { now })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  const rows = async () => clientRows(await ui.drawn())
  return { clock, ui, rows }
}

test('the cat\'s region is as tall as it gets from the start, and stays so', async ($, on) => {
  const { clock, ui, rows } = await mounted($, on)
  expect(await rows()).toEqual({ cat: MAX_ROWS })
  await clock.advance(60_000)
  expect(await rows()).toEqual({ cat: MAX_ROWS })
  await ui.unmount()
})

test('what falls is drawn the cat\'s own rows tall, under a region as tall as the cat\'s', async ($, on) => {
  const snowy = await mounted($, on, SNOWY)
  expect(await snowy.rows()).toEqual({ cat: MAX_ROWS, snow: REGION_ROWS, snowman: REGION_ROWS })
  await snowy.ui.unmount()
})

test('the rain is drawn the cat\'s own rows tall', async ($, on) => {
  const rainy = await mounted($, on, RAINY)
  expect(await rainy.rows()).toEqual({ cat: MAX_ROWS, rain: REGION_ROWS })
  await rainy.ui.unmount()
})

test('nothing posted changes the region, not the word of the cat before this one', async ($, on) => {
  const { clock, ui, rows } = await mounted($, on)
  const drawn = JSON.stringify(await ui.drawn())
  for (const data of [{ rows: 3 }, { rows: 4 }, { rows: 99 }, { rows: 7, idle: false, shelter: -1, facing: 1, planted: false, dip: 0 }, { tall: true }, { carry: true }, { face: true }, null, 7, 'rows', []]) {
    await ui.post(data)
    expect(await rows()).toEqual({ cat: MAX_ROWS })
  }
  await clock.advance(10_000)
  expect(JSON.stringify(await ui.drawn())).toBe(drawn)
  await ui.unmount()
})

// ---------------------------------------------------------------------------
// Through the cat.
// ---------------------------------------------------------------------------

type Drawn = { props?: { backgroundColor?: string; left?: number; bottom?: number; width?: number | string; height?: number | string } }

// The pointer coming over the cat was a hitch while the region grew for it:
// the hooks module drew the cell again, and the cat, the snow and the snowman
// were each laid out anew.
test('the pointer over the cat, and the cat picked up and let go: the hooks module draws nothing again', { timeoutMs: 20_000 }, async ($, on) => {
  const { clock, ui } = await mounted($, on, SNOWY)
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t += 500) {
      const step = Math.min(500, ms - t)
      await ui.advance(step, { in: 'cat' })
      await clock.advance(step)
    }
  }
  await run(200)
  const drawn = JSON.stringify(await ui.drawn())
  const same = async () => expect(JSON.stringify(await ui.drawn())).toBe(drawn)
  // The cat sits at the region's foot, its left end.
  const low = MAX_ROWS - 0.5
  const at = (x: number, y: number) => ({ x: Math.floor(x), y: Math.floor(y), fine: { x, y }, in: 'cat' })

  // Over it, and off again.
  await ui.pointer({ type: 'move', ...at(3.5, low) })
  await run(500)
  await same()
  await ui.pointer({ type: 'move', ...at(40.5, low) })
  await run(1500)
  await same()

  // Picked up by the scruff, held high, let go.
  await ui.pointer({ type: 'down', ...at(3.5, low), button: 'left' })
  await ui.pointer({ type: 'move', ...at(4.5, low - 1.3) })
  await run(200)
  expect((await ui.findAll({ type: 'Box', in: 'cat' })).length).toBeGreaterThan(100)
  await ui.pointer({ type: 'move', ...at(6.5, 1.2) })
  await run(500)
  await same()
  await ui.pointer({ type: 'up', ...at(6.5, 1.2), button: 'left' })
  await run(3000)
  await ui.pointer({ type: 'leave', x: 6, y: 1, in: 'cat' })
  await run(8000)
  await same()
  await ui.unmount()
})

test('the cat keeps the pointer in its own rows, and passes it on above them: sat, and held up', async ($, on) => {
  const { ui } = await mounted($, on)
  await ui.advance(200)
  const catchers = async () => ((await ui.findAll({ type: 'Box', in: 'cat' })) as Drawn[]).filter(b => b.props?.backgroundColor === CATCHER)
  const whole = async () => {
    const tree = (await ui.drawn({ in: 'cat' })) as Drawn
    return tree.props
  }
  for (const held of [false, true]) {
    if (held) {
      const low = MAX_ROWS - 0.5
      await ui.pointer({ type: 'down', x: 3, y: Math.floor(low), fine: { x: 3.5, y: low }, button: 'left' })
      await ui.pointer({ type: 'move', x: 4, y: 1, fine: { x: 4.5, y: 1.2 } })
      await ui.advance(200)
    }
    const kept = await catchers()
    expect(kept.length).toBe(1)
    expect(kept[0]!.props).toMatchObject({ left: 0, bottom: 0, width: '100%', height: REGION_ROWS })
    // The Box all of it is drawn in has no background of its own.
    expect((await whole())?.backgroundColor).toBe(undefined)
  }
  await ui.unmount()
})
