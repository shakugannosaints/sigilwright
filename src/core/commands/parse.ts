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

/** Autocomplete suggestions for the current input. */
export function suggest(src: string): { verb: string; syntax: string; descKey: string }[] {
  const head = src.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  return R.commands.all()
    .filter(c => c.verbs.some(v => v.startsWith(head)))
    .map(c => ({ verb: c.verbs[0], syntax: c.syntax, descKey: c.descKey }))
}
