import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { commandAt, runCommands, splitCommands } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import type { CommandEnv, CommandResult } from '../src/core/commands/types'

function consoleState() {
  let doc = emptyDoc(), selection: string[] = []
  const undo: SigilDoc[] = [], redo: SigilDoc[] = []
  const getEnv = (): CommandEnv => ({ doc, selection, unlocked: () => true, num: tryEvaluate })
  const apply = (r: CommandResult) => {
    if (r.doc) { undo.push(doc); doc = r.doc; redo.length = 0 }
    if (r.select) selection = r.select
    if (r.action === 'clear') { undo.push(doc); doc = emptyDoc(); selection = [] }
    if (r.action === 'undo' && undo.length) { redo.push(doc); doc = undo.pop()!; selection = [] }
    if (r.action === 'redo' && redo.length) { undo.push(doc); doc = redo.pop()!; selection = [] }
  }
  return { getEnv, apply }
}

describe('console scripts', () => {
  it('undoes and redoes cleanup as a single document edit', async () => {
    const state = consoleState()
    await runCommands('circle; circle; cleanup', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes.map(s => s.id)).toEqual(['s1'])
    expect(state.getEnv().selection).toEqual(['s1'])
    await runCommands('undo', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes.map(s => s.id)).toEqual(['s1', 's2'])
    await runCommands('redo', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes.map(s => s.id)).toEqual(['s1'])
  })

  it('splits pasted CRLF, blank lines and both semicolons without breaking expressions or refs', () => {
    expect(splitCommands(' \r\n circle r=sqrt(3)/2;\n； tri r=1/3 \r\nmove #1 x=0.2;; ')).toEqual([
      'circle r=sqrt(3)/2', 'tri r=1/3', 'move #1 x=0.2',
    ])
  })

  it('passes new shapes and the latest selection to following statements', async () => {
    const state = consoleState()
    const result = await runCommands('circle r=1/3; move dx=0.2 dy=0.1\ntri r=0.5; move #1 dx=0.1 dy=0', state.getEnv, state.apply)
    expect(result.completed).toBe(4)
    expect(result.remaining).toBe('')
    const doc = state.getEnv().doc
    expect(doc.shapes).toHaveLength(2)
    expect(doc.shapes[0].p.r).toBe(1 / 3)
    expect(doc.shapes[0].p.cx).toBeCloseTo(.3)
    expect(doc.shapes[0].p.cy).toBeCloseTo(.1)
    expect(doc.shapes[1].p.cx).toBe(0)
  })

  it('stops at the first error and retains only the failed and pending statements', async () => {
    const state = consoleState()
    const result = await runCommands('circle; unknown-command; tri', state.getEnv, state.apply)
    expect(result.completed).toBe(1)
    expect(result.total).toBe(3)
    expect(result.last?.ok).toBe(false)
    expect(result.remaining).toBe('unknown-command\ntri')
    expect(state.getEnv().doc.shapes).toHaveLength(1)
    const retry = await runCommands(result.remaining.replace('unknown-command', 'square'), state.getEnv, state.apply)
    expect(retry.completed).toBe(2)
    expect(state.getEnv().doc.shapes.map(s => s.prim)).toEqual(['circle', 'square', 'tri'])
  })

  it('reads live state after undo, redo and clear actions', async () => {
    const state = consoleState()
    await runCommands('circle;tri;undo;redo;clear;square', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes.map(s => s.prim)).toEqual(['square'])
  })

  it('yields during long scripts, preserving sequential execution', async () => {
    const state = consoleState(), yields = vi.fn(async () => {
      expect(state.getEnv().doc.shapes).toHaveLength(16)
    })
    const result = await runCommands(Array(17).fill('circle').join('\n'), state.getEnv, state.apply, yields)
    expect(result.completed).toBe(17)
    expect(yields).toHaveBeenCalledTimes(1)
    const empty = await runCommands(' ;\n；', state.getEnv, state.apply, yields)
    expect(empty.completed).toBe(0)
    expect(empty.last).toBeUndefined()
  })

  it('locates completion at the caret, including an empty new line', () => {
    for (const separator of ['\n', '\r\n', ';', '；']) {
      const prefix = `circle${separator}`, src = `${prefix}tr${separator}square`
      const active = commandAt(src, prefix.length + 2)
      expect(active).toEqual({ start: prefix.length, end: prefix.length + 2, text: 'tr' })
      expect(src.slice(0, active.start) + 'tri ' + src.slice(active.end)).toBe(`${prefix}tri ${separator}square`)
      expect(commandAt(prefix, prefix.length).text).toBe('')
    }
  })

  it('draws an inclusive loop with numeric expressions and undoes the entire loop once', async () => {
    const state = consoleState()
    const result = await runCommands('circle r=0.9; for i=0..5 { circle r=0.1+i*0.05; move dx=i/10 }', state.getEnv, state.apply)
    expect(result.completed).toBe(2)
    expect(state.getEnv().doc.shapes).toHaveLength(7)
    expect(state.getEnv().doc.shapes.slice(1).map(s => s.p.cx)).toEqual([0, .1, .2, .3, .4, .5])
    expect(state.getEnv().doc.shapes[6].p.r).toBeCloseTo(.35)
    await runCommands('undo', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes).toHaveLength(1)
    await runCommands('redo', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes).toHaveLength(7)
  })

  it('supports descending and negative ranges without replacing function names', async () => {
    const state = consoleState()
    await runCommands('for n=1..-1 { circle x=n y=sin(n*90) r=1e-2 }', state.getEnv, state.apply)
    expect(state.getEnv().doc.shapes.map(s => s.p.cx)).toEqual([1, 0, -1])
    expect(state.getEnv().doc.shapes.map(s => s.p.cy)).toEqual([1, 0, -1])
    expect(state.getEnv().doc.shapes[0].p.r).toBe(.01)
  })

  it('rejects nesting, malformed ranges, reserved variables and oversized loops before applying anything', async () => {
    for (const source of ['for i=0..100 { circle }', 'for i=0..5 { for j=0..1 { circle } }', 'for i=0..1 { circle', 'for i=0.5..1 { circle }', 'for pi=0..1 { circle }']) {
      const state = consoleState(), result = await runCommands(`circle; ${source}`, state.getEnv, state.apply)
      expect(result.completed).toBe(0)
      expect(result.last?.ok).toBe(false)
      expect(state.getEnv().doc.shapes).toHaveLength(0)
    }
  })

  it('keeps unlock gates and rolls back a loop failing after earlier iterations', async () => {
    const state = consoleState(), source = 'for i=0..2 { circle r=1/(1-i) }'
    const fail = await runCommands(source, state.getEnv, state.apply)
    expect(fail.last?.ok).toBe(false)
    expect(fail.last?.message?.params?.i).toBeDefined()
    expect(state.getEnv().doc.shapes).toHaveLength(0)
    expect(fail.remaining).toBe(source)
    const locked = await runCommands('for i=0..2 { circle }', () => ({ ...state.getEnv(), unlocked: () => false }), state.apply)
    expect(locked.last?.ok).toBe(false)
    expect(state.getEnv().doc.shapes).toHaveLength(0)
  })

  it('prevents action and test-code side effects inside a loop', async () => {
    for (const command of ['save', 'undo', 'clear', 'whosyourdaddy']) {
      const state = consoleState(), cheat = vi.fn(() => true)
      const result = await runCommands(`for i=0..2 { circle; ${command} }`, () => ({ ...state.getEnv(), runTestCode: cheat }), state.apply)
      expect(result.last?.ok).toBe(false)
      expect(state.getEnv().doc.shapes).toHaveLength(0)
      expect(cheat).not.toHaveBeenCalled()
    }
  })

  it('allows cancellation at a yield without applying the partially drawn loop', async () => {
    const state = consoleState()
    let cancelled = false
    const result = await runCommands('circle; for i=0..99 { tri }; square', state.getEnv, state.apply,
      async () => { cancelled = true }, { cancelled: () => cancelled })
    expect(result.completed).toBe(1)
    expect(result.last?.message?.key).toBe('cmd.msg.cancelled')
    expect(state.getEnv().doc.shapes.map(s => s.prim)).toEqual(['circle'])
    expect(result.remaining).toContain('for i=0..99')
  })

  it('does not overwrite edits made while a loop yields', async () => {
    const state = consoleState()
    const result = await runCommands('for i=0..20 { circle }', state.getEnv, state.apply,
      async () => { await runCommands('tri', state.getEnv, state.apply) })
    expect(result.last?.message?.key).toBe('cmd.msg.loopChanged')
    expect(state.getEnv().doc.shapes.map(s => s.prim)).toEqual(['tri'])
  })

  it('limits expanded command counts and shapes created by compound primitives', async () => {
    const state = consoleState()
    const commands = await runCommands(`for i=0..99 { ${Array(11).fill('circle').join(';')} }`, state.getEnv, state.apply)
    expect(commands.last?.message?.key).toBe('cmd.msg.loopLimit')
    const shapes = await runCommands('for i=0..99 { circle;tri;square;hex;circle;tri }', state.getEnv, state.apply)
    expect(shapes.last?.message?.key).toBe('cmd.msg.loopLimit')
    expect(state.getEnv().doc.shapes).toHaveLength(0)
  })
})
