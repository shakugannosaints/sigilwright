import { defineCommand, R } from '../core/registry'
import { rad } from '../core/math/vec'
import { applyConstruct, cleanOverlaps, clearGuides, deleteShapes, moveShapes, placeShape, setGuide, shapesFrame, transformShapes } from '../core/sigil/ops'
import { xfRotate, xfScale } from '../core/sigil/xf'
import type { CommandEnv, CommandResult, ParsedCommand } from '../core/commands/types'
import type { Params } from '../core/sigil/types'
import { commandFill, commandPaint } from '../core/commands/paint'
import { INSCRIPTION_MAX_CHARS } from '../core/sigil/inscription'

const num = (env: CommandEnv, v: string | undefined, fallback: number): number => {
  if (v === undefined) return fallback
  const n = env.num(v)
  if (n === undefined) throw new Error('bad number')
  return n
}
defineCommand({id:'cmd.fill',verbs:['fill'],syntax:'fill x=0 y=0 color=fire',descKey:'cmd.fill',run(cmd,env){try{return {ok:true,doc:commandFill(cmd,env)}}catch(error){return {ok:false,message:{key:error instanceof Error&&error.message.startsWith('paint.editor.')?error.message:'cmd.paint.invalid'}}}}})

/** Resolve target shape ids: explicit #refs, else the selection. */
const targets = (cmd: ParsedCommand, env: CommandEnv): string[] => {
  if (cmd.refs.length) return cmd.refs.map(n => env.doc.shapes.find(s => s.seq === n)?.id).filter((x): x is string => !!x)
  return env.selection
}

function primCommand(prim: string, verbs: string[], syntax: string, build: (cmd: ParsedCommand, env: CommandEnv) => Params) {
  defineCommand({
    id: `cmd.${prim}`,
    verbs,
    syntax,
    descKey: `cmd.${prim}`,
    run(cmd, env): CommandResult {
      if (!env.unlocked('prim', prim)) return { ok: false, message: { key: 'cmd.msg.research', params: { name: R.primitives.must(prim).nameKey } } }
      const params = build(cmd, env)
      if (prim === 'sub' && !env.canEmbed?.(params.did)) return { ok: false, message: { key: 'cmd.msg.sub' } }
      const parts = R.primitives.must(prim).expand?.(params)
      const locked = parts?.find(x => !env.unlocked('prim', x.prim))
      if (locked) return { ok: false, message: { key: 'cmd.msg.research', params: { name: R.primitives.must(locked.prim).nameKey } } }
      const guide = 'guide' in cmd.named
      if (parts && !guide && parts.some(x => env.canPlace?.(env.doc, x.prim, parts.length) === false))
        return { ok: false, message: { key: 'cmd.msg.trialShape' } }
      const r = placeShape(env.doc, prim, params, { guide })
      return { ok: true, doc: r.doc, select: r.ids, message: r.ids.length > 1
        ? { key: 'cmd.msg.constructed', params: { count: r.ids.length } }
        : { key: 'cmd.msg.added', params: { seq: r.doc.nextSeq - 1 } } }
    },
  })
}

const centered = (cmd: ParsedCommand, env: CommandEnv, rKey: 'r' | 'R', defR: number): Params => ({
  cx: num(env, cmd.named.x ?? cmd.named.cx, 0),
  cy: num(env, cmd.named.y ?? cmd.named.cy, 0),
  [rKey]: num(env, cmd.named.r ?? cmd.positional[0], defR),
})

primCommand('circle', ['circle', 'c'], 'circle r=0.5 x=0 y=0', (c, e) => centered(c, e, 'r', 0.5))
primCommand('tri', ['tri', 't'], 'tri r=0.5 rot=90', (c, e) => ({ ...centered(c, e, 'R', 0.5), rot: rad(num(e, c.named.rot, 90)) }))
primCommand('square', ['square', 'sq'], 'square r=0.5 rot=45', (c, e) => ({ ...centered(c, e, 'R', 0.5), rot: rad(num(e, c.named.rot, 45)) }))
primCommand('hex', ['hex', 'h'], 'hex r=0.5 rot=90', (c, e) => ({ ...centered(c, e, 'R', 0.5), rot: rad(num(e, c.named.rot, 90)) }))
primCommand('star', ['star', 'p'], 'star n=5 k=2 r=0.5', (c, e) => {
  const n = num(e, c.named.n, 5)
  // Existing scripts using "star n=8" draw the single-stroke {8/3}.
  return { ...centered(c, e, 'R', 0.5), rot: rad(num(e, c.named.rot, 90)), n, k: num(e, c.named.k, n === 8 ? 3 : 2) }
})
primCommand('segment', ['line', 'l'], 'line x1=0 y1=0 x2=1 y2=0', (c, e) => ({
  x1: num(e, c.named.x1, 0), y1: num(e, c.named.y1, 0), x2: num(e, c.named.x2, 1), y2: num(e, c.named.y2, 0),
}))
primCommand('ray', ['ray'], 'ray x=0 y=0 a=90', (c, e) => ({ x: num(e, c.named.x, 0), y: num(e, c.named.y, 0), a: rad(num(e, c.named.a ?? c.positional[0], 90)) }))

// Share primitive schemas with the numeric editor; console angles are degrees.
for (const [prim, syntax] of [
  ['pent', 'pent r=0.5 x=0 y=0 rot=90'],
  ['itri', 'itri x=0 y=0 h=0.75 w=0.5 rot=-90'],
  ['arc', 'arc x1=-0.5 y1=0 x2=0.5 y2=0 h=0.5'],
  ['rose', 'rose r=0.5 n=6 rot=90'],
  ['cycloid', 'cycloid r=0.5 n=3 rot=90'],
  ['spiral', 'spiral r=0.5 q=6 w=1 rot=0'],
  ['sub', 'sub did=1 r=0.5 x=0 y=0 rot=0'],
] as const) {
  primCommand(prim, [prim], syntax, (cmd, env) => {
    const def = R.primitives.must(prim)
    const p = def.create({ x: 0, y: 0 }, null, { defaultSize: 0.5 })
    for (const spec of def.params) {
      const alias = spec.key === 'cx' || spec.key === 'ax' ? 'x' : spec.key === 'cy' || spec.key === 'ay' ? 'y' : spec.key === 'R' ? 'r' : spec.key.toLowerCase()
      const raw = cmd.named[spec.key.toLowerCase()] ?? cmd.named[alias]
      if (raw === undefined) continue
      let v = num(env, raw, p[spec.key])
      if (spec.kind === 'angle') v = rad(v)
      if (spec.kind === 'int' && (!Number.isInteger(v) || spec.options && !spec.options.includes(v))) throw new Error('invalid variant')
      if (spec.min !== undefined && v < spec.min || spec.max !== undefined && v > spec.max) throw new Error('outside parameter range')
      p[spec.key] = v
    }
    return p
  })
}

defineCommand({
  id: 'cmd.cleanup', verbs: ['cleanup'], syntax: 'cleanup', descKey: 'cmd.cleanup',
  run(cmd, env) {
    if (cmd.refs.length || cmd.positional.length || Object.keys(cmd.named).length) throw new Error('unexpected cleanup arguments')
    const { doc, replacements } = cleanOverlaps(env.doc)
    const select = [...new Set(env.selection.map(id => replacements.get(id) ?? id))]
    return { ok: true, doc, select, message: { key: replacements.size ? 'studio.cleanup.done' : 'studio.cleanup.none', params: { n: replacements.size } } }
  },
})

defineCommand({
  id: 'cmd.clearGuides', verbs: ['clear-guides'], syntax: 'clear-guides', descKey: 'cmd.clearGuides',
  run(_cmd, env) {
    const doc = clearGuides(env.doc)
    return { ok: true, doc, select: env.selection.filter(id => doc.shapes.some(s => s.id === id)) }
  },
})

function constructCommand(id: string, verbs: string[], syntax: string, opts: (cmd: ParsedCommand, env: CommandEnv) => Params) {
  defineCommand({
    id: `cmd.${id}`,
    verbs,
    syntax,
    descKey: `cmd.${id}`,
    run(cmd, env): CommandResult {
      if (!env.unlocked('construct', id)) {
        const tech = R.techniques.all().find(x => x.grants.constructs?.includes(id))
        return { ok: false, message: tech
          ? { key: 'cmd.msg.technique', params: { name: R.constructs.must(id).nameKey, hint: tech.hintKey } }
          : { key: 'cmd.msg.research', params: { name: R.constructs.must(id).nameKey } } }
      }
      const ids = targets(cmd, env)
      if (!ids.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
      let doc = env.doc
      const made: string[] = []
      for (const sid of ids) {
        const s = doc.shapes.find(x => x.id === sid)
        const fam = s ? R.primitives.must(s.prim).family : undefined
        if (!s || !fam || !R.constructs.must(id).accepts(s, fam)) continue
        const r = applyConstruct(doc, sid, id, opts(cmd, env))
        doc = r.doc
        made.push(...r.ids)
      }
      if (!made.length) return { ok: false, message: { key: 'cmd.msg.fits', params: { name: R.constructs.must(id).nameKey } } }
      return { ok: true, doc, select: made, message: { key: 'cmd.msg.constructed', params: { count: made.length } } }
    },
  })
}

constructCommand('circumcircle', ['circum', 'cc'], 'circum #1', () => ({}))
constructCommand('incircle', ['incircle', 'ic'], 'incircle #1', () => ({}))
constructCommand('ring', ['ring'], 'ring #1 f=1.2', (c, e): Params => (c.named.f ? { f: num(e, c.named.f, 1.2) } : {}))
constructCommand('inscribe', ['inscribe', 'in'], 'inscribe #1 sides=3', (c, e) => ({ sides: num(e, c.named.sides ?? c.positional[0], 3), rot: rad(num(e, c.named.rot, 90)) }))
constructCommand('rotate', ['rotate', 'rot'], 'rotate #1 n=6', (c, e) => ({ n: num(e, c.named.n ?? c.positional[0], 3) }))
constructCommand('mirror', ['mirror', 'mi'], 'mirror #1 axis=90', (c, e) => ({ axis: rad(num(e, c.named.axis ?? c.positional[0], 90)) }))
constructCommand('orbit', ['orbit'], 'orbit #1 n=6', (c, e) => ({ n: num(e, c.named.n ?? c.positional[0], 6) }))

defineCommand({
  id: 'cmd.delete', verbs: ['del', 'delete', 'rm'], syntax: 'del #1', descKey: 'cmd.delete',
  run(cmd, env) {
    const ids = targets(cmd, env)
    if (!ids.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
    return { ok: true, doc: deleteShapes(env.doc, ids), select: [] }
  },
})
defineCommand({
  id: 'cmd.guide', verbs: ['guide', 'g'], syntax: 'guide #1', descKey: 'cmd.guide',
  run(cmd, env) {
    const ids = targets(cmd, env)
    if (!ids.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
    const on = !env.doc.shapes.find(s => s.id === ids[0])?.guide
    return { ok: true, doc: setGuide(env.doc, ids, on), select: ids }
  },
})
defineCommand({
  id: 'cmd.move', verbs: ['move', 'mv'], syntax: 'move #1 dx=0.1 dy=0', descKey: 'cmd.move',
  run(cmd, env) {
    const ids = targets(cmd, env)
    if (!ids.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
    return { ok: true, doc: moveShapes(env.doc, ids, { x: num(env, cmd.named.dx, 0), y: num(env, cmd.named.dy, 0) }), select: ids }
  },
})
defineCommand({ id: 'cmd.undo', verbs: ['undo', 'u'], syntax: 'undo', descKey: 'cmd.undo', run: () => ({ ok: true, action: 'undo' }) })
defineCommand({ id: 'cmd.redo', verbs: ['redo'], syntax: 'redo', descKey: 'cmd.redo', run: () => ({ ok: true, action: 'redo' }) })
defineCommand({ id: 'cmd.save', verbs: ['save', 's'], syntax: 'save', descKey: 'cmd.save', run: () => ({ ok: true, action: 'save' }) })
defineCommand({ id: 'cmd.fit', verbs: ['fit', 'f'], syntax: 'fit', descKey: 'cmd.fit', run: () => ({ ok: true, action: 'fit' }) })
defineCommand({ id: 'cmd.clear', verbs: ['clear'], syntax: 'clear', descKey: 'cmd.clear', run: () => ({ ok: true, action: 'clear' }) })
defineCommand({id:'cmd.paint',verbs:['paint'],syntax:'paint #1 color=fire from=0 to=1 strength=1',descKey:'cmd.paint',run(cmd,env){
  try{return {ok:true,doc:commandPaint(cmd,env)}}catch(error){return {ok:false,message:{key:error instanceof Error?error.message:'cmd.paint.invalid'}}}
}})
defineCommand({id:'cmd.ins',verbs:['ins'],syntax:'ins text=ABC',descKey:'cmd.ins',run(cmd,env){
  if(!env.inscription)return {ok:false,message:{key:'cmd.msg.research',params:{name:'rs.ins'}}}
  const text=cmd.named.text??cmd.positional.join(' ')
  if(text.length>INSCRIPTION_MAX_CHARS)return {ok:false,message:{key:'cmd.ins.invalid'}}
  return {ok:true,doc:{...env.doc,ins:{...env.doc.ins,text}}}
}})

/** Pivot for whole-selection transforms: x= y= when given, else the centre of the shapes. */
const pivot = (cmd: ParsedCommand, env: CommandEnv, ids: string[]) => {
  const f = shapesFrame(env.doc, ids, 1e-6)
  return { x: num(env, cmd.named.x, f?.c.x ?? 0), y: num(env, cmd.named.y, f?.c.y ?? 0) }
}
defineCommand({
  id: 'cmd.turn', verbs: ['turn', 'tn'], syntax: 'turn #1 a=30', descKey: 'cmd.turn',
  run(cmd, env) {
    const ids = targets(cmd, env)
    if (!ids.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
    const a = rad(num(env, cmd.named.a ?? cmd.positional[0], 0))
    return { ok: true, doc: transformShapes(env.doc, ids, xfRotate(a, pivot(cmd, env, ids))), select: ids }
  },
})
defineCommand({
  id: 'cmd.scale', verbs: ['scale', 'sc'], syntax: 'scale #1 f=0.5', descKey: 'cmd.scale',
  run(cmd, env) {
    const ids = targets(cmd, env)
    if (!ids.length) return { ok: false, message: { key: 'cmd.msg.pick' } }
    const f = num(env, cmd.named.f ?? cmd.positional[0], 1)
    if (!(f > 0)) return { ok: false, message: { key: 'cmd.msg.scale' } }
    return { ok: true, doc: transformShapes(env.doc, ids, xfScale(f, pivot(cmd, env, ids))), select: ids }
  },
})
