import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { CatMessage } from '../types'

const REGION_ROWS = 3
// Taller regions only while something needs the room: a tall region sits over
// the bottom of the conversation and takes its clicks.
// The easter-egg face.
const FACE_ROWS = 7
// Hearts rising over the head while the cat is petted.
const TALL_ROWS = 4
// Carried by the scruff, and falling once let go.
const CARRY_ROWS = 7
const FACE_LIMIT_MS = 11_000
// The cat repeats { tall: true } while it needs the room; past this with no
// word, the region goes back down on its own.
const TALL_LIMIT_MS = 6_000
// Likewise { carry: true }.
const CARRY_LIMIT_MS = 6_000
const LONG_TURN_MS = 10_000

const busy = atom({ plugin: 'prompt-cat', key: 'busy' } as const, false)
const done = atom({ plugin: 'prompt-cat', key: 'done' } as const, 0)
const face = atom({ plugin: 'prompt-cat', key: 'face' } as const, false)
const tall = atom({ plugin: 'prompt-cat', key: 'tall' } as const, false)
const carry = atom({ plugin: 'prompt-cat', key: 'carry' } as const, false)
const typing = atom({ plugin: 'prompt-cat', key: 'typing' } as const, 0)
const oops = atom({ plugin: 'prompt-cat', key: 'oops' } as const, 0)
const pass = atom({ plugin: 'prompt-cat', key: 'pass' } as const, 0)
const fail = atom({ plugin: 'prompt-cat', key: 'fail' } as const, 0)
const snow = atom({ plugin: 'prompt-cat', key: 'snow' } as const, false)
const terrain = atom({ plugin: 'prompt-cat', key: 'terrain' } as const, 0)

// The months it snows: December to February.
const SNOW_MONTHS = new Set([12, 1, 2])
const DAY_MS = 86_400_000
// How many snow fields there are to draw from.
const TERRAINS = 2_000_000_000

// The month (1 to 12, UTC) of a time in milliseconds since the epoch, by
// arithmetic on the day count: the proleptic Gregorian calendar.
const monthOf =(ms: number): number => {
  const z = Math.floor(ms / DAY_MS) + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  return mp < 10 ? mp + 3 : mp - 9
}

// Tools that change things: the cat types at its laptop while they run.
const TYPING_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash'])
// A command that runs a project's tests.
const TEST_COMMAND =
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|ng\s+test\b|vitest\b|jest\b|pytest\b|go\s+test\b|cargo\s+test\b|dotnet\s+test\b|mvn\b[^\n|;&]*\btest\b|gradlew?\b[^\n|;&]*\btest\b|claude\s+plugin\s+test\b)/

const isCatMessage = (data: unknown): data is CatMessage => {
  if (typeof data !== 'object' || data === null) return false
  const d = data as { face?: unknown; tall?: unknown; carry?: unknown }
  return typeof d.face === 'boolean' || typeof d.tall === 'boolean' || typeof d.carry === 'boolean'
}

export const register: Register = on => {
  // Each { tall: true } replaces the last one's deadline.
  let tallGen = 0
  let carryGen = 0

  // A reload lands as a turn ends: start from a quiet, short region.
  on('session.start', async ($, e, next) => {
    await update($, busy, () => false)
    await update($, face, () => false)
    await update($, tall, () => false)
    await update($, carry, () => false)
    await update($, typing, () => 0)
    const now = await $.clock.now()
    const isWinter = SNOW_MONTHS.has(monthOf(now))
    await update($, snow, () => isWinter)
    // A new conversation gets a snow field of its own; a reload keeps it.
    await update($, terrain, seed => seed || 1 + (Math.floor(now) % TERRAINS))
    return next(e)
  })

  // Watches the main loop's tool calls, and changes nothing: each runs and
  // answers as it would. Subagents' calls are left alone.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const isTyping = TYPING_TOOLS.has(e.tool)
    const isTest = e.tool === 'Bash' && TEST_COMMAND.test(e.command)
    if (isTyping) await update($, typing, n => n + 1)
    try {
      const result = await next(e)
      if (isTest && result.deny === undefined) {
        if (result.isError) await update($, fail, n => n + 1)
        else await update($, pass, n => n + 1)
      } else if (result.isError) {
        await update($, oops, n => n + 1)
      }
      return result
    } finally {
      if (isTyping) await update($, typing, n => Math.max(0, n - 1))
    }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, busy, () => true)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, busy, () => false)
      // Nothing is running past a turn's end, whatever a stopped call left.
      await update($, typing, () => 0)
      if (e.reason === 'answer' && e.durationMs > LONG_TURN_MS) await update($, done, n => n + 1)
    }
    return next(e)
  })

  on('ui.message', async ($, e, next) => {
    if (e.element !== 'cat' || !isCatMessage(e.data)) return next(e)
    if ('face' in e.data) {
      const isUp = e.data.face
      await update($, face, () => isUp)
      // Never leave the region tall if the cat goes away before saying so.
      if (isUp) $.clock.after(FACE_LIMIT_MS, () => void update($, face, () => false))
      return {}
    }
    if ('carry' in e.data) {
      const isCarried = e.data.carry
      const gen = ++carryGen
      await update($, carry, () => isCarried)
      if (isCarried) {
        $.clock.after(CARRY_LIMIT_MS, () => {
          if (gen === carryGen) void update($, carry, () => false)
        })
      }
      return {}
    }
    const isTall = e.data.tall
    const gen = ++tallGen
    await update($, tall, () => isTall)
    if (isTall) {
      $.clock.after(TALL_LIMIT_MS, () => {
        if (gen === tallGen) void update($, tall, () => false)
      })
    }
    return {}
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)

    const { Box, Client } = $.ui.resolve(e)
    const { floatColumns, maxColumns } = e.props
    const promptColumns = floatColumns - 2 * maxColumns
    const width = Math.max(20, Math.min(floatColumns, promptColumns))
    const isFaceUp = await read($, face)
    const isTall = await read($, tall)
    const isCarried = await read($, carry)
    const props = {
      busy: await read($, busy),
      done: await read($, done),
      face: isFaceUp,
      typing: await read($, typing),
      oops: await read($, oops),
      pass: await read($, pass),
      fail: await read($, fail),
      snow: await read($, snow),
      terrain: await read($, terrain),
    }
    const height = isFaceUp ? FACE_ROWS : isCarried ? CARRY_ROWS : isTall ? TALL_ROWS : REGION_ROWS

    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={0} bottom={0}>
          <Client key="cat" module="./cat.tsx" width={width} height={height} props={props} />
        </Box>
      </Box>
    )
  })
}
