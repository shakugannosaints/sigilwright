import Decimal from 'break_eternity.js'
import { validInkBands } from '../ink/pigment'
import { R } from '../registry'
import { SCHEMA } from '../economy/state'
import { finitePrimitive } from './retiredInfinity'
import type { SigilDoc } from '../sigil/types'
import { validDocumentPaint } from '../paint/profile'

type Json = Record<string, unknown>
const record = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)
function bad(field: string): never { throw new Error(`incompatible save: ${field}`) }

/** Validate loop-driving parameters without clamping coordinates or changing geometry. */
export function validateShapeParameters(prim: string, params: Json, field: string): void {
  const def = R.primitives.get(finitePrimitive(prim))
  if (!def) return
  for (const p of def.params) {
    const n = params[p.key]
    if (prim === 'spiral' && p.key === 'w' && n === undefined) continue // Historic clockwise spirals.
    if (typeof n !== 'number' || !Number.isFinite(n)) bad(`${field}.${p.key}`)
    if (p.kind !== 'int') continue
    if (!Number.isSafeInteger(n) || p.min !== undefined && n < p.min || p.max !== undefined && n > p.max ||
      p.options && !p.options.includes(n) && !(prim === 'star' && p.key === 'n' && n === 6)) bad(`${field}.${p.key}`)
  }
}

/** Reject incompatible data before migrations or geometry can start traversing it. */
export function validateSaveData(value: unknown): asserts value is Json {
  if (!record(value)) bad('root')
  const version = Number(value.schema ?? 1)
  if (!Number.isInteger(version) || version < 1 || version > SCHEMA) bad('schema')
  if(value.heritage!=null){
    const h=value.heritage
    if(!record(h)||h.version!==1||!record(h.works)||!record(h.exploration)||!record(h.report))bad('heritage')
    const {works,exploration,report}=h
    if(!Array.isArray(h.originals)||h.originals.some(o=>!record(o)||typeof o.encoded!=='string'||!o.encoded.startsWith('SWO1.')||!Number.isFinite(o.at))||
      works.version!==1||!Array.isArray(works.unavailable)||works.unavailable.some(w=>!record(w)||typeof w.path!=='string'||typeof w.name!=='string'||typeof w.reason!=='string')||
      exploration.version!==1||typeof report.mode!=='string'||!['progress','restart'].includes(report.mode)||!Array.isArray(report.skipped)||
      report.skipped.some(s=>!record(s)||typeof s.path!=='string'||typeof s.reason!=='string')||
      ['designs','archivedWorks','discoveries'].some(k=>!Number.isSafeInteger(report[k])||(report[k] as number)<0)||
      ['named','namedDiscoveries','leyDiscoveries','rules','leyCollected'].some(k=>!record(exploration[k]))||
      ['techniques','researchDiscoveries'].some(k=>!Array.isArray(exploration[k])||(exploration[k] as unknown[]).some(id=>typeof id!=='string')))bad('heritage')
  }
  // Pure storage readers may run before content registration; game loaders register content first.
  const knownNodes = R.nodes.all().length > 0, knownShapes = R.primitives.all().length > 0
  for (const key of ['res', 'life', 'run', 'prestige', 'upgrades', 'researchLv', 'flags', 'rules', 'designs', 'named', 'trials', 'automation', 'starCosts']) {
    if (value[key] != null && !record(value[key])) bad(key)
  }
  for (const key of ['research', 'researchHistory', 'techniques', 'stars', 'starHistory', 'designOrder', 'seen']) {
    if (value[key] != null && (!Array.isArray(value[key]) || value[key].some(id => typeof id !== 'string'))) bad(key)
  }
  for (const key of ['upgrades', 'researchLv', 'flags']) for (const [id, level] of Object.entries(value[key] as Json ?? {})) {
    if (typeof level !== 'number' || !Number.isFinite(level) || (key !== 'flags' && (!Number.isSafeInteger(level) || level < 0))) bad(`${key}.${id}`)
  }
  for (const key of ['created', 'lastSeen']) if (value[key] != null && (typeof value[key] !== 'number' || !Number.isFinite(value[key]))) bad(key)
  if(value.offlineProgress!=null) {
    const p=value.offlineProgress
    if(!record(p)||typeof p.total!=='number'||!Number.isFinite(p.total)||p.total<0||typeof p.remaining!=='number'||!Number.isFinite(p.remaining)||p.remaining<0||p.remaining>p.total||typeof p.until!=='number'||!Number.isFinite(p.until)||typeof p.started!=='boolean'||typeof p.capped!=='boolean'||!record(p.before))bad('offlineProgress')
    if(p.fast!==undefined&&p.fast!==true)bad('offlineProgress.fast')
    for(const n of Object.values(p.before))if(typeof n!=='string'||!new Decimal(n).isFinite())bad('offlineProgress.before')
    if(value.speedrun!=null)bad('offlineProgress.speedrun')
  }
  if (value.nextId != null && (!Number.isSafeInteger(value.nextId) || (value.nextId as number) < 1)) bad('nextId')
  if (value.automationPhase != null && (typeof value.automationPhase !== 'number' || !Number.isFinite(value.automationPhase) || value.automationPhase < 0 || value.automationPhase >= .5)) bad('automationPhase')
  for (const [id, amount] of Object.entries(value.res as Json ?? {})) {
    if (typeof amount !== 'number' && typeof amount !== 'string' || !new Decimal(amount as string).isFinite()) bad(`res.${id}`)
  }
  const graph = (raw: unknown, field: string) => {
    if (!record(raw) || !Array.isArray(raw.nodes) || !Array.isArray(raw.links)) bad(field)
    const ids = new Set<string>()
    for (const n of raw.nodes) {
      if (!record(n) || typeof n.id !== 'string' || ids.has(n.id) || typeof n.type !== 'string' || knownNodes && !R.nodes.has(n.type) && !(version<=13&&['ink-source','ink-dyer','ink-mixer'].includes(n.type)) ||
        !Number.isFinite(n.x) || !Number.isFinite(n.y) || n.cfg != null && (!record(n.cfg) || Object.values(n.cfg).some(v => typeof v !== 'number' || !Number.isFinite(v)))) bad(`${field}.nodes`)
      ids.add(n.id)
    }
    for (const link of raw.links) if (!record(link) || typeof link.id !== 'string' || typeof link.from !== 'string' || typeof link.to !== 'string' ||
      typeof link.fromPort !== 'string' || typeof link.toPort !== 'string') bad(`${field}.links`)
  }
  if (value.blueprint != null) graph(value.blueprint, 'blueprint')
  const doc = (raw: unknown, field: string) => {
    if (!record(raw) || !Array.isArray(raw.shapes) || !Number.isSafeInteger(raw.nextSeq) || (raw.nextSeq as number) < 1) bad(field)
    if(raw.dimension!==undefined&&raw.dimension!==2)bad(`${field}.dimension`)
    if(record(raw.spatial)&&Array.isArray(raw.spatial.objects)&&raw.spatial.objects.length)throw new Error('save.unsupported3d')
    if (!validDocumentPaint(raw as unknown as SigilDoc)) bad(`${field}.paint`)
    for (const shape of raw.shapes) {
      if (!record(shape) || typeof shape.id !== 'string' || typeof shape.prim !== 'string' || knownShapes && !R.primitives.has(finitePrimitive(shape.prim)) ||
        !Number.isSafeInteger(shape.seq) || (shape.seq as number) < 1 || !record(shape.p) || Object.values(shape.p).some(n => typeof n !== 'number' || !Number.isFinite(n))) bad(`${field}.shapes`)
      validateShapeParameters(shape.prim, shape.p, `${field}.${shape.id}`)
      if (shape.ink != null && !validInkBands(shape.ink)) bad(`${field}.${shape.id}.ink`)
      if (shape.bind != null && (!record(shape.bind) || typeof shape.bind.source !== 'string' || typeof shape.bind.construct !== 'string' ||
        !record(shape.bind.args) || Object.values(shape.bind.args).some(n => typeof n !== 'number' || !Number.isFinite(n)))) bad(`${field}.bindings`)
    }
  }
  for (const [id, design] of Object.entries(value.designs as Json ?? {})) {
    if (!record(design) || typeof design.name !== 'string') bad(`designs.${id}`)
    if (design.unresolved != null && typeof design.unresolved !== 'boolean') bad(`designs.${id}.unresolved`)
    doc(design.doc, `designs.${id}.doc`)
    if (design.history != null) {
      if (!Array.isArray(design.history)) bad(`designs.${id}.history`)
      for (const rev of design.history) { if (!record(rev)) bad(`designs.${id}.history`); doc(rev.doc, `designs.${id}.history.doc`) }
    }
  }
  if (value.inkWorld != null) {
    const w = value.inkWorld
    if (!record(w) || w.version !== 1 || typeof w.sourceId !== 'string' || typeof w.enteredAt !== 'number' || !Number.isFinite(w.enteredAt) || !record(w.usage)) bad('inkWorld')
    for (const key of ['capacity', 'precision', 'symCap', 'junctionCap', 'ward', 'subDepth']) if (typeof w.usage[key] !== 'number' || !Number.isFinite(w.usage[key]) || (w.usage[key] as number) < 0) bad(`inkWorld.usage.${key}`)
    doc(w.sourceDoc, 'inkWorld.sourceDoc')
  }
  if (value.album != null) {
    if (!Array.isArray(value.album)) bad('album')
    for (const entry of value.album) {
      if (!record(entry) || !Array.isArray(entry.named) || !Array.isArray(entry.sig) || !Number.isFinite(entry.P)) bad('album.entry')
      if (entry.stage != null && (!Number.isInteger(entry.stage) || (entry.stage as number) < 1 || (entry.stage as number) > 3)) bad('album.stage')
      doc(entry.doc, 'album.doc')
    }
  }
  for (const key of ['life', 'run']) for (const [id, number] of Object.entries(value[key] as Json ?? {})) {
    if (typeof number === 'number' && !Number.isFinite(number)) bad(`${key}.${id}`)
  }
  for (const [field, keys] of [['run', ['manaTotal', 'insightTotal']], ['life', ['manaTotal', 'stardustTotal', 'crownTotal', 'sealTotal']],
    ['prestige', ['dustCycle', 'crownCycle', 'dustClaimed', 'crownClaimed', 'sealClaimed']]] as const) {
    for (const key of keys) {
      const n=(value[field] as Json | undefined)?.[key]
      if(n!=null && (typeof n!=='number'&&typeof n!=='string' || !new Decimal(n as string).isFinite()))bad(`${field}.${key}`)
    }
  }
}

/** Without a worker, refuse large geometry / long settlement rather than freezing recovery controls. */
export function validateSynchronousSimulation(raw: string, seconds: number): void {
  if (raw.length > 1_000_000) bad('settlement requires background loading')
  const state = JSON.parse(raw)
  validateSynchronousMigration(state)
  let weight = 0
  for (const design of Object.values(state.designs ?? {}) as Json[]) {
    for (const shape of (design.doc as { shapes: { prim: string }[] }).shapes) {
      const prim = finitePrimitive(shape.prim)
      weight += ['rose', 'cycloid', 'spiral', 'sub'].includes(prim) ? 96 : prim === 'arc' ? 72 : 3
      if (weight > 48) bad('settlement requires background loading')
    }
  }
  if (weight && seconds > 60) bad('settlement requires background loading')
}

/** Worker-less recovery must not retry an expensive legacy refund on the UI thread. */
export function validateSynchronousMigration(value: unknown): void {
  validateSaveData(value)
  const version = Number(value.schema ?? 1), upgrades = value.upgrades as Record<string, number> ?? {}
  let iterations = 0
  if (version <= 1) for (const id of ['u.dial', 'u.echo', 'u.harmony', 'u.anchor', 'u.starglow', 'u.vesica']) iterations += upgrades[id] ?? 0
  if (version <= 3) iterations += upgrades['u.precision'] ?? 0
  if (version <= 4 || !(value.flags as Json | undefined)?.['fix.seals']) for (const [id, level] of Object.entries(upgrades)) {
    if (R.upgrades.get(id)?.currency === 'seal') iterations += level
  }
  if (iterations > 10_000) bad('legacy migration requires background loading')
}
