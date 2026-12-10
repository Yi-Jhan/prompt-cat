import { seedAt, skyOf } from '../hooks/weather'
import type { Sky } from '../hooks/weather'

/**
 * The first time from `from`, a minute at a time, at which a conversation
 * begun has such a sky: a conversation draws its own, so a test that wants
 * snow, rain or neither takes its time from here.
 */
export const when = (sky: Sky, from: number): number => {
  let at = from
  while (skyOf(at, seedAt(at)) !== sky) at += 60_000
  return at
}
