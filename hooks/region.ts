import type { CatMessage } from '../types'

// ---------------------------------------------------------------------------
// The cat's region: how many rows it takes, and for how long.
//
// The cat (cat.tsx) says how many rows it needs, and says so again while it
// still needs them. The hooks module (register.tsx) holds the region at that
// height until the word stops, then lets it back down. Both read their
// numbers and the shape of that word here, and nothing else is shared.
//
// The same word says whether the cat is idle: asleep with nobody near. The
// hooks module hands that on to the snow (snow.tsx) and the rain (rain.tsx),
// which then fall in steps. One word for both, as a second post in the same
// frame would replace the first.
// ---------------------------------------------------------------------------

// The region with nothing asking for more.
export const REGION_ROWS = 3
// Taller regions only while something needs the room: a tall region sits over
// the bottom of the conversation and takes its clicks.
// Hearts rising over the head, a leap, a hop, stars.
export const TALL_ROWS = 4
// Carried by the scruff, and falling once let go.
export const CARRY_ROWS = 7
// The easter-egg face.
export const FACE_ROWS = 7
// The tallest the region is ever made, whatever is asked.
export const MAX_ROWS = 7

// The cat asks again this often while it needs more than REGION_ROWS; past
// LEASE_MS with no word, the region goes back down on its own, so it is never
// left tall if the cat goes away before saying so.
export const RENEW_MS = 3_000
export const LEASE_MS = 6_000

/** What the cat is up to that needs room above it. */
export type RegionNeeds = { face: boolean; carry: boolean; tall: boolean }

/** The rows the region needs for all of these at once: the most any asks. */
export const rowsFor = (needs: RegionNeeds): number =>
  Math.max(
    REGION_ROWS,
    needs.face ? FACE_ROWS : 0,
    needs.carry ? CARRY_ROWS : 0,
    needs.tall ? TALL_ROWS : 0,
  )

/** The cat's word, as it is posted. */
export const ask = (rows: number, idle: boolean): CatMessage => ({ rows, idle })

/**
 * The rows a posted message asks for, whole and within what the region may
 * take, or undefined for anything that is no such message.
 */
export const rowsOf = (data: unknown): number | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { rows } = data as { rows?: unknown }
  if (typeof rows !== 'number' || !Number.isFinite(rows)) return undefined
  return Math.max(REGION_ROWS, Math.min(MAX_ROWS, Math.round(rows)))
}

/** Whether a posted message says the cat is idle, or undefined where it does not say. */
export const idleOf = (data: unknown): boolean | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { idle } = data as { idle?: unknown }
  return typeof idle === 'boolean' ? idle : undefined
}
