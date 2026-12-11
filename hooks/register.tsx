import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { MAX_ROWS, REGION_ROWS, dipOf, facingOf, idleOf, plantedOf, shelterOf } from './region'
import type { CatProps, RainProps, SnowProps, SnowmanProps } from './props'
import { monthOf, seedAt, skyOf, snowLies } from './weather'
import { tallyOf, workOf } from './work'

const LONG_TURN_MS = 10_000

const busy = atom({ plugin: 'prompt-cat', key: 'busy' } as const, false)
const done = atom({ plugin: 'prompt-cat', key: 'done' } as const, 0)
const typing = atom({ plugin: 'prompt-cat', key: 'typing' } as const, 0)
const oops = atom({ plugin: 'prompt-cat', key: 'oops' } as const, 0)
const pass = atom({ plugin: 'prompt-cat', key: 'pass' } as const, 0)
const fail = atom({ plugin: 'prompt-cat', key: 'fail' } as const, 0)
const snow = atom({ plugin: 'prompt-cat', key: 'snow' } as const, false)
const thaw = atom({ plugin: 'prompt-cat', key: 'thaw' } as const, false)
const rain = atom({ plugin: 'prompt-cat', key: 'rain' } as const, false)
const terrain = atom({ plugin: 'prompt-cat', key: 'terrain' } as const, 0)
// The cat is asleep with nobody near, as it last said: the snow and the rain
// fall in steps.
const idle = atom({ plugin: 'prompt-cat', key: 'idle' } as const, false)
// Where the cat's leaf is, as it last said (-1: none): the rain ends on it.
const shelter = atom({ plugin: 'prompt-cat', key: 'shelter' } as const, -1)
// Which way the cat faced as it said so: the leaf leans away from its stalk.
const facing = atom({ plugin: 'prompt-cat', key: 'facing' } as const, 1)
// Whether that leaf is stuck in the ground over the cat, asleep, not held up.
const planted = atom({ plugin: 'prompt-cat', key: 'planted' } as const, false)
// How far the leaf it holds is tipped, to pour off the rain pooled on it.
const dip = atom({ plugin: 'prompt-cat', key: 'dip' } as const, 0)
const hat = atom({ plugin: 'prompt-cat', key: 'hat' } as const, false)

// The month the cat wears its Santa hat.
const HAT_MONTH = 12

export const register: Register = on => {
  // A reload lands as a turn ends: start from a quiet cat.
  on('session.start', async ($, e, next) => {
    await update($, busy, () => false)
    await update($, idle, () => false)
    await update($, shelter, () => -1)
    await update($, typing, () => 0)
    const now = await $.clock.now()
    // A new conversation gets a seed of its own; a reload keeps it. From it
    // come its sky (weather.ts), snow, rain or neither, and its snow field,
    // which lies on under a clear winter sky: the thaw.
    const seed = await update($, terrain, was => was || seedAt(now))
    const sky = skyOf(now, seed)
    const isSnowy = snowLies(now, sky)
    await update($, snow, () => isSnowy)
    await update($, thaw, () => isSnowy && sky !== 'snow')
    await update($, rain, () => sky === 'rain')
    await update($, hat, () => monthOf(now) === HAT_MONTH)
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

  // The cat's word (region.ts): whether it is idle, handed on to the snow and
  // the rain, and where its leaf is, handed on to the rain. Nothing of it is
  // the region's height, which is the same whatever the cat is up to.
  on('ui.message', async ($, e, next) => {
    if (e.element !== 'cat') return next(e)
    const isIdle = idleOf(e.data)
    if (isIdle === undefined) return next(e)
    await update($, idle, was => (was === isIdle ? was : isIdle))
    const under = shelterOf(e.data)
    if (under !== undefined) await update($, shelter, was => (was === under ? was : under))
    const way = facingOf(e.data)
    // Only under a leaf does it matter: a cat turning as it walks says nothing new.
    if (way !== undefined && under !== undefined && under >= 0) await update($, facing, was => (was === way ? was : way))
    const stuck = plantedOf(e.data)
    if (stuck !== undefined) await update($, planted, was => (was === stuck ? was : stuck))
    const tipped = dipOf(e.data)
    if (tipped !== undefined) await update($, dip, was => (was === tipped ? was : tipped))
    return {}
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)

    const { Box, Client } = $.ui.resolve(e)
    const { floatColumns, maxColumns } = e.props
    const promptColumns = floatColumns - 2 * maxColumns
    const width = Math.max(20, Math.min(floatColumns, promptColumns))
    // As tall as anything the cat does needs, always (region.ts): its blank
    // rows pass the pointer on, and nothing is laid out again as it plays.
    const height = MAX_ROWS
    const isSnowy = await read($, snow)
    const isThaw = await read($, thaw)
    const isRainy = await read($, rain)
    const props: CatProps = {
      busy: await read($, busy),
      done: await read($, done),
      // The cat only asks whether something is being changed now.
      typing: (await read($, typing)) > 0,
      oops: await read($, oops),
      pass: await read($, pass),
      fail: await read($, fail),
      snow: isSnowy,
      thaw: isThaw,
      rain: isRainy,
      hat: await read($, hat),
    }
    const cat = <Client key="cat" module="./cat.tsx" width={width} height={height} props={props} />
    if (!isSnowy && !isRainy) {
      return (
        <Box width={0}>
          <Box position="absolute" anchor="above" right={0} bottom={0}>
            {cat}
          </Box>
        </Box>
      )
    }

    // What falls lies under the cat, each a Client of its own: its falling
    // redraws it alone, and the cat's drawing stays the cat's size. The snow,
    // falling or settled in the thaw:
    // under it stands the snowman, a Client of its own again, so the field
    // lies over its foot and the three drawings each stay inside what the
    // engine draws. The rain: its drops alone. Each is the cat's own rows
    // tall and no taller: nothing of the sky is drawn over them.
    const isIdle = await read($, idle)
    const seed = await read($, terrain)
    const snowProps: SnowProps = { terrain: seed, thaw: isThaw, idle: isIdle }
    const snowmanProps: SnowmanProps = { terrain: seed, thaw: isThaw }
    const rainProps: RainProps = { idle: isIdle, shelter: await read($, shelter), facing: await read($, facing), planted: await read($, planted), dip: await read($, dip) }
    const sky = isSnowy
      ? [
          <Client key="snowman" module="./snowman.tsx" width={width} height={REGION_ROWS} props={snowmanProps} />,
          <Client key="snow" module="./snow.tsx" width={width} height={REGION_ROWS} props={snowProps} />,
        ]
      : [<Client key="rain" module="./rain.tsx" width={width} height={REGION_ROWS} props={rainProps} />]
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={0} bottom={0}>
          <Box width={width} height={height}>
            {sky.map(under => (
              <Box position="absolute" left={0} bottom={0}>
                {under}
              </Box>
            ))}
            <Box position="absolute" left={0} bottom={0}>
              {cat}
            </Box>
          </Box>
        </Box>
      </Box>
    )
  })
}
