import { describe, expect, it } from 'vitest'
import '../src/content'
import { runCommand, runCommands, suggest } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'
import { emptyDoc } from '../src/core/sigil/types'
import type { CommandEnv, CommandResult } from '../src/core/commands/types'

function consoleState() {
  let doc = emptyDoc(), selection: string[] = []
  const getEnv = (): CommandEnv => ({ doc, selection, unlocked: () => true, num: tryEvaluate })
  const apply = (r: CommandResult) => {
    if (r.doc) doc = r.doc
    if (r.select) selection = r.select
  }
  const run = (source: string) => runCommands(source, getEnv, apply)
  return { getEnv, run }
}

describe('console selection with coincident geometry', () => {
  it('cleans the whole document and maps selected copies to their retained shapes', async () => {
    const state = consoleState()
    await state.run('circle r=0.3; circle r=0.3; line; line')
    const before = state.getEnv()
    const result = runCommand('cleanup', { ...before, selection: before.doc.shapes.map(s => s.id) })
    expect(result.ok).toBe(true)
    expect(result.doc!.shapes.map(s => s.id)).toEqual(['s1', 's3'])
    expect(result.doc!.nextSeq).toBe(5)
    expect(result.select).toEqual(['s1', 's3'])
    expect(result.message).toEqual({ key: 'studio.cleanup.done', params: { n: 2 } })
    expect(before.doc.shapes).toHaveLength(4)
    await state.run('cleanup; move dx=0.2')
    expect(state.getEnv().selection).toEqual(['s3'])
    expect(state.getEnv().doc.shapes[0].p.cx).toBe(0)
    expect(state.getEnv().doc.shapes[1].p.x1).toBeCloseTo(.2)
    expect(suggest('cleanu').some(s => s.verb === 'cleanup')).toBe(true)
  })

  it('keeps partial overlaps and separates guides, reporting a no-op when clean', async () => {
    const state = consoleState()
    await state.run('line; line x1=0.2 x2=0.7; line guide=1')
    const before = state.getEnv()
    const result = runCommand('cleanup', before)
    expect(result.doc).toBe(before.doc)
    expect(result.select).toEqual(before.selection)
    expect(result.message?.key).toBe('studio.cleanup.none')
  })

  it('rejects arguments rather than silently treating shape references as a global cleanup', async () => {
    const state = consoleState()
    await state.run('circle; circle')
    for (const command of ['cleanup #2', 'cleanup selected', 'cleanup selected=1']) {
      const result = runCommand(command, state.getEnv())
      expect(result.ok).toBe(false)
      expect(result.message?.key).toBe('cmd.msg.syntax')
      expect(result.doc).toBeUndefined()
    }
    expect(state.getEnv().doc.shapes).toHaveLength(2)
  })

  it('selects the latest added primitive rather than every coincident primitive', async () => {
    const state = consoleState()
    expect((await state.run('line; line')).completed).toBe(2)
    const { doc, selection } = state.getEnv()
    expect(doc.shapes).toHaveLength(2)
    expect(doc.shapes[0].p).toEqual(doc.shapes[1].p)
    expect(selection).toEqual([doc.shapes[1].id])
    await state.run('turn a=90 x=0 y=0')
    const shapes = state.getEnv().doc.shapes
    expect(shapes[0].p).toEqual(doc.shapes[0].p)
    expect(shapes[1].p.x2).toBeCloseTo(0)
    expect(shapes[1].p.y2).toBeCloseTo(1)
  })

  it('turns all explicitly referenced coincident shapes without deduplicating them', async () => {
    const state = consoleState()
    const result = await state.run('line; line; turn #1 #2 a=90 x=0 y=0')
    expect(result.completed).toBe(3)
    const { doc, selection } = state.getEnv()
    expect(selection).toEqual(doc.shapes.map(s => s.id))
    expect(doc.shapes).toHaveLength(2)
    for (const s of doc.shapes) {
      expect(s.p.x2).toBeCloseTo(0)
      expect(s.p.y2).toBeCloseTo(1)
    }
  })

  it('an explicit reference overrides the current selection even for coincident shapes', async () => {
    const state = consoleState()
    await state.run('line; line; turn #1 a=90 x=0 y=0')
    const { doc, selection } = state.getEnv()
    expect(selection).toEqual([doc.shapes[0].id])
    expect(doc.shapes[0].p.y2).toBeCloseTo(1)
    expect(doc.shapes[1].p.y2).toBe(0)
  })

  it('selects every newly constructed copy even when all copies coincide', async () => {
    const state = consoleState()
    await state.run('circle r=0.5; rotate n=4')
    const { doc, selection } = state.getEnv()
    expect(doc.shapes).toHaveLength(4)
    expect(selection).toEqual(doc.shapes.slice(1).map(s => s.id))
    for (const s of doc.shapes) expect(s.p).toEqual(doc.shapes[0].p)
    await state.run('turn a=90 x=0.2 y=0')
    const after = state.getEnv()
    expect(after.selection).toEqual(selection)
    expect(after.doc.shapes[0].p.cx).toBe(0)
    for (const s of after.doc.shapes.slice(1)) {
      expect(s.p.cx).toBeCloseTo(.2)
      expect(s.p.cy).toBeCloseTo(-.2)
    }
  })

  it('keeps only the last iteration selected after a loop adding coincident shapes', async () => {
    const state = consoleState()
    await state.run('for i=0..2 { line }')
    const { doc, selection } = state.getEnv()
    expect(doc.shapes).toHaveLength(3)
    expect(selection).toEqual([doc.shapes[2].id])
  })
})
