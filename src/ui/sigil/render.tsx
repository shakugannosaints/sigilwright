import { memo, useId, useMemo, type SVGProps } from 'react'
import { INS_VIEW_R, InscriptionRing } from './InscriptionRing'
import { R } from '../../core/registry'
import { ELEMENTS, type Curve, type FeatureShape, type ShapeDef, type SigilAnalysis, type SigilDoc } from '../../core/sigil/types'
import { RAY_DRAW_LENGTH } from '../../content/primitives/lines'

export const ELEMENT_COLOR: Record<string, string> = Object.fromEntries(ELEMENTS.map(e => [e, `var(--${e})`]))

const f = (x: number) => (Math.abs(x) < 1e-9 ? '0' : x.toFixed(5))

/** SVG path data for a list of curves (y is flipped by the parent group). */
export function curvesPath(curves: Curve[]): string {
  let d = ''
  let last: { x: number; y: number } | null = null
  for (const c of curves) {
    if (c.t === 'circle') d += `M${f(c.c.x - c.r)},${f(c.c.y)}a${f(c.r)},${f(c.r)} 0 1,0 ${f(2 * c.r)},0a${f(c.r)},${f(c.r)} 0 1,0 ${f(-2 * c.r)},0`, last = null
    else if (c.t === 'seg') {
      // Consecutive segments of a sampled curve continue one subpath.
      d += last && Math.abs(last.x - c.a.x) < 1e-9 && Math.abs(last.y - c.a.y) < 1e-9 ? `L${f(c.b.x)},${f(c.b.y)}` : `M${f(c.a.x)},${f(c.a.y)}L${f(c.b.x)},${f(c.b.y)}`
      last = c.b
      continue
    }
    else d += `M${f(c.o.x)},${f(c.o.y)}L${f(c.o.x + c.d.x * RAY_DRAW_LENGTH)},${f(c.o.y + c.d.y * RAY_DRAW_LENGTH)}`
    last = null
  }
  return d
}

/** Where ray strokes fade out, in the drawing's own units (the ward is r = 1). */
export interface RayFade { from: number; span: number }
export const STUDIO_RAY_FADE: RayFade = { from: 1.1, span: 0.55 }
const MASK_BOX = 8
/** Smoothstep-like falloff: [position along the fade, opacity]. */
const FADE_STOPS: [number, number][] = [[0, 1], [0.25, 0.8], [0.5, 0.45], [0.75, 0.15], [1, 0]]

function rayFadeRange(curves: Curve[], fade: RayFade): { from: number; to: number } | null {
  let o = -1
  for (const c of curves) if (c.t === 'ray') o = Math.max(o, Math.hypot(c.o.x, c.o.y))
  if (o < 0) return null
  // A ray that starts outside the fade radius still shows its first stretch.
  const from = Math.max(fade.from, o + 0.3)
  return { from, to: Math.max(from + 0.05, Math.min(from + fade.span, o + RAY_DRAW_LENGTH - 0.05)) }
}

/**
 * A shape's stroke path. Rays are drawn to a finite length, so they get a radial
 * mask that dissolves them softly past the ward instead of ending at a hard tip.
 */
export function FadedPath({ curves, fade = STUDIO_RAY_FADE, ...rest }: SVGProps<SVGPathElement> & { curves: Curve[]; fade?: RayFade }) {
  const id = `rf${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const d = curvesPath(curves)
  const z = rayFadeRange(curves, fade)
  if (!z) return <path d={d} {...rest} />
  const at = (r: number) => Math.min(1, Math.max(0, r / z.to))
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={-MASK_BOX} y={-MASK_BOX} width={2 * MASK_BOX} height={2 * MASK_BOX}>
        <radialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={z.to}>
          {FADE_STOPS.map(([k, o]) => <stop key={k} offset={at(z.from + k * (z.to - z.from))} stopColor="#fff" stopOpacity={o} />)}
        </radialGradient>
        <rect x={-MASK_BOX} y={-MASK_BOX} width={2 * MASK_BOX} height={2 * MASK_BOX} fill={`url(#${id}g)`} />
      </mask>
      <path d={d} mask={`url(#${id})`} {...rest} />
    </>
  )
}

/** Closed polygon path for core fills. */
export function polyPath(pts: { x: number; y: number }[]): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)},${f(p.y)}`).join('') + 'Z'
}

export function shapeGeom(prim: string, p: Record<string, number>) {
  return R.primitives.get(prim)?.geom(p)
}

let clipSeq = 0

/** Looks up saved designs for embedded sub-sigils (set by the runtime). */
let designLookup: (id: string) => SigilDoc | undefined = () => undefined
export function setDesignLookup(fn: (id: string) => SigilDoc | undefined): void {
  designLookup = fn
}
const NEST_DRAW_DEPTH = 3

/** Draws the design embedded in a sub-sigil ring, scaled into it (recursively, cycle-safe). */
export function NestedContent({ shape, stack = [], opacity = 0.55, width = 1 }: { shape: ShapeDef; stack?: string[]; opacity?: number; width?: number }) {
  const n = R.primitives.get(shape.prim)?.nested?.(shape.p)
  if (!n) return null
  const id = `d${n.did}`
  const doc = designLookup(id)
  if (!doc || stack.includes(id) || stack.length > NEST_DRAW_DEPTH) return null
  const next = [...stack, id]
  return (
    <g transform={`translate(${f(n.c.x)},${f(n.c.y)}) rotate(${f((n.rot * 180) / Math.PI)}) scale(${f(n.r)})`}>
      {doc.shapes.filter(s => !s.guide).map(s => {
        const g = shapeGeom(s.prim, s.p)
        return g && (
          <g key={s.id}>
            <FadedPath curves={g.curves} stroke="var(--gold)" strokeOpacity={opacity} strokeWidth={width * 0.85} vectorEffect="non-scaling-stroke" />
            <NestedContent shape={s} stack={next} opacity={opacity * 0.8} width={width} />
          </g>
        )
      })}
    </g>
  )
}

/** Static rendering of a design: used by thumbnails, blueprint nodes and the title screen. */
export const SigilThumb = memo(function SigilThumb({ doc, analysis, size = 64, ward = true, glow = false, stroke = 1, className, draw, inscription = true }: {
  doc: SigilDoc
  analysis?: SigilAnalysis
  size?: number
  ward?: boolean
  glow?: boolean
  stroke?: number
  className?: string
  /** Trace the strokes in drawing order, `step` ms apart (the enshrine rite). */
  draw?: { step: number }
  /** Draw the ring inscription (when the design carries one). */
  inscription?: boolean
}) {
  const clipId = useMemo(() => `swc${++clipSeq}`, [])
  const byId = useMemo(() => {
    const m = new Map<string, FeatureShape>()
    if (analysis) for (const s of analysis.features.shapes) m.set(s.id, s)
    return m
  }, [analysis])
  const paths = useMemo(() => doc.shapes.map(s => {
    const g = shapeGeom(s.prim, s.p)
    return g ? { id: s.id, curves: g.curves, guide: !!s.guide } : null
  }).filter(Boolean) as { id: string; curves: Curve[]; guide: boolean }[], [doc])
  const cores = analysis?.cores ?? []
  const ins = inscription && ward && doc.ins?.text ? doc.ins : undefined
  const vr = ins ? INS_VIEW_R : 1.12
  // Thumbnails clip just outside the ward, so rays dissolve inside the frame.
  const fade: RayFade = { from: ins ? 1.05 : 0.9, span: vr - 0.04 - (ins ? 1.05 : 0.9) }
  return (
    <svg className={className} width={size} height={size} viewBox={`${-vr} ${-vr} ${2 * vr} ${2 * vr}`} aria-hidden>
      <defs>
        <clipPath id={clipId}><circle cx="0" cy="0" r={vr - 0.02} /></clipPath>
      </defs>
      <g transform="scale(1,-1)" clipPath={`url(#${clipId})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {cores.map(c => c.core.kind === 'polygon' && (
          <path key={c.core.id} d={polyPath(c.core.vertices)} fill={ELEMENT_COLOR[c.core.element]} fillOpacity={0.07} stroke="none" />
        ))}
        {ward && <circle cx="0" cy="0" r="1" stroke="var(--gold)" strokeOpacity={0.55} strokeWidth={stroke * 1.2} vectorEffect="non-scaling-stroke" />}
        {paths.map((p, i) => {
          const fs = byId.get(p.id)
          const active = !analysis || fs?.active
          // pathLength dashes need user-space widths, so drawing drops non-scaling strokes.
          if (draw) return (
            <FadedPath key={p.id} curves={p.curves} fade={fade} pathLength={1} className="draw-in" stroke={p.guide ? 'var(--ley)' : 'var(--gold)'} strokeOpacity={p.guide ? 0.35 : active ? 0.92 : 0.3}
              strokeWidth={(stroke * 2.24) / size} style={{ animationDelay: `${i * draw.step}ms` }} />
          )
          return (
            <FadedPath key={p.id} curves={p.curves} fade={fade} stroke={p.guide ? 'var(--ley)' : 'var(--gold)'} strokeOpacity={p.guide ? 0.35 : active ? 0.92 : 0.3}
              strokeDasharray={p.guide ? '0.04 0.04' : undefined} strokeWidth={stroke} vectorEffect="non-scaling-stroke"
              style={glow && active ? { filter: 'drop-shadow(0 0 1.5px rgba(232,196,122,0.55))' } : undefined} />
          )
        })}
        {doc.shapes.map(s => s.prim === 'sub' && <NestedContent key={`n${s.id}`} shape={s} opacity={0.5} width={stroke} />)}
        {ins && <InscriptionRing spec={ins} counted={analysis?.ins?.counted} detail={size >= 120} stroke={stroke * 0.9} />}
      </g>
    </svg>
  )
})
