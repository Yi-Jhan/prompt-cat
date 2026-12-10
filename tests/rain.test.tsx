import { expect, mock, test } from 'claude-code/testing'

import { COLORS } from '../hooks/frame'
import { LEAF, PH, PW, leafFoot, leafTop } from '../hooks/geometry'
import { rainAt, roofAt } from '../hooks/rain'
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
  pointer: (e: { type: 'down' | 'up'; x: number; y: number; fine: { x: number; y: number }; button: 'left'; in: string }) => Promise<void>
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

// The cat's leaf (LEAF, geometry.ts), its middle at a column: half its
// width in columns; how high its top edge is at its highest, at its lowest
// over the cat's head, and at its tip; how low its near edge comes over the cat's head, and anywhere; in
// rows.
const OFFS = Array.from({ length: 81 }, (_, i) => (i - 40) / 40)
const HALF = LEAF.rx * PW
const CREST = Math.max(...OFFS.map(leafTop)) * PH
const ENDS = (LEAF.up - LEAF.lean - LEAF.droop) * PH
const OVERHEAD = Math.min(...OFFS.filter(off => Math.abs(off) <= 0.5).map(leafTop)) * PH
const UNDERSIDE = Math.min(...OFFS.filter(off => Math.abs(off) <= 0.45).map(leafFoot)) * PH
const FLOOR = Math.min(...OFFS.map(leafFoot)) * PH

test('with the cat\'s leaf up the rain that comes down on it ends there, a near drop with its splash; the rest falls as it did', () => {
  const columns = 120
  const leaf = 60
  type Wet = ReturnType<typeof rainAt>[number]
  const key = (b: Wet) => [b.x, b.y, b.w, b.h, b.c].join()
  const isUnder = (b: Wet) => Math.abs(b.x - leaf) < 0.4 * HALF
  const isFar = (b: Wet) => Math.abs(b.x - leaf) > HALF + 2
  let reached = 0
  let ended = 0
  let splashes = 0
  for (let t = 0; t < 400; t++) {
    const open = rainAt(t, columns, 3)
    const kept = rainAt(t, columns, 3, leaf)
    const was = new Set(open.map(key))
    // With no leaf, rain falls where its middle would be, down to the ground.
    reached += open.filter(b => isUnder(b) && b.y < UNDERSIDE - 3 * PH).length
    for (const b of kept) {
      // Under the middle of the leaf there is none: what is there is on it,
      // up on its far edge.
      if (isUnder(b)) expect(b.y).toBeGreaterThanOrEqual(OVERHEAD - 1.5 * PH)
      if (was.has(key(b))) continue
      // What is not as it was ends on the leaf, or splashes on it: no lower
      // than its sides, no higher than a splash over its top edge.
      expect(b.y).toBeGreaterThanOrEqual(ENDS - PH)
      expect(b.y).toBeLessThanOrEqual(CREST + 2 * PH)
      expect(Math.abs(b.x - leaf)).toBeLessThan(HALF + 6 * PW)
      ended++
      if (b.h < PH * 1.5) splashes++
    }
    // Away from the leaf, every drop and splash is where it was.
    expect(kept.filter(isFar).map(key)).toEqual(open.filter(isFar).map(key))
  }
  expect(reached).toBeGreaterThan(20)
  expect(ended).toBeGreaterThan(20)
  expect(splashes).toBeGreaterThan(3)
  // No leaf, at -1: the rain is the rain.
  expect(rainAt(7, columns, 3, -1).map(key)).toEqual(rainAt(7, columns, 3).map(key))
})

test('the leaf leans away from its stalk: the rain ends lower on the side the cat faces', () => {
  const mean = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length
  const sides = (facing: 1 | -1) => {
    const roofs = Array.from({ length: 400 }, (_, i) => roofAt(56 + i * 0.02, 60, facing)).filter(r => r >= 0)
    expect(roofs.length).toBeGreaterThan(200)
    return [mean(roofs.slice(0, roofs.length >> 1)), mean(roofs.slice(roofs.length >> 1))] as const
  }
  const [stalk, far] = sides(1)
  expect(stalk - far).toBeGreaterThan(LEAF.lean * PH)
  // Facing left it is the other way round.
  const [low, high] = sides(-1)
  expect(Math.abs(low - far)).toBeLessThan(PH)
  expect(Math.abs(high - stalk)).toBeLessThan(PH)
  // As wide either way, and no leaf at -1.
  expect(roofAt(60, -1)).toBe(-1)
})

test('sat in the rain the cat takes its leaf up, and the rain no longer falls under it', { timeoutMs: 120_000 }, async ($, on) => {
  mock.clock(on, { now: RAINY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(COLUMNS))
  await resizeAll(ui, COLUMNS)
  // The leaf as the cat's Client draws it: the green of it, from where to
  // where, and how low it comes; nothing while none is up.
  const leafOf = async () => {
    const green = (await boxesOf(ui, 'cat')).filter(b => b.props?.backgroundColor === COLORS.g)
    if (green.length === 0) return null
    const left = Math.min(...green.map(b => b.props?.left ?? 999))
    const right = Math.max(...green.map(b => (b.props?.left ?? 0) + (b.props?.width ?? 0)))
    return { left, right, middle: (left + right) / 2, floor: Math.min(...green.map(b => b.props?.bottom ?? 9)) }
  }

  // At first it only sits.
  await ui.advance(500)
  expect(await leafOf()).toBe(null)

  // A ball out in the middle, where the rain falls: it runs there, plays, and
  // sits; and sat a while, its leaf is up over it.
  const press = { x: 60, y: 1, fine: { x: 60.5, y: 1.5 }, button: 'left', in: 'cat' } as const
  await ui.pointer({ type: 'down', ...press })
  await ui.pointer({ type: 'up', ...press })
  let leaf = await leafOf()
  for (let i = 0; i < 900 && !(leaf && leaf.middle > 20 && leaf.right - leaf.left > 2 * HALF - 0.3); i++) {
    await ui.advance(100)
    leaf = await leafOf()
  }
  expect(leaf).not.toBe(null)
  const { middle, floor } = leaf!
  expect(middle).toBeGreaterThan(20)
  expect(Math.abs(floor - FLOOR)).toBeLessThan(2 * PH)

  // Once the rain has been told: none under the leaf, and still some onto it.
  await ui.advance(200)
  let checked = 0
  let above = 0
  for (let i = 0; i < 15; i++) {
    await ui.advance(100)
    const now = await leafOf()
    if (!now || now.right - now.left < 2 * HALF - 0.3) break
    const rain = coloured(await boxesOf(ui, 'rain'))
    const over = rain.filter(b => Math.abs((b.props?.left ?? 999) - middle) < 0.4 * HALF)
    expect(over.filter(b => (b.props?.bottom ?? 9) < UNDERSIDE).length).toBe(0)
    // Its top edge is at the top of the rows the rain has: what comes down
    // on it shows toward its sides, where the edge is lower.
    above += rain.filter(b => Math.abs((b.props?.left ?? 999) - middle) < HALF && (b.props?.bottom ?? 0) >= ENDS - PH).length
    checked++
  }
  expect(checked).toBeGreaterThan(5)
  expect(above).toBeGreaterThan(0)
  await ui.unmount()
})
