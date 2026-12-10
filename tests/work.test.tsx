import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { TEST_COMMAND, tallyOf, workOf } from '../hooks/work'
import { when } from './sky'

// ---------------------------------------------------------------------------
// Which commands run a project's tests.
// ---------------------------------------------------------------------------

const TESTS = [
  'npm test',
  'npm run test',
  'npm run test:unit -- --watch=false',
  'pnpm test',
  'yarn test',
  'bun test',
  'npx ng test --include src/app/a.spec.ts',
  'npx vitest run',
  'npx jest src',
  'python -m pytest -q',
  'go test ./...',
  'cargo test',
  'dotnet test',
  'mvn -q test',
  './gradlew test',
  'node --test',
  'npx playwright test',
  'claude plugin test ./prompt-cat',
  '& "C:\\Users\\me\\AppData\\Roaming\\Claude\\claude-code\\2.1\\claude.exe" plugin test $dev 2>&1',
  'cd app && npm test',
]

const NOT_TESTS = [
  'git commit -m "fix test"',
  'ls tests',
  'npm install',
  'npm run build',
  'npm run lint',
  'git status',
  'claude plugin validate ./prompt-cat',
  'Get-ChildItem tests',
  'cat test.txt',
]

for (const command of TESTS) {
  test(`runs tests: ${command}`, () => {
    expect(TEST_COMMAND.test(command)).toBe(true)
  })
}

for (const command of NOT_TESTS) {
  test(`runs no tests: ${command}`, () => {
    expect(TEST_COMMAND.test(command)).toBe(false)
  })
}

// ---------------------------------------------------------------------------
// What a call is, and what its result counts as.
// ---------------------------------------------------------------------------

test('Bash and PowerShell both type, and both may run tests; reading does neither', () => {
  expect(workOf('Bash', 'npm test')).toEqual({ isTyping: true, isTest: true })
  expect(workOf('PowerShell', 'npm test')).toEqual({ isTyping: true, isTest: true })
  expect(workOf('PowerShell', 'git status')).toEqual({ isTyping: true, isTest: false })
  expect(workOf('Edit', undefined)).toEqual({ isTyping: true, isTest: false })
  expect(workOf('Read', undefined)).toEqual({ isTyping: false, isTest: false })
  expect(workOf('Grep', 'npm test')).toEqual({ isTyping: false, isTest: false })
})

test('a test run passes or fails; anything else that goes wrong is an oops; a refused run is not a test', () => {
  const run = workOf('PowerShell', 'npm test')
  const other = workOf('PowerShell', 'git status')
  expect(tallyOf(run, {})).toBe('pass')
  expect(tallyOf(run, { isError: true })).toBe('fail')
  expect(tallyOf(run, { deny: 'no' })).toBe(undefined)
  expect(tallyOf(other, {})).toBe(undefined)
  expect(tallyOf(other, { isError: true })).toBe('oops')
})

// ---------------------------------------------------------------------------
// Through the hook: the counts the cat is handed.
// ---------------------------------------------------------------------------

const BESIDE = {
  plugin: 'prompt-cat',
  surface: 'desktop',
  component: 'BesidePrompt',
  props: { maxColumns: 0, floatRows: 20, floatColumns: 120, isWorking: false, view: {} },
} as const

// A clear conversation, begun from 00:00 UTC on 1 July 2026: the cat is the one Client.
const JULY = when('clear', 1782864000000)

type Node = { type?: string; props?: Record<string, unknown>; children?: unknown }

// The cat's props, as register.tsx drew them.
const catProps = (tree: unknown): Record<string, unknown> | undefined => {
  const n = tree as Node
  if (!n || typeof n !== 'object') return undefined
  if (n.type === 'Client') return n.props?.props as Record<string, unknown>
  const kids = n.props?.children ?? n.children
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const p = catProps(k)
    if (p !== undefined) return p
  }
  return undefined
}

const mounted = async ($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) => {
  mock.clock(on, { now: JULY })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BESIDE)
  const props = async () => catProps(await ui.drawn())
  return { ui, props }
}

test('PowerShell test runs count as passed and failed, other errors as oops, and it types while they run', async ($, on) => {
  // The engine beneath the plugin: each call answers at once, as it ran or
  // failed, and looks at what the cat is handed while it runs.
  let typingMidway: unknown
  let isFailing = false
  let props = async (): Promise<Record<string, unknown> | undefined> => undefined
  on('tool.call', async () => {
    typingMidway = (await props())?.typing
    const result = { stdout: '', stderr: '', interrupted: false }
    return isFailing ? { result, isError: true } : { result }
  })
  const drawing = await mounted($, on)
  const ui = drawing.ui
  props = drawing.props

  await $.tool.call({ tool: 'PowerShell', command: 'npm test' })
  expect(typingMidway).toBe(true)
  isFailing = true
  await $.tool.call({ tool: 'PowerShell', command: '& "C:\\x\\claude.exe" plugin test .' })
  await $.tool.call({ tool: 'PowerShell', command: 'git push' })

  const after = await props()
  expect(after?.pass).toBe(1)
  expect(after?.fail).toBe(1)
  expect(after?.oops).toBe(1)
  expect(after?.typing).toBe(false)
  await ui.unmount()
})
