import { SIGIL_APPEARANCE as A, insideWard } from '../sigil/appearance'
import { Tip } from '../kit/Tip'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { InscriptionRing } from '../sigil/InscriptionRing'
import { R } from '../../core/registry'
import { TAU, dist, len, type V2 } from '../../core/math/vec'
import { distToCurve } from '../../core/geometry/intersect'
import { applyConstruct, moveShapes, placeShape, shapesFrame, transformShapes, updateShape } from '../../core/sigil/ops'
import { xfRotate, xfScale } from '../../core/sigil/xf'
import { STAR_COMPOUNDS } from '../../content/primitives/shapes'
import type { Curve, Params, ShapeDef, ShapeGeom, SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { curvesPath, polyPath, ELEMENT_COLOR, FadedPath, NestedBitmapContents, STUDIO_RAY_FADE, type RayFade } from '../sigil/render'
import { subarrayTarget } from './Tools'
import { StudioPaint, studioGeometries, paintJunctions } from '../sigil/StudioPaint'
import { junctionPaths } from '../sigil/tile-plan'

/** The design a new sub-sigil embeds: the picked one, or the first embeddable design. */
const subTarget = (did: number, selfId?: string) => subarrayTarget(did, selfId)?.did ?? 0
import { buildAngles, buildSnapIndex, snapArcBulge, snapMove, snapPoint, type Snap, type SnapIndex } from './snap'
import { useStudio } from './studioStore'
import { REVEAL_STEP_MS, revealTargets } from './reveal'
import { useUI } from '../store'
import { InstrumentPlate, SheetLegend } from './InstrumentPlate'
import { SMALL_VECTOR_PATHS } from '../sigil/tile-plan'
import { sfx } from '../audio/sfx'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { guideFact } from '../guide/facts'
import { editingText } from './actions'
import { combineSelection, nearestHandle, selectionMode, type SelectionMode } from './selection'
import { RotationControls } from './RotationControls'
import { flowInk } from '../../core/ink/flow'
import { inkCoverage } from '../../core/ink/progression'
import { InkOverlay } from '../sigil/inkDrawing'
import { ProcessingOverlay } from './ProcessingPreview'
import { wheelGesture } from '../kit/wheelGesture'
import { AreaOverlay } from '../sigil/AreaOverlay'
import { usePlanarPaint } from './usePlanarPaint'
import { ELEMENT_COLORS } from '../../core/elements'
import { lightPaintGround } from '../sigil/paintFinish'
import { useDevice } from '../kit/device'
import { useStudioCamera } from './camera'
import { deferBackgroundPainting } from '../bg/background'

type Gesture =
  | { kind: 'paint'; base: SigilDoc }
  | { kind: 'draw'; a: Snap; b: Snap; moved: boolean }
  | { kind: 'move'; start: V2; ids: string[]; base: SigilDoc; moved: boolean; idx: SnapIndex; keys: V2[]; hit?: { key: number; snap: Snap } }
  | { kind: 'handle'; id: string; handle: string; base: SigilDoc; from: { p: Params; at: V2 }; origin: V2; radial?: { center: V2; tangent: boolean }; idx: SnapIndex; last?: Snap }
  | { kind: 'marquee'; a: V2; b: V2; mode: SelectionMode; selection: string[] }
  | { kind: 'pan'; sx: number; sy: number; px: number; py: number; moved: boolean }
  | { kind: 'xform'; mode: 'scale' | 'turn'; ids: string[]; base: SigilDoc; c: V2; from: V2; label?: string; f?: number; a?: number; scDeg: number; tnDeg: number }

const DEFAULT_SIZE = 0.5
const SNAP_PX = 14
const HIT_PX = 7
const HANDLE_PX = 10
/** A fingertip covers more than a cursor: snap, hit and handle radii grow by this on touch. */
const TOUCH_K = 1.8

/** Ratios a whole-selection scale locks onto (the classic ratios of compass constructions). */
const NICE_RATIOS: [number, string][] = [
  [1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [1 / Math.sqrt(3), '1/√3'], [2 / (1 + Math.sqrt(5)), '1/φ'], [2 / 3, '2/3'],
  [1 / Math.SQRT2, '1/√2'], [3 / 4, '3/4'], [Math.sqrt(3) / 2, '√3/2'], [1, '1'], [2 / Math.sqrt(3), '2/√3'], [Math.SQRT2, '√2'],
  [3 / 2, '3/2'], [(1 + Math.sqrt(5)) / 2, 'φ'], [Math.sqrt(3), '√3'], [2, '2'], [3, '3'],
]
/** Screen gap between the selection and its transform ring, and the rotate knob's stem. */
const XF_PAD = 14
const XF_STEM = 22

/** The boundary ring (r = 1) as a closed path. */
const WARD_PATH = 'M1,0 A1,1 0 1,0 -1,0 A1,1 0 1,0 1,0'

/** The chosen star variant; a compound shortcut whose component polygon is unavailable (e.g. in a trial) falls back to {5/2}. */
const starVariantNow = (v: { n: number; k: number }) => {
  const c = STAR_COMPOUNDS.find(x => x.n === v.n && x.k === v.k)
  return c && !game.isUnlocked('prim', c.part) ? { n: 5, k: 2 } : v
}

export function StudioCanvas({ analysis, inscriptionAnalysis = analysis, fitTick, unscored = false }: { analysis: SigilAnalysis; inscriptionAnalysis?: SigilAnalysis; fitTick: number; unscored?: boolean }) {
  const locale = useLocale()
  const st = useStudio()
  const { doc, selection, tool, preview, focusRule, focusShapes, hoverShape } = st
  const workerPaint = doc.shapes.length >= 24 && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
  const showLabels = st.showLabels || st.labelsPinned
  const wrap = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const mobile=useDevice(d=>d.mobile)
  const [paintInset,setPaintInset]=useState(0)
  const [paintLeftInset,setPaintLeftInset]=useState(0)
  useLayoutEffect(()=>{
    if(!mobile && tool!=='paint'){setPaintInset(0);setPaintLeftInset(0);return}
    const canvas=wrap.current,toolbar=canvas?.closest('.studio-stage')?.querySelector('.studio-tools')
    if(!canvas||!toolbar)return
    const fit=()=>{const a=canvas.getBoundingClientRect(),b=toolbar.getBoundingClientRect();setPaintInset(mobile&&b.height&&b.width>a.width*.4?Math.max(0,Math.min(a.height-1,a.bottom-b.top+8)):0);setPaintLeftInset((!mobile||b.width<=a.width*.4)&&b.width?Math.max(0,Math.min(a.width-1,b.right-a.left+8)):0)}
    fit();const observer=new ResizeObserver(fit);observer.observe(canvas);observer.observe(toolbar)
    return()=>observer.disconnect()
  },[tool,mobile])
  const { view, camera, setView } = useStudioCamera(st.planarView??{ zoom: 1, px: 0, py: 0 })
  const moveCamera = (change: Parameters<typeof setView>[0]) => {
    if (workerPaint) deferBackgroundPainting()
    setView(change)
  }
  const [coreViewport, setCoreViewport] = useState<number>()
  const locatedCore = useRef('')
  useLayoutEffect(() => {
    if (!st.coreTarget || !wrap.current) return
    const canvas = wrap.current, sheet = document.querySelector<HTMLElement>('[data-sheet="studio"]')
    const measure = () => {
      const r = canvas.getBoundingClientRect(), panel = sheet?.getBoundingClientRect()
      setCoreViewport(panel && panel.top < r.bottom && panel.top > r.top && panel.left < r.right && panel.right > r.left ? panel.top - r.top : r.height)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    if (sheet) observer.observe(sheet)
    return () => observer.disconnect()
  }, [st.coreTarget, size.w, size.h])
  useEffect(() => {
    const target = st.coreTarget
    if (!target) { locatedCore.current = ''; return }
    const visibleHeight = coreViewport ?? size.h, signature = `${target.nonce}/${size.w}/${size.h}/${visibleHeight}`
    if (locatedCore.current === signature) return
    const core = analysis.cores.find(c => c.core.id === target.id)?.core
    if (!core || !size.w || !size.h) return
    locatedCore.current = signature
    const zoom = Math.min(12, Math.max(.35, Math.min(size.w, visibleHeight) / Math.min(size.w, size.h) * .65 / Math.max(.05, core.circumR)))
    const base = Math.min(size.w, size.h) * .42 * zoom
    setView({ zoom, px: -core.center.x * base, py: core.center.y * base + (visibleHeight - size.h) / 2 })
  }, [st.coreTarget, analysis, size.w, size.h, coreViewport])
  const [cursor, setCursor] = useState<{ world: V2; snap?: Snap } | null>(null)
  const [gesture, setGesture] = useState<Gesture | null>(null)
  const g = useRef<Gesture | null>(null)
  const space = useRef(false)
  const [shiftGuide, setShiftGuide] = useState(false)
  /** Radius multiplier for the current input (fingers get larger targets). */
  const tk = useRef(1)
  const touchPts = useRef(new Map<number, { x: number; y: number }>())
  const pointers = useRef(new Set<number>())
  const pinch = useRef<{ d: number; mx: number; my: number; v: { zoom: number; px: number; py: number } } | null>(null)

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  const previousFit = useRef(fitTick)
  useEffect(() => {if(previousFit.current!==fitTick){previousFit.current=fitTick;setView({ zoom: 1, px: 0, py: 0 })}}, [fitTick])
  useEffect(() => {
    if (!st.fitSelection) return
    const current = useStudio.getState(), f = shapesFrame(current.doc, current.selection, 1e-6)
    if (!f) return
    const zoom = Math.min(12, Math.max(.35, .85 / Math.max(.02, f.r)))
    const base = Math.min(size.w, size.h) * .42 * zoom
    setView({ zoom, px: -f.c.x * base, py: f.c.y * base })
  }, [st.fitSelection])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (editingText(e.target) || e.isComposing || useUI.getState().modal) return
      if (e.key === 'Shift') setShiftGuide(true)
      if (e.code === 'Space') {
        // Focused buttons use Space for activation, including the purpose label.
        if (e.target instanceof Element && e.target.closest('button, [role="button"]')) return
        e.preventDefault(); space.current = true
      }
      const current = g.current
      if (!current || e.key === 'Shift' || e.code === 'Space') return
      e.preventDefault(); e.stopImmediatePropagation()
      if (e.key !== 'Escape') return
      painting.cancel()
      if ('base' in current) {
        const state = useStudio.getState(); state.live(current.base); state.commit(current.base, state.selection)
      }
      g.current = null; setGesture(null); setCursor(null)
      useStudio.getState().set({ preview: undefined })
    }
    const up = (e: KeyboardEvent) => { if (e.key === 'Shift') setShiftGuide(false); if (e.code === 'Space') space.current = false }
    const blur = () => { space.current = false; setShiftGuide(false) }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [])

  const unit = Math.min(Math.max(1,size.w-paintLeftInset), Math.max(1,size.h-paintInset)) * 0.42
  const base = unit * view.zoom
  const painting = usePlanarPaint(doc, base, analysis)
  const ox = (size.w+paintLeftInset) / 2 + view.px
  const oy = (size.h-paintInset) / 2 + view.py
  const toWorld = (cx: number, cy: number): V2 => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: (cx - r.left - ox) / base, y: -(cy - r.top - oy) / base }
  }
  const toScreen = (p: V2) => ({ x: ox + p.x * base, y: oy - p.y * base })
  // Rays dissolve past the ward, and always before the nearest canvas edge at this zoom.
  const edgeR = Math.min(ox, size.w - ox, oy, size.h - oy) / base
  const fadeFrom = Math.min(STUDIO_RAY_FADE.from, Math.max(1, edgeR - 0.3))
  const rayFade: RayFade = { from: fadeFrom, span: Math.min(STUDIO_RAY_FADE.span, Math.max(0.15, edgeR - 0.02 - fadeFrom)) }
  // Include stroke/glow padding; ray masks must never grow with offscreen geometry.
  const pathViewport = { x: (-ox - 8) / base, y: (oy - size.h - 8) / base, width: (size.w + 16) / base, height: (size.h + 16) / base }
  const px = (n: number) => n / base

  const geometryCache = useRef(new WeakMap<ShapeDef, ShapeGeom>())
  const geoms = useMemo(() => studioGeometries(doc.shapes, geometryCache.current), [doc.shapes])
  const visibleGeoms = useMemo(() => st.showGuides ? geoms : geoms.filter(({ s }) => !s.guide), [geoms, st.showGuides])
  const fsById = useMemo(() => new Map(analysis.features.shapes.map(s => [s.id, s])), [analysis])
  const selectedIds = useMemo(() => new Set(selection), [selection])
  const coreIndex = st.coreHover || st.coreTarget ? analysis.cores.findIndex(c => c.core.id === (st.coreHover ?? st.coreTarget?.id)) : -1
  const shownCore = analysis.cores[coreIndex]?.core
  const getSnapIndex = useMemo(() => {
    // Live edits use the index captured at pointer-down, with the moving shapes excluded.
    let index: SnapIndex | undefined
    return () => index ??= buildSnapIndex(doc, undefined, geoms)
  }, [doc.shapes, geoms])
  const junctionDots = useMemo(() => {
    if (workerPaint) return ['', '']
    return junctionPaths(paintJunctions(analysis.features.points), { width: size.w, height: size.h, ox, oy, ppu: base, dpr: 1 })
  }, [analysis, ox, oy, base, size.w, size.h, workerPaint])
  const snapKey = game.snapSets().map(x => x.id).join()
  const angles = useMemo(() => buildAngles(game.snapSets()), [snapKey])
  const lastFeel = useRef('')
  const highlight = useMemo(() => {
    const set = new Set<string>()
    let points: V2[] = []
    if (focusRule) {
      const line = analysis.lines.find(l => l.rule === focusRule)
      line?.highlight.forEach(id => set.add(id))
      points = line?.points ?? []
    }
    focusShapes?.forEach(id => set.add(id))
    st.changeFocus?.current.forEach(id => set.add(id))
    if (st.changeFocus) points = st.changeFocus.points
    if (hoverShape) set.add(hoverShape)
    return { set, points }
  }, [focusRule, focusShapes, hoverShape, analysis, st.changeFocus])

  // A rule can expose thousands of shared vertices. Keep every visible location
  // exact, but draw the rings in one path instead of creating thousands of nodes.
  const highlightPointsPath = useMemo(() => {
    const seen = new Set<string>(), rings: string[] = []
    for (const p of highlight.points) {
      const x = ox + p.x * base, y = oy - p.y * base
      if (x < -6 || y < -6 || x > size.w + 6 || y > size.h + 6) continue
      const key = `${x},${y}`
      if (seen.has(key)) continue
      seen.add(key)
      rings.push(`M${x - 5},${y}a5,5 0 1,0 10,0a5,5 0 1,0 -10,0`)
    }
    return rings.join('')
  }, [highlight.points, ox, oy, base, size.w, size.h])
  const oldChangePoints = useMemo(() => (st.changeFocus?.oldPoints ?? []).flatMap(p => {
    const x = ox + p.x * base, y = oy - p.y * base
    return x < -6 || y < -6 || x > size.w + 6 || y > size.h + 6 ? []
      : [`M${x - 5},${y}a5,5 0 1,0 10,0a5,5 0 1,0 -10,0`]
  }).join(''), [st.changeFocus, ox, oy, base, size.w, size.h])

  const geomById = useMemo(() => new Map(visibleGeoms.map(x => [x.s.id, x.g])), [visibleGeoms])
  const paintEmphasis = useMemo(()=>new Set([...selection,...highlight.set]),[selection,highlight])
  // Large selections stay in the painter too; only a small immediate overlay is SVG.
  const directPaint = useMemo(()=>paintEmphasis.size<=8?paintEmphasis:new Set<string>(),[paintEmphasis])
  const reveal = useStudio(s => s.reveal)
  const reduceMotion = useUI(s => s.settings.reduceMotion)
  const skin = useUI(s => s.settings.skin)
  const paper = lightPaintGround(skin, 'studio')
  const engraving = useMemo(() => {
    if (skin === 'default' || skin === 'blueprint' || doc.areaPaint?.fills.length || tool === 'paint' || visibleGeoms.length > SMALL_VECTOR_PATHS) return
    const rose = visibleGeoms.find(({ s }) => !s.guide && s.prim === 'rose' && s.p.cx === 0 && s.p.cy === 0)
    if (rose) return { rose: curvesPath(rose.g.curves), openings: visibleGeoms.filter(({ s }) => !s.guide && s.prim === 'circle').map(({ g }) => curvesPath(g.curves)).join('') }
  }, [skin, visibleGeoms, doc.areaPaint, tool])
  const revealT = useMemo(() => (reveal && !reduceMotion ? revealTargets(analysis, reveal, doc.shapes.map(x => x.id)) : undefined), [reveal, reduceMotion, analysis, doc.shapes])
  const lastClick = useRef<{ x: number; y: number } | null>(null)
  const [pickInfo, setPickInfo] = useState<{ text: string; x: number; y: number; n: number } | null>(null)
  useEffect(() => { if (!pickInfo) return; const id = setTimeout(() => setPickInfo(null), 1400); return () => clearTimeout(id) }, [pickInfo])
  const hitShape = (w: V2): string | undefined => {
    let best: string | undefined
    let bd = px(HIT_PX * tk.current)
    for (let i = visibleGeoms.length - 1; i >= 0; i--) {
      const { s, g: geom } = visibleGeoms[i]
      for (const c of geom.curves) {
        const d = distToCurve(w, c)
        if (d < bd) { bd = d; best = s.id }
      }
    }
    return best
  }

  /** Every shape under the pointer, nearest first (for click-to-cycle through overlaps). */
  const hitAll = (w: V2): string[] => {
    const out: { id: string; d: number }[] = []
    for (const { s, g: geom } of visibleGeoms) {
      let d = Infinity
      for (const c of geom.curves) d = Math.min(d, distToCurve(w, c))
      if (d < px(HIT_PX * tk.current)) out.push({ id: s.id, d })
    }
    return out.sort((a, b) => a.d - b.d).map(x => x.id)
  }
  const handlesFor = () => {
    if (tool !== 'select' || selection.length !== 1) return []
    const s = doc.shapes.find(x => x.id === selection[0])
    if (!s || (s.guide && !st.showGuides)) return []
    return R.primitives.must(s.prim).handles(s.p).map(h => ({ ...h, shape: s }))
  }

  /** Whole-selection transform ring (two or more shapes): centre, ring radius (world) and knob positions. */
  const xfFrame = () => {
    if (tool !== 'select' || selection.length < 2 || (gesture && gesture.kind !== 'xform')) return null
    const f = shapesFrame(gesture?.kind === 'xform' ? gesture.base : doc, selection, px(8))
    if (!f) return null
    const live = gesture?.kind === 'xform' ? gesture : undefined
    const ring = (f.r + px(XF_PAD)) * (live?.f ?? 1)
    // Knobs take the first direction that stays clear of the floating bars at the canvas edges.
    const clear = (q: V2) => { const v = toScreen(q); return v.x > 76 && v.x < size.w - 24 && v.y > 68 && v.y < size.h - 64 }
    const at = (deg: number, d: number, turn = 0) => {
      const a = (deg * Math.PI) / 180 + turn
      return { x: f.c.x + d * Math.cos(a), y: f.c.y + d * Math.sin(a) }
    }
    // Knob directions are chosen once per drag (from the base frame), then follow the live scale / turn.
    const base0 = f.r + px(XF_PAD)
    const pick = (degs: number[], d: number) => degs.find(x => clear(at(x, d))) ?? degs[0]
    const scDeg = live ? live.scDeg : pick([0, 180, -30, 30, 210, 150], base0)
    const tnDeg = live ? live.tnDeg : pick([90, -90, 180, 0, 150, -150, 30, -30, 60, 120, -60, -120].filter(x => x !== scDeg), base0 + px(XF_STEM))
    const a = live?.a ?? 0
    return { c: f.c, ring, scDeg, tnDeg, scale: at(scDeg, ring, a), turn: at(tnDeg, ring + px(XF_STEM), a), stem: at(tnDeg, ring, a) }
  }
  const snapAt = (w: V2, o: { origin?: V2; idx?: SnapIndex; radial?: { center: V2; tangent: boolean }; prev?: Snap } = {}): Snap => {
    if (!st.snap) return { p: w, kind: 'free' }
    return snapPoint(w, o.idx ?? getSnapIndex(), { radius: px(SNAP_PX * tk.current), angles, origin: o.origin, radial: o.radial, prev: o.prev })
  }
  /** A soft tick each time the pointer locks onto a new target. */
  const feel = (sn?: Snap) => {
    const key = sn && sn.kind !== 'free' ? `${sn.kind}:${sn.p.x.toFixed(4)},${sn.p.y.toFixed(4)}:${sn.deg ?? ''}` : ''
    if (key && key !== lastFeel.current) sfx('snap')
    lastFeel.current = key
  }
  const radialFor = (prim: string) => {
    const def = R.primitives.must(prim)
    return def.gesture === 'center' ? def.family === 'circle' : undefined
  }

  const createFrom = (a: V2, b: V2 | null, shift = shiftGuide) => {
    if (tool === 'sub' && !subTarget(st.subDid, st.designId)) return
    const def = R.primitives.must(tool)
    const p = def.create(a, b, { defaultSize: DEFAULT_SIZE, variant: tool === 'star' ? starVariantNow(st.starVariant) : tool === 'sub' ? { did: subTarget(st.subDid, st.designId) } : st.curveVariant[tool] })
    const r = placeShape(doc, tool, p, { guide: st.guideMode || shift })
    let ids = [...r.ids]
    let next = r.doc
    const center = def.geom(p).center
    const centered = !!center && len(center) < 1e-3 && def.gesture === 'center'
    if (st.symN > 1 && !centered && game.isUnlocked('tool', 'symbrush')) {
      for (const id of r.ids) {
        const rr = applyConstruct(next, id, 'rotate', { n: st.symN })
        next = rr.doc
        ids = [...ids, ...rr.ids]
      }
    }
    game.state.life.shapesPlaced += ids.length
    st.commit(next, [])
    sfx('place', { tone: def.tone })
    void ids
  }

  /** Two fingers: abandon the stroke in progress and pinch-zoom / pan the view instead. */
  const startPinch = () => {
    painting.cancel()
    const cur = g.current
    if (cur && 'base' in cur) { st.live(cur.base); st.commit(cur.base) }
    g.current = null; setGesture(null); setCursor(null)
    const [a, b] = [...touchPts.current.values()]
    const r = wrap.current!.getBoundingClientRect()
    pinch.current = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top, v: view }
  }
  const movePinch = () => {
    const p = pinch.current!
    const [a, b] = [...touchPts.current.values()]
    const r = wrap.current!.getBoundingClientRect()
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top
    const zoom = Math.min(12, Math.max(0.35, p.v.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / p.d)))
    const b0 = unit * p.v.zoom, b1 = unit * zoom
    // The world point under the starting midpoint stays under the fingers.
    const wx = (p.mx - (size.w+paintLeftInset) / 2 - p.v.px) / b0, wy = (p.my - (size.h-paintInset) / 2 - p.v.py) / b0
    moveCamera({ zoom, px: mx - (size.w+paintLeftInset) / 2 - wx * b1, py: my - (size.h-paintInset) / 2 - wy * b1 })
  }

  const onDown = (e: React.PointerEvent) => {
    // A fresh primary contact cannot belong to an old, interrupted touch sequence.
    if (e.pointerType === 'touch' && e.isPrimary && pointers.current.size) cancelGesture()
    pointers.current.add(e.pointerId)
    const el = e.currentTarget as Element
    // Global termination listeners still finish the stroke if capture is unavailable.
    try { el.setPointerCapture(e.pointerId) } catch { /* interrupted/unsupported capture */ }
    tk.current = e.pointerType === 'touch' ? TOUCH_K : e.pointerType === 'pen' ? 1.3 : 1
    if (e.pointerType === 'touch') {
      touchPts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touchPts.current.size === 2) { startPinch(); return }
      if (touchPts.current.size > 2 || pinch.current) return
    }
    const w = toWorld(e.clientX, e.clientY)
    if (e.button === 1 || e.button === 2 || (e.button === 0 && (space.current || st.touchPan))) {
      const ng: Gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, px: view.px, py: view.py, moved: false }
      g.current = ng; setGesture(ng); return
    }
    if (e.button !== 0) return
    if (tool === 'paint') {
      if(painting.down(w,e.altKey)){const ng:Gesture={kind:'paint',base:doc};g.current=ng;setGesture(ng)}
      setCursor({world:w});return
    }
    if (tool === 'ink' && st.inkBrush && game.hasResearch('r.ink.foundation')) {
      const brush = st.inkBrush
      const coverage = st.trial ? R.trials.get(st.trial)?.processing?.ink.coverage ?? inkCoverage(game) : inkCoverage(game)
      const result = flowInk(doc, w, { [brush.color]: brush.amount }, coverage, brush.selectedOnly ? selection : undefined)
      if (result.used > 0) st.commit(result.doc, selection)
      else useUI.getState().toast({ tone: 'plain', titleKey: result.limited ? 'ink.flow.limit' : 'ink.flow.empty' })
      return
    }
    if (tool === 'rotate' && st.rotationPhase === 'center') {
      const sn = snapAt(w, { prev: cursor?.snap }); feel(sn)
      st.set({ rotationCandidate: sn.p }); return
    }
    if (tool === 'rotate' && st.rotationPhase === 'turn') {
      const c = st.rotationCenter
      if (!c || !selection.length || dist(w, c) < px(8)) return
      st.snapshot()
      const ng: Gesture = { kind: 'xform', mode: 'turn', ids: selection, base: doc, c, from: w, scDeg: 0, tnDeg: 90 }
      g.current = ng; setGesture(ng); return
    }
    if (tool !== 'select' && tool !== 'rotate') {
      const a = snapAt(w, { prev: cursor?.snap })
      const ng: Gesture = { kind: 'draw', a, b: a, moved: false }
      g.current = ng; setGesture(ng); return
    }
    // Whole-selection transform knobs
    const mode = e.pointerType === 'touch' && st.touchMulti ? 'add' : selectionMode(e)
    const xf = mode === 'replace' ? xfFrame() : null
    if (xf) {
      const mode = dist(w, xf.scale) <= px(HANDLE_PX * tk.current) ? 'scale' : dist(w, xf.turn) <= px(HANDLE_PX * tk.current) ? 'turn' : null
      if (mode) {
        st.snapshot()
        const ng: Gesture = { kind: 'xform', mode, ids: selection, base: doc, c: xf.c, from: mode === 'scale' ? xf.scale : xf.turn, scDeg: xf.scDeg, tnDeg: xf.tnDeg }
        g.current = ng; setGesture(ng); return
      }
    }
    // Handles first
    const h = mode === 'replace' ? nearestHandle(handlesFor(), w, px(HANDLE_PX * tk.current)) : undefined
    if (h) {
      st.snapshot()
      const geom = R.primitives.must(h.shape.prim).geom(h.shape.p)
      const tangent = radialFor(h.shape.prim)
      const radial = h.kind !== 'move' && geom.center && tangent !== undefined ? { center: geom.center, tangent } : undefined
      const ng: Gesture = { kind: 'handle', id: h.shape.id, handle: h.id, base: doc, from: { p: { ...h.shape.p }, at: h.p }, origin: geom.center ?? h.p, radial, idx: buildSnapIndex(doc, new Set([h.shape.id]), geoms) }
      g.current = ng; setGesture(ng); return
    }
    let hit = hitShape(w)
    // Clicking the same spot again steps through overlapping shapes.
    const lc = lastClick.current
    const all = hitAll(w)
    if (hit && mode === 'replace' && all.length > 1 && lc && Math.hypot(e.clientX - lc.x, e.clientY - lc.y) < 4 && selection.length === 1 && all.includes(selection[0])) {
      const i = (all.indexOf(selection[0]) + 1) % all.length
      hit = all[i]
      setPickInfo({ text: `${i + 1}/${all.length}`, x: e.clientX, y: e.clientY, n: Date.now() })
      st.select([hit]); sfx('select')
      lastClick.current = { x: e.clientX, y: e.clientY }
      return
    }
    lastClick.current = { x: e.clientX, y: e.clientY }
    if (hit && all.length > 1 && mode === 'replace' && !selection.includes(hit)) setPickInfo({ text: `1/${all.length}`, x: e.clientX, y: e.clientY, n: Date.now() })
    if (hit) {
      let sel = selection
      if (e.pointerType === 'touch' && st.touchMulti) sel = selection.includes(hit) ? selection.filter(id => id !== hit) : [...selection, hit]
      else if (mode !== 'replace') sel = combineSelection(selection, [hit], mode)
      else if (!selection.includes(hit)) sel = [hit]
      st.select(sel)
      sfx('select')
      if (mode !== 'replace' || tool === 'rotate') return
      st.snapshot()
      const keys: V2[] = []
      for (const id of sel) {
        const sh = doc.shapes.find(x => x.id === id)
        const geom = sh && R.primitives.get(sh.prim)?.geom(sh.p)
        if (geom) for (const sn of geom.snaps) if (keys.length < 64) keys.push(sn.p)
      }
      const ng: Gesture = { kind: 'move', start: w, ids: sel, base: doc, moved: false, idx: buildSnapIndex(doc, new Set(sel), geoms), keys }
      g.current = ng; setGesture(ng); return
    }
    const ng: Gesture = { kind: 'marquee', a: w, b: w, mode, selection }
    g.current = ng; setGesture(ng)
  }

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && touchPts.current.has(e.pointerId)) {
      touchPts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch.current) { if (touchPts.current.size === 2) movePinch(); return }
    }
    const w = toWorld(e.clientX, e.clientY)
    const cur = g.current
    if(tool==='paint'&&(!cur||cur.kind==='paint')){painting.move(w,e.altKey);setCursor({world:w});return}
    if (!cur) {
      if (tool !== 'select' && (tool !== 'rotate' || st.rotationPhase === 'center')) { const sn = snapAt(w, { prev: cursor?.snap }); feel(sn); setCursor({ world: w, snap: sn }) }
      else {
        setCursor({ world: w })
        const hs = hitShape(w)
        if (hs !== hoverShape) st.set({ hoverShape: hs })
      }
      return
    }
    if (cur.kind === 'pan') {
      const ng = { ...cur, moved: true }
      g.current = ng
      moveCamera(v => ({ ...v, px: cur.px + e.clientX - cur.sx, py: cur.py + e.clientY - cur.sy }))
      return
    }
    if (cur.kind === 'draw') {
      const tangent = radialFor(tool)
      const b = snapAt(w, { origin: cur.a.p, radial: tangent !== undefined ? { center: cur.a.p, tangent } : undefined, prev: cur.b })
      feel(b)
      const moved = cur.moved || dist(toScreen(cur.a.p), toScreen(w)) > 4
      const ng = { ...cur, b, moved }
      g.current = ng; setGesture(ng); setCursor({ world: w, snap: b }); return
    }
    if (cur.kind === 'move') {
      const raw = { x: w.x - cur.start.x, y: w.y - cur.start.y }
      if (!cur.moved && Math.hypot(raw.x, raw.y) < px(3)) return
      const r = st.snap ? snapMove(cur.keys, raw, cur.idx, px(SNAP_PX * tk.current), cur.hit) : { d: raw, hit: undefined }
      feel(r.hit?.snap)
      g.current = { ...cur, moved: true, hit: r.hit }
      setCursor({ world: w, snap: r.hit?.snap })
      st.live(moveShapes(cur.base, cur.ids, r.d))
      return
    }
    if (cur.kind === 'handle') {
      const s = cur.base.shapes.find(x => x.id === cur.id)
      if (!s) return
      const to = s.prim === 'arc' && cur.handle === 'bulge' && st.snap
        ? snapArcBulge(w, cur.idx, { radius: px(SNAP_PX * tk.current), angles, prev: cur.last },
          { x: s.p.x1, y: s.p.y1 }, { x: s.p.x2, y: s.p.y2 })
        : snapAt(w, { origin: cur.origin, idx: cur.idx, radial: cur.radial, prev: cur.last })
      feel(to)
      g.current = { ...cur, last: to }
      setCursor({ world: w, snap: to })
      const def = R.primitives.must(s.prim)
      const cp = cur.base.shapes.find(x => x.id === cur.id)!.p
      st.live(updateShape(cur.base, cur.id, def.drag(cp, cur.handle, to.p, cur.from)))
      return
    }
    if (cur.kind === 'xform') {
      let xf
      let xfAngle = 0
      let label: string
      if (cur.mode === 'scale') {
        let f = Math.max(0.02, dist(w, cur.c) / Math.max(1e-9, dist(cur.from, cur.c)))
        let name = ''
        if (st.snap) {
          const hit = NICE_RATIOS.find(([v]) => Math.abs(Math.log(f / v)) < 0.03)
          if (hit) { f = hit[0]; name = hit[1] }
        }
        feel(name ? { p: cur.c, kind: 'equal', deg: Math.round(f * 1e4) } : undefined)
        xf = xfScale(f, cur.c)
        label = `×${f.toFixed(3)}${name && name !== String(Number(f.toFixed(3))) ? `  ${name}` : ''}`
      } else {
        let a = Math.atan2(w.y - cur.c.y, w.x - cur.c.x) - Math.atan2(cur.from.y - cur.c.y, cur.from.x - cur.c.x)
        a = ((a % TAU) + TAU) % TAU
        let locked = false
        if (st.snap) {
          const tol = Math.max((3 * Math.PI) / 180, px(SNAP_PX * tk.current) / Math.max(1e-9, dist(cur.from, cur.c)))
          for (const b of [...angles, TAU]) if (Math.abs(b - a) < tol) { a = b % TAU; locked = true; break }
        }
        feel(locked ? { p: cur.c, kind: 'polar', deg: Math.round((a * 180) / Math.PI) } : undefined)
        xf = xfRotate(a, cur.c)
        xfAngle = a
        const d = (a * 180) / Math.PI
        label = `${(d > 180 ? d - 360 : d).toFixed(locked ? 0 : 1)}°`
      }
      g.current = { ...cur, label, f: cur.mode === 'scale' ? xf.scale : 1, a: cur.mode === 'turn' ? xfAngle : 0 }; setGesture(g.current)
      setCursor({ world: w })
      st.live(transformShapes(cur.base, cur.ids, xf))
      return
    }
    if (cur.kind === 'marquee') {
      const ng = { ...cur, b: w }
      g.current = ng; setGesture(ng)
    }
  }

  const onUp = (e?: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'shiftKey'>) => {
    if (e && !pointers.current.delete(e.pointerId)) return
    if (e?.pointerType === 'touch') {
      touchPts.current.delete(e.pointerId)
      if (pinch.current) { if (touchPts.current.size === 0) { pinch.current = null; camera.persist() }; return }
    }
    const cur = g.current
    g.current = null
    camera.persist()
    setGesture(null)
    lastFeel.current = ''
    if (!cur) return
    if(cur.kind==='paint'){painting.end();return}
    if (cur.kind === 'draw') {
      if (cur.moved && dist(cur.a.p, cur.b.p) > 0.01) createFrom(cur.a.p, cur.b.p, e?.shiftKey ?? shiftGuide)
      else createFrom(cur.a.p, null, e?.shiftKey ?? shiftGuide)
    } else if (cur.kind === 'move') {
      if (cur.moved) st.commit(useStudio.getState().doc)
    } else if (cur.kind === 'handle') {
      st.commit(useStudio.getState().doc)
      guideFact('handle')
    } else if (cur.kind === 'xform') {
      if (cur.label) st.commit(useStudio.getState().doc, cur.ids)
    } else if (cur.kind === 'marquee') {
      const x0 = Math.min(cur.a.x, cur.b.x), x1 = Math.max(cur.a.x, cur.b.x)
      const y0 = Math.min(cur.a.y, cur.b.y), y1 = Math.max(cur.a.y, cur.b.y)
      if (x1 - x0 < px(3) && y1 - y0 < px(3)) { if (cur.mode === 'replace') st.select([]); return }
      const inside = (p: V2) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1
      const ids = visibleGeoms.filter(({ g: geom }) => {
        const pts = geom.vertices.length ? geom.vertices : geom.center ? [geom.center] : []
        return pts.length > 0 && pts.every(inside)
      }).map(x => x.s.id)
      st.select(combineSelection(cur.selection, ids, cur.mode))
    }
  }

  const cancelGesture = () => {
    camera.persist()
    const cur = g.current
    g.current = null; pointers.current.clear(); touchPts.current.clear(); pinch.current = null
    space.current = false; setGesture(null); setCursor(null); lastFeel.current = ''
    painting.cancel()
    if (cur && 'base' in cur) {
      const current = useStudio.getState()
      current.live(cur.base); current.commit(cur.base)
    }
  }

  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const r = wrap.current!.getBoundingClientRect()
    const gesture = { ...wheelGesture(e, r.height), zoom: true }
    if (!gesture.zoom) {
      moveCamera(v => ({ ...v, px: v.px - gesture.dx, py: v.py - gesture.dy }))
      return
    }
    const mx = e.clientX - r.left, my = e.clientY - r.top
    const k = Math.exp(-gesture.delta * 0.0015)
    moveCamera(v => {
      const zoom = Math.min(12, Math.max(0.35, v.zoom * k))
      if (zoom === v.zoom) return v
      const kk = zoom / v.zoom
      const cx = (size.w+paintLeftInset) / 2 + v.px, cy = (size.h-paintInset) / 2 + v.py
      return { zoom, px: v.px + (mx - cx) * (1 - kk), py: v.py + (my - cy) * (1 - kk) }
    })
  }

  // ── Draw preview ─────────────────────────────────────────
  let drawPreview: { curves: Curve[]; label?: string; at?: V2 } | null = null
  if (gesture?.kind === 'draw' && tool !== 'select' && (tool !== 'sub' || subTarget(st.subDid, st.designId))) {
    const def = R.primitives.must(tool)
    const b = gesture.moved ? gesture.b.p : null
    const p = def.create(gesture.a.p, b, { defaultSize: DEFAULT_SIZE, variant: tool === 'star' ? starVariantNow(st.starVariant) : tool === 'sub' ? { did: subTarget(st.subDid, st.designId) } : st.curveVariant[tool] })
    const geom = def.geom(p)
    let label: string | undefined
    if (b) {
      const r = dist(gesture.a.p, b)
      const ang = ((Math.atan2(b.y - gesture.a.p.y, b.x - gesture.a.p.x) * 180) / Math.PI + 360) % 360
      label = def.gesture === 'center' ? `r ${r.toFixed(3)} · ${ang.toFixed(0)}°` : `${r.toFixed(3)} · ${ang.toFixed(0)}°`
    }
    drawPreview = { curves: geom.curves, label, at: b ?? undefined }
  }

  const hoverDraw = !gesture && tool !== 'select' && tool !== 'paint' && (tool !== 'rotate' || st.rotationPhase === 'center') && cursor?.snap
  const ghostShapes = preview ? preview.doc.shapes.filter(s => preview.ids.includes(s.id)) : []
  const firstTime = doc.shapes.length === 0 && game.state.designOrder.length === 0
  const handles = handlesFor()
  const cursorStyle = gesture?.kind === 'pan' || gesture?.kind === 'xform' ? 'grabbing' : tool !== 'select' ? 'crosshair' : hoverShape ? 'pointer' : 'default'
  const sw = 1 // non-scaling stroke width baseline

  const drawingEvents = useRef({ onDown, onMove, onUp, onWheel, cancelGesture })
  drawingEvents.current = { onDown, onMove, onUp, onWheel, cancelGesture }
  const syncCamera = () => { if (camera.pending) flushSync(camera.flush) }
  const pointerDown = (e: React.PointerEvent) => { syncCamera(); drawingEvents.current.onDown(e) }
  const pointerMove = (e: React.PointerEvent) => {
    // Camera-only pan/pinch streams stay batched. Actual editing/hit tests must
    // use handlers from the render containing the latest camera, even before RAF.
    if (!pinch.current && g.current?.kind !== 'pan') syncCamera()
    drawingEvents.current.onMove(e)
  }
  const pointerUp = (e: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'shiftKey'>) => { syncCamera(); drawingEvents.current.onUp(e) }
  useEffect(() => {
    const el = wrap.current!
    // React's delegated wheel handler is passive; prevent native Ctrl-wheel page zoom here.
    const wheel = (e: WheelEvent) => drawingEvents.current.onWheel(e)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  useEffect(() => {
    // Capture termination even when an overlay stops bubbling or capture is lost.
    const up = (e: PointerEvent) => pointerUp(e)
    const cancel = (e: PointerEvent) => { if (pointers.current.has(e.pointerId)) drawingEvents.current.cancelGesture() }
    const blur = () => drawingEvents.current.cancelGesture()
    const visibility = () => { if (document.hidden) blur() }
    document.addEventListener('pointerup', up, true)
    document.addEventListener('pointercancel', cancel, true)
    window.addEventListener('blur', blur)
    window.addEventListener('pagehide', blur, true)
    window.addEventListener('resize', blur)
    document.addEventListener('visibilitychange', visibility, true)
    return () => {
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('blur', blur)
      window.removeEventListener('pagehide', blur, true)
      window.removeEventListener('resize', blur)
      document.removeEventListener('visibilitychange', visibility, true)
    }
  }, [])
  // Markup and nested bitmap jobs depend on geometry and interaction, not inscription text.
  const drawing = useMemo(() => (
      <svg data-studio-layer="geometry" width={size.w} height={size.h} data-longpress="off" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => drawingEvents.current.cancelGesture()}
        onLostPointerCapture={e => { if (pointers.current.has(e.pointerId)) drawingEvents.current.cancelGesture() }}
        onPointerLeave={() => { if (!g.current) { setCursor(null); painting.hover(); st.set({ hoverShape: undefined }) } }}>
        <g transform={`translate(${ox} ${oy}) scale(${base} ${-base})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <InstrumentPlate skin={skin} engraving={engraving} />
          {st.planarPaint.showAreas && <AreaOverlay doc={doc} paper={paper} />}
          {/* polar grid */}
          <g stroke="var(--text-0)" strokeOpacity={A.gridOpacity} strokeWidth={sw}>
            {[0.25, 0.5, 0.75].map(r => <circle key={r} r={r} vectorEffect="non-scaling-stroke" />)}
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i * Math.PI) / 4
              return <line key={i} x1={0} y1={0} x2={Math.cos(a)} y2={Math.sin(a)} vectorEffect="non-scaling-stroke" />
            })}
          </g>
          {/* bezel ticks */}
          <g className="bezel-ticks" stroke="var(--gold)" strokeWidth={sw}>
            {Array.from({ length: 72 }, (_, i) => {
              const a = (i * Math.PI) / 36
              const major = i % 6 === 0
              const r0 = 1.022, r1 = major ? 1.06 : 1.036
              return <line key={i} className={i % 18 === 0 ? 'bezel-cardinal' : undefined} x1={r0 * Math.cos(a)} y1={r0 * Math.sin(a)} x2={r1 * Math.cos(a)} y2={r1 * Math.sin(a)} strokeOpacity={major ? 0.4 : 0.16} vectorEffect="non-scaling-stroke" />
            })}
          </g>
          {/* unlocked snap angles */}
          {st.snap && tool !== 'paint' && (tool !== 'select' || gesture?.kind === 'handle') && (
            <g stroke="var(--ley)" strokeOpacity={0.5} strokeWidth={sw}>
              {angles.map(a => <line key={a} x1={0.965 * Math.cos(a)} y1={0.965 * Math.sin(a)} x2={0.992 * Math.cos(a)} y2={0.992 * Math.sin(a)} vectorEffect="non-scaling-stroke" />)}
            </g>
          )}
          {/* symmetry brush guides */}
          {st.symN > 1 && tool !== 'select' && tool !== 'rotate' && tool !== 'paint' && (
            <g stroke="var(--ley)" strokeOpacity={0.14} strokeDasharray="4 6" strokeWidth={sw}>
              {Array.from({ length: st.symN }, (_, i) => {
                const a = Math.PI / 2 + (i * 2 * Math.PI) / st.symN
                return <line key={i} x1={0} y1={0} x2={Math.cos(a)} y2={Math.sin(a)} vectorEffect="non-scaling-stroke" />
              })}
            </g>
          )}
          {/* core fills */}
          {!workerPaint && analysis.cores.map(c => c.core.kind === 'polygon' && (
            <path key={c.core.id} d={polyPath(c.core.vertices)} fill={ELEMENT_COLOR[c.core.element]} fillOpacity={highlight.set.size && !c.core.shapeIds.some(id => highlight.set.has(id)) ? 0.02 : 0.07} stroke="none" />
          ))}
          {/* ward */}
          <circle data-entry-ward="" r={1} stroke="var(--gold)" strokeOpacity={highlight.set.has('ward') ? 1 : A.wardOpacity} strokeWidth={A.wardStroke} vectorEffect="non-scaling-stroke" />
          {/* first-time ghost */}
          {firstTime && tool === 'tri' && !gesture && (
            <path className="ghost-breathe" d={curvesPath(R.primitives.must('tri').geom({ cx: 0, cy: 0, R: 1, rot: Math.PI / 2 }).curves)} stroke="var(--ley)" strokeOpacity={0.5} strokeDasharray="5 7" strokeWidth={sw} vectorEffect="non-scaling-stroke" />
          )}
          {/* shapes */}
          {workerPaint && <StudioPaint unscored={unscored} panning={gesture?.kind === 'pan'} geoms={visibleGeoms} analysis={analysis} fade={rayFade} emphasis={highlight.set} selected={selectedIds} direct={directPaint} dim={highlight.set.size>0} view={{width:size.w,height:size.h,ox,oy,ppu:base,dpr:window.devicePixelRatio||1}} />}
          {visibleGeoms.map(({ s, g: geom }) => {
            const fs = fsById.get(s.id)
            const sel = selectedIds.has(s.id)
            const hi = highlight.set.has(s.id)
            if (workerPaint && !directPaint.has(s.id)) return null
            const dimmed = highlight.set.size > 0 && !hi && !sel
            const active = unscored || !!fs?.active
            const color = sel ? 'var(--ley)' : s.guide ? A.selection : A.ink
            const op = s.guide ? A.guideOpacity : sel ? 1 : !active ? A.inactiveOpacity : dimmed ? 0.28 : hi ? 1 : A.activeOpacity
            return (
              <FadedPath key={s.id} curves={geom.curves} fade={rayFade} viewport={pathViewport} stroke={color} strokeOpacity={op} strokeWidth={hi || sel ? A.selectedStroke : A.studioStroke}
                data-on-face={skin === 'obsidian' && insideWard(geom) || undefined}
                strokeDasharray={s.guide ? '3 5' : !active ? '2 4' : undefined} vectorEffect="non-scaling-stroke"
                className={hi && !sel ? 'shape-hi' : undefined} />
            )
          })}
          {/* discovery trace: the strokes behind a new rule light up once, in drawing order */}
          {revealT && (
            <g className="reveal" key={`rv${reveal!.key}`}>
              {revealT.shapes.map((id, i) => {
                const d = id === 'ward' ? WARD_PATH : geomById.get(id) && curvesPath(geomById.get(id)!.curves)
                const delay = i * REVEAL_STEP_MS
                return d && <path key={id} d={d} pathLength={1} className="reveal-stroke" strokeWidth={2.4 / base}
                  style={{ animationDelay: `${delay}ms, ${delay + 1500}ms` }} />
              })}
            </g>
          )}
          <NestedBitmapContents shapes={doc.shapes} selfId={st.designId} ppu={base} viewport={{ width: size.w, height: size.h, ox, oy }} />
          {st.changeFocus && <g data-change-old pointerEvents="none">
            {st.changeFocus.old.map(s => {
              const geom = R.primitives.get(s.prim)?.geom(s.p)
              return geom && <FadedPath key={s.id} curves={geom.curves} fade={rayFade} viewport={pathViewport}
                stroke="var(--warn)" strokeOpacity={0.7} strokeDasharray="4 5" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            })}
          </g>}
          {/* ghost preview from actions */}
          {ghostShapes.map(s => {
            const geom = R.primitives.get(s.prim)?.geom(s.p)
            return geom && <FadedPath key={`gh${s.id}`} curves={geom.curves} fade={rayFade} viewport={pathViewport} stroke="var(--ley)" strokeOpacity={0.75} strokeDasharray="4 5" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
          })}
          {/* draw preview */}
          {drawPreview && <FadedPath curves={drawPreview.curves} fade={rayFade} viewport={pathViewport} stroke="var(--ley)" strokeOpacity={st.guideMode || shiftGuide ? A.guideOpacity : 0.9} strokeDasharray={st.guideMode || shiftGuide ? '3 5' : '5 4'} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />}
          {gesture?.kind === 'draw' && gesture.moved && (
            <line x1={gesture.a.p.x} y1={gesture.a.p.y} x2={gesture.b.p.x} y2={gesture.b.p.y} stroke="var(--ley)" strokeOpacity={0.35} strokeWidth={sw} vectorEffect="non-scaling-stroke" />
          )}
          <InkOverlay doc={preview?.doc ?? doc} shapeOpacity={s => preview?.ids.includes(s.id) ? 1 : workerPaint && !directPaint.has(s.id) ? 0 :
            selectedIds.has(s.id) || highlight.set.has(s.id) ? 1 : !unscored && !fsById.get(s.id)?.active ? A.inactiveOpacity : highlight.set.size ? .28 : 1} />
          {!st.trial && <ProcessingOverlay kind={analysis.kind} />}
          {tool==='paint'&&<g data-paint-hover pointerEvents="none" stroke={st.planarPaint.erase?'var(--warn)':ELEMENT_COLORS[st.planarPaint.color]} strokeWidth={1.6}>
            {painting.mark.areas.map((area,i)=><path key={'a'+i} d={area.d} fill={st.planarPaint.erase?'var(--warn)':ELEMENT_COLORS[st.planarPaint.color]} fillOpacity={.16} fillRule="evenodd" vectorEffect="non-scaling-stroke" strokeDasharray="4 3"/>)}
            {painting.mark.strokes.map((d,i)=><path key={'s'+i} d={d} vectorEffect="non-scaling-stroke" strokeWidth={4} strokeOpacity={.85}/>)}
            {painting.mark.pins.map((p,i)=><circle key={'p'+i} cx={p.x} cy={p.y} r={4/base} fill="var(--bg-0)" vectorEffect="non-scaling-stroke"/>)}
            {(st.planarPaint.rotations>1||st.planarPaint.mirror)&&<g stroke="var(--ley)" strokeOpacity={.3} strokeDasharray="3 6">
              {Array.from({length:st.planarPaint.rotations},(_,i)=>{const a=i*TAU/st.planarPaint.rotations+st.planarPaint.axis*Math.PI/180;return <line key={i} x1={st.planarPaint.cx-Math.cos(a)} y1={st.planarPaint.cy-Math.sin(a)} x2={st.planarPaint.cx+Math.cos(a)} y2={st.planarPaint.cy+Math.sin(a)} vectorEffect="non-scaling-stroke"/>})}
              <circle cx={st.planarPaint.cx} cy={st.planarPaint.cy} r={4/base} vectorEffect="non-scaling-stroke"/>
            </g>}
          </g>}
        </g>

        {/* screen-space overlays */}
        <g>
          {/* Dense dots share paths / screen cells; the full feature graph and
              exact nearby snapping remain available at every zoom. */}
          {junctionDots[0] && <path d={junctionDots[0]} fill="var(--gold)" fillOpacity={0.55} />}
          {junctionDots[1] && <path d={junctionDots[1]} fill="var(--gold)" fillOpacity={0.9} />}
          {revealT && revealT.points.map((p, i) => {
            const q = toScreen(p)
            return <circle key={`rp${reveal!.key}-${i}`} cx={q.x} cy={q.y} r={7} className="reveal-point" style={{ animationDelay: `${revealT.shapes.length * REVEAL_STEP_MS + i * 40}ms` }} />
          })}
          {highlightPointsPath && <path data-rule-points d={highlightPointsPath} fill="none" stroke="var(--ley)" strokeWidth={1} />}
          {oldChangePoints && <path data-change-old-points d={oldChangePoints} fill="none" stroke="var(--warn)" strokeDasharray="2 3" strokeWidth={1} pointerEvents="none" />}
          {[0, 90, 180, 270].map(d => {
            const a = (d * Math.PI) / 180
            // Fit the four index gaps while keeping the widest label (180°) outside a small dial.
            const r = skin === 'default' ? Math.max(1.042, 1 + px(15)) : 1.12
            const q = toScreen({ x: r * Math.cos(a), y: r * Math.sin(a) })
            return <text key={d} x={q.x} y={q.y + 3.5} className="bezel-num" textAnchor="middle">{d}°</text>
          })}
          {(() => {
            const xf = xfFrame()
            if (!xf) return null
            const c = toScreen(xf.c), sc = toScreen(xf.scale), tn = toScreen(xf.turn)
            const ringPx = xf.ring * base
            const top = toScreen(xf.stem)
            return (
              <g className="xf-ring">
                <circle cx={c.x} cy={c.y} r={ringPx} className="xf-guide" />
                <circle cx={c.x} cy={c.y} r={2.5} className="xf-pivot" />
                <line x1={top.x} y1={top.y} x2={tn.x} y2={tn.y} className="xf-guide" />
                <Tip content={t('studio.xf.turn')}><circle cx={tn.x} cy={tn.y} r={5} className="handle xf-turn" /></Tip>
                <Tip content={t('studio.xf.scale')}><rect x={sc.x - 4.5} y={sc.y - 4.5} width={9} height={9} className="handle xf-scale" /></Tip>
                {gesture?.kind === 'xform' && gesture.label && <text x={c.x + 12} y={c.y - 10} className="dim-label">{gesture.label}</text>}
              </g>
            )
          })()}
          {tool === 'rotate' && (st.rotationCandidate ?? st.rotationCenter) && (() => {
            const c = toScreen((st.rotationCandidate ?? st.rotationCenter)!)
            return <g data-rotation-center className="rotation-pivot" pointerEvents="none">
              <circle cx={c.x} cy={c.y} r={7} /><path d={`M${c.x - 12},${c.y}h24M${c.x},${c.y - 12}v24`} />
              {gesture?.kind === 'xform' && gesture.label && <text x={c.x + 15} y={c.y - 14} className="dim-label">{gesture.label}</text>}
            </g>
          })()}
          {handles.map(h => {
            const q = toScreen(h.p)
            if (h.kind === 'move') return <circle key={h.id} cx={q.x} cy={q.y} r={4} className="handle" />
            if (h.kind === 'rotate') return <rect key={h.id} x={q.x - 4} y={q.y - 4} width={8} height={8} transform={`rotate(45 ${q.x} ${q.y})`} className="handle" />
            return <rect key={h.id} x={q.x - 3.5} y={q.y - 3.5} width={7} height={7} className="handle" />
          })}
          {showLabels && visibleGeoms.map(({ s, g: geom }) => {
            const anchor = geom.vertices[0] ?? geom.center
            if (!anchor) return null
            const q = toScreen(anchor)
            return <text key={`lb${s.id}`} x={q.x + 6} y={q.y - 6} className="seq-label">#{s.seq}{s.name ? ` · ${s.name}` : ''}</text>
          })}
          {gesture?.kind === 'marquee' && (() => {
            const a = toScreen(gesture.a), b = toScreen(gesture.b)
            return <rect x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)} width={Math.abs(a.x - b.x)} height={Math.abs(a.y - b.y)} className="marquee" />
          })()}
          {(hoverDraw || (gesture && (gesture.kind === 'draw' || gesture.kind === 'handle' || gesture.kind === 'move') && cursor?.snap)) && cursor?.snap && cursor.snap.kind !== 'free' && (() => {
            const sn = cursor.snap
            const q = toScreen(sn.p)
            const point = sn.kind === 'center' || sn.kind === 'vertex' || sn.kind === 'mid' || sn.kind === 'intersection' || sn.kind === 'tangent'
            let track: { a: { x: number; y: number }; b: { x: number; y: number } } | null = null
            if (sn.ref) {
              const ra = toScreen(sn.ref)
              const dx = q.x - ra.x, dy = q.y - ra.y, L = Math.hypot(dx, dy) || 1
              const ext = Math.max(L + 40, base * 1.15)
              track = { a: ra, b: { x: ra.x + (dx / L) * ext, y: ra.y + (dy / L) * ext } }
            }
            const extra = sn.r !== undefined ? ` r ${sn.r.toFixed(3)}` : ''
            return (
              <g className="snap-mark">
                {track && <line className="snap-track" x1={track.a.x} y1={track.a.y} x2={track.b.x} y2={track.b.y} />}
                {point && <circle className="snap-ring" cx={q.x} cy={q.y} r={11} />}
                {sn.kind === 'tangent' && <><circle cx={q.x} cy={q.y} r={3} /><circle cx={q.x} cy={q.y} r={6} /></>}
                {sn.kind === 'equal' && <><line x1={q.x - 5} y1={q.y - 2.5} x2={q.x + 5} y2={q.y - 2.5} /><line x1={q.x - 5} y1={q.y + 2.5} x2={q.x + 5} y2={q.y + 2.5} /></>}
                {sn.kind === 'center' && <><circle cx={q.x} cy={q.y} r={5} /><line x1={q.x - 8} y1={q.y} x2={q.x + 8} y2={q.y} /><line x1={q.x} y1={q.y - 8} x2={q.x} y2={q.y + 8} /></>}
                {sn.kind === 'vertex' && <rect x={q.x - 4.5} y={q.y - 4.5} width={9} height={9} />}
                {sn.kind === 'mid' && <path d={`M ${q.x} ${q.y - 5} L ${q.x - 5} ${q.y + 4} L ${q.x + 5} ${q.y + 4} Z`} />}
                {sn.kind === 'intersection' && <><line x1={q.x - 5} y1={q.y - 5} x2={q.x + 5} y2={q.y + 5} /><line x1={q.x - 5} y1={q.y + 5} x2={q.x + 5} y2={q.y - 5} /></>}
                {sn.kind === 'curve' && <circle cx={q.x} cy={q.y} r={3.5} />}
                {sn.kind === 'polar' && <rect x={q.x - 3.5} y={q.y - 3.5} width={7} height={7} transform={`rotate(45 ${q.x} ${q.y})`} />}
                <text x={q.x + 13} y={q.y + 18} className="snap-label">{t(`snap.${sn.kind}`)}{sn.deg !== undefined ? ` ${sn.deg}°` : ''}{gesture?.kind === 'draw' ? '' : extra}</text>
              </g>
            )
          })()}
          {drawPreview?.label && drawPreview.at && (() => {
            const q = toScreen(drawPreview.at)
            return <text x={q.x + 12} y={q.y - 10} className="dim-label">{drawPreview.label}</text>
          })()}
        </g>
      </svg>
  ), [doc.shapes, doc.areaPaint, doc.paint, painting.mark, st.planarPaint, paintInset, paintLeftInset, analysis, unscored, size.w, size.h, view.zoom, view.px, view.py, selection, tool, preview, shiftGuide, st.guideMode,
    focusRule, focusShapes, st.changeFocus, hoverShape, showLabels, st.showGuides, st.snap, st.symN, st.designId,
    st.starVariant, st.curveVariant, st.subDid, st.rotationPhase, st.rotationCenter, st.rotationCandidate, reveal, reduceMotion, skin, engraving, cursor, gesture, firstTime, snapKey, locale])

  return (
    <div className="studio-canvas" data-cursor={cursorStyle} data-outer-inscription={!!doc.ins?.text && doc.ins.layout !== 'inner'}
      ref={wrap} onContextMenu={e => e.preventDefault()}>
      {pickInfo && wrap.current && (() => { const r = wrap.current!.getBoundingClientRect(); return <div key={pickInfo.n} className="pick-info mono" style={{ left: pickInfo.x - r.left + 14, top: pickInfo.y - r.top - 26 }}>{pickInfo.text}</div> })()}
      {drawing}
      {skin !== 'default' && size.w >= 960 && size.h >= 440 && <SheetLegend id={st.designId} shapes={doc.shapes} />}
      {tool==='paint'&&painting.notice&&<div className="paint-canvas-notice" role="status">{t(painting.notice)}</div>}
      {tool === 'rotate' && <RotationControls />}
      {doc.ins?.text && <svg className="studio-inscription-layer" data-studio-layer="inscription" width={size.w} height={size.h} aria-hidden="true">
        <g transform={`translate(${ox} ${oy}) scale(${base} ${-base})`}><InscriptionRing spec={doc.ins} counted={inscriptionAnalysis.ins?.counted ?? 0} rite={st.insRite} stroke={1.1} /></g>
      </svg>}
      {shownCore && <svg className="studio-core-layer" width={size.w} height={size.h} aria-hidden="true">
        <g className="core-highlight" data-core-highlight={shownCore.id}>
          {shownCore.edges.length ? <path d={shownCore.edges.map(([a, b]) => { const p = toScreen(a), q = toScreen(b); return `M${p.x},${p.y}L${q.x},${q.y}` }).join('')} />
            : <circle cx={toScreen(shownCore.center).x} cy={toScreen(shownCore.center).y} r={shownCore.circumR * base} />}
          <circle className="core-marker" cx={toScreen(shownCore.center).x} cy={toScreen(shownCore.center).y} r={5} />
          <text x={toScreen(shownCore.center).x + 12} y={toScreen(shownCore.center).y - 12}>{t('studio.geometry.coreMark', { n: coreIndex + 1 })}</text>
        </g>
      </svg>}
      {cursor && (
        <div className="coord-readout mono">
          {tool !== 'select' && tool !== 'rotate' && tool !== 'paint' && (st.guideMode || shiftGuide) && <span>{t('studio.tool.guideMode')} · </span>}
          x {cursor.world.x.toFixed(3)}  y {cursor.world.y.toFixed(3)}  r {Math.hypot(cursor.world.x, cursor.world.y).toFixed(3)}
        </div>
      )}
    </div>
  )
}
