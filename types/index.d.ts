// busy: a main-loop turn is running. done: counts main-loop turns that
// answered after more than 10 seconds. rows: how many rows the cat's region
// takes now, as the cat last asked (hooks/region.ts): three, or more while
// hearts, a leap, being carried or the big face need the room. typing:
// main-loop tool calls that change things (edits,
// writes, commands) running now. oops: counts main-loop tool calls that
// reported an error, tests aside. pass, fail: count main-loop test runs
// that passed and failed. snow: it is winter (December to February), so the
// cat sits on a snow field with snow falling (hooks/snow.tsx). terrain: the
// seed that field's rises and dips come from, set once for the conversation;
// 0 before then. idle: the cat last said it is asleep with nobody near, so
// the snow falls in steps.

// What the cat posts: the rows its region should take from now on, and
// whether it is idle.
export type CatMessage = { rows: number; idle: boolean }

declare module 'claude-code' {
  interface PluginState {
    'prompt-cat': {
      busy: boolean
      done: number
      rows: number
      typing: number
      oops: number
      pass: number
      fail: number
      snow: boolean
      terrain: number
      idle: boolean
    }
  }
}
