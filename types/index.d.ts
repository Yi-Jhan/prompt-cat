// busy: a main-loop turn is running. done: counts main-loop turns that
// answered after more than 10 seconds. face: the big face is up and the
// cat's region is drawn tall. tall: hearts or a leap need the region a
// little taller. carry: the cat is held up by the scruff or falling, and the
// region is drawn taller still. typing: main-loop tool calls that change things (edits,
// writes, commands) running now. oops: counts main-loop tool calls that
// reported an error, tests aside. pass, fail: count main-loop test runs
// that passed and failed.
export type CatMessage = { face: boolean } | { tall: boolean } | { carry: boolean }

declare module 'claude-code' {
  interface PluginState {
    'prompt-cat': {
      busy: boolean
      done: number
      face: boolean
      tall: boolean
      carry: boolean
      typing: number
      oops: number
      pass: number
      fail: number
    }
  }
}
