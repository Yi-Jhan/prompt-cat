import { expect, test } from 'claude-code/testing'
import type { ClientPointerType } from 'claude-code'

import type { CatMessage } from '../types'
import type { View } from '../hooks/frame'
import { CAP_STAGES } from '../hooks/frame'
import {
  CAP_AT,
  CAP_HOLD,
  DRIP_EVERY,
  DRIP_OUT,
  MAX_PRINTS,
  PRINT_EDGE,
  PRINT_FILL,
  PRINT_THIN,
  SHED_FLING,
  SHED_TICKS,
  SOAKED,
  SPRAY,
  STRIDE,
  WET_AT,
  createCat,
} from '../hooks/sim'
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

// ---------------------------------------------------------------------------
// Snow: the paw prints it leaves in the field, and what gathers on its head.
// ---------------------------------------------------------------------------

const EDGE = PRINT_EDGE - 0.001

/** Ticks on until it is in a pose; whether it came to it within so many. */
const until = (c: ReturnType<typeof aCat>, pose: Pose, most = 6_000) => {
  for (let i = 0; i < most && c.cat.pose() !== pose; i++) c.cat.tick()
  return c.cat.pose() === pose
}

// How far filled in a print is by its turn to go alone: the last of a full trail.
const byTurn = (newer: number) => (newer >= MAX_PRINTS - PRINT_THIN ? 2 : newer >= MAX_PRINTS - 2 * PRINT_THIN ? 1 : 0)

test('walking over snow it leaves paw prints behind it, a near foot and a far foot by turns; over bare ground, none', () => {
  const c = aCat()
  c.setProps({ snow: true })
  expect(until(c, 'walk')).toBe(true)
  const before = c.view().prints.length
  c.run(24)
  const { prints, x } = c.view()
  expect(prints.length).toBeGreaterThanOrEqual(before + 3)
  const walked = prints.slice(-3)
  // By turns, a stride apart, on the field and none ahead of its fore feet.
  expect(walked[0]!.row).not.toBe(walked[1]!.row)
  expect(walked[1]!.row).not.toBe(walked[2]!.row)
  expect(Math.abs(Math.abs(walked[2]!.x - walked[1]!.x) - STRIDE)).toBeLessThan(0.25)
  for (const p of prints) {
    expect(p.x).toBeGreaterThan(EDGE)
    expect(p.x).toBeLessThan(c.size.columns - EDGE)
    expect(p.x).toBeLessThan(x + 8)
  }

  // The same cat over bare ground: the same walk, and nothing left behind.
  const bare = aCat()
  expect(until(bare, 'walk')).toBe(true)
  bare.run(24)
  expect(bare.view().x).toBe(x)
  expect(bare.views.every(v => v.prints.length === 0)).toBe(true)
})

test('galloping over snow it leaves prints in pairs, and a long trail is only its last, thinning out behind', () => {
  const c = aCat()
  c.setProps({ snow: true })
  c.run(5)
  c.click(110, 1.5)
  c.run(10)
  expect(c.view().kind).toBe('run')
  const first = c.view().prints
  expect(first.length).toBeGreaterThanOrEqual(4)
  // A pair: a far foot's and a near foot's, three sprite pixels apart.
  expect(first[0]!.row).toBe(1)
  expect(first[1]!.row).toBe(0)
  expect(Math.abs(first[1]!.x - first[0]!.x)).toBeLessThan(0.5)

  c.run(50)
  const trail = c.view().prints
  expect(trail.length).toBe(MAX_PRINTS)
  expect(c.views.every(v => v.prints.length <= MAX_PRINTS)).toBe(true)
  // Oldest first: the newest fresh, the oldest nearly gone.
  expect(trail[trail.length - 1]!.s).toBe(0)
  expect(trail[0]!.s).toBe(2)
  expect(trail.map(p => p.s)).toEqual(trail.map((_, i) => byTurn(trail.length - 1 - i)))
})

test('let go from up high it lands on all four feet, and over snow leaves the four prints', () => {
  const c = aCat()
  c.setProps({ snow: true })
  c.run(5)
  c.click(60, 1.5)
  c.run(30)
  const [x, y] = c.onCat()
  c.pointer('down', x, y)
  c.pointer('move', x + 1, y - 0.5)
  expect(c.cat.pose()).toBe('carry')
  c.pointer('move', 80, 1)
  c.run(5)
  const before = c.view().prints.length
  // Carried, it leaves none.
  expect(c.view().prints.filter(p => p.x > 70).length).toBe(0)
  c.pointer('up', 80, 1)
  c.pointer('leave', 80, 1)
  expect(until(c, 'land', 60)).toBe(true)
  const landed = c.view().prints.filter(p => p.x > 70)
  expect(landed.length).toBe(4)
  expect(landed.filter(p => p.row === 0).length).toBe(2)
  expect(c.view().prints.length).toBeLessThanOrEqual(Math.min(MAX_PRINTS, before + 4))
})

for (const [sky, thaw] of [['while it snows', false], ['under a clear sky', true]] as const) {
  test(`${sky}, prints fill in and are gone: ${!thaw}`, () => {
    const c = aCat()
    c.setProps({ snow: true, thaw })
    c.run(5)
    c.click(110, 1.5)
    c.pointer('leave', 110, 1.5)
    c.run(60)
    expect(c.view().prints.length).toBe(MAX_PRINTS)
    // Left alone it falls asleep, and walks no more.
    c.run(4_000)
    expect(c.cat.pose()).toBe('sleep')
    const asleep = c.view().prints
    c.run(PRINT_FILL[2] + 1)
    if (thaw) {
      // Nothing fills them: they lie as they were, the newest still fresh.
      expect(asleep.length).toBeGreaterThan(0)
      expect(c.view().prints).toEqual(asleep)
      expect(c.views.every(v => v.prints.every((p, i) => p.s === byTurn(v.prints.length - 1 - i)))).toBe(true)
    } else {
      expect(c.view().prints).toEqual([])
      // On their way they were fainter than their turn alone made them.
      expect(c.views.some(v => v.prints.some((p, i) => p.s > byTurn(v.prints.length - 1 - i)))).toBe(true)
    }
  })
}

test('asleep while it snows, snow gathers on its head: a dusting, a mound, a heap; woken, it falls off in clumps', () => {
  const c = aCat()
  c.setProps({ snow: true })
  expect(until(c, 'sleep')).toBe(true)
  const from = c.views.length
  c.run(CAP_AT[2] + 5)
  expect(c.view().kind).toBe('sleep')
  expect(c.view().cap).toBe(CAP_STAGES)
  // It only grows as it sleeps, a stage at a time.
  const stages = c.views.slice(from).map(v => v.cap)
  expect(stages.every((s, i) => i === 0 || s === stages[i - 1] || s === stages[i - 1]! + 1)).toBe(true)
  expect(c.views.slice(from).every(v => v.clumps.length === 0)).toBe(true)

  // A click: it wakes with a stretch, head down, and the snow is off.
  const woke = c.views.length
  c.click(...c.onCat(0.4))
  expect(c.cat.pose()).toBe('wake')
  c.run(8)
  expect(c.view().kind).toBe('stretch')
  expect(c.view().cap).toBe(0)
  const falling = c.views.slice(woke).filter(v => v.clumps.length > 0)
  expect(falling[0]!.clumps.length).toBe(CAP_STAGES + 1)
  // Drawn bowed, it never has snow on its head.
  expect(c.views.every(v => v.cap === 0 || v.kind !== 'stretch')).toBe(true)
  // The clumps fall, and are gone at the field.
  const heights = falling.map(v => Math.max(...v.clumps.map(k => k.y)))
  expect(heights[heights.length - 1]!).toBeLessThan(heights[0]!)
  c.run(30)
  expect(c.view().clumps).toEqual([])
})

for (const [sky, props] of [
  ['under a clear winter sky', { snow: true, thaw: true }],
  ['in the rain', { rain: true }],
  ['out of winter', {}],
] as const) {
  test(`${sky} nothing gathers on its head, asleep or awake`, () => {
    const c = aCat()
    c.setProps(props)
    expect(until(c, 'sleep')).toBe(true)
    c.run(CAP_AT[2] + 5)
    // In the rain drops fall from it, and they are not snow.
    expect(c.views.every(v => v.cap === 0 && (sky === 'in the rain' || v.clumps.length === 0))).toBe(true)
  })
}

test('snow on its head stays through a walk and is off at a gallop; the cat is the same cat for it', () => {
  const c = aCat()
  c.setProps({ snow: true })
  const dry = aCat()
  let walkedCapped = false
  for (let i = 0; i < 6_000; i++) {
    c.cat.tick()
    dry.cat.tick()
    walkedCapped ||= c.cat.pose() === 'walk' && c.view().cap > 0
  }
  expect(walkedCapped).toBe(true)
  // Its snow and its prints change nothing of what it does.
  expect(c.cat.pose()).toBe(dry.cat.pose())
  expect(c.view().x).toBe(dry.view().x)
  // Never on a head that is down, turned away, in the air or behind the prompt.
  const bare = new Set(['run', 'pin', 'stretch', 'peek', 'back', 'hang', 'fall', 'land'])
  expect(c.views.every(v => v.cap === 0 || (!bare.has(v.kind) && v.lift === 0 && v.sink === 0 && !v.isPuffed))).toBe(true)
  // Capped again, a ball: it gallops off and the snow stays behind.
  expect(until(c, 'sleep')).toBe(true)
  c.run(CAP_AT[0] + 5)
  expect(c.view().cap).toBeGreaterThan(0)
  c.click(110, 1.5)
  c.run(3)
  expect(c.view().kind).toBe('run')
  expect(c.view().cap).toBe(0)
  expect(c.view().clumps.length).toBeGreaterThan(0)
})

// Claude at work, nobody playing with it: the cat sits long enough to be
// snowed under.
const snowedUnder = () => {
  const c = aCat()
  c.setProps({ snow: true, busy: true })
  return c
}

test('snowed under, it shakes the heap off its head: on for the first shakes, then flung out to both sides', () => {
  const c = snowedUnder()
  // Tick by tick, the pose and how it was drawn: views come only as it changes.
  const ticks: { pose: Pose; v: View }[] = []
  const step = (n: number) => {
    for (let i = 0; i < n; i++) {
      c.cat.tick()
      ticks.push({ pose: c.cat.pose(), v: c.view() })
    }
  }
  while (ticks.length < 6_000 && c.cat.pose() !== 'shed') step(1)
  const at = ticks.length - 1
  expect(ticks[at]!.pose).toBe('shed')
  // It had the heap on a while first, to be seen with it.
  expect(ticks.slice(at - CAP_HOLD + 2, at).every(t => t.v.cap === CAP_STAGES)).toBe(true)
  expect(ticks[at - 1]!.pose).toBe('sit')
  const still = ticks[at - 1]!.v.x

  step(SHED_TICKS + CAP_AT[0] + 20)
  const shake = ticks.slice(at, at + SHED_TICKS).map(t => t.v)
  expect(ticks.slice(at, at + SHED_TICKS).every(t => t.pose === 'shed')).toBe(true)
  expect(ticks[at + SHED_TICKS]!.pose).toBe('sit')
  // Sitting where it is, eyes shut: the head goes one way and the other, the
  // body a little against it.
  expect(shake.every(v => v.kind === 'sit' && Math.abs(v.x - still) < 0.5)).toBe(true)
  expect(shake[0]!.eyes).toBe('blink')
  expect(Math.sign(shake[0]!.headDx)).toBe(-Math.sign(shake[1]!.headDx))
  expect(shake[0]!.headDx).not.toBe(0)
  // The heap is on for the first shakes, then off all at once: more clumps
  // than it drops, its fur on end as they fly.
  const off = shake.findIndex(v => v.clumps.length > 0)
  expect(off).toBe(SHED_FLING)
  expect(shake.slice(0, off).every(v => v.cap === CAP_STAGES && !v.isPuffed)).toBe(true)
  expect(shake.slice(off).every(v => v.cap === 0)).toBe(true)
  expect(shake[off]!.clumps.length).toBe(CAP_STAGES + 3)
  expect(shake[off]!.isPuffed).toBe(true)
  // A pleased squint after, and it sits as it sat.
  expect(shake[SHED_TICKS - 1]!.eyes).toBe('happy')
  expect(ticks[at + SHED_TICKS]!.v.x).toBe(still)

  // Out to both sides, and up before they fall: the middle ones highest.
  const xs = (v: View) => v.clumps.map(k => k.x)
  const ys = (v: View) => v.clumps.map(k => k.y)
  const first = shake[off]!
  const later = shake[off + 4]!
  expect(Math.min(...xs(later))).toBeLessThan(Math.min(...xs(first)) - 0.5)
  expect(Math.max(...xs(later))).toBeGreaterThan(Math.max(...xs(first)) + 0.5)
  expect(Math.max(...ys(shake[off + 1]!))).toBeGreaterThan(Math.max(...ys(first)))
  expect(ys(later)[2]!).toBeGreaterThan(ys(later)[0]!)
  expect(c.view().clumps).toEqual([])
  // Bare-headed, it gathers again.
  expect(ticks.slice(at + SHED_TICKS).some(t => t.v.cap === 1)).toBe(true)
})

for (const sky of ['snow', 'rain'] as const) {
  test(`in the ${sky} the shake takes none of its time: it does next what a cat under a clear sky does, when that one does`, () => {
    const c = aCat()
    c.setProps({ [sky]: true, busy: true })
    const dry = aCat()
    dry.setProps({ busy: true })
    let shakes = 0
    let wasShed = false
    for (let i = 0; i < 12_000; i++) {
      c.cat.tick()
      dry.cat.tick()
      const pose = c.cat.pose()
      if (pose === 'shed' && !wasShed) shakes++
      wasShed = pose === 'shed'
      if ((pose === 'shed' ? 'sit' : pose) !== dry.cat.pose()) throw new Error(`tick ${i}: ${pose}, and ${dry.cat.pose()} under a clear sky`)
    }
    expect(shakes).toBeGreaterThan(0)
    expect(c.view().x).toBe(dry.view().x)
  })
}

test('asleep it sleeps on under the heap, and at the laptop it types on: it shakes once it is done typing', () => {
  const asleep = aCat()
  asleep.setProps({ snow: true })
  expect(until(asleep, 'sleep')).toBe(true)
  expect(asleep.run(CAP_AT[2] + CAP_HOLD + 300)).toEqual(['sleep'])
  expect(asleep.view().cap).toBe(CAP_STAGES)

  const c = snowedUnder()
  c.setProps({ typing: true })
  expect(until(c, 'type')).toBe(true)
  expect(c.run(CAP_AT[2] + CAP_HOLD + 300)).toEqual(['type'])
  expect(c.view().cap).toBe(CAP_STAGES)
  c.setProps({ typing: false })
  expect(c.run(100).slice(0, 4)).toEqual(['type', 'sit', 'shed', 'sit'])
  expect(c.view().cap).toBeLessThan(CAP_STAGES)
})

for (const [sky, props] of [
  ['under a clear winter sky', { snow: true, thaw: true }],
  ['under a clear sky', {}],
] as const) {
  test(`${sky} there is nothing to shake off`, () => {
    const c = aCat()
    c.setProps({ ...props, busy: true })
    expect(c.run(6_000)).not.toContain('shed')
  })
}

// A cat out in the rain, tick by tick: the pose and how it was drawn (views
// come only as it changes).
const rained = (props: Partial<CatProps> = {}) => {
  const c = aCat()
  c.setProps({ rain: true, ...props })
  const ticks: { pose: Pose; v: View }[] = []
  const step = (n: number) => {
    for (let i = 0; i < n; i++) {
      c.cat.tick()
      ticks.push({ pose: c.cat.pose(), v: c.view() })
    }
  }
  return { c, ticks, step }
}

test('out in the rain it gets wet: drops fall from its head, a side at a time and oftener the wetter it is; soaked, it shakes itself dry', () => {
  const { c, ticks, step } = rained({ busy: true })
  while (ticks.length < 6_000 && c.cat.pose() !== 'shed') step(1)
  const at = ticks.length - 1
  expect(ticks[at]!.pose).toBe('shed')
  // Not before it is soaked, and then as soon as it sits with time on its hands.
  expect(at).toBeGreaterThanOrEqual(SOAKED - 1)

  // Dry at first; then the drops, each let go beside its head, one at a time.
  const wet = ticks.slice(0, at)
  expect(wet.slice(0, WET_AT[0]).every(t => t.v.clumps.length === 0)).toBe(true)
  const drips: { tick: number; side: number }[] = []
  wet.forEach((t, i) => {
    const before = i === 0 ? 0 : wet[i - 1]!.v.clumps.length
    if (t.v.clumps.length <= before) return
    expect(t.v.clumps.length).toBe(before + 1)
    const drop = t.v.clumps[t.v.clumps.length - 1]!
    expect(drop.size).toBe(2)
    // Which side of the cat's middle it fell from.
    drips.push({ tick: i, side: Math.sign(drop.x - (t.v.x + 3.5)) })
  })
  expect(drips.length).toBeGreaterThan(4)
  expect(drips[0]!.tick).toBeGreaterThanOrEqual(WET_AT[0])
  expect(drips.some(d => d.side > 0)).toBe(true)
  expect(drips.some(d => d.side < 0)).toBe(true)
  // Never closer together than the wettest cat drips, and wetter, closer.
  const gaps = drips.slice(1).map((d, i) => ({ at: d.tick, gap: d.tick - drips[i]!.tick }))
  expect(gaps.every(g => g.gap >= DRIP_EVERY[1])).toBe(true)
  expect(gaps.filter(g => g.at < WET_AT[1]).every(g => g.gap >= DRIP_EVERY[0])).toBe(true)
  expect(gaps.some(g => g.gap === DRIP_EVERY[1])).toBe(true)
  // A drop falls straight down, and is gone at the ground.
  const one = wet.findIndex(t => t.v.clumps.length === 1)
  expect(wet[one + 2]!.v.clumps[0]!.x).toBe(wet[one]!.v.clumps[0]!.x)
  expect(wet[one + 2]!.v.clumps[0]!.y).toBeLessThan(wet[one]!.v.clumps[0]!.y)

  // The shake: a spray of drops all at once, out to both sides, its fur on end.
  step(SHED_TICKS + 30)
  const shake = ticks.slice(at, at + SHED_TICKS)
  expect(shake.every(t => t.pose === 'shed')).toBe(true)
  expect(ticks[at + SHED_TICKS]!.pose).toBe('sit')
  const off = shake.findIndex((t, i) => i > 0 && t.v.clumps.length >= shake[i - 1]!.v.clumps.length + SPRAY)
  expect(off).toBe(SHED_FLING)
  expect(shake[off]!.v.isPuffed).toBe(true)
  const xs = (v: View) => v.clumps.map(k => k.x)
  expect(Math.max(...xs(shake[off + 4]!.v)) - Math.min(...xs(shake[off + 4]!.v))).toBeGreaterThan(Math.max(...xs(shake[off]!.v)) - Math.min(...xs(shake[off]!.v)) + 1)
  // Dry: nothing drips from it for as long as it took to get wet.
  expect(c.view().clumps).toEqual([])
  const dry = ticks.length
  step(WET_AT[0] - SHED_TICKS - 35)
  expect(ticks.slice(dry).every(t => t.v.clumps.length === 0)).toBe(true)
  // No snow in any of it.
  expect(ticks.every(t => t.v.cap === 0 && t.v.prints.length === 0)).toBe(true)
})

test('asleep in the rain it sleeps on, soaked, and nothing drips: woken, it shakes itself dry once it sits', () => {
  const { c, ticks, step } = rained()
  while (ticks.length < 6_000 && c.cat.pose() !== 'sleep') step(1)
  expect(c.cat.pose()).toBe('sleep')
  const from = ticks.length
  step(SOAKED + 200)
  expect(ticks.slice(from).every(t => t.pose === 'sleep' && t.v.clumps.length === 0)).toBe(true)

  c.click(...c.onCat(0.4))
  const woke = ticks.length
  step(120)
  const poses = ticks.slice(woke).map(t => t.pose).filter((p, i, all) => p !== all[i - 1])
  expect(poses.slice(0, 4)).toEqual(['wake', 'sit', 'shed', 'sit'])
  expect(ticks.slice(woke).some(t => t.v.clumps.length >= SPRAY)).toBe(true)
})

test('let go up high in the rain, the shake after the fall dries it too', () => {
  const { c, ticks, step } = rained()
  step(WET_AT[0] + 5)
  const [x, y] = c.onCat()
  c.pointer('down', x, y)
  c.pointer('move', x + 1, y - 0.5)
  c.pointer('move', x + 3, 1)
  step(5)
  c.pointer('up', x + 3, 1)
  const from = ticks.length
  step(60)
  const after = ticks.slice(from)
  expect(after.map(t => t.pose).filter((p, i, all) => p !== all[i - 1]).slice(0, 4)).toEqual(['drop', 'land', 'shake', 'sit'])
  // Nothing drips as it hangs and falls; the drops fly in the shake.
  expect(after.filter(t => t.pose === 'drop' || t.pose === 'land').every(t => t.v.clumps.length === 0)).toBe(true)
  expect(after.filter(t => t.pose === 'shake').some(t => t.v.clumps.length === SPRAY)).toBe(true)
  // And it is dry: nothing drips for a while after.
  expect(after.slice(-20).every(t => t.v.clumps.length === 0)).toBe(true)
})

test('a drop leaves the head beside it, not from over the cat', () => {
  const { c, ticks, step } = rained({ busy: true })
  while (ticks.length < 2_000 && c.view().clumps.length === 0) step(1)
  const v = c.view()
  expect(v.clumps.length).toBe(1)
  // A sitting cat is 7 columns and a bit wide, its head in the middle of it.
  const out = Math.abs(v.clumps[0]!.x - (v.x + 3.5))
  expect(out).toBeGreaterThan(DRIP_OUT - 0.6)
  expect(out).toBeLessThan(DRIP_OUT + 0.6)
  expect(v.clumps[0]!.y).toBeGreaterThan(0.5)
  expect(v.clumps[0]!.y).toBeLessThan(2)
})
