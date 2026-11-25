import { memo, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type SVGProps } from 'react'
import { SkinContext } from '../skin'
import { renderToStaticMarkup } from 'react-dom/server'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'
import { SIGIL_APPEARANCE as A, SIGIL_COLOR_TOKENS, studioColor } from './appearance'
import { coloredPaths, coloredBoundaryPaths, InkOverlay } from './inkDrawing'
import { INS_VIEW_R, InscriptionRing } from './InscriptionRing'
import { TiledNested } from './TiledNested'
import { expandedPaths, SMALL_VECTOR_PATHS, type PaintDefinition, type PaintPath, type PaintPlan, type PaintView } from './tile-plan'
import { R } from '../../core/registry'
import { ELEMENTS, type Curve, type ShapeDef, type SigilDoc } from '../../core/sigil/types'
import type { ThumbnailAnalysis } from './presentation'
import { RAY_DRAW_LENGTH } from '../../content/primitives/lines'
import { buildNestedDrawing, type NestedUse } from './nested'
import { bitmapIdentity, cachedBitmap, sharedBitmap, nestedBitmaps, svgImage, thumbAnalysisKey, thumbBitmap, type Bitmap } from './bitmap'
import { useDisplayActive } from '../kit/DisplayActivity'
import { AreaOverlay } from './AreaOverlay'
import { resolveFill } from '../../core/paint/areas'
import { ELEMENT_COLORS } from '../../core/elements'
import { fillStrength, lightPaintGround } from './paintFinish'

export const ELEMENT_COLOR: Record<string, string> = Object.fromEntries(ELEMENTS.map(e => [e, `var(--${e})`]))

// Preserve small constructions at high zoom; serialization must not move vertices.
const f = (x: number) => (Math.abs(x) < 1e-12 ? '0' : String(Number(x.toFixed(10))))

/** SVG path data for a list of curves (y is flipped by the parent group). */
export function curvesPath(curves: Curve[]): string {
  let d = ''
  let last: { x: number; y: number } | null = null
  for (const c of curves) {
    if (c.t === 'circle') d += `M${f(c.c.x - c.r)},${f(c.c.y)}a${f(c.r)},${f(c.r)} 0 1,0 ${f(2 * c.r)},0a${f(c.r)},${f(c.r)} 0 1,0 ${f(-2 * c.r)},0`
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

export function rayFadeRange(curves: Curve[], fade: RayFade): { from: number; to: number } | null {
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
export interface PathViewport { x: number; y: number; width: number; height: number }

/** Exact mask region, bounded by the visible canvas. Null means fully opaque. */
export function rayMaskRegion(range: { from: number; to: number }, viewport?: PathViewport): PathViewport | null {
  if (viewport) {
    const x1 = viewport.x + viewport.width, y1 = viewport.y + viewport.height
    const farthest = Math.hypot(Math.max(Math.abs(viewport.x), Math.abs(x1)), Math.max(Math.abs(viewport.y), Math.abs(y1)))
    if (farthest <= range.from && viewport.x >= -MASK_BOX && x1 <= MASK_BOX && viewport.y >= -MASK_BOX && y1 <= MASK_BOX) return null
    const x = Math.max(-MASK_BOX, viewport.x), y = Math.max(-MASK_BOX, viewport.y)
    return { x, y, width: Math.max(0, Math.min(MASK_BOX, x1) - x), height: Math.max(0, Math.min(MASK_BOX, y1) - y) }
  }
  return { x: -MASK_BOX, y: -MASK_BOX, width: 2 * MASK_BOX, height: 2 * MASK_BOX }
}

export function FadedPath({ curves, fade = STUDIO_RAY_FADE, viewport, ...rest }: SVGProps<SVGPathElement> & { curves: Curve[]; fade?: RayFade; viewport?: PathViewport }) {
  const id = `rf${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const d = useMemo(() => curvesPath(curves), [curves])
  const z = useMemo(() => rayFadeRange(curves, fade), [curves, fade.from, fade.span])
  if (!z) return <path d={d} {...rest} />
  const region = rayMaskRegion(z, viewport)
  if (!region) return <path d={d} {...rest} />
  if (!region.width || !region.height) return null
  const at = (r: number) => Math.min(1, Math.max(0, r / z.to))
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={region.x} y={region.y} width={region.width} height={region.height}>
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
let designVersion = () => ''
export function setDesignLookup(fn: (id: string) => SigilDoc | undefined, version = () => ''): void {
  designLookup = fn
  designVersion = version
}

/** Shared nested geometry; cycles and depth retain the original drawing rules. */
export function NestedContents({ shapes, opacity = A.nestedOpacity, width = 1, lookup = designLookup, paper = false }: { shapes: ShapeDef[]; opacity?: number; width?: number; lookup?:(id:string)=>SigilDoc|undefined; paper?: boolean }) {
  const prefix = `nest${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const plan = buildNestedDrawing(shapes, lookup)
  const ids = new Map(plan.definitions.map((d, i) => [d.key, `${prefix}-${i}`]))
  const use = (n: NestedUse) => <use key={n.id} href={`#${ids.get(n.ref)}`}
    transform={`translate(${f(n.c.x)},${f(n.c.y)}) rotate(${f((n.rot * 180) / Math.PI)}) scale(${f(n.r)} ${f(n.r * (n.w ?? 1))})`} />
  if (!plan.roots.length) return null
  return (
    <>
      <defs>
        {plan.definitions.map(d => (
          <g key={d.key} id={ids.get(d.key)}>
            <AreaOverlay doc={d.doc} opacity={opacity * A.nestedDepthOpacity ** d.depth} paper={paper} />
            {d.doc.shapes.filter(s => !s.guide).map(s => {
              const g = shapeGeom(s.prim, s.p)
              return g && <FadedPath key={s.id} curves={g.curves} stroke={A.ink} strokeOpacity={opacity * A.nestedDepthOpacity ** d.depth}
                strokeWidth={width * A.nestedStroke} vectorEffect="non-scaling-stroke" />
            })}
            <InkOverlay doc={d.doc} stroke={width * A.nestedStroke} opacity={opacity * A.nestedDepthOpacity ** d.depth} />
            {d.children.map(use)}
          </g>
        ))}
      </defs>
      {plan.roots.map(use)}
    </>
  )
}

/** Standalone nested instance, used by the editable studio canvas. */
export function NestedContent({ shape, ...props }: { shape: ShapeDef; stack?: string[]; opacity?: number; width?: number }) {
  return <NestedContents shapes={[shape]} {...props} />
}

/** Editable outlines stay vector paths; their repeated internals share finite images. */
export const LegacyNestedBitmapContents = memo(function LegacyNestedBitmapContents({ shapes, selfId, ppu }: {
  shapes: ShapeDef[]; selfId?: string; ppu: number
}) {
  const paper = lightPaintGround(useContext(SkinContext), 'studio')
  const version = designVersion()
  const plan = useMemo(() => buildNestedDrawing(shapes, designLookup), [shapes, version])
  const css = typeof document === 'undefined' ? undefined : getComputedStyle(document.documentElement)
  const colors = new Map(SIGIL_COLOR_TOKENS.map(k => [k, css ? studioColor(css, k) : '']))
  // Position and rotation are live SVG transforms, not raster content. Ordinary
  // shapes cannot invalidate these images, and zoom/scale keeps the last pixels.
  const key = JSON.stringify(['studio', A.version, selfId, version, ppu, paper, [...colors],
    plan.roots.map(n => [n.id, n.ref, n.r]), plan.definitions.map(d => [d.key, bitmapIdentity(d.doc)])])
  const [loaded, setLoaded] = useState<{ selfId?: string; layers: { n: NestedUse; bitmap: Bitmap }[] }>()
  useEffect(() => {
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      void nestedBitmaps(plan, colors, { ppu, opacity: A.nestedOpacity, version, paper, signal: abort.signal })
        .then(layers => { if (!abort.signal.aborted) setLoaded({ selfId, layers }) })
        .catch(error => { if (!abort.signal.aborted) console.warn('[preview] nested bitmap', error) })
    }, 60)
    return () => { window.clearTimeout(timer); abort.abort() }
    // The key covers content and resolution; live transforms do not restart work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const layers = new Map(loaded && loaded.selfId === selfId ? loaded.layers.map(l => [l.n.id, l]) : [])
  return <g>{plan.roots.map(n => {
    const layer = layers.get(n.id)
    // Removed references and cycle/depth cutoffs disappear immediately.
    if (!layer || layer.n.ref !== n.ref) return null
    const b = layer.bitmap
    return <g key={n.id} transform={`translate(${n.c.x} ${n.c.y}) rotate(${n.rot * 180 / Math.PI}) scale(${n.r} ${n.r * (n.w ?? 1)})`}>
      <image href={b.href} x={-b.span} y={-b.span} width={2 * b.span} height={2 * b.span} transform="scale(1,-1)" />
    </g>
  })}</g>
})

export function packAreaPaint(doc: SigilDoc, paper: boolean) {
  let extent = 0
  const areas = (doc.areaPaint?.fills ?? []).map(fill => {
    const area = resolveFill(doc, fill)
    for (const loop of area.points) for (const p of loop) extent = Math.max(extent, Math.hypot(p.x, p.y))
    return { d: area.d, color: fill.color ? ELEMENT_COLORS[fill.color] : undefined, opacity: fillStrength(fill.strength, paper) }
  })
  return { areas, extent }
}
type PackedDrawing = ReturnType<typeof packAreaPaint> & { paths: PaintPath[] }
const darkPaintPaths = new WeakMap<SigilDoc, PackedDrawing>()
const lightPaintPaths = new WeakMap<SigilDoc, PackedDrawing>()
const paintDocuments = new WeakMap<SigilDoc, number>()
let paintDocumentSequence = 0
/** Pack original curves once per document and drawing ground; instance DAGs remain finite. */
export function packNestedPaint(plan: ReturnType<typeof buildNestedDrawing>, paper = false): PaintPlan {
  const paintPaths = paper ? lightPaintPaths : darkPaintPaths
  const defs = new Map<string, PaintDefinition>()
  for (const d of plan.definitions) {
    let own = paintPaths.get(d.doc)
    if (!own) {
      own = { paths: [], ...packAreaPaint(d.doc, paper) }
      for (const s of d.doc.shapes) if (!s.guide) {
        const g = shapeGeom(s.prim, s.p)
        if (!g) continue
        const fade = rayFadeRange(g.curves, STUDIO_RAY_FADE)
        own.paths.push({ d: curvesPath(g.curves), fade })
        own.paths.push(...coloredPaths(s, { relativeStyle: true }))
        own.extent = Math.max(own.extent, g.extent, fade?.to ?? 0)
      }
      own.paths.push(...coloredBoundaryPaths(d.doc, { relativeStyle: true }))
      paintPaths.set(d.doc, own)
    }
    defs.set(d.key, { key: d.key, depth: d.depth, children: d.children, ...own })
  }
  const seen = new Set<string>()
  const extent = (key: string): number => {
    const d = defs.get(key)!
    if (!seen.has(key)) {
      seen.add(key)
      for (const n of d.children) d.extent = Math.max(d.extent, Math.hypot(n.c.x, n.c.y) + Math.abs(n.r) * extent(n.ref))
    }
    return d.extent
  }
  plan.roots.forEach(n => extent(n.ref))
  // Saved bodies are immutable. Identity tokens invalidate edited/deleted/reused
  // IDs without retaining the documents in the bounded completed-frame pool.
  let cacheKey: string | undefined
  if (plan.roots.length + plan.definitions.reduce((n, d) => n + d.children.length, 0) <= 512) {
    cacheKey = JSON.stringify([paper, plan.roots, plan.definitions.map(d => {
      let token = paintDocuments.get(d.doc)
      if (token === undefined) { token = ++paintDocumentSequence; paintDocuments.set(d.doc, token) }
      return [d.key, token, d.depth, d.children]
    })])
    if (cacheKey.length > 65536) cacheKey = undefined
  }
  return { roots: plan.roots, definitions: [...defs.values()], cacheKey }
}

/** Small drawings remain exact SVG. Large drawings raster original vectors
 * once per visible tile, with no intermediate child bitmap resampling. */
export const NestedBitmapContents = memo(function NestedBitmapContents({ shapes, selfId, ppu, viewport }: {
  shapes: ShapeDef[]; selfId?: string; ppu: number; viewport?: Omit<PaintView, 'ppu' | 'dpr'>
}) {
  const skin = useContext(SkinContext)
  const version = designVersion()
  const plan = useMemo(() => buildNestedDrawing(shapes, designLookup), [shapes, version])
  const paper = lightPaintGround(skin, 'studio')
  const packed = useMemo(() => packNestedPaint(plan, paper), [plan, paper])
  const [failed, setFailed] = useState(false)
  const fail = useCallback(() => setFailed(true), [])
  if (!plan.roots.length) return null
  if (expandedPaths(packed) <= SMALL_VECTOR_PATHS) return <g data-nested-renderer="vector"><NestedContents shapes={shapes} paper={paper} /></g>
  if (!viewport || failed || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    return <LegacyNestedBitmapContents key={skin} shapes={shapes} selfId={selfId} ppu={ppu} />
  }
  const ink = studioColor(getComputedStyle(document.documentElement), A.inkToken) || A.fallbackInk
  return <TiledNested key={selfId ?? 'draft'} plan={packed} view={{ ...viewport, ppu, dpr: window.devicePixelRatio || 1 }} ink={ink} onError={fail} />
})

export interface SigilThumbProps {
  onBitmapReady?: (href: string, references: string) => void
  paper?: boolean
  drawingLookup?: (id:string)=>SigilDoc|undefined
  doc: SigilDoc
  /** Exact reachable drawing revisions, when the caller already tracks them. */
  drawingVersion?: string
  analysis?: ThumbnailAnalysis
  size?: number
  ward?: boolean
  glow?: boolean
  stroke?: number
  className?: string
  /** Trace the strokes in drawing order, `step` ms apart (the enshrine rite). */
  draw?: { step: number }
  /** Draw the ring inscription (when the design carries one). */
  inscription?: boolean
  /** Internal raster composition: cached children in place of live SVG uses. */
  nestedContent?: ReactNode
  /** Exhibition framing: leave room for the drawing beyond the ward. */
  frame?: { radius: number; rayFade: RayFade }
}

/** Vector renderer, also retained for tracing ceremonies and DOM-free exports. */
export const SigilVector = memo(function SigilVector({ doc, analysis, size = 64, ward = true, glow = false, stroke = 1, className, draw, inscription = true, nestedContent, frame, drawingLookup, paper = false }: SigilThumbProps) {
  const clipId = useMemo(() => `swc${++clipSeq}`, [])
  const byId = useMemo(() => {
    const m = new Map<string, { id: string; active: boolean }>()
    if (analysis) for (const s of analysis.features.shapes) m.set(s.id, s)
    return m
  }, [analysis])
  const paths = useMemo(() => doc.shapes.map(s => {
    const g = shapeGeom(s.prim, s.p)
    return g ? { id: s.id, curves: g.curves, guide: !!s.guide } : null
  }).filter(Boolean) as { id: string; curves: Curve[]; guide: boolean }[], [doc])
  const cores = analysis?.cores ?? []
  const ins = inscription && ward && doc.ins?.text ? doc.ins : undefined
  const vr = frame?.radius ?? (ins ? INS_VIEW_R : 1.12)
  // Thumbnails clip just outside the ward, so rays dissolve inside the frame.
  const fade: RayFade = frame?.rayFade ?? { from: ins ? 1.05 : 0.9, span: vr - 0.04 - (ins ? 1.05 : 0.9) }
  return (
    <svg className={className} width={size} height={size} viewBox={`${-vr} ${-vr} ${2 * vr} ${2 * vr}`} aria-hidden>
      <defs>
        <clipPath id={clipId}><circle cx="0" cy="0" r={vr - 0.02} /></clipPath>
      </defs>
      <g transform="scale(1,-1)" clipPath={frame ? undefined : `url(#${clipId})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <AreaOverlay doc={doc} paper={paper} />
        {cores.map(c => c.core.kind === 'polygon' && (
          <path key={c.core.id} d={polyPath(c.core.vertices)} fill={ELEMENT_COLOR[c.core.element]} fillOpacity={0.07} stroke="none" />
        ))}
        {ward && <circle cx="0" cy="0" r="1" stroke={A.brass} strokeOpacity={A.thumbWardOpacity} strokeWidth={stroke * A.thumbWardStroke} vectorEffect="non-scaling-stroke" />}
        {paths.map((p, i) => {
          const fs = byId.get(p.id)
          const active = !analysis || fs?.active
          // pathLength dashes need user-space widths, so drawing drops non-scaling strokes.
          if (draw) return (
            <FadedPath key={p.id} curves={p.curves} fade={fade} pathLength={1} className="draw-in" stroke={p.guide ? 'var(--ley)' : A.ink} strokeOpacity={p.guide ? A.thumbGuideOpacity : active ? A.thumbActiveOpacity : A.thumbInactiveOpacity}
              strokeWidth={(stroke * 2 * vr) / size} style={{ animationDelay: `${i * draw.step}ms` }} />
          )
          return (
            <FadedPath key={p.id} curves={p.curves} fade={fade} stroke={p.guide ? 'var(--ley)' : A.ink} strokeOpacity={p.guide ? A.thumbGuideOpacity : active ? A.thumbActiveOpacity : A.thumbInactiveOpacity}
              strokeDasharray={p.guide ? '0.04 0.04' : undefined} strokeWidth={stroke} vectorEffect="non-scaling-stroke"
              style={glow && active ? { filter: 'drop-shadow(0 0 1.5px rgba(232,196,122,0.55))' } : undefined} />
          )
        })}
        <InkOverlay doc={doc} stroke={stroke} shapeOpacity={s => !analysis || byId.get(s.id)?.active ? 1 : A.thumbInactiveOpacity} />
        {nestedContent === undefined ? <NestedContents shapes={doc.shapes} opacity={A.nestedThumbOpacity} width={stroke} lookup={drawingLookup} paper={paper} /> : nestedContent}
        {ins && <InscriptionRing spec={ins} counted={analysis?.ins?.counted} detail={size >= 120} stroke={stroke * 0.9} />}
      </g>
    </svg>
  )
})

const THUMB_COLORS = SIGIL_COLOR_TOKENS
const thumbVisibility = new Map<Element, (visible: boolean) => void>()
let thumbObserver: IntersectionObserver | undefined
function observeThumb(element: Element, change: (visible: boolean) => void) {
  if (typeof IntersectionObserver === 'undefined') { change(true); return () => {} }
  thumbObserver ??= new IntersectionObserver(entries => {
    for (const entry of entries) thumbVisibility.get(entry.target)?.(entry.isIntersecting)
  }, { rootMargin: '64px' })
  thumbVisibility.set(element, change); thumbObserver.observe(element)
  return () => { thumbObserver?.unobserve(element); thumbVisibility.delete(element) }
}

/**
 * A static preview is one image, rather than a live DOM tree of every nested
 * stroke. Identical instances share one asynchronously composed bitmap.
 * Images have a shared byte budget; stale work is cancelled on revision / unmount.
 */
export const SigilThumb = memo(function SigilThumb(props: SigilThumbProps) {
  const skin = useContext(SkinContext)
  const enabled = useSigilPreviews()
  if (!enabled) return <PreviewPlaceholder size={props.size} className={props.className}/>
  const paper = lightPaintGround(skin, 'preview')
  if (props.draw || typeof document === 'undefined') return <SigilVector {...props} paper={paper} />
  return <CachedThumb key={skin} {...props} paper={paper} />
})

function CachedThumb(props: SigilThumbProps) {
  const element = useRef<SVGSVGElement>(null), active = useDisplayActive()
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!active) { setVisible(false); return }
    if (element.current) return observeThumb(element.current, setVisible)
  }, [active])
  const { doc, analysis, size = 64, ward = true, glow = false, stroke = 1, inscription = true, className } = props
  const version = doc.shapes.some(s => R.primitives.get(s.prim)?.nested) ? props.drawingVersion ?? designVersion() : ''
  const css = getComputedStyle(document.documentElement)
  const colors = new Map(THUMB_COLORS.map(k => [k, css.getPropertyValue(k).trim()]))
  const key = JSON.stringify(['thumb', A.version, bitmapIdentity(doc), thumbAnalysisKey(analysis), version, size, ward, glow, stroke, inscription, props.frame, props.paper, [...colors.values()]])
  const hit = cachedBitmap(key)
  const [loaded, setLoaded] = useState<{ key: string; href: string }>()
  const complete = hit?.href ?? (loaded?.key === key ? loaded.href : undefined)
  const { onBitmapReady } = props
  useEffect(() => {
    if (complete && onBitmapReady) onBitmapReady(complete, version)
  }, [complete, version, onBitmapReady])
  // A failed / cancelled raster keeps this finite immediate drawing. It never
  // falls back to an exponentially expanded live nested SVG.
  const placeholder = useMemo(() => hit?.href ?? loaded?.href ?? svgImage(renderToStaticMarkup(<SigilVector {...props}
    {...(!visible || doc.shapes.length >= 96 ? { doc: { ...doc, shapes: [] }, analysis: undefined } : {})} className={undefined} nestedContent={null} />), colors), [key, visible])
  useEffect(() => {
    const ready = cachedBitmap(key)
    if (ready) { setLoaded({ key, href: ready.href }); return }
    if (!active || !visible) return
    const abort = new AbortController()
    const captured = new Map<string, SigilDoc>()
    for (const d of buildNestedDrawing(doc.shapes, designLookup).definitions) captured.set(d.key.split('/').at(-1)!, d.doc)
    const timer = window.setTimeout(() => {
      const ready = cachedBitmap(key)
      if (ready) { setLoaded({ key, href: ready.href }); return }
      void sharedBitmap(key, signal => thumbBitmap(props, id => captured.get(id), colors, signal, version), abort.signal).then(bitmap => {
        if (!abort.signal.aborted) setLoaded({ key, href: bitmap.href })
      }).catch(error => { if (!abort.signal.aborted) console.warn('[preview] thumbnail', error) })
    }, 0)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [key, active, visible])
  // Keep the last complete image during a genuine visual update. In particular,
  // a nested preview must not briefly lose its children while raster work waits.
  const href = loaded?.key === key ? loaded.href : hit?.href ?? loaded?.href ?? placeholder
  return <svg ref={element} className={className} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden data-thumb-ready={href.startsWith('data:image/png')}>
    <image href={href} width={size} height={size} />
  </svg>
}
