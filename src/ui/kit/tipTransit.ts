export interface TipPoint { x: number; y: number }
export interface TipRect { left: number; top: number; right: number; bottom: number }

export function inTipRect(p: TipPoint, r: TipRect, margin = 8): boolean {
  return p.x >= r.left - margin && p.x <= r.right + margin && p.y >= r.top - margin && p.y <= r.bottom + margin
}

/** Convex corridor from the leave point to the bubble, including its edges. */
export function inTipTransit(p: TipPoint, from: TipPoint, box: TipRect): boolean {
  if (inTipRect(p, box) || Math.hypot(p.x - from.x, p.y - from.y) <= 8) return true
  const corners = [
    { x: box.left - 8, y: box.top - 8 }, { x: box.right + 8, y: box.top - 8 },
    { x: box.right + 8, y: box.bottom + 8 }, { x: box.left - 8, y: box.bottom + 8 },
  ]
  const cross = (a: TipPoint, b: TipPoint, c: TipPoint) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  return corners.some((a, i) => {
    const b = corners[(i + 1) % 4]
    if (Math.abs(cross(from, a, b)) < 0.001) return false
    const values = [cross(from, a, p), cross(a, b, p), cross(b, from, p)]
    return values.every(v => v >= -0.001) || values.every(v => v <= 0.001)
  })
}
