import type { BPNode, Blueprint } from '../graph/types'
import type { Design, SpatialEditorState } from '../economy/types'
import type { Params, SigilAnalysis, SigilDoc } from '../sigil/types'
import type { ProductionShape } from '../sigil/economy'

export interface WorldPlacement { node: string; pose: Params; role: 'generator' | 'support' }
export interface SpatialWorldLayout {
  version: 1
  revision: number
  placements: WorldPlacement[]
  hub?: string
  core?: string
  editor?: SpatialEditorState
  run: { key: string; seconds: number; finishedAt?: number }
}
export interface WorldEndingSnapshot {
  at: number
  active?:string[]
  layout: SpatialWorldLayout
  blueprint: Blueprint
  designs: Record<string, Pick<Design, 'id' | 'name' | 'doc'>>
}
export interface WorldSupport { source: string; target: string; reduction: number; ids: string[] }
export interface WorldAnalysis {
  key: string
  complete: boolean
  analysis: SigilAnalysis
  members: Map<string, ProductionShape>
  hub: ProductionShape
  support: WorldSupport[]
  load: number
  rawLoad: number
  capacity: number
  eta: number
  crossBenefit: boolean
  nonCoplanar: boolean
  active: string[]
  issues: { key: string; ids: string[]; detail?: string }[]
}
export interface WorldDocuments {
  nodes: readonly BPNode[]
  active: ReadonlySet<string>
  document(id: string): SigilDoc | undefined
}
export const emptyWorldLayout = (): SpatialWorldLayout => ({ version: 1, revision: 0, placements: [], run: { key: '', seconds: 0 } })

/** Save validation never quantizes imported geometry or grants a drawing licence. */
export function cleanWorldLayout(raw: unknown): SpatialWorldLayout {
  const w = raw as Partial<SpatialWorldLayout> | undefined, seen = new Set<string>()
  const placements: WorldPlacement[] = []
  for (const p of Array.isArray(w?.placements) ? w.placements : []) {
    if (!p || typeof p.node !== 'string' || seen.has(p.node) || !p.pose || Object.values(p.pose).some(v => typeof v !== 'number' || !Number.isFinite(v))) continue
    if (!(p.pose.scale > 0)) continue
    seen.add(p.node); placements.push({ node: p.node, pose: { ...p.pose }, role: p.role === 'support' ? 'support' : 'generator' })
  }
  const run = w?.run
  return { version: 1, revision: Number.isSafeInteger(w?.revision) && w!.revision! >= 0 ? w!.revision! : 0, placements,
    hub: typeof w?.hub === 'string' ? w.hub : undefined, core: typeof w?.core === 'string' ? w.core : undefined,
    editor: w?.editor && typeof w.editor === 'object' ? w.editor : undefined,
    run: { key: typeof run?.key === 'string' ? run.key : '', seconds: typeof run?.seconds === 'number' && Number.isFinite(run.seconds) ? Math.max(0, Math.min(60, run.seconds)) : 0,
      finishedAt: typeof run?.finishedAt === 'number' && Number.isFinite(run.finishedAt) ? Math.max(0, run.finishedAt) : undefined } }
}
