import type { SigilAnalysis, SubInfo, SymmetryGeometry } from './types'

/** Count a resolved DAG once per cache entry, never once per placement. The
 * estimate bounds retained working sets, not legal geometry or reference depth. */
export function subInfoBytes(info: SubInfo | null): number {
  const seen = new Set<SymmetryGeometry>()
  const visit = (body?: SymmetryGeometry): number => {
    if (!body || seen.has(body)) return 0
    seen.add(body)
    return 96 + body.shapes.reduce((bytes, s) => bytes + 96 + Object.keys(s.p).length * 32 + visit(s.child), 0)
  }
  return 256 + visit(info?.geometry)
}

export function analysisBytes(a: SigilAnalysis): number {
  return subInfoBytes({ ...a, sym: a.symmetry.n, geometry: a.features.geometry })
    + a.features.points.reduce((bytes, p) => bytes + 48 + p.ids.length * 24, 0)
    + a.features.shapes.reduce((bytes, s) => bytes + 160 + s.geom.curves.length * 96 + s.geom.vertices.length * 32, 0)
    + a.cores.length * 512 + a.lines.reduce((bytes, l) => bytes + 128 + l.highlight.length * 24 + (l.points?.length ?? 0) * 16
      + (l.hits?.reduce((n, h) => n + 48 + h.highlight.length * 24, 0) ?? 0), 0)
    + (a.families?.reduce((bytes, f) => bytes + 256 + f.result.samples.length * 96 + f.result.maps.length * 48, 0) ?? 0)
}
