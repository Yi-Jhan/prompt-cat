// ---------------------------------------------------------------------------
// What a main-loop tool call says about Claude's work, for the cat: whether
// it changes things (the cat types at its laptop while it runs), whether it
// runs a project's tests, and what its result counts as. register.tsx keeps
// the counts; this only judges.
// ---------------------------------------------------------------------------

// Tools that change things.
const TYPING_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell'])
// Tools that run a command line, which may run tests.
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])

// A command that runs a project's tests. `claude` may be called by its path
// and quoted, as PowerShell does: `& "C:\...\claude.exe" plugin test`.
export const TEST_COMMAND =
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|ng\s+test\b|vitest\b|jest\b|pytest\b|go\s+test\b|cargo\s+test\b|dotnet\s+test\b|mvn\b[^\n|;&]*\btest\b|gradlew?\b[^\n|;&]*\btest\b|node\s+--test\b|playwright\s+test\b|claude(?:\.exe)?["']?\s+plugin\s+test\b)/

export type Work = { isTyping: boolean; isTest: boolean }

/** What a call of `tool` is, `command` being its command line if it has one. */
export function workOf(tool: string, command: string | undefined): Work {
  return {
    isTyping: TYPING_TOOLS.has(tool),
    isTest: SHELL_TOOLS.has(tool) && command !== undefined && TEST_COMMAND.test(command),
  }
}

/**
 * What the call's result counts as: a test run that passed or failed, a
 * call that went wrong, or nothing. A refused call ran no tests.
 */
export function tallyOf(work: Work, result: { deny?: string; isError?: boolean }): 'pass' | 'fail' | 'oops' | undefined {
  if (work.isTest && result.deny === undefined) return result.isError ? 'fail' : 'pass'
  return result.isError ? 'oops' : undefined
}
