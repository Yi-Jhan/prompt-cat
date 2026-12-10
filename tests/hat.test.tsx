import { expect, mock, test } from 'claude-code/testing'

import { COLORS, INITIAL_VIEW, frameOf } from '../hooks/frame'
import type { Kind } from '../hooks/frame'
import { when } from './sky'

const COLUMNS = 120
const ROWS = 3

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: COLUMNS, isWorking: false, view: {} },
} as const

// 00:00 UTC on 1 December 2026, 31 December 2026, 1 January 2027, 30 November 2026 and 1 July 2026.
const DECEMBER_1 = 1796083200000
const DECEMBER_31 = 1798675200000
const JANUARY_1 = 1798761600000
const NOVEMBER_30 = 1795996800000
const JULY = 1782864000000

type Drawn = { props?: { backgroundColor?: string } }

for (const [name, now, isHatted] of [
  ['the first of December', DECEMBER_1, true],
  ['the last of December', DECEMBER_31, true],
  ['the first of January', JANUARY_1, false],
  ['the last of November', NOVEMBER_30, false],
  ['July', JULY, false],
] as const) {
  test(`a Santa hat on ${name}: ${isHatted}`, async ($, on) => {
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    await ui.resize({ columns: COLUMNS, rows: ROWS, in: 'cat' })
    await ui.advance(300)
    const boxes = (await ui.findAll({ type: 'Box', in: 'cat' })) as Drawn[]
    // The hat's felt: no other part of the cat is this red.
    const felt = boxes.filter(b => b.props?.backgroundColor === COLORS.M)
    if (isHatted) expect(felt.length).toBeGreaterThan(3)
    else expect(felt.length).toBe(0)
    await ui.unmount()
  })
}

// The hat goes by the month and not by the sky: December has clear and rainy
// conversations too. Under a clear sky the snow that fell still lies; rain
// leaves none.
for (const [sky, isSnowy] of [['clear', true], ['rain', false]] as const) {
  test(`in a ${sky} conversation in December the cat wears its hat; snow lies about it: ${isSnowy}`, async ($, on) => {
    const now = when(sky, DECEMBER_1)
    expect(now).toBeLessThan(DECEMBER_1 + 86_400_000)
    mock.clock(on, { now })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BESIDE)
    for (const key of ['cat', 'snow', 'snowman', 'rain']) await ui.resize({ columns: COLUMNS, rows: ROWS, in: key }).catch(() => undefined)
    await ui.advance(300)
    const boxes = (await ui.findAll({ type: 'Box', in: 'cat' })) as Drawn[]
    expect(boxes.filter(b => b.props?.backgroundColor === COLORS.M).length).toBeGreaterThan(3)
    // The strip of the field its feet sink into, and the field and the snowman under it.
    const drawnIn = async (key: string) =>
      ((await ui.findAll({ type: 'Box', in: key }).catch(() => [])) as Drawn[]).filter(b => b.props?.backgroundColor !== undefined).length
    expect(boxes.filter(b => b.props?.backgroundColor === COLORS.A).length).toBe(isSnowy ? 1 : 0)
    expect((await drawnIn('snow')) > 0).toBe(isSnowy)
    expect((await drawnIn('snowman')) > 0).toBe(isSnowy)
    expect((await drawnIn('rain')) > 0).toBe(!isSnowy)
    await ui.unmount()
  })
}

// Every pose is listed: a new one does not compile until it is here, and so
// does not go bareheaded in December.
const KINDS: Record<Kind, true> = {
  sit: true,
  side: true,
  run: true,
  crouch: true,
  pin: true,
  stretch: true,
  sleep: true,
  peek: true,
  yarn: true,
  laptop: true,
  back: true,
  hang: true,
  fall: true,
  land: true,
}

const hasFelt = (g: readonly (readonly (string | null)[])[]) => g.some(row => row.includes('M'))
const hasFur = (g: readonly (readonly (string | null)[])[]) => g.some(row => row.includes('U'))

for (const kind of Object.keys(KINDS) as Kind[]) {
  test(`${kind}: wears the hat when it has one, each way round`, () => {
    const right = frameOf({ ...INITIAL_VIEW, kind, hat: true }, false)
    const left = frameOf({ ...INITIAL_VIEW, kind, hat: true, facing: -1 }, false)
    expect(hasFelt(right.g)).toBe(true)
    expect(hasFur(right.g)).toBe(true)
    const outline = (g: typeof right.g) => g.map(row => row.map(c => (c === null ? '.' : '#')).join(''))
    expect(outline(left.g)).toEqual(outline(right.g).map(row => [...row].reverse().join('')))
    const bare = frameOf({ ...INITIAL_VIEW, kind }, false)
    expect(hasFelt(bare.g)).toBe(false)
    expect(hasFur(bare.g)).toBe(false)
  })
}

test('side on, licking, the hat stays on', () => {
  const f = frameOf({ ...INITIAL_VIEW, paw: 'lick', hat: true }, false)
  expect(hasFelt(f.g)).toBe(true)
})

test('startled, the hat stays on', () => {
  const f = frameOf({ ...INITIAL_VIEW, eyes: 'shock', isPuffed: true, hat: true }, false)
  expect(hasFelt(f.g)).toBe(true)
})

// Tick 40 of the big face: risen, and held up.
test('the big face wears the hat, its bobble whole inside the frame', () => {
  const f = frameOf({ ...INITIAL_VIEW, face: 40, hat: true }, false)
  expect(f.isFace).toBe(true)
  expect(hasFelt(f.g)).toBe(true)
  // Fur at the frame's left edge would be a bobble cut off there.
  expect(f.g.some(row => row[0] === 'U')).toBe(false)
  expect(hasFelt(frameOf({ ...INITIAL_VIEW, face: 40 }, false).g)).toBe(false)
})
