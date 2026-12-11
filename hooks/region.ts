import type { CatMessage } from '../types'

// ---------------------------------------------------------------------------
// The cat's region: how many rows it takes, and which of them are the cat's.
//
// The region is as tall as anything the cat does needs, always: the hooks
// module (register.tsx) draws it so and the cat never asks. It was three rows
// and grew as the cat asked, to seven as the pointer came over it, and each
// change went to the hooks module and back and had the cat, the snow and the
// rain all laid out again: the pointer coming over the cat was a hitch.
//
// A float's blank parts pass the pointer on to what is under them, so the
// rows over the cat's own cost the conversation nothing: the cat keeps the
// pointer only in its own rows (cat.tsx), and wherever it is drawn.
//
// What the cat does say (cat.tsx) is whether it is idle: asleep with nobody
// near. The hooks module hands that on to the snow (snow.tsx) and the rain
// (rain.tsx), which then fall in steps. And where the leaf is that the cat
// holds over itself in the rain, handed on to the rain, whose drops end on it.
// One word for all of it, as a second post in the same frame would replace
// the first.
// ---------------------------------------------------------------------------

// The cat's own rows, at the region's foot: where it sits and walks, where the
// snow and the rain fall, and where it keeps the pointer.
export const REGION_ROWS = 3
// The region's rows, all of them: room over the cat's own for hearts rising
// over its head, a leap, a hop, stars; for the cat carried by the scruff and
// falling once let go; and for the easter-egg face.
export const MAX_ROWS = 7

/** The cat's word, as it is posted. shelter: the middle of its leaf (column), or -1 with none over it; facing: which way the cat faces; planted: the leaf is stuck in the ground over it, asleep, not held up. */
// dip: the leaf it holds is tipped to pour off the rain pooled on it, its tip end that much lower (sprite pixels).
export const word = (idle: boolean, shelter = -1, facing: 1 | -1 = 1, planted = false, dip = 0): CatMessage => ({ idle, shelter, facing, planted, dip })

/** Whether a posted message says the cat is idle, or undefined where it does not say. */
export const idleOf = (data: unknown): boolean | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { idle } = data as { idle?: unknown }
  return typeof idle === 'boolean' ? idle : undefined
}

/** Where a posted message says the cat's leaf is (column), -1 for none, or undefined where it does not say. */
export const shelterOf = (data: unknown): number | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { shelter } = data as { shelter?: unknown }
  if (typeof shelter !== 'number' || !Number.isFinite(shelter)) return undefined
  return shelter < 0 ? -1 : shelter
}

/** Which way a posted message says the cat faces, 1 right or -1 left, or undefined where it does not say. */
export const facingOf = (data: unknown): 1 | -1 | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { facing } = data as { facing?: unknown }
  return facing === 1 || facing === -1 ? facing : undefined
}

/** Whether a posted message says the leaf is stuck in the ground over the cat, or undefined where it does not say. */
export const plantedOf = (data: unknown): boolean | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { planted } = data as { planted?: unknown }
  return typeof planted === 'boolean' ? planted : undefined
}

/** How far a posted message says the held leaf is tipped, or undefined where it does not say. */
export const dipOf = (data: unknown): number | undefined => {
  if (typeof data !== 'object' || data === null) return undefined
  const { dip } = data as { dip?: unknown }
  return typeof dip === 'number' && Number.isFinite(dip) ? dip : undefined
}
