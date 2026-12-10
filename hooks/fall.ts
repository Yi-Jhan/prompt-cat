import type { ClientSurface } from 'claude-code'

// ---------------------------------------------------------------------------
// The clock of what falls from the sky, the snow (snow.tsx) and the rain
// (rain.tsx): each is drawn from a tick alone, so its state carries a number
// and not every flake or drop.
// ---------------------------------------------------------------------------

export const TICK_MS = 100

/** The tick what falls is drawn at. */
export type Fall = { t: number }

/**
 * Starts the clock: a tick every TICK_MS. `pace` says, each tick, how many
 * ticks pass between redraws: 1, every tick; more, in steps (the cat asleep
 * with nobody near); 0, nothing is falling and it stands still, as it does
 * when asked for less motion.
 */
export function startFall(surface: ClientSurface<Fall>, pace: () => number): void {
  // Ticks since it began.
  let now = 0
  surface.every(TICK_MS, () => {
    now++
    const every = surface.isMotionReduced ? 0 : pace()
    if (every <= 0) return
    const t = now - (now % every)
    if (t !== surface.state?.t) surface.setState({ t })
  })
  surface.setState({ t: 0 })
}
