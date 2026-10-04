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
})
