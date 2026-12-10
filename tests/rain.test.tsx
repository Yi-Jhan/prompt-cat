import { expect, mock, test } from 'claude-code/testing'

import { COLORS } from '../hooks/frame'
import { PH } from '../hooks/geometry'
import { when } from './sky'

const COLUMNS = 120
const ROWS = 3

const beside = (columns: number) =>
  ({
    plugin: 'prompt-cat',
    surface: 'desktop',
    component: 'BesidePrompt',
    props: { maxColumns: 0, floatRows: 20, floatColumns: columns, isWorking: false, view: {} },
  }) as const

// A rainy conversation and a clear one, begun from 00:00 UTC on 1 July 2026.
const RAINY = when('rain', 1782864000000)
const CLEAR = when('clear', 1782864000000)

// Far drops; near drops and their splashes.
const FAR = '#6f8db8'
const NEAR = '#8fb0dc'
// The engine unmounts a Client whose tree serializes past this.
const TREE_LIMIT = 100_000

type Drawn = { props?: { backgroundColor?: string; left?: number; bottom?: number; width?: number; height?: number } }

// What the tests ask of a mounted drawing.
type Mounted = {
  advance: (ms: number) => Promise<void>
  resize: (t: { columns: number; rows: number; in?: string }) => Promise<void>
  setMotionReduced: (isReduced: boolean) => Promise<void>
  findAll: (q: { type: 'Box'; in: string }) => Promise<unknown>
  drawn: (s: { in: string }) => Promise<unknown>
}

const resizeAll = async (ui: Mounted, columns: number) => {
  for (const key of ['cat', 'rain', 'snow', 'snowman']) await ui.resize({ columns, rows: ROWS, in: key }).catch(() => undefined)
}
// A Client's boxes; none where the cell holds no such Client.
const boxesOf = async (ui: Mounted, key: string) => (await ui.findAll({ type: 'Box', in: key }).catch(() => [])) as Drawn[]
const coloured = (all: Drawn[]) => all.filter(b => b.props?.backgroundColor !== undefined)
// A drop is a streak some sprite pixels long, of one colour; a splash is a sprite pixel high.
const dropsOf = (all: Drawn[]) =>
  all.filter(b => [FAR, NEAR].includes(b.props?.backgroundColor ?? '') && (b.props?.height ?? 0) > PH * 1.5)
const splashesOf = (all: Drawn[]) =>
  all.filter(b => (b.props?.backgroundColor ?? '').startsWith(NEAR) && (b.props?.height ?? 9) < PH * 1.5)
const places = (all: Drawn[]) => JSON.stringify(all.map(b => [b.props?.left, b.props?.bottom]))

test('in a rainy conversation rain falls about the cat: far drops and near ones, every one inside the region, and no snow', async ($, on) => {
  mock.clock(on, { now: RAINY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(COLUMNS))
  await resizeAll(ui, COLUMNS)
  await ui.advance(300)

  const rain = await boxesOf(ui, 'rain')
  const drops = dropsOf(rain)
  expect(drops.length).toBeGreaterThan(10)
  expect(drops.some(b => b.props?.backgroundColor === FAR)).toBe(true)
  expect(drops.some(b => b.props?.backgroundColor === NEAR)).toBe(true)
  // Nothing of the rain is drawn but drops and splashes.
  expect(coloured(rain).length).toBe(drops.length + splashesOf(rain).length)
  for (const b of coloured(rain)) {
    expect(b.props?.left ?? -1).toBeGreaterThanOrEqual(0)
    expect((b.props?.left ?? 999) + (b.props?.width ?? 999)).toBeLessThanOrEqual(COLUMNS)
    expect(b.props?.bottom ?? -1).toBeGreaterThanOrEqual(0)
    expect((b.props?.bottom ?? 999) + (b.props?.height ?? 999)).toBeLessThanOrEqual(ROWS + 0.01)
  }

  // No field, no snowman, and the cat's feet sink into nothing.
  expect((await boxesOf(ui, 'snow')).length).toBe(0)
  expect((await boxesOf(ui, 'snowman')).length).toBe(0)
  expect((await boxesOf(ui, 'cat')).filter(b => b.props?.backgroundColor === COLORS.A).length).toBe(0)

  // They fall.
  await ui.advance(100)
  expect(places(dropsOf(await boxesOf(ui, 'rain')))).not.toBe(places(drops))
  await ui.unmount()
})

test('a near drop lands with a splash, on the ground', async ($, on) => {
  mock.clock(on, { now: RAINY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(COLUMNS))
  await resizeAll(ui, COLUMNS)
  let splashes = 0
  for (let i = 0; i < 30; i++) {
    await ui.advance(100)
    const seen = splashesOf(await boxesOf(ui, 'rain'))
    splashes += seen.length
    // On the ground, or a sprite pixel or two up off it.
    for (const b of seen) expect(b.props?.bottom ?? 9).toBeLessThanOrEqual(PH * 2 + 0.001)
  }
  expect(splashes).toBeGreaterThan(10)
  await ui.unmount()
})

test('in a clear conversation nothing falls', async ($, on) => {
  mock.clock(on, { now: CLEAR })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(COLUMNS))
  await resizeAll(ui, COLUMNS)
  await ui.advance(300)
  expect((await boxesOf(ui, 'rain')).length).toBe(0)
  expect((await boxesOf(ui, 'snow')).length).toBe(0)
  await ui.unmount()
})

test('asked for less motion, no rain is drawn', async ($, on) => {
  mock.clock(on, { now: RAINY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(COLUMNS))
  await resizeAll(ui, COLUMNS)
  await ui.setMotionReduced(true)
  await ui.advance(500)
  expect(coloured(await boxesOf(ui, 'rain')).length).toBe(0)
  await ui.unmount()
})

for (const columns of [60, 330, 900]) {
  test(`a region ${columns} columns wide: the rain stays well within what the engine draws`, async ($, on) => {
    mock.clock(on, { now: RAINY })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(beside(columns))
    await resizeAll(ui, columns)
    let mostChars = 0
    let mostDrops = 0
    for (let i = 0; i < 20; i++) {
      await ui.advance(100)
      mostChars = Math.max(mostChars, JSON.stringify(await ui.drawn({ in: 'rain' })).length)
      mostDrops = Math.max(mostDrops, dropsOf(await boxesOf(ui, 'rain')).length)
    }
    expect(mostDrops).toBeGreaterThan(5)
    expect(mostChars).toBeLessThan(TREE_LIMIT / 2)
    await ui.unmount()
  })
}

// How many of `steps` ticks changed what `look` reads.
const changes = async (ui: Mounted, steps: number, look: () => Promise<string>) => {
  let last = await look()
  let changed = 0
  for (let i = 0; i < steps; i++) {
    await ui.advance(100)
    const now = await look()
    if (now !== last) changed++
    last = now
  }
  return changed
}

// The cat falls asleep after three minutes with nobody about.
test('asleep with nobody near, the rain falls in steps of two ticks, and never redraws the cat', { timeoutMs: 60_000 }, async ($, on) => {
  mock.clock(on, { now: RAINY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(COLUMNS))
  await resizeAll(ui, COLUMNS)
  const rain = async () => places(coloured(await boxesOf(ui, 'rain')))
  const cat = async () => JSON.stringify(await ui.drawn({ in: 'cat' }))

  // Awake, the rain moves every tick.
  await ui.advance(300)
  expect(await changes(ui, 20, rain)).toBeGreaterThanOrEqual(18)

  await ui.advance(240_000)
  // Asleep: once in two ticks, and the cat only breathes, once in 15.
  const asleep = await changes(ui, 20, rain)
  expect(asleep).toBeGreaterThanOrEqual(9)
  expect(asleep).toBeLessThanOrEqual(11)
  expect(await changes(ui, 30, cat)).toBeLessThanOrEqual(2)
  await ui.unmount()
})
