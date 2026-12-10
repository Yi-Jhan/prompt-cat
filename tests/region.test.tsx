import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { CARRY_ROWS, FACE_ROWS, LEASE_MS, MAX_ROWS, REGION_ROWS, RENEW_MS, TALL_ROWS, rowsFor, rowsOf } from '../hooks/region'
import { FH, FPH, HANG_H } from '../hooks/frame'
import { PH } from '../hooks/geometry'
import { when } from './sky'

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: 120, isWorking: false, view: {} },
} as const

// A clear conversation, begun from 00:00 UTC on 1 July 2026: the cat alone.
const JULY = when('clear', 1782864000000)

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown }

// The Client's height, as register.tsx drew it.
const clientRows = (tree: unknown): number | undefined => {
  const n = tree as Node
  if (!n || typeof n !== 'object') return undefined
  if (n.type === 'Client') return n.props?.height as number
  const kids = n.props?.children ?? n.children
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const r = clientRows(k)
    if (r !== undefined) return r
  }
  return undefined
}

// ---------------------------------------------------------------------------
// What the cat needs, in rows.
// ---------------------------------------------------------------------------

test('each need has its rows, and nothing needed is the region as it stands', () => {
  expect(rowsFor({ face: false, carry: false, tall: false })).toBe(REGION_ROWS)
  expect(rowsFor({ face: false, carry: false, tall: true })).toBe(TALL_ROWS)
  expect(rowsFor({ face: false, carry: true, tall: false })).toBe(CARRY_ROWS)
  expect(rowsFor({ face: true, carry: false, tall: false })).toBe(FACE_ROWS)
})

test('several needs at once take the most any of them asks', () => {
  expect(rowsFor({ face: false, carry: true, tall: true })).toBe(Math.max(CARRY_ROWS, TALL_ROWS))
  expect(rowsFor({ face: true, carry: true, tall: true })).toBe(Math.max(FACE_ROWS, CARRY_ROWS, TALL_ROWS))
})

test('no need asks for more than the region may take, and the cat asks again within the lease', () => {
  expect(Math.max(TALL_ROWS, CARRY_ROWS, FACE_ROWS)).toBeLessThanOrEqual(MAX_ROWS)
  expect(RENEW_MS).toBeLessThan(LEASE_MS)
})

// The drawings' heights against the rows asked for them: tuning a sprite past
// its rows would cut it off at the region's top.
test('the big face and the cat held up each fit in the rows asked for them', () => {
  expect(FH * FPH).toBeLessThanOrEqual(FACE_ROWS)
  expect(HANG_H * PH).toBeLessThanOrEqual(CARRY_ROWS)
})

test('an ask is read as whole rows within what the region may take', () => {
  expect(rowsOf({ rows: 4 })).toBe(4)
  expect(rowsOf({ rows: 4.4 })).toBe(4)
  expect(rowsOf({ rows: 99 })).toBe(MAX_ROWS)
  expect(rowsOf({ rows: 0 })).toBe(REGION_ROWS)
  expect(rowsOf({ rows: -5 })).toBe(REGION_ROWS)
})

test('anything else is no ask', () => {
  for (const data of [null, undefined, 7, 'rows', [], {}, { rows: '7' }, { rows: Number.NaN }, { tall: true }, { face: true }]) {
    expect(rowsOf(data)).toBe(undefined)
  }
})

// ---------------------------------------------------------------------------
// The lease: asks posted as the cat posts them, the engine's clock moved on
// with the cat's own left where it is, so the cat says nothing of its own.
// ---------------------------------------------------------------------------

const mounted = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) => {
  const clock = mock.clock(on, { now: JULY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  const rows = async () => clientRows(await ui.drawn())
  return { clock, ui, rows }
}

test('the region is held at the rows asked for, and goes back down when the word stops', async ($, on) => {
  const { clock, ui, rows } = await mounted($, on)
  expect(await rows()).toBe(REGION_ROWS)
  await ui.post({ rows: 7 })
  expect(await rows()).toBe(7)
  await clock.advance(LEASE_MS - 100)
  expect(await rows()).toBe(7)
  await clock.advance(200)
  expect(await rows()).toBe(REGION_ROWS)
  await ui.unmount()
})

test('asking again holds the region past the first ask\'s lease', async ($, on) => {
  const { clock, ui, rows } = await mounted($, on)
  await ui.post({ rows: 7 })
  await clock.advance(RENEW_MS)
  await ui.post({ rows: 7 })
  // Past the first ask's lease, within the second's.
  await clock.advance(LEASE_MS - RENEW_MS + 100)
  expect(await rows()).toBe(7)
  await clock.advance(RENEW_MS)
  expect(await rows()).toBe(REGION_ROWS)
  await ui.unmount()
})

test('asking for less brings the region down at once, and an old lease does nothing later', async ($, on) => {
  const { clock, ui, rows } = await mounted($, on)
  await ui.post({ rows: 7 })
  await ui.post({ rows: 4 })
  expect(await rows()).toBe(4)
  await ui.post({ rows: REGION_ROWS })
  expect(await rows()).toBe(REGION_ROWS)
  // Tall again just before the first ask's lease would have run out.
  await clock.advance(LEASE_MS - 500)
  await ui.post({ rows: 4 })
  await clock.advance(1000)
  expect(await rows()).toBe(4)
  await ui.unmount()
})

test('an ask out of bounds is held within them, and what is no ask changes nothing', async ($, on) => {
  const { ui, rows } = await mounted($, on)
  await ui.post({ rows: 99 })
  expect(await rows()).toBe(MAX_ROWS)
  // The words of the cat before this one.
  await ui.post({ tall: false })
  await ui.post({ carry: false })
  await ui.post({ face: false })
  expect(await rows()).toBe(MAX_ROWS)
  await ui.post({ rows: 0 })
  expect(await rows()).toBe(REGION_ROWS)
  await ui.post({ carry: true })
  await ui.post({ rows: '7' })
  expect(await rows()).toBe(REGION_ROWS)
  await ui.unmount()
})

// ---------------------------------------------------------------------------
// Through the cat.
// ---------------------------------------------------------------------------

// Two faces are some nineteen seconds of the cat's time: room to run on a
// busy machine.
test('the big face asked for again soon after the last keeps its room to the end', { timeoutMs: 20_000 }, async ($, on) => {
  const { clock, ui, rows } = await mounted($, on)

  // The cat's clock and the engine's move on together, half a second at a
  // time: finer steps only make the test slow.
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t += 500) {
      const step = Math.min(500, ms - t)
      await ui.advance(step)
      await clock.advance(step)
    }
  }
  // Three clicks on the cat bring the face up.
  const tripleClick = async () => {
    for (let i = 0; i < 3; i++) {
      await ui.pointer({ type: 'down', x: 3, y: 2, fine: { x: 3.5, y: 2.5 }, button: 'left' })
      await ui.pointer({ type: 'up', x: 3, y: 2, fine: { x: 3.5, y: 2.5 }, button: 'left' })
    }
  }

  await run(200)
  expect(await rows()).toBe(REGION_ROWS)

  await tripleClick()
  await run(200)
  expect(await rows()).toBe(FACE_ROWS)
  // The face lasts 8.3 seconds, longer than a lease: the cat asks again.
  await run(8400)
  expect(await rows()).toBe(REGION_ROWS)

  // Again, 9.2 seconds after the first began.
  await run(600)
  await tripleClick()
  await run(200)
  expect(await rows()).toBe(FACE_ROWS)
  // Every second of the second face.
  const seen: (number | undefined)[] = []
  for (let s = 0; s < 7; s++) {
    await run(1000)
    seen.push(await rows())
  }
  expect(seen).toEqual([7, 7, 7, 7, 7, 7, 7])
  await run(1500)
  expect(await rows()).toBe(REGION_ROWS)
  await ui.unmount()
})
