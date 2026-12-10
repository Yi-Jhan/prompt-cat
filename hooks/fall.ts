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
 * Starts the clock: a tick every TICK_MS. Asked for less motion, it stands
 * still; while `isIdle` (the cat asleep with nobody near), it moves on once
 * in `idleEvery` ticks.
 */
export function startFall(surface: ClientSurface<Fall>, isIdle: () => boolean, idleEvery: number): void {
  // Ticks since it began.
  let now = 0
  surface.every(TICK_MS, () => {
    now++
    if (surface.isMotionReduced) return
    const t = isIdle() ? now - (now % idleEvery) : now
    if (t !== surface.state?.t) surface.setState({ t })
  })
  surface.setState({ t: 0 })
}
