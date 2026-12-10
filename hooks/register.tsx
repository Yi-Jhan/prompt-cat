import { atom, read, update } from 'claude-code'
import type { Register, Timer } from 'claude-code'

import { LEASE_MS, REGION_ROWS, idleOf, rowsOf } from './region'
import type { CatProps, SnowProps, SnowmanProps } from './props'
import { tallyOf, workOf } from './work'

const LONG_TURN_MS = 10_000

const busy = atom({ plugin: 'prompt-cat', key: 'busy' } as const, false)
const done = atom({ plugin: 'prompt-cat', key: 'done' } as const, 0)
// How tall the cat's region is: what the cat last asked for (region.ts).
const rows = atom({ plugin: 'prompt-cat', key: 'rows' } as const, REGION_ROWS)
const typing = atom({ plugin: 'prompt-cat', key: 'typing' } as const, 0)
const oops = atom({ plugin: 'prompt-cat', key: 'oops' } as const, 0)
const pass = atom({ plugin: 'prompt-cat', key: 'pass' } as const, 0)
const fail = atom({ plugin: 'prompt-cat', key: 'fail' } as const, 0)
const snow = atom({ plugin: 'prompt-cat', key: 'snow' } as const, false)
const terrain = atom({ plugin: 'prompt-cat', key: 'terrain' } as const, 0)
// The cat is asleep with nobody near, as it last said: the snow falls in steps.
const idle = atom({ plugin: 'prompt-cat', key: 'idle' } as const, false)
const hat = atom({ plugin: 'prompt-cat', key: 'hat' } as const, false)

// The months it snows: December to February.
const SNOW_MONTHS = new Set([12, 1, 2])
// The month the cat wears its Santa hat.
const HAT_MONTH = 12
const DAY_MS = 86_400_000
// How many snow fields there are to draw from.
const TERRAINS = 2_000_000_000

// The month (1 to 12, UTC) of a time in milliseconds since the epoch, by
// arithmetic on the day count: the proleptic Gregorian calendar.
const monthOf = (ms: number): number => {
  const z = Math.floor(ms / DAY_MS) + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  return mp < 10 ? mp + 3 : mp - 9
}

export const register: Register = on => {
  // The lease on a taller region. held: the rows last written, so an ask for
  // the same again only renews. lapse: the timer that ends the lease.
  let held = REGION_ROWS
  let lapse: Timer | undefined
  // Writes of the rows land one after another, in the order they were made.
  let written: Promise<unknown> = Promise.resolve()
  const inOrder = (write: () => Promise<unknown>) => {
    written = written.catch(() => undefined).then(write)
    return written
  }

  // A reload lands as a turn ends: start from a quiet, short region.
  on('session.start', async ($, e, next) => {
    await update($, busy, () => false)
    lapse?.cancel()
    lapse = undefined
    held = REGION_ROWS
    await inOrder(() => update($, rows, () => REGION_ROWS))
    await update($, idle, () => false)
    await update($, typing, () => 0)
    const now = await $.clock.now()
    const month = monthOf(now)
    const isWinter = SNOW_MONTHS.has(month)
    await update($, snow, () => isWinter)
    await update($, hat, () => month === HAT_MONTH)
    // A new conversation gets a snow field of its own; a reload keeps it.
    await update($, terrain, seed => seed || 1 + (Math.floor(now) % TERRAINS))
    return next(e)
  })

  // Watches the main loop's tool calls, and changes nothing: each runs and
  // answers as it would. Subagents' calls are left alone.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const work = workOf(e.tool, e.tool === 'Bash' || e.tool === 'PowerShell' ? e.command : undefined)
    if (work.isTyping) await update($, typing, n => n + 1)
    try {
      const result = await next(e)
      const tally = tallyOf(work, result)
      // Each count by name: the scan reads which state a write reaches.
      if (tally === 'pass') await update($, pass, n => n + 1)
      else if (tally === 'fail') await update($, fail, n => n + 1)
      else if (tally === 'oops') await update($, oops, n => n + 1)
      return result
    } finally {
      if (work.isTyping) await update($, typing, n => Math.max(0, n - 1))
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

  // The cat asks for rows: the region is held there until LEASE_MS past its
  // last ask, each ask replacing the last one's deadline. The same word says
  // whether it is idle, handed on to the snow.
  on('ui.message', async ($, e, next) => {
    if (e.element !== 'cat') return next(e)
    const asked = rowsOf(e.data)
    if (asked === undefined) return next(e)
    const isIdle = idleOf(e.data)
    if (isIdle !== undefined) await update($, idle, was => (was === isIdle ? was : isIdle))
    lapse?.cancel()
    lapse =
      asked > REGION_ROWS
        ? $.clock.after(LEASE_MS, () => {
            lapse = undefined
            held = REGION_ROWS
            void inOrder(() => update($, rows, () => REGION_ROWS))
          })
        : undefined
    if (asked !== held) {
      held = asked
      await inOrder(() => update($, rows, () => asked))
    }
    return {}
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)

    const { Box, Client } = $.ui.resolve(e)
    const { floatColumns, maxColumns } = e.props
    const promptColumns = floatColumns - 2 * maxColumns
    const width = Math.max(20, Math.min(floatColumns, promptColumns))
    const height = await read($, rows)
    const isSnowy = await read($, snow)
    const props: CatProps = {
      busy: await read($, busy),
      done: await read($, done),
      // The cat only asks whether something is being changed now.
      typing: (await read($, typing)) > 0,
      oops: await read($, oops),
      pass: await read($, pass),
      fail: await read($, fail),
      snow: isSnowy,
      hat: await read($, hat),
    }
    const cat = <Client key="cat" module="./cat.tsx" width={width} height={height} props={props} />
    if (!isSnowy) {
      return (
        <Box width={0}>
          <Box position="absolute" anchor="above" right={0} bottom={0}>
            {cat}
          </Box>
        </Box>
      )
    }

    // In winter the snow lies under the cat, a Client of its own: its flakes
    // redraw the snow alone, and the cat's drawing stays the cat's size. Under
    // the snow stands the snowman, a Client of its own again: the field lies
    // over its foot, and the three drawings each stay inside what the engine
    // draws.
    const seed = await read($, terrain)
    const snowProps: SnowProps = { terrain: seed, idle: await read($, idle) }
    const snowmanProps: SnowmanProps = { terrain: seed }
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={0} bottom={0}>
          <Box width={width} height={height}>
            <Box position="absolute" left={0} bottom={0}>
              <Client key="snowman" module="./snowman.tsx" width={width} height={height} props={snowmanProps} />
            </Box>
            <Box position="absolute" left={0} bottom={0}>
              <Client key="snow" module="./snow.tsx" width={width} height={height} props={snowProps} />
            </Box>
            <Box position="absolute" left={0} bottom={0}>
              {cat}
            </Box>
          </Box>
        </Box>
      </Box>
    )
  })
}
