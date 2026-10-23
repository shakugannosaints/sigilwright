/** Common occupancy parameters; relation recognition retains its archived tolerances. */
export const CROWDING_VARIANTS = [.107, .110, .115].flatMap(radius => [.35, .5, .75, 1].map(overlap => ({
  id: `r${Math.round(radius * 1000)}-p${Math.round(overlap * 100)}`,
  radius, overlap, name: `${radius.toFixed(3)} / ${overlap.toFixed(2)}`,
})))
export function crowdingAt(points, radius) {
  return points.map((p, i) => 1 + points.reduce((sum, q, j) => i === j ? sum : sum +
    Math.max(0, 1 - (Math.hypot(p.x - q.x, p.y - q.y) / radius) ** 2) ** 2, 0))
}
export function scoreCrowding(analyzer, features, points, variant, field) {
  return analyzer.score({ ...features, crowding: crowdingAt(points, variant.radius) }, { ...field, overlap: variant.overlap })
}
export const minGap = points => Math.min(...points.flatMap((p, i) => points.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y))))
