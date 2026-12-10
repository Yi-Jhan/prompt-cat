import { expect, mock, test } from 'claude-code/testing'

const COLUMNS = 120
const ROWS = 3

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: COLUMNS, isWorking: false, view: {} },
} as const

// 00:00 UTC on 10 December 2026, 28 February 2027, 1 March 2027 and 1 July 2026.
const DECEMBER = 1796860800000
const FEBRUARY = 1803772800000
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

const coloured = (all: unknown, ...colours: string[]) =>
  (all as Drawn[]).filter(b => colours.includes(b.props?.backgroundColor ?? ''))
const flakesOf = (all: unknown) => [
  ...coloured(all, NEAR),
  ...coloured(all, FAR).filter(b => (b.props?.bottom ?? 0) > FIELD_ROWS),
]
const places = (all: Drawn[]) => JSON.stringify(all.map(b => [b.props?.left, b.props?.bottom]))

test('in winter the cat sits on a snow field with flakes falling', async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await ui.resize({ columns: COLUMNS, rows: ROWS })
  await ui.advance(300)

  const first = await ui.findAll({ type: 'Box', in: 'cat' })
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

  // They fall.
  await ui.advance(1000)
  expect(places(flakesOf(await ui.findAll({ type: 'Box', in: 'cat' })))).not.toBe(places(flakes))
  await ui.unmount()
})

test('asked for less motion, the field stays and nothing falls', async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await ui.resize({ columns: COLUMNS, rows: ROWS })
  await ui.setMotionReduced(true)
  await ui.advance(300)
  const all = await ui.findAll({ type: 'Box', in: 'cat' })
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
    await ui.resize({ columns: COLUMNS, rows: ROWS })
    await ui.advance(300)
    const snow = coloured(await ui.findAll({ type: 'Box', in: 'cat' }), FIELD, NEAR)
    if (isSnowy) expect(snow.length).toBeGreaterThan(5)
    else expect(snow.length).toBe(0)
    await ui.unmount()
  })
}

// How many of `steps` ticks moved the flakes.
const moves = async (ui: { advance: (ms: number) => Promise<void>; findAll: (q: { type: 'Box'; in: string }) => Promise<unknown> }, steps: number) => {
  let last = places(flakesOf(await ui.findAll({ type: 'Box', in: 'cat' })))
  let moved = 0
  for (let i = 0; i < steps; i++) {
    await ui.advance(100)
    const now = places(flakesOf(await ui.findAll({ type: 'Box', in: 'cat' })))
    if (now !== last) moved++
    last = now
  }
  return moved
}

// The cat falls asleep after three minutes with nobody about.
test('asleep with nobody near, the snow falls in steps; a pointer near brings it back to every tick', { timeoutMs: 60_000 }, async ($, on) => {
  mock.clock(on, { now: DECEMBER })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await ui.resize({ columns: COLUMNS, rows: ROWS })

  // Awake, the snow moves every tick.
  await ui.advance(300)
  expect(await moves(ui, 20)).toBeGreaterThanOrEqual(18)

  await ui.advance(240_000)
  // Asleep: once in four ticks.
  const asleep = await moves(ui, 20)
  expect(asleep).toBeGreaterThanOrEqual(4)
  expect(asleep).toBeLessThanOrEqual(6)

  // The pointer over the region, away from the cat's end of it.
  await ui.pointer({ type: 'move', x: COLUMNS - 2, y: 1, fine: { x: COLUMNS - 1.5, y: 1.5 } })
  expect(await moves(ui, 20)).toBeGreaterThanOrEqual(18)
  await ui.unmount()
})

// The field's white crest: where it lies says what shape the field is.
const CREST = '#ffffff'
const crestOf = (all: unknown) =>
  places(coloured(all, CREST).filter(b => (b.props?.bottom ?? 9) <= FIELD_ROWS && (b.props?.left ?? 0) > 20))

const fields: string[] = []
for (const now of [DECEMBER, DECEMBER + 3_600_000, DECEMBER]) {
  test(`a conversation started at ${now} has a snow field of its own`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await ui.resize({ columns: COLUMNS, rows: ROWS })
    await ui.advance(300)
    const crest = crestOf(await ui.findAll({ type: 'Box', in: 'cat' }))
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
