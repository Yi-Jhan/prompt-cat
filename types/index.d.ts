// The contract between the hooks module (register.tsx) and its drawings
// (cat.tsx, snow.tsx, snowman.tsx, rain.tsx): what is kept, and what the cat says back. The props
// each drawing is handed are picked from what is kept, in hooks/props.ts.

// busy: a main-loop turn is running. done: counts main-loop turns that
// answered after more than 10 seconds. rows: how many rows the cat's region
// takes now, as the cat last asked (hooks/region.ts): three, or more while
// hearts, a leap, being carried or the big face need the room. typing:
// main-loop tool calls that change things (edits,
// writes, commands) running now. oops: counts main-loop tool calls that
// reported an error, tests aside. pass, fail: count main-loop test runs
// that passed and failed. snow: snow lies in this conversation (hooks/weather.ts:
// it snows in most from December to February, and always at Christmas), so
// the cat sits on a snow field (hooks/snow.tsx), a snowman standing in it
// (hooks/snowman.tsx); the cat's walking leaves paw prints in it, and while
// it falls it gathers on the cat's head. thaw: that snow lies under a clear
// winter sky, so it has settled thinner and none falls: no more gathers and
// the prints stay; never without snow. rain: it rains in this conversation (now and
// then, in any month), so rain falls about the cat (hooks/rain.tsx)
// and its running kicks up water; the cat gets wet, drips, and shakes itself
// dry. Never both. terrain: the conversation's
// seed, set once for it and 0 before then: its sky is drawn from it, and the
// snow field's rises and dips come from it. idle: the cat last said it is asleep with
// nobody near, so the snow and the rain fall in steps. hat: it is December,
// so the cat wears a Santa hat, whatever the sky.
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
      thaw: boolean
      rain: boolean
      terrain: number
      idle: boolean
      hat: boolean
    }
  }
}

/** What the cat posts: the rows its region should take from now on, and whether it is idle. */
export type CatMessage = { rows: number; idle: boolean }
