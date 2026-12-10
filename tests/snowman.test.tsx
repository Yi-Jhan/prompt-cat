import { expect, mock, test } from 'claude-code/testing'

import { COLORS, SNOWMAN_H, SNOWMAN_W, TREE_BOXES, propBoxes, snowman } from '../hooks/frame'
import { PH, PW } from '../hooks/geometry'
import { when } from './sky'

const ROWS = 3

const beside = (columns: number) =>
  ({
    plugin: 'prompt-cat',
    surface: 'desktop',
    component: 'BesidePrompt',
    props: { maxColumns: 0, floatRows: 20, floatColumns: columns, isWorking: false, view: {} },
  }) as const

// Snowy conversations begun from 00:00 UTC on 10 December 2026, from an hour
// later and from 00:00 UTC on 28 February 2027; and 00:00 UTC on 1 March 2027
// and 1 July 2026, when it never snows.
const DECEMBER = when('snow', 1796860800000)
const LATER = when('snow', DECEMBER + 3_600_000)
const FEBRUARY = when('snow', 1803772800000)
// A clear conversation in winter, begun from 00:00 UTC on 10 December 2026:
// the snow that fell lies thinner.
const THAW = when('clear', 1796860800000)
const MARCH = 1803859200000
const JULY = 1782864000000

type Drawn = { props?: { backgroundColor?: string; left?: number; bottom?: number; width?: number; height?: number } }
type Mounted = {
  advance: (ms: number) => Promise<void>
  resize: (t: { columns: number; rows: number; in?: string }) => Promise<void>
  findAll: (q: { type: 'Box'; in: string }) => Promise<unknown>
  drawn: (s: { in: string }) => Promise<unknown>
  unmount: () => Promise<void>
}

// The cell holds the cat's Client, and in winter the snow's and the snowman's under it.
const resizeAll = async (ui: Mounted, columns: number) => {
  for (const key of ['cat', 'snow', 'snowman']) await ui.resize({ columns, rows: ROWS, in: key }).catch(() => undefined)
}
// The snowman's boxes, the Box that holds them aside; none where the cell holds no snowman.
const manOf = async (ui: Mounted) =>
  ((await ui.findAll({ type: 'Box', in: 'snowman' }).catch(() => [])) as Drawn[]).filter(b => b.props?.left !== undefined)
const of = (all: Drawn[], colour: string) => all.filter(b => b.props?.backgroundColor === colour)

// ---------------------------------------------------------------------------
// Its picture.
// ---------------------------------------------------------------------------

test('the snowman: white snow shaded blue, a black hat with a red band, a striped scarf, coal, a carrot and twigs', () => {
  const colours = new Set(propBoxes(snowman(), true).map(r => r.c))
  for (const c of ['H', 'A', 'B', 'M', 'Z', 'Q', 'J', 'V'] as const) expect(colours.has(COLORS[c])).toBe(true)
})

test('the snowman is drawn in the cat\'s pixels, whole inside its box but for its foot, with a line round it', () => {
  const man = snowman()
  const paint = man.picture.paints[0]!
  expect(man.res).toBe(1.5)
  expect([paint[0]!.length, paint.length]).toEqual([SNOWMAN_W * man.res, SNOWMAN_H * man.res])
  // Nothing on the box's top row or its sides: its hat and its arms are not cut off.
  expect(paint[0]!.every(c => c === null)).toBe(true)
  for (const row of paint) expect([row[0], row[row.length - 1]]).toEqual([null, null])
  // Its foot is on the box's bottom edge, to stand in the snow.
  expect(paint[paint.length - 1]!.some(c => c !== null)).toBe(true)
  // The line: part-opaque boxes of its colour, under the rest.
  const smooth = propBoxes(man, false)
  expect(smooth[0]!.c.length).toBe(9)
  expect(smooth[0]!.c.startsWith(COLORS.V)).toBe(true)
})

test('the snowman fits a drawing of its own, smooth', () => {
  expect(propBoxes(snowman(), false).length).toBeLessThanOrEqual(TREE_BOXES - 1)
  expect(propBoxes(snowman(), true).length).toBeLessThan(propBoxes(snowman(), false).length)
})

// ---------------------------------------------------------------------------
// Where and when it stands.
// ---------------------------------------------------------------------------

for (const [name, now, isWinter] of [
  ['December', DECEMBER, true],
  ['a clear conversation in December', THAW, true],
  ['the last of February', FEBRUARY, true],
  ['the first of March', MARCH, false],
  ['July', JULY, false],
] as const) {
  test(`a snowman in ${name}: ${isWinter}`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(beside(120))
    await resizeAll(ui, 120)
    await ui.advance(300)
    const man = await manOf(ui)
    expect(man.length > 0).toBe(isWinter)
    // Its carrot: nothing else drawn is that orange.
    expect(of(man, COLORS.Q).length > 0).toBe(isWinter)
    await ui.unmount()
  })
}

for (const [columns, now, sky] of [
  [60, DECEMBER, 'snowing'],
  [120, DECEMBER, 'snowing'],
  [260, DECEMBER, 'snowing'],
  [600, DECEMBER, 'snowing'],
  [120, THAW, 'clear'],
  [600, THAW, 'clear'],
] as const) {
  test(`at ${columns} columns, ${sky}, the snowman stands whole in the field's right third, short of its end, its foot in the snow`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(beside(columns))
    await resizeAll(ui, columns)
    await ui.advance(300)
    const man = await manOf(ui)
    expect(man.length).toBe(propBoxes(snowman(), false).length)
    const lefts = man.map(b => b.props?.left ?? 0)
    const rights = man.map(b => (b.props?.left ?? 0) + (b.props?.width ?? 0))
    const bottoms = man.map(b => b.props?.bottom ?? 0)
    const tops = man.map(b => (b.props?.bottom ?? 0) + (b.props?.height ?? 0))
    // Its middle is between 0.68 and 0.88 of the way across: its snow, a
    // body some two columns wide, is all right of 0.64 and left of 0.92. All
    // of it is in the region.
    const snow = of(man, COLORS.H)
    expect(Math.min(...snow.map(b => b.props?.left ?? 0))).toBeGreaterThanOrEqual(columns * 0.64)
    expect(Math.max(...snow.map(b => (b.props?.left ?? 0) + (b.props?.width ?? 0)))).toBeLessThanOrEqual(columns * 0.92)
    expect(Math.min(...lefts)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...rights)).toBeLessThanOrEqual(columns)
    expect(Math.max(...rights) - Math.min(...lefts)).toBeLessThanOrEqual(SNOWMAN_W * PW + 0.01)
    expect(Math.min(...bottoms)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...tops)).toBeLessThanOrEqual(ROWS)
    // Its foot is under the field's top there: the field's white crest lies over it.
    const from = Math.min(...snow.map(b => b.props?.left ?? 0))
    const to = Math.max(...snow.map(b => (b.props?.left ?? 0) + (b.props?.width ?? 0)))
    const field = ((await ui.findAll({ type: 'Box', in: 'snow' })) as Drawn[]).filter(
      b => b.props?.backgroundColor === '#ffffff' && (b.props?.left ?? 0) < to && (b.props?.left ?? 0) + (b.props?.width ?? 0) > from,
    )
    const crest = Math.max(...field.map(b => (b.props?.bottom ?? 0) + (b.props?.height ?? 0)))
    expect(Math.min(...bottoms)).toBeLessThan(crest - 2 * PH)
    await ui.unmount()
  })
}

test('a region too narrow for a cat and a snowman has no snowman', async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(20))
  await resizeAll(ui, 20)
  await ui.advance(300)
  expect((await manOf(ui)).length).toBe(0)
  await ui.unmount()
})

const stands: string[] = []
for (const now of [DECEMBER, LATER, DECEMBER]) {
  test(`a conversation started at ${now} has its snowman somewhere of its own`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(beside(260))
    await resizeAll(ui, 260)
    await ui.advance(300)
    stands.push(JSON.stringify((await manOf(ui)).map(b => [b.props?.left, b.props?.bottom])))
    // Another time, another place; the same time, the same place.
    if (stands.length === 2) expect(stands[1]).not.toBe(stands[0])
    if (stands.length === 3) expect(stands[2]).toBe(stands[0])
    await ui.unmount()
  })
}

test('the flakes falling never redraw the snowman', { timeoutMs: 60_000 }, async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(beside(120))
  await resizeAll(ui, 120)
  await ui.advance(300)
  const first = JSON.stringify(await ui.drawn({ in: 'snowman' }))
  const snow = JSON.stringify(await ui.drawn({ in: 'snow' }))
  await ui.advance(3000)
  expect(JSON.stringify(await ui.drawn({ in: 'snow' }))).not.toBe(snow)
  expect(JSON.stringify(await ui.drawn({ in: 'snowman' }))).toBe(first)
  await ui.unmount()
})

// ---------------------------------------------------------------------------
// Its place is its own: not drawn with the lot the sky is.
// ---------------------------------------------------------------------------

// How far along its stretch, 0.68 to 0.88 of the way across, each snowman of
// a dozen snowy conversations stood, and of a dozen clear winter ones.
const WIDE = 260
const along: Record<'snow' | 'clear', number[]> = { snow: [], clear: [] }
for (const sky of ['snow', 'clear'] as const) {
  for (let i = 0; i < 12; i++) {
    test(`where the snowman stands in ${sky} conversation ${i + 1}`, async ($, on) => {
      mock.clock(on, { now: when(sky, 1796860800000 + i * 3_600_000) })
      on('session.start', (_, e) => ({ cwd: e.cwd }))
      await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
      const ui = await $.ui.mount(beside(WIDE))
      await resizeAll(ui, WIDE)
      await ui.advance(300)
      const body = of(await manOf(ui), COLORS.H)
      const left = Math.min(...body.map(b => b.props?.left ?? 0))
      const right = Math.max(...body.map(b => (b.props?.left ?? 0) + (b.props?.width ?? 0)))
      along[sky].push(((left + right) / 2 - WIDE * 0.68) / (WIDE * 0.2))
      await ui.unmount()
    })
  }
}

test('whatever the sky, the snowman may stand anywhere along its stretch', () => {
  // The sky is snowy on the lower six tenths of its lot and clear in winter
  // on the upper quarter: drawn with the same lot, a snowman stood in the
  // left of its stretch whenever it snowed and at its right end in the thaw.
  expect(along.snow.length).toBe(12)
  expect(along.clear.length).toBe(12)
  expect(Math.max(...along.snow)).toBeGreaterThan(0.7)
  expect(Math.min(...along.clear)).toBeLessThan(0.6)
})
