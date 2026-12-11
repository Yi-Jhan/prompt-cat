import { expect, mock, test } from 'claude-code/testing'

import { HANG_H } from '../hooks/frame'
import { PH } from '../hooks/geometry'
import { MAX_ROWS, REGION_ROWS } from '../hooks/region'
import { when } from './sky'

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: 120, isWorking: false, view: {} },
} as const

// A clear conversation, begun from 00:00 UTC on 1 July 2026: the cat alone.
const JULY = when('clear', 1782864000000)

type Drawn = { props?: { bottom?: number; height?: number | string; backgroundColor?: string } }

// The cat sits at the foot of a region as tall as it gets: this far down it.
const LOW = MAX_ROWS - 0.5

// How high anything of the cat is drawn, in rows up from the region's foot:
// its boxes, the one that keeps the pointer aside.
const topOf = (boxes: Drawn[]) =>
  Math.max(...boxes.filter(b => typeof b.props?.height === 'number' && b.props.height !== REGION_ROWS).map(b => (b.props?.bottom ?? 0) + (b.props?.height as number)))

test('picked up, the cat is held over its own rows in a region that was tall enough before the press, and let go it comes back down', async ($, on) => {
  mock.clock(on, { now: JULY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await ui.advance(200)
  const boxes = async () => (await ui.findAll({ type: 'Box', in: 'cat' })) as Drawn[]
  expect(topOf(await boxes())).toBeLessThanOrEqual(REGION_ROWS)

  await ui.pointer({ type: 'down', x: 3, y: Math.floor(LOW), fine: { x: 3.5, y: LOW }, button: 'left' })
  await ui.pointer({ type: 'move', x: 4, y: 1, fine: { x: 4.5, y: 1.2 } })
  await ui.advance(200)
  // The hanging cat is drawn, its scruff up at the hand: above its own rows,
  // and no higher than the region.
  const held = await boxes()
  expect(held.length).toBeGreaterThan(100)
  expect(topOf(held)).toBeGreaterThan(REGION_ROWS + 1)
  expect(topOf(held)).toBeLessThanOrEqual(MAX_ROWS + 0.01)
  expect(HANG_H * PH).toBeLessThanOrEqual(MAX_ROWS)

  await ui.pointer({ type: 'up', x: 4, y: 1, fine: { x: 4.5, y: 1.2 }, button: 'left' })
  await ui.advance(3000)
  await ui.pointer({ type: 'leave', x: 4, y: 1 })
  await ui.advance(200)
  expect(topOf(await boxes())).toBeLessThanOrEqual(REGION_ROWS)
  await ui.unmount()
})
