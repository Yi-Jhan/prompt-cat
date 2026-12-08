import { expect, test } from 'claude-code/testing'

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: 120, isWorking: false, view: {} },
} as const

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown }

// The Client's height, as register.tsx drew it.
const clientRows = (tree: unknown): number | undefined => {
  const n = tree as Node
  if (!n || typeof n !== 'object') return undefined
  if (n.type === 'Client') return n.props?.height as number
  const kids = n.props?.children ?? n.children
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const r = clientRows(k)
    if (r !== undefined) return r
  }
  return undefined
}

test('picking the cat up makes its region taller, and letting go brings it back', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await ui.advance(200)
  expect(clientRows(await ui.drawn())).toBe(3)

  await ui.pointer({ type: 'down', x: 3, y: 2, fine: { x: 3.5, y: 2.5 }, button: 'left' })
  await ui.pointer({ type: 'move', x: 4, y: 1, fine: { x: 4.5, y: 1.2 } })
  await ui.advance(200)
  expect(clientRows(await ui.drawn())).toBe(7)
  // The hanging cat is drawn.
  expect((await ui.findAll({ type: 'Box', in: 'cat' })).length).toBeGreaterThan(100)

  await ui.pointer({ type: 'up', x: 4, y: 1, fine: { x: 4.5, y: 1.2 }, button: 'left' })
  await ui.advance(3000)
  await ui.pointer({ type: 'leave', x: 4, y: 1 })
  await ui.advance(200)
  expect(clientRows(await ui.drawn())).toBe(3)
  await ui.unmount()
})

test('the region is tall before the press: the pointer over the cat readies it', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  await ui.advance(200)
  await ui.pointer({ type: 'move', x: 3, y: 2, fine: { x: 3.5, y: 2.5 } })
  await ui.advance(100)
  expect(clientRows(await ui.drawn())).toBe(7)
  // Away from the cat (the region is 7 rows now, the cat at its bottom).
  await ui.pointer({ type: 'move', x: 40, y: 1, fine: { x: 40.5, y: 1.5 } })
  await ui.advance(1500)
  expect(clientRows(await ui.drawn())).toBe(3)
  await ui.unmount()
})
