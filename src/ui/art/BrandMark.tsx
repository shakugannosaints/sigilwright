import { useMemo } from 'react'

const TAU = Math.PI * 2
const S = 200

function polyPts(n: number, r: number, rot: number) {
  return Array.from({ length: n }, (_, i) => { const a = rot + (i * TAU) / n; return [S + r * Math.cos(a), S + r * Math.sin(a)] as const })
}
const pathOf = (pts: readonly (readonly [number, number])[]) => 'M' + pts.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join('L') + 'Z'

/** The emblem: hexagram double ring, drawn stroke by stroke. */
export function BrandMark({ size }: { size?: number }) {
  const small = size !== undefined && size < 64
  const parts = useMemo(() => {
    const R = 150
    return [
      { d: `M${S - R},${S}a${R},${R} 0 1,0 ${2 * R},0a${R},${R} 0 1,0 ${-2 * R},0`, len: TAU * R, cls: 'em-ward' },
      { d: pathOf(polyPts(3, R, -Math.PI / 2)), len: 3 * R * Math.sqrt(3), cls: 'em-line' },
      { d: pathOf(polyPts(3, R, Math.PI / 2)), len: 3 * R * Math.sqrt(3), cls: 'em-line' },
      { d: `M${S - R / 2},${S}a${R / 2},${R / 2} 0 1,0 ${R},0a${R / 2},${R / 2} 0 1,0 ${-R},0`, len: TAU * R / 2, cls: 'em-line' },
      { d: pathOf(polyPts(6, R / 2, -Math.PI / 2)), len: 6 * R / 2, cls: 'em-fine' },
    ]
  }, [])
  const ticks = useMemo(() => Array.from({ length: 72 }, (_, i) => {
    const a = (i * TAU) / 72
    const r1 = 168, r2 = i % 6 === 0 ? 178 : 173
    return `M${(S + r1 * Math.cos(a)).toFixed(1)},${(S + r1 * Math.sin(a)).toFixed(1)}L${(S + r2 * Math.cos(a)).toFixed(1)},${(S + r2 * Math.sin(a)).toFixed(1)}`
  }).join(''), [])
  const verts = polyPts(6, 150, -Math.PI / 2)
  return (
    <svg className={small ? "brand-mark" : "emblem"} width={size} height={size} viewBox="0 0 400 400" aria-hidden>
      {!small && <g className="em-bezel"><circle cx={S} cy={S} r={186} className="em-fine" /><path d={ticks} className="em-tick" /></g>}
      {parts.filter((_, i) => !small || i < 4).map((p, i) => (
        <path key={i} d={p.d} className={`em-draw ${p.cls}`} style={{ strokeWidth: small ? 22 : undefined, strokeDasharray: small ? undefined : p.len, strokeDashoffset: small ? 0 : p.len, animationDelay: `${0.25 + i * 0.45}s` }} />
      ))}
      {!small && verts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.2} className="em-node" style={{ animationDelay: `${2.4 + i * 0.08}s` }} />)}
      <circle cx={S} cy={S} r={small ? 12 : 2.6} className="em-node" style={{ animationDelay: '2.9s' }} />
    </svg>
  )
}
