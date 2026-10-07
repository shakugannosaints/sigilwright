import { SIGIL_APPEARANCE as A } from './appearance'
import { memo, useMemo } from 'react'
import { R } from '../../core/registry'
import { transliterate, type InscriptionSpec, type InsToken } from '../../core/sigil/inscription'

// R11 · ring inscription rendering. Shared by the studio canvas, thumbnails and the album.
// Everything is laid out in y-down ward space (the component unflips its parent's y-up frame).

/** Band geometry, in ward units. */
export const INS_BAND = {
  outer: 1.112,
  inner: 0.94,
  /** Glyph height at size 1. */
  h: 0.06,
  /** Advance between glyph centres along the arc (mirror layout), at size 1. */
  adv: 0.088,
}
/** Thumbnails that show an inscription widen their view to this radius. */
export const INS_VIEW_R = 1.21

export interface GlyphPlace { x: number; y: number; rot: number; tok: number; glyph?: string; band: 'outer' | 'inner' }

const rad = (d: number) => (d * Math.PI) / 180
const place = (tok: number, t: InsToken, r: number, th: number, upright: 'out' | 'in', band: GlyphPlace['band']): GlyphPlace => ({
  x: r * Math.cos(rad(th)), y: r * Math.sin(rad(th)), rot: upright === 'out' ? th + 90 : th - 90, tok, glyph: t.glyph, band,
})

/** Positions of every token (glyphs and word dividers) for a layout. Angles are degrees, y-down. */
export function layoutInscription(tokens: InsToken[], spec: InscriptionSpec): { places: GlyphPlace[]; ornaments: number[] } {
  const N = tokens.length
  const size = spec.size ?? 1
  const start = spec.start ?? 0
  const off = spec.offset ?? 0
  const rOut = INS_BAND.outer + off
  const rIn = INS_BAND.inner + off
  const layout = spec.layout ?? 'mirror'
  const places: GlyphPlace[] = []
  const ring = (idx: number[], r: number, band: GlyphPlace['band']) => idx.forEach((k, i) => places.push(place(k, tokens[k], r, start - 90 + (i * 360) / idx.length, 'out', band)))
  const all = tokens.map((_, i) => i)
  if (N === 0) return { places, ornaments: [] }
  if (layout === 'ring') ring(all, rOut, 'outer')
  else if (layout === 'inner') ring(all, rIn, 'inner')
  else if (layout === 'double') {
    const k = Math.ceil(N / 2)
    ring(all.slice(0, k), rOut, 'outer')
    ring(all.slice(k), rIn, 'inner')
  } else {
    // Mirror: the first half reads left → right along the top arc, the rest left → right along the bottom.
    const k = Math.ceil(N / 2)
    const pitch = (INS_BAND.adv * size * 180) / (Math.PI * rOut)
    const arc = (n: number) => Math.min(160, Math.max(0, n - 1) * pitch)
    const top = arc(k)
    for (let i = 0; i < k; i++) places.push(place(i, tokens[i], rOut, start - 90 - top / 2 + (k > 1 ? (i * top) / (k - 1) : 0), 'out', 'outer'))
    const nb = N - k
    const bot = arc(nb)
    for (let i = 0; i < nb; i++) places.push(place(k + i, tokens[k + i], rOut, start + 90 + bot / 2 - (nb > 1 ? (i * bot) / (nb - 1) : 0), 'in', 'outer'))
    return { places, ornaments: nb > 0 ? [start, start + 180] : [] }
  }
  return { places, ornaments: [] }
}

const DOT = 'M6.7 6A0.7 0.7 0 1 1 5.3 6A0.7 0.7 0 1 1 6.7 6'
const diamond = (x: number, y: number, s: number, rot: number) =>
  `translate(${x} ${y}) rotate(${rot}) scale(${s})`

export const InscriptionRing = memo(function InscriptionRing({ spec, counted, detail = true, stroke = 1, pixelsPerUnit, rite, opacity = 1 }: {
  spec: InscriptionSpec
  /** Glyphs beyond this count are drawn faint (beyond the slots). Defaults to all. */
  counted?: number
  /** Draw glyph art (false: short ticks, for small thumbnails). */
  detail?: boolean
  stroke?: number
  /** Portable exports convert pixel strokes into local units so enlargement
   * scales glyphs and strokes together. Live rings retain screen-space strokes. */
  pixelsPerUnit?: number
  /** Changing this key replays the inscription rite (glyphs light up in writing order). */
  rite?: number
  opacity?: number
}) {
  const tokens = useMemo(() => transliterate(spec.text), [spec.text])
  const { places, ornaments } = useMemo(() => layoutInscription(tokens, spec), [tokens, spec])
  if (!places.length) return null
  const size = spec.size ?? 1
  const h = INS_BAND.h * size
  const s = h / 12
  const effect = pixelsPerUnit === undefined ? 'non-scaling-stroke' : undefined
  const thickness = (factor: number, localScale = 1) => stroke * factor / (pixelsPerUnit === undefined ? 1 : pixelsPerUnit * localScale)
  const off = spec.offset ?? 0
  const bands = new Set(places.map(p => p.band))
  let gi = 0
  const glyphIndex = places.map(p => (p.glyph ? gi++ : -1))
  const limit = counted ?? Infinity
  return (
    <g transform="scale(1,-1)" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={opacity} className="ins-ring">
      {bands.has('outer') && <circle r={INS_BAND.outer + off + h * 0.78} stroke={A.ink} strokeOpacity={0.32} strokeWidth={thickness(0.8)} vectorEffect={effect} />}
      {bands.has('inner') && <circle r={INS_BAND.inner + off - h * 0.78} stroke={A.ink} strokeOpacity={0.32} strokeWidth={thickness(0.8)} vectorEffect={effect} />}
      {ornaments.map(a => {
        const r = INS_BAND.outer + off
        return <path key={a} d="M6 2.2L9.8 6L6 9.8L2.2 6Z" transform={`${diamond(r * Math.cos(rad(a)), r * Math.sin(rad(a)), s * 0.8, a)} translate(-6 -6)`}
          stroke={A.ink} strokeOpacity={0.55} strokeWidth={thickness(0.9, s * 0.8)} vectorEffect={effect} />
      })}
      <g key={rite ?? 0}>
        {places.map((p, i) => {
          const live = p.glyph ? glyphIndex[i] < limit : true
          const op = live ? 0.88 : 0.26
          const style = rite ? { animationDelay: `${i * 55}ms` } : undefined
          const cls = rite ? 'ins-rite' : undefined
          if (!detail) {
            if (!p.glyph) return null
            const r0 = Math.hypot(p.x, p.y)
            const k0 = (r0 - h * 0.35) / r0, k1 = (r0 + h * 0.35) / r0
            return <line key={i} x1={p.x * k0} y1={p.y * k0} x2={p.x * k1} y2={p.y * k1} stroke={A.ink} strokeOpacity={op * 0.8} strokeWidth={thickness(1)} vectorEffect={effect} />
          }
          const d = p.glyph ? R.glyphs.get(p.glyph)?.d : DOT
          if (!d) return null
          return (
            <path key={i} d={d} className={cls} style={style} transform={`translate(${p.x} ${p.y}) rotate(${p.rot}) scale(${s}) translate(-6 -6)`}
              stroke={A.ink} strokeOpacity={p.glyph ? op : op * 0.8} strokeWidth={thickness(1.05, s)} vectorEffect={effect} />
          )
        })}
      </g>
    </g>
  )
})
