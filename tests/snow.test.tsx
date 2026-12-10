import { expect, mock, test } from 'claude-code/testing'

import { PH } from '../hooks/geometry'
import { when } from './sky'

const COLUMNS = 120
const ROWS = 3

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: COLUMNS, isWorking: false, view: {} },
} as const

// Snowy conversations begun from 00:00 UTC on 10 December 2026, from an hour
// later and from 00:00 UTC on 28 February 2027; and 00:00 UTC on 1 March 2027
// and 1 July 2026, when it never snows.
const DECEMBER = when('snow', 1796860800000)
const LATER = when('snow', DECEMBER + 3_600_000)
const FEBRUARY = when('snow', 1803772800000)
const MARCH = 1803859200000
const JULY = 1782864000000

// The field; far flakes (and the field's shade); near flakes.
const FIELD = '#d3dfee'
const FAR = '#a9bcd6'
const NEAR = '#c6d5e9'
// The field is eight sprite pixels deep at most: its shade lies below this
// many rows, and a far flake in the air above it.
const FIELD_ROWS = 0.52

type Drawn = { props?: { backgroundColor?: string; left?: number; bottom?: number } }

// What the tests ask of a mounted drawing.
type Mounted = {
  advance: (ms: number) => Promise<void>
  resize: (t: { columns: number; rows: number; in?: string }) => Promise<void>
  setMotionReduced: (isReduced: boolean) => Promise<void>
  findAll: (q: { type: 'Box'; in: string }) => Promise<unknown>
  drawn: (s: { in: string }) => Promise<unknown>
}

const coloured = (all: unknown, ...colours: string[]) =>
  (all as Drawn[]).filter(b => colours.includes(b.props?.backgroundColor ?? ''))
const flakesOf = (all: unknown) => [
  ...coloured(all, NEAR),
  ...coloured(all, FAR).filter(b => (b.props?.bottom ?? 0) > FIELD_ROWS),
]
const places = (all: Drawn[]) => JSON.stringify(all.map(b => [b.props?.left, b.props?.bottom]))

// The cell holds the cat's Client, and in winter the snow's under it.
const CLIENTS = ['cat', 'snow', 'snowman']
const resizeAll = async (ui: Mounted) => {
  for (const key of CLIENTS) await ui.resize({ columns: COLUMNS, rows: ROWS, in: key }).catch(() => undefined)
}
// The snow's boxes; none where the cell holds no snow.
const snowOf = (ui: Mounted) => ui.findAll({ type: 'Box', in: 'snow' }).catch(() => [])

test('in winter the cat sits on a snow field with flakes falling', async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await resizeAll(ui)
  await ui.advance(300)

  const first = await snowOf(ui)
  expect(coloured(first, FIELD).length).toBeGreaterThan(5)
  const flakes = flakesOf(first)
  expect(flakes.length).toBeGreaterThan(5)
  expect(coloured(flakes, NEAR).length).toBeGreaterThan(0)
  expect(coloured(flakes, FAR).length).toBeGreaterThan(0)
  // Every flake is inside the region.
  for (const f of flakes) {
    expect(f.props?.left ?? -1).toBeGreaterThanOrEqual(0)
    expect(f.props?.left ?? 999).toBeLessThan(COLUMNS)
    expect(f.props?.bottom ?? -1).toBeGreaterThanOrEqual(0)
    expect(f.props?.bottom ?? 999).toBeLessThan(ROWS)
  }
  // The cat's feet sink into the field: a strip of it over the cat.
  expect(coloured(await ui.findAll({ type: 'Box', in: 'cat' }), FIELD).length).toBe(1)

  // They fall.
  await ui.advance(1000)
  expect(places(flakesOf(await snowOf(ui)))).not.toBe(places(flakes))
  await ui.unmount()
})

test('asked for less motion, the field stays and nothing falls', async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await resizeAll(ui)
  await ui.setMotionReduced(true)
  await ui.advance(300)
  const all = await snowOf(ui)
  expect(coloured(all, FIELD).length).toBeGreaterThan(5)
  expect(flakesOf(all).length).toBe(0)
  await ui.unmount()
})

for (const [name, now, isSnowy] of [
  ['the end of February', FEBRUARY, true],
  ['the start of March', MARCH, false],
  ['July', JULY, false],
] as const) {
  test(`snow at ${name}: ${isSnowy}`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await resizeAll(ui)
    await ui.advance(300)
    const snow = coloured(await snowOf(ui), FIELD, NEAR)
    const sunk = coloured(await ui.findAll({ type: 'Box', in: 'cat' }), FIELD)
    if (isSnowy) {
      expect(snow.length).toBeGreaterThan(5)
      expect(sunk.length).toBe(1)
    } else {
      expect(snow.length).toBe(0)
      expect(sunk.length).toBe(0)
    }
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
test('asleep with nobody near, the snow falls in steps; a pointer near brings it back to every tick', { timeoutMs: 60_000 }, async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await resizeAll(ui)
  const flakes = async () => places(flakesOf(await snowOf(ui)))

  // Awake, the snow moves every tick.
  await ui.advance(300)
  expect(await changes(ui, 20, flakes)).toBeGreaterThanOrEqual(18)

  await ui.advance(240_000)
  // Asleep: once in four ticks.
  const asleep = await changes(ui, 20, flakes)
  expect(asleep).toBeGreaterThanOrEqual(4)
  expect(asleep).toBeLessThanOrEqual(6)

  // The pointer over the region, away from the cat's end of it.
  await ui.pointer({ type: 'move', x: COLUMNS - 2, y: 1, fine: { x: COLUMNS - 1.5, y: 1.5 }, in: 'cat' })
  await ui.advance(200)
  expect(await changes(ui, 20, flakes)).toBeGreaterThanOrEqual(18)
  await ui.unmount()
})

test('the flakes falling redraw the snow, never the cat', { timeoutMs: 60_000 }, async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await resizeAll(ui)
  await ui.advance(240_000)
  const flakes = async () => places(flakesOf(await snowOf(ui)))
  const cat = async () => JSON.stringify(await ui.drawn({ in: 'cat' }))
  // Asleep: the snow moves, and the cat only breathes, once in 15 ticks.
  expect(await changes(ui, 30, flakes)).toBeGreaterThanOrEqual(6)
  expect(await changes(ui, 30, cat)).toBeLessThanOrEqual(2)
  await ui.unmount()
})

// The field's white crest: where it lies says what shape the field is.
const CREST = '#ffffff'
const crestOf = (all: unknown) =>
  places(coloured(all, CREST).filter(b => (b.props?.bottom ?? 9) <= FIELD_ROWS && (b.props?.left ?? 0) > 20))

const fields: string[] = []
for (const now of [DECEMBER, LATER, DECEMBER]) {
  test(`a conversation started at ${now} has a snow field of its own`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await resizeAll(ui)
    await ui.advance(300)
    const crest = crestOf(await snowOf(ui))
    expect(crest.length).toBeGreaterThan(100)
    fields.push(crest)
    // Another time, another field; the same time, the same field.
    if (fields.length === 2) expect(fields[1]).not.toBe(fields[0])
    if (fields.length === 3) expect(fields[2]).toBe(fields[0])
    await ui.unmount()
  })
}

test('the three snow fields above were all drawn', () => {
  expect(fields.length).toBe(3)
})

// A clear conversation in winter, begun from 00:00 UTC on 10 December 2026.
const THAW = when('clear', 1796860800000)
const topOf = (all: Drawn[]) => Math.max(...all.map(b => (b.props?.bottom ?? 0) + ((b.props as { height?: number })?.height ?? 0)))

test('in a clear winter conversation the snow that fell lies thinner and flatter, none falls, and nothing of it is redrawn', async ($, on) => {
  mock.clock(on, { now: THAW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await resizeAll(ui)
  await ui.advance(300)

  const all = await snowOf(ui)
  expect(coloured(all, FIELD).length).toBeGreaterThan(5)
  // Its crest is three sprite pixels up at least and four and a half at most.
  const top = topOf(coloured(all, CREST))
  expect(top).toBeGreaterThan(3 * PH)
  expect(top).toBeLessThanOrEqual(4.5 * PH + 0.01)
  expect(flakesOf(all).length).toBe(0)
  // The cat's feet sink into it all the same.
  expect(coloured(await ui.findAll({ type: 'Box', in: 'cat' }), FIELD).length).toBe(1)

  const snow = async () => JSON.stringify(await ui.drawn({ in: 'snow' }))
  expect(await changes(ui, 20, snow)).toBe(0)
  expect(flakesOf(await snowOf(ui)).length).toBe(0)
  await ui.unmount()
})

test('while it snows the field lies deeper than the snow a clear sky leaves', async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await resizeAll(ui)
  await ui.advance(300)
  expect(topOf(coloured(await snowOf(ui), CREST))).toBeGreaterThan(4.5 * PH + 0.01)
  await ui.unmount()
})
