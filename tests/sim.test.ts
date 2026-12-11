import { expect, test } from 'claude-code/testing'
import type { ClientPointerType } from 'claude-code'

import type { CatMessage } from '../types'
import type { View } from '../hooks/frame'
import { CAP_STAGES, CW } from '../hooks/frame'
import { LEAF, LEAF_DIP, PH, PLANTED, PW, tipDip } from '../hooks/geometry'
import {
  BAT_EARLY,
  BAT_FIRST,
  BAT_RISE,
  CAP_AT,
  CAP_HOLD,
  DRIP_EVERY,
  DRIP_OUT,
  EARS_BACK,
  EYE_ROWS,
  LEAF_AFTER,
  LEAF_BAT,
  LEAF_BEAD,
  LEAF_DRIP,
  LEAF_DUCK,
  LEAF_RISE,
  LEAF_WATCH,
  MAX_PRINTS,
  POOL_AT,
  POOL_FULL,
  POUR_EVERY,
  POUR_HOLD,
  POUR_OVER,
  POUR_TICKS,
  PRINT_EDGE,
  PRINT_FILL,
  PRINT_THIN,
  RAIN_LESS,
  RAIN_LICK,
  RAIN_SIT,
  RAIN_SLEEP_TICKS,
  SHED_FLING,
  SHED_TICKS,
  SLEEP_TICKS,
  SNEEZE_AFTER,
  SNEEZE_EVERY,
  SNEEZE_HOLD,
  SNEEZE_IN,
  SNEEZE_SPRAY,
  SNEEZE_TICKS,
  SOAKED,
  SPRAY,
  STRIDE,
  WET_AT,
  createCat,
} from '../hooks/sim'
import type { Pose } from '../hooks/sim'
import { CAT_DEFAULTS } from '../hooks/props'
import type { CatProps } from '../hooks/props'
import { MAX_ROWS } from '../hooks/region'

// The cat's behaviour, run on plain values: no surface, no drawing. Ticks
// are 100 ms of the cat's time and cost next to nothing here, so a test that
// needs it asleep simply waits the three minutes.

const QUIET: CatProps = CAT_DEFAULTS

function aCat(seed?: number) {
  const views: View[] = []
  const told: CatMessage[] = []
  // The region as the hooks module draws it: as tall as it gets, always.
  const size = { columns: 120, rows: MAX_ROWS }
  let props: CatProps = { ...QUIET }
  const cat = createCat({
    size: () => size,
    isMotionReduced: () => false,
    props: () => props,
    show: v => views.push(v),
    tell: m => told.push(m),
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

test('three quick clicks bring up the big face, and it goes again', () => {
  const c = aCat()
  c.run(5)
  for (let i = 0; i < 3; i++) c.click(...c.onCat())
  c.run(1)
  expect(c.view().face).toBeGreaterThanOrEqual(0)
  c.run(120)
  expect(c.view().face).toBe(-1)
})

// Each word is a trip to the hooks module and back, and what it hands on is
// drawn again: the pointer coming over the cat was a hitch while the cat
// asked for a taller region each time it did.
test('the cat says nothing of the room it needs: not for the pointer over it, nor held up, nor the big face, nor hearts', () => {
  const c = aCat()
  c.run(5)
  const said = c.told.length
  const [x, y] = c.onCat()
  // Over it, off it and over it again.
  c.pointer('enter', x, y)
  c.pointer('move', x, y)
  c.run(3)
  c.pointer('move', 90, y)
  c.run(20)
  c.pointer('move', x, y)
  // Stroked till hearts rise.
  for (let i = 0; i < 40; i++) {
    c.pointer('move', x + (i % 2), y)
    c.run(1)
  }
  // Picked up, held high and let go.
  const [px, py] = c.onCat()
  c.pointer('down', px, py)
  c.pointer('move', px + 1, py - 0.5)
  expect(c.cat.pose()).toBe('carry')
  c.pointer('move', px + 3, 1)
  c.run(5)
  c.pointer('up', px + 3, 1)
  c.run(80)
  // The big face, there and gone.
  for (let i = 0; i < 3; i++) c.click(...c.onCat())
  c.run(1)
  expect(c.view().face).toBeGreaterThanOrEqual(0)
  c.run(120)
  expect(c.views.some(v => v.hearts.length > 0)).toBe(true)
  expect(c.told.length).toBe(said)
  expect(c.told.every(m => !('rows' in m))).toBe(true)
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

// (In the rain it does not do what a cat under a clear sky does: the test after this one.)
for (const sky of ['snow'] as const) {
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

test('in the rain the shake takes none of its time either: sat and shaking together, it is at it no longer than it may sit', { timeoutMs: 30_000 }, () => {
  const c = aCat()
  c.setProps({ rain: true, busy: true })
  // The longest it sits, with Claude at work, in the rain.
  const longest = Math.round(150 * 2 * RAIN_SIT)
  let shakes = 0
  let wasShed = false
  let run = 0
  let most = 0
  for (let i = 0; i < 12_000; i++) {
    c.cat.tick()
    const pose = c.cat.pose()
    if (pose === 'shed' && !wasShed) shakes++
    wasShed = pose === 'shed'
    run = pose === 'sit' || pose === 'shed' ? run + 1 : 0
    most = Math.max(most, run)
  }
  expect(shakes).toBeGreaterThan(0)
  expect(most).toBeLessThanOrEqual(longest + 1)
  expect(most).toBeGreaterThan(longest - SHED_TICKS)
})

test('in the rain it is less for play and for showing itself, and more for sitting and licking itself: no bug to chase, its ball, a stretch and a look over the edge the rarer, a lick the oftener, its sits the longer; in the snow it is as under a clear sky', { timeoutMs: 60_000 }, () => {
  // What it goes on to from sitting, and how long it sits, over many cats; not so long that any sleeps.
  const tally = (props: Partial<CatProps>) => {
    const starts = new Map<string, number>()
    let sits = 0
    let sat = 0
    for (let seed = 1; seed <= 40; seed++) {
      const c = aCat(seed)
      c.setProps(props)
      let was = c.cat.pose()
      for (let i = 0; i < 1_150; i++) {
        c.cat.tick()
        const pose = c.cat.pose()
        if (pose === 'sit' || pose === 'shed') sat++
        if (pose === was) continue
        // (Shaking is part of sitting.)
        if (pose === 'sit' && was !== 'shed') sits++
        if (was === 'sit' && pose !== 'shed') starts.set(pose, (starts.get(pose) ?? 0) + 1)
        was = pose
      }
    }
    const all = [...starts.values()].reduce((a, b) => a + b, 0)
    const share = (...poses: string[]) => poses.reduce((sum, pose) => sum + (starts.get(pose) ?? 0), 0) / all
    return { starts, share, sitFor: sat / sits }
  }
  const clear = tally({})
  const rain = tally({ rain: true })
  // Under a clear sky each is as likely as another: seven of them.
  for (const pose of ['yarn', 'lick', 'bob', 'walk', 'stretch', 'peek', 'bug']) {
    expect(clear.share(pose)).toBeGreaterThan(0.1)
    expect(clear.share(pose)).toBeLessThan(0.2)
  }
  expect(rain.share('bug')).toBe(0)
  expect(rain.share('yarn', 'stretch', 'peek')).toBeLessThan(clear.share('yarn', 'stretch', 'peek') * 0.7)
  expect(rain.share('yarn', 'stretch', 'peek')).toBeGreaterThan(0.1)
  expect(rain.share('lick')).toBeGreaterThan(clear.share('lick') * 1.5)
  expect(rain.share('lick')).toBeGreaterThan(rain.share('walk'))
  expect(rain.sitFor).toBeGreaterThan(clear.sitFor * 1.25)
  expect(RAIN_LESS).toBeLessThan(1)
  expect(RAIN_LICK).toBeGreaterThan(1)
  expect(RAIN_SIT).toBeGreaterThan(1)
  // With Claude at work too: its ball the rarer, its sits the longer.
  const atWork = tally({ busy: true })
  const atWorkInRain = tally({ busy: true, rain: true })
  expect(atWorkInRain.share('yarn')).toBeLessThan(atWork.share('yarn') * 0.7)
  expect(atWorkInRain.sitFor).toBeGreaterThan(atWork.sitFor * 1.25)
  // In the snow, what a cat under a clear sky does, to the count.
  const snow = tally({ snow: true })
  expect([...snow.starts]).toEqual([...clear.starts])
  expect(snow.sitFor).toBe(clear.sitFor)
})

test('no butterfly comes to rest on a cat asleep in the rain; under a clear sky one does', () => {
  const perched = (props: Partial<CatProps>) => {
    let ticks = 0
    for (let seed = 1; seed <= 4; seed++) {
      const c = aCat(seed)
      c.setProps(props)
      expect(until(c, 'sleep')).toBe(true)
      for (let i = 0; i < 6_000; i++) {
        c.cat.tick()
        if (c.view().fly) ticks++
      }
    }
    return ticks
  }
  expect(perched({})).toBeGreaterThan(0)
  expect(perched({ rain: true })).toBe(0)
})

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

// A cat out in the rain, tick by tick: the pose, how it was drawn (views
// come only as it changes) and where it last said its leaf is.
const rained = (props: Partial<CatProps> = {}) => {
  const c = aCat()
  c.setProps({ rain: true, ...props })
  const ticks: { pose: Pose; v: View; shelter: number; planted: boolean }[] = []
  const step = (n: number) => {
    for (let i = 0; i < n; i++) {
      c.cat.tick()
      const said = c.told[c.told.length - 1]
      ticks.push({ pose: c.cat.pose(), v: c.view(), shelter: said?.shelter ?? -1, planted: said?.planted ?? false })
    }
  }
  const stepUntil = (isThere: () => boolean, most = 6_000) => {
    for (let i = 0; i < most && !isThere(); i++) step(1)
    return isThere()
  }
  return { c, ticks, step, stepUntil }
}

// The cat's middle, where its head is as it sits (columns from its left).
const MIDDLE = 27 * PW

test('at the laptop in the rain it gets wet: drops fall from its head, a side at a time and oftener the wetter it is; soaked, it shakes itself dry once it is done', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true, typing: true })
  expect(stepUntil(() => c.cat.pose() === 'type', 50)).toBe(true)
  step(SOAKED + 100)
  const wet = ticks.slice()
  expect(wet.slice(5).every(t => t.pose === 'type' && t.v.leaf === 0 && t.shelter === -1)).toBe(true)

  // Dry at first; then the drops, each let go beside its head, one at a time.
  expect(wet.slice(0, WET_AT[0]).every(t => t.v.clumps.length === 0)).toBe(true)
  // (The small ones are what it sneezes: another test's.)
  const dripsOf = (t: { v: View }) => t.v.clumps.filter(d => d.size === 2)
  const drips: { tick: number; side: number }[] = []
  wet.forEach((t, i) => {
    const before = i === 0 ? 0 : dripsOf(wet[i - 1]!).length
    const now = dripsOf(t)
    if (now.length <= before) return
    expect(now.length).toBe(before + 1)
    const drop = now[now.length - 1]!
    // How far from the cat's middle it fell, and on which side.
    const out = drop.x + PW - (t.v.x + MIDDLE)
    expect(Math.abs(out)).toBeGreaterThan(DRIP_OUT - 0.3)
    expect(Math.abs(out)).toBeLessThan(DRIP_OUT + 0.3)
    drips.push({ tick: i, side: Math.sign(out) })
  })
  expect(drips.length).toBeGreaterThan(8)
  expect(drips[0]!.tick).toBeGreaterThanOrEqual(WET_AT[0])
  expect(drips.every((d, i) => i === 0 || d.side === -drips[i - 1]!.side)).toBe(true)
  // The wetter, the oftener, and no oftener than the wettest cat drips.
  const gaps = drips.slice(1).map((d, i) => ({ at: d.tick, gap: d.tick - drips[i]!.tick }))
  expect(gaps.every(g => g.gap >= DRIP_EVERY[1])).toBe(true)
  expect(gaps.filter(g => g.at < WET_AT[1]).every(g => g.gap === DRIP_EVERY[0])).toBe(true)
  expect(gaps.filter(g => g.at > WET_AT[1] + DRIP_EVERY[0]).every(g => g.gap === DRIP_EVERY[1])).toBe(true)
  // A drop falls straight down, and is gone at the ground.
  const one = wet.findIndex(t => t.v.clumps.length === 1)
  expect(wet[one + 2]!.v.clumps[0]!.x).toBe(wet[one]!.v.clumps[0]!.x)
  expect(wet[one + 2]!.v.clumps[0]!.y).toBeLessThan(wet[one]!.v.clumps[0]!.y)

  // Done typing, it sits, and shakes: a spray of drops all at once, out to
  // both sides, its fur on end.
  c.setProps({ typing: false })
  expect(stepUntil(() => c.cat.pose() === 'shed', 100)).toBe(true)
  const at = ticks.length - 1
  expect(ticks[at - 1]!.pose).toBe('sit')
  step(SHED_TICKS + 15)
  const shake = ticks.slice(at, at + SHED_TICKS)
  expect(shake.every(t => t.pose === 'shed')).toBe(true)
  expect(ticks[at + SHED_TICKS]!.pose).toBe('sit')
  const off = shake.findIndex((t, i) => i > 0 && t.v.clumps.length >= shake[i - 1]!.v.clumps.length + SPRAY)
  expect(off).toBe(SHED_FLING)
  expect(shake[off]!.v.isPuffed).toBe(true)
  const xs = (v: View) => v.clumps.map(k => k.x)
  const wide = (v: View) => Math.max(...xs(v)) - Math.min(...xs(v))
  expect(wide(shake[off + 4]!.v)).toBeGreaterThan(wide(shake[off]!.v) + 1)
  // No snow in any of it.
  expect(ticks.every(t => t.v.cap === 0 && t.v.prints.length === 0)).toBe(true)
})

test('out in the rain with no leaf over it its ears are laid back, whatever it is doing on the ground: sat before its leaf is up, nodding, at its ball, on its feet; under its leaf they are up again; not pleased, nor off the ground; under a clear sky, in the snow, or asked for less motion, they are up', () => {
  const watch = (props: Partial<CatProps>, isReduced = false) => {
    const views: View[] = []
    const size = { columns: 120, rows: MAX_ROWS }
    const all = { ...CAT_DEFAULTS, ...props }
    const cat = createCat({ size: () => size, isMotionReduced: () => isReduced, props: () => all, show: v => views.push(v), tell: () => undefined, seed: 5 })
    const seen: View[] = []
    for (let i = 0; i < 6_000; i++) {
      cat.tick()
      seen.push(views[views.length - 1]!)
    }
    return seen
  }
  const rainy = watch({ rain: true, busy: true })
  // Nothing over its head, on the ground, and not pleased.
  const isBared = (v: View) => v.leaf !== 2 && v.leaf !== 3 && v.kind !== 'sleep' && v.lift === 0 && v.face < 0 && v.eyes !== 'happy'
  expect(rainy.every(v => v.earsBack === (isBared(v) ? EARS_BACK : 0))).toBe(true)
  const back = (is: (v: View) => boolean) => rainy.filter(v => is(v) && v.earsBack === EARS_BACK).length
  const up = (is: (v: View) => boolean) => rainy.filter(v => is(v) && v.earsBack === 0).length
  // Sat: back before its leaf is up, and as it comes up and goes down; up under it.
  expect(back(v => v.kind === 'sit' && v.leaf === 0)).toBeGreaterThan(50)
  expect(back(v => v.kind === 'sit' && v.leaf === 1)).toBeGreaterThan(5)
  expect(up(v => v.kind === 'sit' && v.leaf === 2)).toBeGreaterThan(50)
  expect(back(v => v.leaf === 2)).toBe(0)
  // Nodding, at its ball, and on its feet.
  expect(back(v => v.kind === 'sit' && v.headDx !== 0)).toBeGreaterThan(5)
  expect(back(v => v.kind === 'yarn')).toBeGreaterThan(5)
  expect(back(v => v.kind === 'side')).toBeGreaterThan(50)
  // Pleased, licking itself, they are up.
  expect(up(v => v.eyes === 'happy')).toBeGreaterThan(5)
  expect(EARS_BACK).toBeGreaterThan(0.5)
  expect(EARS_BACK).toBeLessThan(1)
  for (const [props, isReduced] of [[{ busy: true }, false], [{ busy: true, snow: true }, false], [{ busy: true, rain: true }, true]] as const) {
    const seen = watch(props, isReduced)
    // (Asked for less motion it sits still: it is not on its feet at all.)
    expect(seen.some(v => v.kind === 'side')).toBe(!isReduced)
    expect(seen.every(v => v.earsBack === 0)).toBe(true)
  }
})

test('wet through to the second stage it sneezes, first soon and then every so often: a breath in, head back; then head down, eyes shut, and drops out from under its nose the way it faces; in none of its time', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true, typing: true })
  const dry = aCat()
  dry.setProps({ busy: true, typing: true })
  expect(stepUntil(() => c.cat.pose() === 'type', 50)).toBe(true)
  const from = ticks.length
  step(WET_AT[1] + SNEEZE_AFTER + SNEEZE_EVERY + 60)
  for (let i = 0; i < ticks.length; i++) dry.cat.tick()
  const wet = ticks.slice(from)
  expect(wet.every(t => t.pose === 'type')).toBe(true)
  // The head as it is drawn, typing, with no sneeze: the same all along.
  const rest = wet[0]!.v.headDy
  // Where each sneeze begins: its head is back.
  const back = wet.map(t => t.v.headDy === rest - 1)
  const starts = back.flatMap((is, i) => (is && !back[i - 1] ? [i] : []))
  expect(starts.length).toBe(2)
  // Not before it is that wet, and soon after; and then every so often.
  expect(starts[0]!).toBeGreaterThanOrEqual(WET_AT[1])
  expect(starts[0]!).toBeLessThan(WET_AT[1] + SNEEZE_AFTER + 8)
  expect(starts[1]! - starts[0]!).toBe(SNEEZE_EVERY + SNEEZE_TICKS)
  const small = (t: { v: View }) => t.v.clumps.filter(d => d.size === 1)
  expect(wet.slice(0, starts[0]!).every(t => small(t).length === 0 && t.v.headDy === rest)).toBe(true)
  for (const at of starts) {
    const sneeze = wet.slice(at, at + SNEEZE_TICKS)
    const up = SNEEZE_TICKS - SNEEZE_IN - SNEEZE_HOLD
    // Back, down, and on its way up; its eyes shut for all of it, tight as it sneezes.
    expect(sneeze.map(t => t.v.headDy - rest)).toEqual([
      ...Array.from({ length: SNEEZE_IN }, () => -1),
      ...Array.from({ length: SNEEZE_HOLD }, () => 2),
      ...Array.from({ length: up }, () => 1),
    ])
    expect(sneeze.map(t => t.v.eyes)).toEqual([
      ...Array.from({ length: SNEEZE_IN }, () => 'blink'),
      ...Array.from({ length: SNEEZE_HOLD }, () => 'closed'),
      ...Array.from({ length: up }, () => 'blink'),
    ])
    expect(wet[at + SNEEZE_TICKS]!.v.headDy).toBe(rest)
    // The drops: none as it breathes in, then all at once as its head comes
    // down, small, from under its eyes, and out the way it faces.
    expect(sneeze.slice(0, SNEEZE_IN).every(t => small(t).length === 0)).toBe(true)
    const out = sneeze[SNEEZE_IN]!
    expect(small(out).length).toBe(SNEEZE_SPRAY)
    const later = sneeze[SNEEZE_IN + 3]!
    const middle = out.v.x + MIDDLE
    const reach = (t: { v: View }) => Math.max(...small(t).map(d => (d.x + PW / 2 - middle) * out.v.facing))
    expect(small(later).length).toBe(SNEEZE_SPRAY)
    expect(reach(later)).toBeGreaterThan(reach(out) + 0.3)
    expect(Math.min(...small(later).map(d => (d.x + PW / 2 - middle) * out.v.facing))).toBeGreaterThan(0)
    expect(Math.max(...small(out).map(d => d.y))).toBeLessThan(EYE_ROWS)
    expect(Math.min(...small(out).map(d => d.y))).toBeGreaterThan(0.4)
  }
  // It types on through it: what a dry cat does, when that one does.
  expect(c.cat.pose()).toBe(dry.cat.pose())
  expect(c.view().x).toBe(dry.view().x)
})

test('dry, or only damp, it does not sneeze; nor where no rain is seen to fall, nor asleep', () => {
  const sneezes = (props: Partial<CatProps>, isReduced = false, ticks = WET_AT[1] + SNEEZE_AFTER + 200) => {
    const views: View[] = []
    const size = { columns: 80, rows: MAX_ROWS }
    const all = { ...CAT_DEFAULTS, ...props }
    const cat = createCat({ size: () => size, isMotionReduced: () => isReduced, props: () => all, show: v => views.push(v), tell: () => undefined, seed: 1 })
    let n = 0
    for (let i = 0; i < ticks; i++) {
      cat.tick()
      const v = views[views.length - 1]!
      if (v.clumps.some(d => d.size === 1) || (v.eyes === 'closed' && v.kind !== 'sleep')) n++
    }
    return n
  }
  expect(sneezes({ rain: true, busy: true, typing: true })).toBeGreaterThan(0)
  expect(sneezes({ busy: true, typing: true })).toBe(0)
  expect(sneezes({ rain: true, busy: true, typing: true }, true)).toBe(0)
  expect(sneezes({ rain: true, busy: true, typing: true }, false, WET_AT[1] - 5)).toBe(0)
  // Asleep under its leaf it is no wetter, and is not drawn again but to breathe.
  const { c, ticks, step, stepUntil } = rained()
  expect(stepUntil(() => c.cat.pose() === 'sleep')).toBe(true)
  const from = ticks.length
  step(SNEEZE_EVERY * 2)
  // (Once what was in the air as it lay down has fallen.)
  const asleep = ticks.slice(from + 20).filter(t => t.pose === 'sleep')
  expect(asleep.length).toBeGreaterThan(SNEEZE_EVERY)
  expect(asleep.every(t => t.v.leaf === 3 && t.v.eyes === 'closed' && t.v.clumps.every(d => d.size !== 1))).toBe(true)
  expect(new Set(asleep.map(t => t.v.headDy)).size).toBe(1)
})

test('asleep in the rain its leaf is stuck in the ground over it, and it says where: it sleeps dry, and nothing drips; woken, the leaf is off it and it has nothing to shake off', () => {
  const { c, ticks, step, stepUntil } = rained()
  expect(stepUntil(() => c.cat.pose() === 'sleep')).toBe(true)
  const slept = ticks.length - 1
  // Held up until it lay down, and stuck in the ground over it from the tick it sleeps.
  expect(ticks.slice(0, slept).every(t => t.v.leaf !== 3 && !t.planted)).toBe(true)
  expect(ticks.slice(0, slept).some(t => t.v.leaf === 2)).toBe(true)
  expect(ticks[slept]!.v.leaf).toBe(3)
  // What ran off its leaf as it lay down has landed.
  step(20)
  const from = ticks.length
  step(SOAKED + 200)
  const asleep = ticks.slice(from)
  expect(asleep.every(t => t.pose === 'sleep' && t.v.clumps.length === 0 && t.v.leaf === 3 && t.planted)).toBe(true)
  // Where the leaf's middle is: over the middle of the cat as it lies.
  const v = asleep[0]!.v
  const middle = v.x + (v.facing === 1 ? PLANTED.cx : CW - PLANTED.cx) * PW
  expect(asleep.every(t => Math.abs(t.shelter - middle) < 1)).toBe(true)
  expect(c.told[c.told.length - 1]!.facing).toBe(v.facing)
  // Nothing of it changes but with its breath.
  const but = (w: View) => JSON.stringify({ ...w, breath: 0 })
  expect(asleep.every(t => but(t.v) === but(v))).toBe(true)

  // Woken, the leaf is off it at once, and it says so; dry, it does not
  // shake, and sat a while it has its leaf up again.
  c.click(...c.onCat(0.4))
  const woke = ticks.length
  step(120)
  const after = ticks.slice(woke)
  expect(after.every(t => t.v.leaf !== 3 && !t.planted)).toBe(true)
  expect(after[0]!.shelter).toBe(-1)
  expect(after.every(t => t.pose !== 'shed' && t.v.clumps.every(d => d.size <= 2))).toBe(true)
  expect(after.some(t => t.v.leaf === 2)).toBe(true)
})

test('under a clear sky, in the snow, in the thaw, or asked for less motion, no leaf is stuck in the ground over a sleeping cat', () => {
  for (const props of [{}, { snow: true }, { thaw: true }, { rain: true, snow: true }] as const) {
    const c = aCat()
    c.setProps(props)
    for (let i = 0; i < 6_000 && c.cat.pose() !== 'sleep'; i++) c.cat.tick()
    expect(c.cat.pose()).toBe('sleep')
    for (let i = 0; i < 40; i++) {
      c.cat.tick()
      expect(c.view().leaf).toBe(0)
    }
    expect(c.told.every(t => !t.planted && t.shelter === -1)).toBe(true)
  }
  // Asked for less motion no rain falls: nothing for a leaf to keep off.
  const views: View[] = []
  const told: CatMessage[] = []
  const still = createCat({
    size: () => ({ columns: 120, rows: MAX_ROWS }),
    isMotionReduced: () => true,
    props: () => ({ ...QUIET, rain: true }),
    show: v => views.push(v),
    tell: m => told.push(m),
  })
  for (let i = 0; i < 2_500; i++) still.tick()
  expect(views.length).toBeGreaterThan(0)
  expect(views.every(v => v.leaf === 0)).toBe(true)
  expect(told.every(t => !t.planted && t.shelter === -1)).toBe(true)
})

test('let go up high in the rain, the shake after the fall dries it too', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true, typing: true })
  // Wet from a while at the laptop, and sat down again.
  step(WET_AT[0] + 40)
  c.setProps({ typing: false })
  expect(stepUntil(() => c.cat.pose() === 'sit', 100)).toBe(true)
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
  // Nothing drips as it falls and lands; the drops fly in the shake.
  expect(after.filter(t => t.pose === 'drop' || t.pose === 'land').every(t => t.v.clumps.length === 0)).toBe(true)
  expect(after.filter(t => t.pose === 'shake').some(t => t.v.clumps.length === SPRAY)).toBe(true)
})

test('sat in the rain it takes a leaf up over itself and says where: none at first, then on its way up, then up', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true })
  // A sit it comes to, not the one it begins in.
  expect(stepUntil(() => c.cat.pose() !== 'sit')).toBe(true)
  expect(stepUntil(() => c.view().leaf === 2)).toBe(true)
  const up = ticks.length - 1
  // How long it has sat, this time.
  let sat = up
  while (sat > 0 && ticks[sat - 1]!.pose === 'sit') sat--
  const sitting = ticks.slice(sat, up + 1)
  expect(sitting.length).toBe(LEAF_AFTER + LEAF_RISE + 1)
  expect(sitting.slice(0, LEAF_AFTER).every(t => t.v.leaf === 0)).toBe(true)
  expect(sitting.slice(LEAF_AFTER, LEAF_AFTER + LEAF_RISE).every(t => t.v.leaf === 1)).toBe(true)
  // It says so as the leaf is up, not before: its middle, over the cat.
  expect(ticks.slice(sat, up).every(t => t.shelter === -1)).toBe(true)
  const v = c.view()
  expect(Math.abs(ticks[up]!.shelter - (v.x + (v.facing === 1 ? LEAF.cx : CW - LEAF.cx) * PW))).toBeLessThan(0.005)
  expect(Math.abs(ticks[up]!.shelter - (v.x + MIDDLE))).toBeLessThan(1)
  // Ducked a little under it, sitting as it sat.
  expect(v.kind).toBe('sit')
  expect(v.headDy).toBe(LEAF_DUCK)
  expect(v.x).toBe(ticks[sat]!.v.x)
  step(1)
})

test('under its leaf nothing drips from its head: the rain runs off the corner of the leaf, a bead that gathers and falls; and the leaf is down before it does anything else', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true })
  expect(stepUntil(() => c.view().leaf === 2)).toBe(true)
  const up = ticks.length - 1
  expect(stepUntil(() => c.cat.pose() !== 'sit')).toBe(true)
  const left = ticks.length - 1
  const under = ticks.slice(up, left)
  // Up all the while, but for its way down at the end.
  const down = under.findIndex(t => t.v.leaf !== 2)
  expect(under.length - down).toBe(LEAF_RISE + 1)
  expect(under.slice(down, -1).every(t => t.v.leaf === 1)).toBe(true)
  expect(under[under.length - 1]!.v.leaf).toBe(0)
  // It says the leaf is gone as it comes down, and where it was until then.
  expect(under.slice(0, down).every(t => t.shelter === under[0]!.shelter)).toBe(true)
  expect(under.slice(down).every(t => t.shelter === -1)).toBe(true)
  expect(ticks[left]!.v.leaf).toBe(0)

  // The drops: one at a time, from the leaf's low corner, every so often.
  // Each gathers there first: a bead hung under the corner, small, then
  // full, and then it falls.
  const held = under.slice(0, down)
  const v = held[0]!.v
  const tip = v.x + (v.facing === 1 ? LEAF.tipX : CW - LEAF.tipX) * PW
  // How big the drop hung at the corner is, a tick: 0 with none there.
  const hung = held.map(t => t.v.clumps.find(c => Math.abs(c.x + (c.size * PW) / 2 - tip) < 0.005 && Math.abs(c.y - (LEAF.tipUp - c.size) * PH) < 0.005)?.size ?? 0)
  const beads = hung.flatMap((size, i) => (size !== 0 && i > 0 && hung[i - 1] === 0 ? [i] : []))
  expect(beads.length).toBeGreaterThan(2)
  expect(beads.slice(1).every((b, i) => b - beads[i]! === LEAF_DRIP)).toBe(true)
  const [small, full] = LEAF_BEAD
  const b = beads[1]!
  // Small, then full, the tick it is let go still where it hung; then none
  // there until the next one gathers, and that one on its way down.
  expect(hung.slice(b, b + LEAF_DRIP)).toEqual([
    ...Array.from({ length: small - full }, () => 1),
    ...Array.from({ length: full + 1 }, () => 2),
    ...Array.from({ length: LEAF_DRIP - small - 1 }, () => 0),
  ])
  const falling = held[b + small + 3]!.v.clumps
  expect(falling.length).toBe(1)
  expect(Math.abs(falling[0]!.x + PW - tip)).toBeLessThan(0.005)
  expect(falling[0]!.y).toBeLessThan((LEAF.tipUp - 2) * PH - 0.1)
  // Never more than the one gathering and the one before it, falling.
  expect(held.every(t => t.v.clumps.length <= 2)).toBe(true)
  // Beside the cat's head, not over it.
  expect(Math.abs(tip - (v.x + MIDDLE))).toBeGreaterThan(2)
})

test('under its leaf it watches one drop in three, the first of them the first: up at the bead as it gathers, and after it as it falls; the pointer about, it watches that', () => {
  const watch = (c: ReturnType<typeof aCat>, ticks: { v: View }[], step: (n: number) => void) => {
    const v = c.view()
    const tip = v.x + (v.facing === 1 ? LEAF.tipX : CW - LEAF.tipX) * PW
    const from = ticks.length
    step(LEAF_DRIP * 8)
    const held = ticks.slice(from)
    expect(held.every(t => t.v.leaf === 2)).toBe(true)
    const atTip = (t: { v: View }) => t.v.clumps.filter(d => Math.abs(d.x + (d.size * PW) / 2 - tip) < PW)
    const isHung = (d: View['clumps'][number]) => Math.abs(d.y - (LEAF.tipUp - d.size) * PH) < 0.005
    // Where each bead begins to gather.
    const hung = held.map(t => atTip(t).some(isHung))
    const beads = hung.flatMap((is, i) => (is && i > 0 && !hung[i - 1] ? [i] : []))
    return { v, held, atTip, isHung, beads }
  }

  const { c, ticks, step, stepUntil } = rained({ busy: true })
  expect(stepUntil(() => c.cat.pose() !== 'sit')).toBe(true)
  expect(stepUntil(() => c.view().leaf === 2)).toBe(true)
  const { v, held, atTip, isHung, beads } = watch(c, ticks, step)
  expect(beads.length).toBeGreaterThan(5)
  const [small] = LEAF_BEAD
  beads.slice(0, 6).forEach((b, k) => {
    // Batted, it hangs the less long.
    const hangs = small - (k % LEAF_BAT === BAT_FIRST ? BAT_EARLY : 0)
    const gathering = held.slice(b, b + hangs)
    // Then it falls: for as long as it is in the air.
    const falling: typeof held = []
    for (let i = b + hangs + 1; i < held.length && atTip(held[i]!).some(d => !isHung(d)); i++) falling.push(held[i]!)
    expect(falling.length).toBeGreaterThan(4)
    if (k % LEAF_WATCH !== 0) {
      // Not this one: its eyes where they are with Claude at work, up on the conversation.
      expect([...gathering, ...falling].every(t => t.v.ox === 0 && t.v.oy === -1)).toBe(true)
      return
    }
    // To the leaf's low side, where the cat faces, and up; then down after it.
    expect(gathering.every(t => t.v.ox === v.facing && t.v.oy === -1)).toBe(true)
    expect(falling.every(t => t.v.ox === v.facing)).toBe(true)
    const down = falling.map(t => t.v.oy)
    expect(down[0]).toBe(-1)
    expect(down[down.length - 1]).toBe(1)
    expect(down.every((oy, i) => i === 0 || oy >= down[i - 1]!)).toBe(true)
    expect(down).toContain(0)
  })

  // The pointer about, on its other side: its eyes are on that, bead or none,
  // but while it has a paw up to one (the test after this).
  const other = rained({ busy: true })
  expect(other.stepUntil(() => other.c.cat.pose() !== 'sit')).toBe(true)
  expect(other.stepUntil(() => other.c.view().leaf === 2)).toBe(true)
  const w = other.c.view()
  other.c.pointer('move', w.x + MIDDLE - w.facing * 20, 1.5)
  const pointed = watch(other.c, other.ticks, other.step)
  expect(pointed.beads.length).toBeGreaterThan(5)
  expect(pointed.held.every(t => t.v.bat !== 0 || t.v.ox === -w.facing)).toBe(true)
})

test('in the rain it is sleepier: quiet two minutes it sleeps, where under a clear sky or in the snow it takes three', () => {
  const asleepAt = (props: Partial<CatProps>) => {
    const c = aCat()
    c.setProps(props)
    for (let i = 1; i <= 4_000; i++) {
      c.cat.tick()
      if (c.cat.pose() === 'sleep') return i
    }
    return -1
  }
  const clear = asleepAt({})
  expect(clear).toBeGreaterThanOrEqual(SLEEP_TICKS)
  expect(clear).toBeLessThan(SLEEP_TICKS + 300)
  expect(asleepAt({ snow: true })).toBe(clear)
  const rainy = asleepAt({ rain: true })
  expect(rainy).toBeGreaterThanOrEqual(RAIN_SLEEP_TICKS)
  expect(rainy).toBeLessThan(RAIN_SLEEP_TICKS + 300)
  expect(rainy).toBeLessThan(clear)
  // Its leaf is down before it lies down, as before anything else it does.
  const { c, ticks, stepUntil } = rained()
  expect(stepUntil(() => c.cat.pose() === 'sleep')).toBe(true)
  expect(ticks.length).toBe(rainy)
  const before = ticks.slice(-LEAF_RISE - 2, -1).map(t => t.v.leaf)
  expect(before.every(leaf => leaf !== 2)).toBe(true)
  expect(before[before.length - 1]).toBe(0)
  // Claude at work, it does not sleep, rain or none.
  const busy = aCat()
  busy.setProps({ rain: true, busy: true })
  for (let i = 0; i < 2_600; i++) {
    busy.cat.tick()
    expect(busy.cat.pose()).not.toBe('sleep')
  }
})

test('one drop in six, the fourth the first, it bats: a paw up to the bead as it gathers, at it, and the drop falls sooner for it; no paw up at any other, and the leaf is up the while; its paw up, its eyes are on the bead whatever the pointer is about', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true })
  expect(stepUntil(() => c.cat.pose() !== 'sit')).toBe(true)
  expect(stepUntil(() => c.view().leaf === 2)).toBe(true)
  const v = c.view()
  const tip = v.x + (v.facing === 1 ? LEAF.tipX : CW - LEAF.tipX) * PW
  const from = ticks.length
  step(LEAF_DRIP * 8)
  const held = ticks.slice(from)
  expect(held.every(t => t.pose === 'sit' && t.v.leaf === 2)).toBe(true)
  // The bead under the tip, tick by tick, and where each begins to gather.
  const hung = held.map(t => t.v.clumps.some(d => Math.abs(d.x + (d.size * PW) / 2 - tip) < PW && Math.abs(d.y - (LEAF.tipUp - d.size) * PH) < 0.005))
  const beads = hung.flatMap((is, i) => (is && i > 0 && !hung[i - 1] ? [i] : []))
  expect(beads.length).toBeGreaterThan(BAT_FIRST + 2)
  const [small] = LEAF_BEAD
  const up = Array.from({ length: BAT_RISE }, () => 1)
  beads.slice(0, BAT_FIRST + 3).forEach((b, k) => {
    const isBat = k % LEAF_BAT === BAT_FIRST
    let hangs = 0
    while (hung[b + hangs]) hangs++
    const paw = held.slice(b, b + small + 6).map(t => t.v.bat)
    if (!isBat) {
      // As long as it gathers, and the tick it is let go, from where it hung.
      expect(hangs).toBe(small + 1)
      expect(paw.every(bat => bat === 0)).toBe(true)
      return
    }
    // Sooner off the leaf, and the next one gathers that much sooner after it.
    expect(hangs).toBe(small + 1 - BAT_EARLY)
    expect(beads[k + 1]! - b).toBe(LEAF_DRIP - BAT_EARLY)
    // On its way up as the bead gathers, at it, up yet as the drop is let go, and down.
    expect(paw.slice(0, BAT_RISE * 2 + 3)).toEqual([...up, 2, 2, ...up, 0])
    // It cranes up after its paw: its head ducked the less, the further up the paw is.
    expect(held.slice(b, b + BAT_RISE * 2 + 3).map(t => t.v.headDy)).toEqual([...up, 2, 2, ...up, 0].map(bat => LEAF_DUCK - bat))
    expect(held[b + BAT_RISE]!.v.bat).toBe(2)
    expect(hung[b + BAT_RISE]).toBe(true)
    expect(hung[b + BAT_RISE + 2]).toBe(false)
    // Its eyes on that one: it is one it watches.
    expect(held.slice(b, b + hangs - 1).every(t => t.v.ox === v.facing && t.v.oy === -1)).toBe(true)
  })
  expect(beads[1]! - beads[0]!).toBe(LEAF_DRIP)
  expect(BAT_FIRST % LEAF_WATCH).toBe(0)
  expect(LEAF_BAT % LEAF_WATCH).toBe(0)

  // The pointer about, on its other side: its paw up, its eyes are up on the
  // bead all the same, to the leaf's low side; the paw down, on the pointer.
  const other = rained({ busy: true })
  expect(other.stepUntil(() => other.c.cat.pose() !== 'sit')).toBe(true)
  expect(other.stepUntil(() => other.c.view().leaf === 2)).toBe(true)
  const w = other.c.view()
  other.c.pointer('move', w.x + MIDDLE - w.facing * 20, 1.5)
  const start = other.ticks.length
  other.step(LEAF_DRIP * 8)
  const pointed = other.ticks.slice(start)
  expect(pointed.every(t => t.pose === 'sit' && t.v.leaf === 2)).toBe(true)
  const batting = pointed.filter(t => t.v.bat !== 0)
  expect(batting.length).toBeGreaterThanOrEqual(BAT_RISE * 2 + 2)
  expect(batting.every(t => t.v.ox === w.facing && t.v.oy === -1)).toBe(true)
  expect(pointed.filter(t => t.v.bat === 0).every(t => t.v.ox === -w.facing)).toBe(true)
})

test('held up, rain pools on the leaf, more of it sit after sit; brimming, the cat tips the leaf and pours it off the tip in the time it sits, looking up at it, and says how far the leaf is tipped', () => {
  const { c, ticks, step, stepUntil } = rained({ busy: true })
  expect(stepUntil(() => c.view().pour !== 0)).toBe(true)
  const start = ticks.length - 1
  // Until then, held up: more and more, a stage at a time, each when the leaf has been up so long in all.
  const held = ticks.slice(0, start).filter(t => t.v.leaf === 2)
  const pools = held.map(t => t.v.pool)
  expect(ticks.slice(0, start).every(t => t.v.pour === 0)).toBe(true)
  expect(pools.every((pool, i) => i === 0 || pool === pools[i - 1] || pool === pools[i - 1]! + 1)).toBe(true)
  POOL_AT.forEach((at, i) => expect(Math.abs(pools.indexOf((i + 1) as 1 | 2 | 3) - at)).toBeLessThanOrEqual(2))
  expect(held.length).toBeGreaterThanOrEqual(POOL_FULL - 2)
  expect(held.length).toBeLessThan(POOL_FULL + LEAF_DRIP + 2)
  // Not all in one sit: the leaf was down between, and what was on it was kept.
  const firstUp = ticks.findIndex(t => t.v.leaf === 2)
  expect(ticks.slice(firstUp, start).some(t => t.pose !== 'sit')).toBe(true)

  step(POUR_TICKS + 40)
  const v = ticks[start]!.v
  const tip = v.x + (v.facing === 1 ? LEAF.tipX : CW - LEAF.tipX) * PW
  const pour = ticks.slice(start, start + POUR_TICKS)
  // On its way over, over, and on its way back: sat the while, the leaf up.
  const over = Array.from({ length: POUR_OVER }, () => 1)
  expect(pour.map(t => t.v.pour)).toEqual([...over, ...Array.from({ length: POUR_HOLD }, () => 2), ...over])
  expect(pour.every(t => t.pose === 'sit' && t.v.leaf === 2)).toBe(true)
  // The pool is on it until it is tipped back, and then off it.
  expect(pour.map(t => t.v.pool)).toEqual([...Array.from({ length: POUR_OVER + POUR_HOLD }, () => 3), ...over.map(() => 0)])
  // Its eyes up at the leaf's low side.
  expect(pour.every(t => t.v.ox === v.facing && t.v.oy === -1)).toBe(true)
  // No bead hangs under the tip, and what runs off it comes from the tip as low as it is.
  const atTip = (t: { v: View }) => t.v.clumps.filter(d => Math.abs(d.x + (d.size * PW) / 2 - tip) < PW)
  const low = (LEAF.tipUp - tipDip(LEAF_DIP[2]) - 2) * PH
  const poured = pour.slice(POUR_OVER + 2)
  expect(poured.every(t => atTip(t).every(d => d.y <= low + 0.005))).toBe(true)
  expect(Math.max(...poured.map(t => atTip(t).length))).toBeGreaterThanOrEqual(3)
  expect(POUR_HOLD / POUR_EVERY).toBeGreaterThanOrEqual(3)
  // Said: tipped part way, tipped, part way, and level again.
  const dips = c.told.map(m => m.dip).filter((dip, i, all) => i === 0 || dip !== all[i - 1])
  expect(dips).toEqual([0, LEAF_DIP[1], LEAF_DIP[2], LEAF_DIP[1], 0])
  // And then it is as it was, a little on it, and more to come.
  const after = ticks.slice(start + POUR_TICKS)
  expect(after.every(t => t.v.pour === 0)).toBe(true)
  expect(after[0]!.v.pool).toBe(0)
  expect(after.filter(t => t.v.leaf === 2).every(t => t.v.pool === 0)).toBe(true)
})

test('under a clear sky or in the snow nothing pools and nothing is poured: no leaf is up', () => {
  for (const props of [{ busy: true }, { busy: true, snow: true }] as const) {
    const c = aCat()
    c.setProps(props)
    for (let i = 0; i < 3_000; i++) {
      c.cat.tick()
      expect(c.view().pour).toBe(0)
      expect(c.view().pool).toBe(0)
    }
  }
})

test('under its leaf it gets no wetter: sitting out a long rain it does not shake', () => {
  // Nothing for it to do but sit: Claude at work, and it just sat down.
  const { c, ticks, stepUntil } = rained({ busy: true })
  expect(stepUntil(() => c.view().leaf === 2)).toBe(true)
  const from = ticks.length
  // Every sit from here on: the time it was not under the leaf is all the
  // rain it took, and it is never enough to soak it within these.
  stepUntil(() => false, SOAKED * 2)
  const after = ticks.slice(from)
  const out = after.filter(t => t.v.leaf !== 2).length
  if (out < SOAKED - LEAF_AFTER - LEAF_RISE) expect(after.every(t => t.pose !== 'shed')).toBe(true)
  // And most of that time it was under it.
  expect(after.filter(t => t.v.leaf === 2).length).toBeGreaterThan(after.length / 3)
})

for (const [sky, props] of [
  ['under a clear sky', {}],
  ['in the snow', { snow: true }],
  ['over the snow a clear winter sky leaves', { snow: true, thaw: true }],
] as const) {
  test(`${sky} it takes up no leaf`, () => {
    const c = aCat()
    c.setProps({ ...props, busy: true })
    c.run(3_000)
    expect(c.views.every(v => v.leaf === 0)).toBe(true)
    expect(c.told.every(m => m.shelter === -1)).toBe(true)
  })
}
