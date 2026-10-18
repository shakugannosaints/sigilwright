import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { newState, SCHEMA } from '../economy/state'
import type { Design, GameState } from '../economy/types'
import type { SigilDoc } from '../sigil/types'
import { deserialize, pack, serialize, unpack } from './save'
import { checkSaveText, decodeSaveBytes } from './limits'
import { validateSaveData } from './validate'
import { finitePrimitive } from './retiredInfinity'
import { strFromU8 } from 'fflate'
import { cleanLeyPresets } from '../ley/presets'
import { cleanSupplyPlans } from '../economy/supply'

type Row = Record<string, any>
const record = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown): Row => record(v) ? v : {}
const strings = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string'))] : []
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const natural = (v: unknown): v is number => finite(v) && Number.isSafeInteger(v) && v >= 0
export type RecoveryMode = 'restart' | 'progress'
export interface RecoveryIssue { path: string; reason: string }
export interface RecoveryReport {
  mode: RecoveryMode; designs: number; archivedWorks: number; discoveries: number
  skipped: RecoveryIssue[]
}
/** Independent, additive archive. Opaque originals never enter the current geometry/economy. */
export interface SaveHeritage {
  version: 1
  originals: { encoded: string; at: number }[]
  works: { version: 1; unavailable: { path: string; name: string; reason: string }[] }
  exploration: { version: 1; named: Row; namedDiscoveries: Row; leyDiscoveries: Row; rules: Row; techniques: string[]; researchDiscoveries: string[]; leyCollected: Row }
  report: RecoveryReport
}

export function decodeRecoverySource(input: string): Row {
  checkSaveText(input)
  const raw = input.trim().startsWith('SW1.') ? unpack('SW1.', input) : input
  checkSaveText(raw)
  let value: unknown = JSON.parse(raw)
  if(record(value)&&value.format==='sigilwright-raw-save-v1')value=readRawBackup(value)
  if (!record(value) || !['designs','research','res','blueprint','named','heritage'].some(k => k in value)) throw new Error('unreadable save')
  return value
}

/** The diagnostic export is another envelope, not an economic schema migration. */
function readRawBackup(backup:Row):Row {
  const db=rows(backup.database),head=rows(db.head),slot=Number(backup.slot)||1,storage=rows(backup.storage)
  const records:Row={}
  for(const item of Array.isArray(db.records)?db.records:[]) {
    if(!Array.isArray(item?.key)||item.key[0]!==slot||typeof item.key[1]!=='string')continue
    try {records[item.key[1]]=strFromU8(decodeSaveBytes(Uint8Array.from(atob(item.data),c=>c.charCodeAt(0))))}catch{/* The whole original compressed record remains in heritage. */}
  }
  let manifest=head
  const journal=storage[`sigilwright.save.journal.slot${slot}.v1`]
  if(typeof journal==='string')try{
    const patch=JSON.parse(journal.startsWith('SWJ1.')?unpack('SWJ1.',journal):journal)
    if(patch.slot===slot&&finite(patch.seq)&&patch.seq>(head.seq??0)&&typeof patch.root==='string'){
      manifest=patch;Object.assign(records,rows(patch.records))
    }
  }catch{/* Continue with independently readable database records. */}
  if(typeof manifest.root==='string'){
    let value:Row={}
    try {value=rows(JSON.parse(manifest.root))}catch{/* Works can still be extracted without the root progress record. */}
    const parse=(key:string,fallback:unknown)=>{try{return JSON.parse(records[key])}catch{return fallback}}
    value.designs=Object.fromEntries(strings(manifest.designs).map(id=>[id,parse(`design:${id}`,{name:id})]))
    value.album=Array.from({length:natural(manifest.album)?Math.min(manifest.album,Object.keys(records).length):0},(_,i)=>parse(`album:${i}`,{name:`album ${i}`}))
    if(manifest.draft)value.studioDraft=parse('draft',{name:'draft'})
    if(Array.isArray(manifest.drafts))value.studioDrafts=Object.fromEntries(manifest.drafts.map((dim:any)=>[String(dim),parse(`draft:${dim}`,{name:`draft ${dim}`})]))
    if(manifest.heritage)value.heritage=parse('heritage',undefined)
    return value
  }
  const legacy=storage[slot===1?'sigilwright.save.v1':`sigilwright.save.slot${slot}.v1`]
  if(typeof legacy==='string')return decodeRecoverySource(legacy)
  throw new Error('no readable save records in backup')
}

/** Current projections are disposable; exact source bytes and unknown discoveries remain durable. */
export function recoverSave(input: string, mode: RecoveryMode, now = Date.now()): GameState {
  const raw = decodeRecoverySource(input), state = newState(now)
  const skipped: RecoveryIssue[] = [], unavailable: SaveHeritage['works']['unavailable'] = []
  const skip = (path: string, reason = 'incompatible') => { skipped.push({ path, reason }) }
  const old = rows(raw.heritage)
  const prior = old.version === 1 ? old as SaveHeritage : undefined
  const exploration: SaveHeritage['exploration'] = {
    version: 1, named: {...rows(prior?.exploration?.named), ...rows(raw.named)},
    namedDiscoveries: {...rows(prior?.exploration?.namedDiscoveries), ...rows(raw.namedDiscoveries)},
    leyDiscoveries: {...rows(prior?.exploration?.leyDiscoveries), ...rows(raw.leyDiscoveries)},
    rules: {...rows(prior?.exploration?.rules), ...rows(raw.rules)},
    techniques: [...new Set([...strings(prior?.exploration?.techniques), ...strings(raw.techniques)])],
    researchDiscoveries: [...new Set([...strings(prior?.exploration?.researchDiscoveries), ...strings(raw.researchDiscoveries)])],
    leyCollected: {...rows(prior?.exploration?.leyCollected), ...Object.fromEntries(Object.entries(rows(raw.flags)).filter(([id]) => id.startsWith('ley.')))},
  }
  const archived = (path: string, value: unknown, error: unknown) => {
    const reason = String(error instanceof Error ? error.message : error)
    unavailable.push({ path, name: typeof rows(value).name === 'string' ? rows(value).name : path, reason })
    skip(path, reason)
  }
  const document = (value: unknown): SigilDoc => {
    const doc = structuredClone(value)
    // Validate an isolated work; a bad sibling never poisons the whole library.
    validateSaveData({ schema: SCHEMA, designs: { work: { name: '', doc } } })
    const d = doc as SigilDoc
    const ids = new Set<string>(), seq = new Set<number>()
    for (const s of d.shapes) {
      if (ids.has(s.id) || seq.has(s.seq) || s.seq >= d.nextSeq) throw new Error('duplicate shape or invalid sequence')
      ids.add(s.id); seq.add(s.seq)
      s.prim = finitePrimitive(s.prim)
      if (!R.primitives.has(s.prim)) throw new Error('unsupported primitive')
      if(s.bind&&!R.constructs.has(s.bind.construct))throw new Error('unsupported construction binding')
    }
    if(d.shapes.some(s=>s.bind&&!ids.has(s.bind.source)))throw new Error('missing construction source')
    return d
  }
  for (const [id, value] of Object.entries(rows(raw.designs))) {
    try {
      if (!record(value) || typeof value.name !== 'string' || !/^d[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id.slice(1)) + 1)) throw new Error('invalid design')
      const doc = document(value.doc), history: Design['history'] = []
      for (const [i, revision] of (Array.isArray(value.history) ? value.history : []).entries()) {
        try { history.push({ rev: natural(revision?.rev) ? revision.rev : i, at: finite(revision?.at) ? revision.at : now, doc: document(revision?.doc) }) }
        catch (e) { archived(`designs.${id}.history.${i}`, revision, e) }
      }
      state.designs[id] = { id, name: value.name, doc, history, rev: natural(value.rev) ? value.rev : 1,
        created: finite(value.created) ? value.created : now, updated: finite(value.updated) ? value.updated : now,
        ...(typeof value.folderId === 'string' ? { folderId: value.folderId } : {}), ...(value.unresolved === true ? { unresolved: true } : {}) }
    } catch (e) { archived(`designs.${id}`, value, e) }
  }
  // Retain parents of unsupported children as editable, unresolved works; never flatten a reference.
  for (const d of Object.values(state.designs)) if (d.doc.shapes.some(s => s.prim === 'sub' && !state.designs[`d${s.p.did}`])) d.unresolved = true
  state.designOrder = [...new Set([...strings(raw.designOrder).filter(id => state.designs[id]), ...Object.keys(state.designs)])]
  state.designFolders = Array.isArray(raw.designFolders) ? raw.designFolders.filter((f: any) => record(f) && typeof f.id === 'string' && typeof f.name === 'string') : []
  const drafts = { ...(raw.studioDraft ? { current: raw.studioDraft } : {}), ...rows(raw.studioDrafts) }
  for (const [id, value] of Object.entries(drafts)) {
    try {
      if (!record(value)) throw new Error('invalid draft')
      const doc = document(value.doc)
      if (state.studioDraft) { archived(`drafts.${id}`, value, 'additional draft retained in original'); continue }
      state.studioDraft = { name: typeof value.name === 'string' ? value.name : '', doc, solveEnabled: false,
        ...(state.designs[value.designId] ? { designId: value.designId } : {}) }
    } catch (e) { archived(`drafts.${id}`, value, e) }
  }
  for (const [i, value] of (Array.isArray(raw.album) ? raw.album : []).entries()) {
    try {
      if (!record(value)) throw new Error('invalid album entry')
      if(mode==='restart'){archived(`album.${i}`,value,'historical portfolio retained in archive');continue}
      const doc = document(value.doc)
      // Historical snapshots are kept apart from current chapter assignments and progress.
      state.album.push({ id: typeof value.id === 'string' ? value.id : `recovered-${i}`, did: typeof value.did === 'string' ? value.did : '',
        name: typeof value.name === 'string' ? value.name : '', doc, P: mode === 'progress' && finite(value.P) && value.P >= 0 ? value.P : 0,
        sig: strings(value.sig), named: strings(value.named), at: finite(value.at) ? value.at : now,
        ...(natural(value.slot)&&value.slot<32?{slot:value.slot}:{}), ...(natural(value.stage)&&value.stage>=1&&value.stage<=3?{stage:value.stage}:{}) })
    } catch (e) { archived(`album.${i}`, value, e) }
  }
  const times = (value: Row, known: (id: string) => boolean, path: string) => Object.fromEntries(Object.entries(value).filter(([id, time]) => {
    if (known(id) && finite(time) && time > 0) return true
    skip(`${path}.${id}`); return false
  }))
  state.named = times(exploration.named, id => R.named.has(id), 'named')
  state.namedDiscoveries = times(exploration.namedDiscoveries, id => R.named.has(id), 'namedDiscoveries')
  state.leyDiscoveries = times(exploration.leyDiscoveries, id => R.leyNamed.has(id), 'leyDiscoveries')
  for (const [id, v] of Object.entries(exploration.rules)) if (R.rules.has(id) && ['unknown','aware','mastered'].includes(v)) state.rules[id] = v
  state.techniques = exploration.techniques.filter(id => R.techniques.has(id))
  state.researchDiscoveries = exploration.researchDiscoveries.filter(id => R.research.has(id))
  for (const [id, v] of Object.entries(exploration.leyCollected)) if (R.leyNamed.has(id.slice(4)) && finite(v)) state.flags[id] = v
  if (mode === 'progress') {
    for(const key of ['res','upgrades','researchLv','flags','life','run','prestige','blueprint'])if(raw[key]!=null&&!record(raw[key]))skip(key)
    for(const key of ['research','researchHistory','stars','starHistory'])if(raw[key]!=null&&!Array.isArray(raw[key]))skip(key)
    for(const key of ['dimensionProgress','spatialWorld','worldPlans','worldEnding','infinity','inkWorld','speedrun','offlineProgress','automation'])if(raw[key]!=null)skip(key,'retained in original; runtime state rebuilt')
    // Read current fields directly. Economy retirement/refund chains cannot block a recovery.
    for (const [id, v] of Object.entries(rows(raw.res))) {
      try { const n = new Decimal(v); if (!R.resources.has(id) || !['number','string'].includes(typeof v) || !n.isFinite() || n.lt(0)) throw 0; state.res[id] = n }
      catch { skip(`res.${id}`) }
    }
    for (const key of ['research','researchHistory','stars','starHistory'] as const) state[key] = strings(raw[key]).filter(id => {
      const known = key.startsWith('star') ? R.stars.has(id) : !!R.research.get(id) && !R.research.must(id).disabled && !R.research.must(id).retired
      if (!known) skip(`${key}.${id}`)
      return known
    })
    for (const key of ['upgrades','researchLv'] as const) for (const [id, v] of Object.entries(rows(raw[key]))) {
      const def = key === 'upgrades' ? R.upgrades.get(id) : R.research.get(id)
      const declared = R.upgrades.get(id)?.levelCap
      let cap:number
      try{cap=key === 'upgrades' ? typeof declared==='function'?declared(state):declared??100_000 : R.research.get(id)?.levels ?? 1}catch{skip(`${key}.${id}`);continue}
      if (!def || !natural(v) || v > cap) { skip(`${key}.${id}`); continue }
      state[key][id] = v
    }
    for (const [id, v] of Object.entries(rows(raw.flags))) if (!id.startsWith('fix.') && !/dimension|spatial|infinity|clock\./i.test(id) && finite(v)) state.flags[id] = v
    if (natural(raw.ward) && raw.ward >= 1 && raw.ward <= Math.max(1, ...R.wardTiers.all().map(w => w.tier))) state.ward = raw.ward
    for (const key of ['life','run','prestige'] as const) for (const [id, fallback] of Object.entries(state[key])) {
      const v = rows(raw[key])[id]
      if (v === undefined) continue
      if (fallback instanceof Decimal) {
        try { const n = new Decimal(v); if (!['string','number'].includes(typeof v) || !n.isFinite() || n.lt(0)) throw 0; (state[key] as Row)[id] = n } catch { skip(`${key}.${id}`) }
      } else if (finite(v) && v >= 0) (state[key] as Row)[id] = v
      else skip(`${key}.${id}`)
    }
    for (const [id, value] of Object.entries(rows(raw.trials))) if (R.trials.has(id) && finite(value) && value >= 0) state.trials[id] = value
    for(const [id,v] of Object.entries(rows(raw.starCosts)))try{
      const n=new Decimal(v);if(!R.stars.has(id)||!['number','string'].includes(typeof v)||!n.isFinite()||n.lt(0))throw 0
      state.starCosts[id]=n
    }catch{skip(`starCosts.${id}`)}
    for(const [id,v] of Object.entries(rows(raw.familiars)))if(R.familiars.has(id)&&typeof v==='boolean')state.familiars[id]=v
    state.seen=strings(raw.seen)
    for(const [id,value] of Object.entries(rows(raw.supplyPlans)))try{
      const p=cleanSupplyPlans({[id]:value})[id]
      if(!p||p.blueprint.nodes.some(n=>n.design&&!state.designs[n.design]))throw 0
      state.supplyPlans[id]=p
    }catch{skip(`supplyPlans.${id}`)}
    state.leyPresets=cleanLeyPresets(raw.leyPresets)
    const presets=cleanLeyPresets([{id:'recovered',name:'recovered',layout:raw.ley}])
    if(presets[0])state.ley=presets[0].layout
    else if(raw.ley!=null)skip('ley')
    const graph = rows(raw.blueprint), nodes: GameState['blueprint']['nodes'] = [], ids = new Set<string>()
    for (const [i, value] of (Array.isArray(graph.nodes) ? graph.nodes : []).entries()) {
      try {
        validateSaveData({ schema: SCHEMA, blueprint: { nodes: [value], links: [] } })
        if (!R.nodes.has(value.type) || ids.has(value.id) || value.design && !state.designs[value.design]) throw new Error('missing node or design')
        ids.add(value.id); nodes.push({ ...value, ...(value.design ? { cfg: { ...value.cfg, enabled: 0 } } : {}) })
      } catch { skip(`blueprint.nodes.${i}`) }
    }
    if (nodes.length) state.blueprint = { nodes, links: [] }
    for (const [i, value] of (Array.isArray(graph.links) ? graph.links : []).entries()) {
      try { validateSaveData({ schema: SCHEMA, blueprint: { nodes: [], links: [value] } }); if (!ids.has(value.from) || !ids.has(value.to)) throw 0; state.blueprint.links.push(value) }
      catch { skip(`blueprint.links.${i}`) }
    }
  }
  // Avoid inherited offline simulations, legacy refunds, or duplicate instant discovery rewards.
  state.lastSeen = now; state.flags['fix.seals'] = 1; state.flags['fix.albumSteps'] = 24
  // Reserve archived IDs too. Otherwise a new drawing could reuse a missing
  // child's ID and silently redirect an old parent reference to unrelated work.
  let next=natural(raw.nextId)&&raw.nextId>=2?raw.nextId:2
  const reserve=(id:unknown)=>{if(typeof id!=='string'||!/^[dn][1-9]\d*$/.test(id))return;const n=Number(id.slice(1))+1;if(Number.isSafeInteger(n))next=Math.max(next,n)}
  for(const id of Object.keys(rows(raw.designs)))reserve(id)
  for(const node of Array.isArray(rows(raw.blueprint).nodes)?raw.blueprint.nodes:[])reserve(node?.id)
  for(const id of state.designOrder)reserve(id)
  for(const node of state.blueprint.nodes)reserve(node.id)
  state.nextId=next
  const report: RecoveryReport = { mode, designs: state.designOrder.length, archivedWorks: unavailable.length,
    discoveries: Object.keys(exploration.named).length + Object.keys(exploration.namedDiscoveries).filter(id => !(id in exploration.named)).length + Object.keys(exploration.leyDiscoveries).length, skipped }
  const encoded = pack('SWO1.', input)
  const priorWorks=Array.isArray(prior?.works?.unavailable)?prior.works.unavailable.filter(w=>typeof w?.path==='string'&&typeof w.name==='string'&&typeof w.reason==='string'):[]
  // The exact input already contains its older archives. Keeping them a second
  // time beside that input would double archive size on every recovery.
  state.heritage = { version: 1, originals: [{ encoded, at: now }], works: { version: 1, unavailable: [...priorWorks, ...unavailable] }, exploration, report }
  // Ordinary loading remains strict. Only this explicit recovery produces a current projection.
  try { return deserialize(serialize(state)) }
  catch (e) {
    if (mode === 'restart') throw e
    const fresh = recoverSave(input, 'restart', now)
    fresh.heritage!.report = { ...fresh.heritage!.report, mode, skipped: [...skipped, { path: 'progress', reason: String(e) }] }
    return fresh
  }
}
