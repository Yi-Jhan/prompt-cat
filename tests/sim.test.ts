import { expect, test } from 'claude-code/testing'
import type { ClientPointerType } from 'claude-code'

import type { CatMessage } from '../types'
import type { View } from '../hooks/frame'
import { createCat } from '../hooks/sim'
import type { Pose } from '../hooks/sim'
import { CAT_DEFAULTS } from '../hooks/props'
import type { CatProps } from '../hooks/props'

// The cat's behaviour, run on plain values: no surface, no drawing. Ticks
// are 100 ms of the cat's time and cost next to nothing here, so a test that
// needs it asleep simply waits the three minutes.

const QUIET: CatProps = CAT_DEFAULTS

function aCat(seed?: number) {
  const views: View[] = []
  const told: CatMessage[] = []
  const size = { columns: 120, rows: 3 }
  let props: CatProps = { ...QUIET }
  const cat = createCat({
    size: () => size,
    isMotionReduced: () => false,
    props: () => props,
    show: v => views.push(v),
    tell: m => {
      told.push(m)
      // As the hooks module does: the region takes the rows asked for.
      size.rows = m.rows
    },
    seed,
  })
  const view = () => views[views.length - 1]!
  /** Ticks on, and the poses it was in, each once, in order. */
  const run = (ticks: number) => {
    const poses: Pose[] = []
    for (let i = 0; i < ticks; i++) {
      cat.tick()
      if (poses[poses.length - 1] !== cat.pose()) poses.push(cat.pose())
    }
    return poses
  }
  const pointer = (type: ClientPointerType, x: number, y: number) =>
    cat.pointer({ type, x: Math.floor(x), y: Math.floor(y), fine: { x, y }, button: 'left' })
  const click = (x: number, y: number) => {
    pointer('down', x, y)
    pointer('up', x, y)
  }
  // A spot on the cat's body, measured up from the region's bottom edge.
  const onCat = (up = 0.5): [number, number] => [view().x + 3.5, size.rows - up]
  const setProps = (p: Partial<CatProps>) => {
    props = { ...props, ...p }
  }
  return { cat, views, told, size, view, run, pointer, click, onCat, setProps }
}

test('with nobody about for three minutes it falls asleep, and a click wakes it', () => {
  const c = aCat()
  expect(c.run(1_700)).not.toContain('sleep')
  c.run(600)
  expect(c.cat.pose()).toBe('sleep')
  // Asleep, it says it is idle: the snow may fall in steps.
  expect(c.told[c.told.length - 1]?.idle).toBe(true)

  c.click(...c.onCat(0.4))
  expect(c.cat.pose()).toBe('wake')
  expect(c.run(40)).toContain('wake')
  expect(c.cat.pose()).not.toBe('sleep')
})

test('three quick clicks bring up the big face, and the region grows for it', () => {
  const c = aCat()
  c.run(5)
  for (let i = 0; i < 3; i++) c.click(...c.onCat())
  c.run(1)
  expect(c.view().face).toBeGreaterThanOrEqual(0)
  expect(c.told).toContainEqual({ rows: 7, idle: false })
  // It goes again, and so does the room it took.
  c.run(120)
  expect(c.view().face).toBe(-1)
  expect(c.told[c.told.length - 1]).toEqual({ rows: 3, idle: false })
})

test('a click on empty space drops a ball, and it runs for it', () => {
  const c = aCat()
  c.run(5)
  c.click(90, 1.5)
  expect(c.cat.pose()).toBe('yarn')
  expect(c.view().ball).not.toBeNull()
})

test('a drag from empty space is a laser dot it chases', () => {
  const c = aCat()
  c.run(5)
  c.pointer('down', 60, 1.5)
  c.pointer('move', 62, 1.5)
  expect(c.cat.pose()).toBe('laser')
  c.run(2)
  expect(c.view().dot).not.toBeNull()
  c.pointer('up', 62, 1.5)
  c.run(2)
  expect(c.view().dot).toBeNull()
})

test('dragged by the scruff it is carried; let go up high, it falls, lands, shakes and sits', () => {
  const c = aCat()
  c.run(5)
  const [x, y] = c.onCat()
  c.pointer('down', x, y)
  c.pointer('move', x + 1, y - 0.5)
  expect(c.cat.pose()).toBe('carry')
  expect(c.size.rows).toBe(7)
  // Lifted well up, and let go.
  c.pointer('move', x + 3, 1)
  c.run(5)
  c.pointer('up', x + 3, 1)
  expect(c.cat.pose()).toBe('drop')
  const after = c.run(60)
  expect(after.slice(0, 4)).toEqual(['drop', 'land', 'shake', 'sit'])
})

// Falling, landing or shaking its fur out, a click or a drag on empty space
// does not snatch it out of the air after a ball or a dot.
for (const [what, act] of [
  ['a click', (c: ReturnType<typeof aCat>) => c.click(90, 1.5)],
  ['a drag', (c: ReturnType<typeof aCat>) => (c.pointer('down', 60, 1.5), c.pointer('move', 62, 1.5), c.pointer('up', 62, 1.5))],
] as const) {
  for (const handled of ['drop', 'land', 'shake'] as const) {
    test(`${what} on empty space while it is at ${handled} is let be`, () => {
      const c = aCat()
      c.run(5)
      const [x, y] = c.onCat()
      c.pointer('down', x, y)
      c.pointer('move', x + 1, y - 0.5)
      c.pointer('move', x + 3, 1)
      c.run(5)
      c.pointer('up', x + 3, 1)
      c.pointer('leave', x + 3, 1)
      const seen: Pose[] = [c.cat.pose()]
      for (let i = 0; i < 60 && c.cat.pose() !== handled; i++) c.run(1)
      expect(c.cat.pose()).toBe(handled)
      act(c)
      seen.push(c.cat.pose())
      for (const pose of c.run(60)) if (seen[seen.length - 1] !== pose) seen.push(pose)
      expect(seen).not.toContain('yarn')
      expect(seen).not.toContain('laser')
      expect(seen.slice(-2)).toEqual(['shake', 'sit'])
    })
  }
}

for (const [what, props, pose] of [
  ['an edit running', { typing: true }, 'type'],
  ['a tool failing', { oops: 1 }, 'startle'],
  ['tests failing', { fail: 1 }, 'startle'],
  ['tests passing', { pass: 1 }, 'spin'],
] as const) {
  test(`${what}, it reacts: ${pose}`, () => {
    const c = aCat()
    c.run(5)
    c.setProps(props)
    expect(c.run(3)).toContain(pose)
  })
}

// Held, falling or getting over the fall, Claude's work goes unremarked:
// no laptop, no startle, no spin, from the scruff to sitting down again.
test('carried, dropped, landing and shaking off, it does not react to work', () => {
  const c = aCat()
  c.run(5)
  const [x, y] = c.onCat()
  c.pointer('down', x, y)
  c.pointer('move', x + 1, y - 0.5)
  c.pointer('move', x + 3, 1)
  const seen: Pose[] = [c.cat.pose()]
  const watch = (ticks: number) => {
    for (const pose of c.run(ticks)) if (seen[seen.length - 1] !== pose) seen.push(pose)
  }
  // Carried: an edit, an error.
  c.setProps({ typing: true, oops: 1 })
  watch(5)
  c.setProps({ typing: false })
  c.pointer('up', x + 3, 1)
  c.pointer('leave', x + 3, 1)
  // Falling, landing, shaking off: a test run failing at each.
  let failed = 0
  for (const handled of ['drop', 'land', 'shake'] as const) {
    for (let i = 0; i < 60 && c.cat.pose() !== handled; i++) watch(1)
    c.setProps({ fail: ++failed })
    watch(1)
  }
  watch(20)
  expect(seen.slice(0, 5)).toEqual(['carry', 'drop', 'land', 'shake', 'sit'])
  expect(seen.slice(0, 5)).not.toContain('startle')
})

// Seeds picked for what their butterflies do; another tuning may pick others.
test('a butterfly: it crouches, leaps and catches it under its paws (seed 6)', () => {
  const c = aCat(6)
  const kinds: string[] = []
  let flew = false
  for (let i = 0; i < 400; i++) {
    c.cat.tick()
    if (c.cat.pose() !== 'bug') continue
    flew ||= c.view().fly !== null
    if (kinds[kinds.length - 1] !== c.view().kind) kinds.push(c.view().kind)
  }
  expect(flew).toBe(true)
  // Crouch, the leap (drawn running, off the ground), the pin.
  expect(kinds).toContain('crouch')
  const leap = kinds.indexOf('run')
  expect(leap).toBeGreaterThan(kinds.indexOf('crouch'))
  expect(kinds.indexOf('pin')).toBeGreaterThan(leap)
})

test('a butterfly that gets away every time: three leaps, then it flies off (seed 41)', () => {
  const c = aCat(41)
  const kinds: string[] = []
  let wasBug = false
  let isGone = false
  for (let i = 0; i < 1_500 && !isGone; i++) {
    c.cat.tick()
    if (c.cat.pose() === 'bug') {
      wasBug = true
      if (kinds[kinds.length - 1] !== c.view().kind) kinds.push(c.view().kind)
    }
    isGone = wasBug && c.view().fly === null
  }
  expect(kinds.filter(k => k === 'crouch').length).toBe(3)
  expect(kinds).not.toContain('pin')
  expect(isGone).toBe(true)
})

test('the same seed is the same cat; another seed, another', () => {
  const trace = (seed: number) => {
    const c = aCat(seed)
    c.run(3_000)
    return JSON.stringify(c.views)
  }
  expect(trace(7)).toBe(trace(7))
  expect(trace(8)).not.toBe(trace(7))
})
