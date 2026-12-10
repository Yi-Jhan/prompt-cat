import type { PluginState } from 'claude-code'

// ---------------------------------------------------------------------------
// What each drawing is handed: its props' types, picked from what is kept
// (types/index.d.ts), so a change there reaches the hooks module and every
// drawing; what each holds before the hooks module has said anything; and
// how what it is handed is checked, each key as its default's type, or the
// default. A key missing from a default, or from register.tsx's props, does
// not compile.
// ---------------------------------------------------------------------------

type Kept = PluginState['prompt-cat']

/**
 * What the cat is handed: what Claude is up to, whether snow lies and whether
 * that is the thaw (none falling, so none gathers on its head and none fills
 * its prints in), whether it rains, and whether it is December.
 * typing only says whether something is being changed now: the cat does not
 * count, and a count going from one to two would redraw it for nothing.
 */
export type CatProps = Pick<Kept, 'busy' | 'done' | 'oops' | 'pass' | 'fail' | 'snow' | 'thaw' | 'rain' | 'hat'> & { typing: boolean }

/**
 * What the snow is handed: its field's seed, whether it is the thaw (the
 * field settled, nothing falling), and whether it may fall in steps.
 */
export type SnowProps = Pick<Kept, 'terrain' | 'thaw' | 'idle'>

/** What the rain is handed: whether it may fall in steps, and where the cat's leaf is for its drops to end on (-1: none), which way the cat faces under it, and whether the leaf is stuck in the ground over it. */
export type RainProps = Pick<Kept, 'idle' | 'shelter' | 'facing' | 'planted' | 'dip'>

/** What the snowman is handed: the seed of the field it stands in, and whether that has settled. */
export type SnowmanProps = Pick<Kept, 'terrain' | 'thaw'>

export const CAT_DEFAULTS: CatProps = {
  busy: false,
  done: 0,
  typing: false,
  oops: 0,
  pass: 0,
  fail: 0,
  snow: false,
  thaw: false,
  rain: false,
  hat: false,
}

export const SNOW_DEFAULTS: SnowProps = {
  terrain: 0,
  thaw: false,
  idle: false,
}

export const RAIN_DEFAULTS: RainProps = {
  idle: false,
  shelter: -1,
  facing: 1,
  planted: false,
  dip: 0,
}

export const SNOWMAN_DEFAULTS: SnowmanProps = {
  terrain: 0,
  thaw: false,
}

/** Props as handed over, each key kept where it has its default's type. */
export function propsOf<P extends Record<string, boolean | number>>(defaults: P, raw: unknown): P {
  const given = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const out = { ...defaults }
  for (const key of Object.keys(defaults) as (keyof P & string)[]) {
    const value = given[key]
    if (typeof value === typeof defaults[key]) out[key] = value as P[typeof key]
  }
  return out
}
