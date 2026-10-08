import { R } from '../registry'
import { resolveDoc } from './ops'
import { ELEMENTS, type ElementId, type ShapeDef, type SigilAnalysis, type SigilDoc } from './types'

/** Inputs/outputs are numeric shape annotations, so every existing document transport retains them. */
export const isFamilyShape = (s: Pick<ShapeDef, 'prim'>) => s.prim === 'sequence' || s.prim === 'limit'
export const hasInput = (s: ShapeDef) => s.p.inputCenter > 0 || s.p.inputRadius > 0
export interface InputCircle { x: number; y: number; r: number }
export interface CircleMap { x: number; y: number; q: number }
export type FamilyProblem = 'locked' | 'missingTemplate' | 'missingSeed' | 'missingAnchor' | 'missingInput' | 'missingOutput'
  | 'unsupportedOutput' | 'notContracting' | 'outsideDomain' | 'duplicateChoices' | 'overlappingChoices'
  | 'collapsed' | 'unprovedGeometry' | 'empty' | 'nestedFamily' | 'tooLarge'
export interface FamilySample { input: InputCircle; weight: number; total: number; response: number }
export interface FamilyResult {
  mode: 'sequence' | 'limit' | 'domain'
  rank: 0 | 1 | 2
  problem?: FamilyProblem
  /** Production is a finite, normalized projection, never cardinality times output. */
  output: Record<ElementId, number>
  load: number
  samples: FamilySample[]
  maps: CircleMap[]
  limit?: InputCircle
  response: boolean
  feedback: boolean
  separation?: number
  bound?: number
}
export interface FamilyPermissions { input: boolean; transfer: boolean; limit: boolean; solutions: boolean }
export const noFamilyPermissions: FamilyPermissions = { input: false, transfer: false, limit: false, solutions: false }
const EPS = 1e-9
const emptyOutput = () => Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Record<ElementId, number>
const modeOf = (shape: ShapeDef): FamilyResult['mode'] => shape.prim === 'sequence' ? 'sequence' : shape.p.all === 1 ? 'domain' : 'limit'
const transform = (a: InputCircle, b: CircleMap): InputCircle => ({ x: b.x + b.q * a.x, y: b.y + b.q * a.y, r: b.q * a.r })

export function instantiateTemplate(doc: SigilDoc, inputs: InputCircle[]): SigilDoc {
  const next = structuredClone(doc)
  for (const s of next.shapes) {
    const c = inputs[s.p.inputCenter - 1], r = inputs[s.p.inputRadius - 1]
    if (c) { s.p.cx = c.x; s.p.cy = c.y; delete s.bind }
    if (r) { if ('R' in s.p) s.p.R = r.r; else if ('r' in s.p) s.p.r = r.r; delete s.bind }
  }
  return resolveDoc(next)
}

/** Explicit affine continuation: an output circle is constructed from an input and a mapper circle. */
export function templateMaps(doc: SigilDoc): { maps: CircleMap[]; problem?: FamilyProblem } {
  const outputs = doc.shapes.filter(s => s.p.familyOutput === 1)
  if (!outputs.length) return { maps: [], problem: 'missingOutput' }
  const maps: CircleMap[] = []
  for (const out of outputs) {
    const source = doc.shapes.find(s => s.id === out.bind?.source)
    const mapper = doc.shapes.find(s => s.seq === out.bind?.args.mapper)
    if (out.bind?.construct !== 'advance' || source?.prim !== 'circle' || source.p.inputCenter !== 1 ||
      !mapper || mapper.prim !== 'circle' || mapper.bind || hasInput(mapper)) return { maps: [], problem: 'unsupportedOutput' }
    const map = { x: mapper.p.cx, y: mapper.p.cy, q: mapper.p.r }
    if (!maps.some(m => Math.abs(m.x - map.x) < EPS && Math.abs(m.y - map.y) < EPS && Math.abs(m.q - map.q) < EPS)) maps.push(map)
  }
  return { maps, ...(maps.length < outputs.length ? { problem: 'duplicateChoices' as const } : {}) }
}

function localCircle(doc: SigilDoc, seq: number, frame: ShapeDef): InputCircle | undefined {
  const s = doc.shapes.find(s => s.seq === seq)
  if (!s || s.prim !== 'circle' || !(s.p.r > 0) || !(frame.p.r > 0)) return
  const x = s.p.cx - frame.p.cx, y = s.p.cy - frame.p.cy, a = -(frame.p.rot ?? 0)
  return { x: (x * Math.cos(a) - y * Math.sin(a)) / frame.p.r,
    y: (x * Math.sin(a) + y * Math.cos(a)) / frame.p.r, r: s.p.r / frame.p.r }
}

/** A declared affine grammar provides an enclosure for every path, including invisible ones.
 * Unsupported dependencies remain playable sequences, but do not receive a false certificate. */
function certifyTemplate(doc: SigilDoc, bound: number, evaluate: (doc: SigilDoc, input: InputCircle) => SigilAnalysis): FamilyProblem | undefined {
  type Position = { moving: boolean; radius: number }
  const positions = new Map<string, Position>()
  const ordinary = new Set(['circle', 'tri', 'square', 'hex', 'pent', 'hept', 'oct', 'star'])
  for (const s of doc.shapes) {
    if (!ordinary.has(s.prim) || s.p.inputCenter > 1 || s.p.inputRadius > 1) {
      if (!s.guide) return 'unprovedGeometry'
      continue
    }
    let position: Position
    if (s.bind) {
      const parent = positions.get(s.bind.source)
      if (!parent || !['inscribe', 'circumcircle', 'incircle', 'advance'].includes(s.bind.construct)) {
        if (!s.guide) return 'unprovedGeometry'
        continue
      }
      const g = R.primitives.must(s.prim).geom(s.p)
      if (s.bind.construct === 'advance') {
        const mapper = doc.shapes.find(m => m.seq === s.bind!.args.mapper)
        if (!mapper || mapper.prim !== 'circle' || mapper.bind || hasInput(mapper)) return 'unprovedGeometry'
        position = { moving: parent.moving, radius: parent.radius * mapper.p.r }
      } else position = { moving: parent.moving, radius: parent.radius === 0 ? 0 : g.radius ?? g.size }
    } else {
      position = { moving: s.p.inputCenter === 1, radius: s.p.inputRadius === 1 ? 0 : s.p.R ?? s.p.r ?? 0 }
    }
    positions.set(s.id, position)
    if (!s.guide && (position.moving ? bound + position.radius : R.primitives.must(s.prim).geom(s.p).extent) > 1 + EPS) return 'outsideDomain'
  }
  const limit = { x: 0, y: 0, r: 0 }
  const a = evaluate(instantiateTemplate(doc, [limit]), limit)
  const witness = a.cores.some(c => c.core.kind !== 'sub' && c.core.kind !== 'derived' && c.value > 0 && c.core.shapeIds.length === 1 &&
    c.core.shapeIds.every(id => positions.get(id)?.moving && (positions.get(id)?.radius ?? 0) > EPS))
  return witness ? undefined : 'collapsed'
}

/** Generate a bounded projection of a complete rule. The certificate never inspects this list. */
export function familyInputs(seed: InputCircle, maps: CircleMap[], mode: FamilyResult['mode']): InputCircle[] {
  if (mode === 'sequence') {
    const out: InputCircle[] = [], map = maps[0]
    let current = seed
    for (let n = 0; n < 12; n++) { out.push(current); current = transform(current, map) }
    return out
  }
  if (mode === 'limit') {
    const m = maps[0]
    return [{ x: m.x / (1 - m.q), y: m.y / (1 - m.q), r: 0 }]
  }
  // Sample the complete prefix space evenly; truncating a breadth-first list would
  // erase later first-step choices when the template has more than two outputs.
  const depth = 6, population = maps.length ** depth, count = Math.min(64, population)
  const words = Array.from({ length: count }, (_, n) => {
    let code = Math.floor((n + .5) * population / count)
    const word = Array<number>(depth)
    for (let i = depth - 1; i >= 0; i--) { word[i] = code % maps.length; code = Math.floor(code / maps.length) }
    return word
  })
  return words.map(word => {
    const tail = maps[word.at(-1)!]
    let point = { x: tail.x / (1 - tail.q), y: tail.y / (1 - tail.q), r: 0 }
    for (const i of [...word].reverse()) point = transform(point, maps[i])
    return point
  })
}

/** Shared finite illustration for the canvas, library, album and native SVG exports. */
export function familyProjection(doc: SigilDoc, shape: ShapeDef, template: SigilDoc, index?: number): SigilDoc[] {
  const seed = localCircle(doc, shape.p.seed, shape), supplied = templateMaps(template)
  const anchor = localCircle(doc, shape.p.anchor, shape)
  const maps = supplied.maps.length ? supplied.maps : anchor ? [{ x: anchor.x, y: anchor.y, q: anchor.r }] : []
  if (!seed || !maps.length || template.shapes.length > 128 || template.shapes.some(isFamilyShape) ||
    maps.some(m => !Number.isFinite(m.x + m.y + m.q) || m.q <= 0 || m.q >= 1)) return []
  const mode = modeOf(shape), inputs = familyInputs(seed, maps, mode)
  const shown = index === undefined ? inputs.slice(0, mode === 'domain' ? 8 : 4) : [inputs[Math.min(index, inputs.length - 1)]]
  return shown.map(input => instantiateTemplate(template, [input]))
}

export function evaluateFamily(doc: SigilDoc, shape: ShapeDef, library: Record<string, { doc: SigilDoc; unresolved?: boolean }>,
  permissions: FamilyPermissions, evaluate: (doc: SigilDoc, input: InputCircle) => SigilAnalysis): FamilyResult {
  const result: FamilyResult = { mode: modeOf(shape), rank: 0, output: emptyOutput(), load: 0, samples: [], maps: [], response: false, feedback: false }
  const fail = (problem: FamilyProblem): FamilyResult => ({ ...result, rank: 0, problem, output: emptyOutput(), load: 0 })
  if (!permissions.input || shape.prim === 'limit' && !permissions.limit || shape.p.all === 1 && !permissions.solutions) return fail('locked')
  const saved = library[`d${shape.p.did}`]
  if (!saved || saved.unresolved) return fail('missingTemplate')
  const template = saved.doc
  if (template.shapes.length > 128) return fail('tooLarge')
  const pending = [template], seen = new Set<SigilDoc>()
  while (pending.length) {
    const body = pending.pop()!
    if (seen.has(body)) continue
    seen.add(body)
    if (body.shapes.some(s => !s.guide && isFamilyShape(s))) return fail('nestedFamily')
    for (const s of body.shapes) if (!s.guide && s.prim === 'sub') {
      const child = library[`d${s.p.did}`]?.doc
      if (child) pending.push(child)
    }
  }
  if (!template.shapes.some(hasInput)) return fail('missingInput')
  const seed = localCircle(doc, shape.p.seed, shape)
  if (!seed) return fail('missingSeed')
  const supplied = templateMaps(template)
  if (permissions.transfer && supplied.maps.length) { result.maps = supplied.maps; result.feedback = true }
  else {
    if (shape.prim === 'limit') return fail(supplied.problem ?? 'missingOutput')
    const anchor = localCircle(doc, shape.p.anchor, shape)
    if (!anchor) return fail('missingAnchor')
    result.maps = [{ x: anchor.x, y: anchor.y, q: anchor.r }]
  }
  if (result.maps.some(m => !Number.isFinite(m.x + m.y + m.q) || m.q <= 0 || m.q >= 1)) return fail('notContracting')
  if (result.maps.some(m => Math.hypot(m.x, m.y) + m.q > 1 + EPS) || Math.hypot(seed.x, seed.y) + seed.r > 1 + EPS) return fail('outsideDomain')
  if (result.mode === 'domain') {
    if (supplied.problem) return fail(supplied.problem)
    if (result.maps.length < 2) return fail(supplied.problem ?? 'duplicateChoices')
    let gap = Infinity
    for (let i = 0; i < result.maps.length; i++) for (let j = i + 1; j < result.maps.length; j++) {
      const a = result.maps[i], b = result.maps[j]
      gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y) - a.q - b.q)
    }
    result.separation = gap
    if (!(gap > EPS)) return fail('overlappingChoices')
    result.bound = Math.max(...result.maps.map(m => Math.hypot(m.x, m.y))) / (1 - Math.max(...result.maps.map(m => m.q)))
    const problem = certifyTemplate(template, result.bound, evaluate)
    if (problem) return fail(problem)
    result.rank = 2
  } else result.rank = 1
  const inputs = familyInputs(seed, result.maps, result.mode)
  if (result.mode === 'limit') {
    result.limit = inputs[0]
    const problem = certifyTemplate(template, Math.hypot(inputs[0].x, inputs[0].y), evaluate)
    if (problem) return fail(problem)
  }
  let weights = 0
  for (const [n, input] of inputs.entries()) {
    const a = evaluate(instantiateTemplate(template, [input]), input)
    if (!Number.isFinite(a.load) || !ELEMENTS.every(e => Number.isFinite(a.output[e]))) return fail('tooLarge')
    const weight = result.mode === 'sequence' ? .5 ** (n + 1) : 1 / inputs.length
    const response = a.lines.find(l => l.rule === 'st.response' && l.active)?.count ?? 0
    result.samples.push({ input, weight, total: a.total, response })
    weights += weight; result.load += weight * a.load
    for (const e of ELEMENTS) result.output[e] += weight * a.output[e]
    result.response ||= response > 0
  }
  result.load /= weights
  for (const e of ELEMENTS) result.output[e] /= weights
  if (!ELEMENTS.some(e => result.output[e] > 0)) return fail('empty')
  return result
}
