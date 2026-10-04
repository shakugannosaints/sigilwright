import { R } from '../registry'
import type { CommandEnv, CommandResult, ParsedCommand } from './types'

export function parseCommand(src: string): ParsedCommand | null {
  const toks = src.trim().split(/\s+/).filter(Boolean)
  if (toks.length === 0) return null
  const cmd: ParsedCommand = { verb: toks[0].toLowerCase(), positional: [], named: {}, refs: [] }
  for (const t of toks.slice(1)) {
    const ref = /^#(\d+)$/.exec(t)
    if (ref) { cmd.refs.push(Number(ref[1])); continue }
    const eq = t.indexOf('=')
    if (eq > 0) cmd.named[t.slice(0, eq).toLowerCase()] = t.slice(eq + 1)
    else cmd.positional.push(t)
  }
  return cmd
}

export function findCommand(verb: string) {
  return R.commands.all().find(c => c.verbs.includes(verb))
}

export function runCommand(src: string, env: CommandEnv): CommandResult {
  try {
    if (env.runTestCode?.(src)) return { ok: true }
  } catch {
    return { ok: false, message: { key: 'cmd.msg.failed' } }
  }
  const cmd = parseCommand(src)
  if (!cmd) return { ok: false }
  const def = findCommand(cmd.verb)
  if (!def) return { ok: false, message: { key: 'cmd.msg.unknownVerb', params: { verb: cmd.verb } } }
  try {
    return def.run(cmd, env)
  } catch (e) {
    return { ok: false, message: { key: 'cmd.msg.syntax', params: { syntax: def.syntax } } }
  }
}

/** Console statements use newlines or semicolons; numeric expressions contain neither. */
export function splitCommands(src: string): string[] {
  return src.split(/[\r\n;；]+/).map(s => s.trim()).filter(Boolean)
}

/** Read live state after each result, including undo/clear and selection changes. */
export async function runCommands(src: string, getEnv: () => CommandEnv, apply: (r: CommandResult) => void, yieldControl?: () => Promise<void>) {
  const statements = splitCommands(src)
  let completed = 0
  let last: CommandResult | undefined
  for (const statement of statements) {
    last = runCommand(statement, getEnv())
    if (!last.ok) break
    apply(last)
    completed++
    // Long pasted scripts periodically give input/rendering a chance to run.
    if (completed % 16 === 0 && completed < statements.length) await yieldControl?.()
  }
  return { completed, total: statements.length, last, remaining: statements.slice(completed).join('\n') }
}

/** Statement around the caret, for completion without replacing a pasted script. */
export function commandAt(src: string, caret: number) {
  const before = src.slice(0, caret), after = src.slice(caret)
  const start = Math.max(...['\r', '\n', ';', '；'].map(c => before.lastIndexOf(c))) + 1
  const next = after.search(/[\r\n;；]/)
  const end = next < 0 ? src.length : caret + next
  return { start, end, text: src.slice(start, end) }
}

/** Autocomplete suggestions for the current input. */
export function suggest(src: string): { verb: string; syntax: string; descKey: string }[] {
  const head = src.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  return R.commands.all()
    .filter(c => c.verbs.some(v => v.startsWith(head)))
    .map(c => ({ verb: c.verbs[0], syntax: c.syntax, descKey: c.descKey }))
}
