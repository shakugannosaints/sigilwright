import { R } from '../registry'
import { CommandError, type CommandEnv, type CommandResult, type ParsedCommand } from './types'
import { MAX_LOOP_SHAPES, parseScript } from './script'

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
  } catch (error) {
    return { ok: false, message: error instanceof CommandError ? error.feedback : { key: 'cmd.msg.failed' } }
  }
  const cmd = parseCommand(src)
  if (!cmd) return { ok: false }
  const def = findCommand(cmd.verb)
  if (!def) return { ok: false, message: { key: 'cmd.msg.unknownVerb', params: { verb: cmd.verb } } }
  try {
    return def.run(cmd, env)
  } catch {
    return { ok: false, message: { key: 'cmd.msg.syntax', params: { syntax: def.syntax } } }
  }
}

/** Console statements use newlines or semicolons; numeric expressions contain neither. */
export function splitCommands(src: string): string[] {
  return src.split(/[\r\n;；]+/).map(s => s.trim()).filter(Boolean)
}

/** Read live state after each result, including undo/clear and selection changes. */
export async function runCommands(src: string, getEnv: () => CommandEnv, apply: (r: CommandResult) => void, yieldControl?: () => Promise<void>, options: { cancelled?: () => boolean } = {}) {
  let statements: ReturnType<typeof parseScript>
  try { statements = parseScript(src) } catch (error) {
    return { completed: 0, total: 1, remaining: src, last: { ok: false, message: { key: error instanceof Error && error.message === 'limit' ? 'cmd.msg.loopLimit' : 'cmd.msg.loopSyntax' } } as CommandResult }
  }
  let completed = 0
  let last: CommandResult | undefined
  for (const statement of statements) {
    if (options.cancelled?.()) { last = { ok: false, message: { key: 'cmd.msg.cancelled' } }; break }
    if (statement.loop) {
      const loop = statement.loop, base = getEnv()
      let doc = base.doc, selection = base.selection, calls = 0
      let created = 0
      last = { ok: true }
      const step = loop.end >= loop.start ? 1 : -1
      execution: for (let i = loop.start; step > 0 ? i <= loop.end : i >= loop.end; i += step) {
        for (const command of loop.body) {
          if (options.cancelled?.()) { last = { ok: false, message: { key: 'cmd.msg.cancelled' } }; break execution }
          const def = findCommand(parseCommand(command)?.verb ?? '')
          // Loops are drawing transactions: no save, undo, clear or test-code effects.
          if (!def || ['cmd.save', 'cmd.undo', 'cmd.redo', 'cmd.clear', 'cmd.fit'].includes(def.id)) {
            last = { ok: false, message: { key: 'cmd.msg.loopCommand', params: { i, command } } }; break execution
          }
          const result = runCommand(command, { ...base, doc, selection, runTestCode: undefined,
            num: value => base.num(value.replace(new RegExp(`\\b${loop.variable}\\b`, 'gi'), `(${i})`)) })
          if (!result.ok || result.action) {
            last = { ok: false, message: { key: 'cmd.msg.loopFailed', params: { i, command } } }; break execution
          }
          if (result.doc) {
            const previousIds = new Set(doc.shapes.map(s => s.id))
            created += result.doc.shapes.filter(s => !previousIds.has(s.id)).length
            if (created > MAX_LOOP_SHAPES) { last = { ok: false, message: { key: 'cmd.msg.loopLimit' } }; break execution }
            doc = result.doc
          }
          selection = result.select ?? selection
          if (++calls % 16 === 0) await yieldControl?.()
        }
      }
      if (last.ok && options.cancelled?.()) last = { ok: false, message: { key: 'cmd.msg.cancelled' } }
      if (last.ok && getEnv().doc !== base.doc) last = { ok: false, message: { key: 'cmd.msg.loopChanged' } }
      if (last.ok) { last = { ok: true, doc, select: selection, message: { key: 'cmd.msg.loopDone', params: { count: Math.abs(loop.end - loop.start) + 1 } } }; apply(last) }
    } else {
      const env = getEnv()
      try {
        last = await env.runTestCodeAsync?.(statement.source) ? { ok: true } : runCommand(statement.source, env)
      } catch (error) {
        last = { ok: false, message: options.cancelled?.() ? { key: 'cmd.msg.cancelled' }
          : error instanceof CommandError ? error.feedback : { key: 'cmd.msg.failed' } }
      }
      if (last.ok) apply(last)
    }
    if (!last.ok) break
    completed++
    // Long pasted scripts periodically give input/rendering a chance to run.
    if (completed % 16 === 0 && completed < statements.length) await yieldControl?.()
  }
  return { completed, total: statements.length, last, remaining: statements.slice(completed).map(s => s.source).join('\n') }
}

/** Statement around the caret, for completion without replacing a pasted script. */
export function commandAt(src: string, caret: number) {
  const before = src.slice(0, caret), after = src.slice(caret)
  const start = Math.max(...['\r', '\n', ';', '；', '{', '}'].map(c => before.lastIndexOf(c))) + 1
  const next = after.search(/[\r\n;；{}]/)
  const end = next < 0 ? src.length : caret + next
  return { start, end, text: src.slice(start, end) }
}

/** Autocomplete suggestions for the current input. */
export function suggest(src: string): { verb: string; syntax: string; descKey: string }[] {
  const head = src.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  const commands = R.commands.all()
    .filter(c => c.verbs.some(v => v.startsWith(head)))
    .map(c => ({ verb: c.verbs[0], syntax: c.syntax, descKey: c.descKey }))
  return 'for'.startsWith(head) ? [{ verb: 'for', syntax: 'for i=0..5 { circle r=0.1+i*0.05 }', descKey: 'cmd.for' }, ...commands] : commands
}
