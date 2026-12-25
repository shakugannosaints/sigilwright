import type { CommandResult } from '../core/commands/types'
import { defineCommand, R } from '../core/registry'
import { placeShape } from '../core/sigil/ops'
import { outlineFromSegments, selectedShapes } from '../core/sigil/outline'

defineCommand({
  id: 'cmd.outline', verbs: ['outline'], syntax: 'outline #1 #2 #3', descKey: 'cmd.outline',
  run(cmd, env): CommandResult {
    if (cmd.positional.length || Object.keys(cmd.named).length) throw new Error('unexpected outline arguments')
    const refs = new Set(cmd.refs)
    if (!refs.size && !env.selection.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
    const sources = refs.size ? env.doc.shapes.filter(s => refs.has(s.seq)) : selectedShapes(env.doc, env.selection)
    const shape = refs.size && refs.size !== sources.length ? undefined : outlineFromSegments(env.doc, sources)
    if (!shape) return { ok: false, message: { key: 'cmd.msg.outline' } }
    for (const prim of ['segment', shape.prim]) if (!env.unlocked('prim', prim))
      return { ok: false, message: { key: 'cmd.msg.research', params: { name: R.primitives.must(prim).nameKey } } }
    if (shape.existing) return { ok: true, select: [shape.existing.id],
      message: { key: 'cmd.msg.outlineExists', params: { seq: shape.existing.seq } } }
    if (env.canPlace?.(env.doc, shape.prim) === false) return { ok: false, message: { key: 'cmd.msg.trialShape' } }
    const { doc, ids: select } = placeShape(env.doc, shape.prim, shape.p)
    return { ok: true, doc, select, message: { key: 'cmd.msg.added', params: { seq: doc.nextSeq - 1 } } }
  },
})
