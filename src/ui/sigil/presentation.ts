import type { SigilAnalysis } from '../../core/sigil/types'
import { designP } from '../../core/economy/game'
import type { EconomicPreview } from './economicPreview'

/** Thumbnail pixels need neither the intersection graph nor rule evaluations. */
export type ThumbnailAnalysis = Pick<SigilAnalysis, 'cores'> & {
  features: { shapes: { id: string; active: boolean }[] }
  ins?: Pick<NonNullable<SigilAnalysis['ins']>, 'counted'>
}
export type LibraryAnalysis = ThumbnailAnalysis & Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour' | 'm'> & { P: number; economy?: EconomicPreview }

export function libraryAnalysis(a: SigilAnalysis): LibraryAnalysis {
  return { kind: a.kind, output: { ...a.output }, geometricFour: a.geometricFour, m: a.m, P: designP(a),
    features: { shapes: a.features.shapes.map(s => ({ id: s.id, active: s.active })) },
    cores: a.cores.filter(c => c.core.kind === 'polygon').map(c => ({ core: c.core, value: c.value, muls: [] })),
    ...(a.ins ? { ins: { counted: a.ins.counted } } : {}) }
}
