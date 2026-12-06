import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { GlossaryText } from '../kit/Tip'
import { MobileSheet } from '../kit/MobileSheet'
import { placeLabels } from './labels'
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { fmt, fmtMul, fmtPct } from '../../core/math/format'
import { type LeyLine, type LeyState, type LeyVec } from '../../core/ley/ley'
import { arcGeometry, LEY_GEOMETRY_TOL, LEY_RADIUS, strokePath, strokePoints, tangentStroke, validStroke } from '../../core/ley/geometry'
import { analyzeSpellcraft } from '../../core/ley/spellcraft'
import { LEY_SHARE_LINE_LIMIT } from '../../core/ley/share'
import { drawArc, drawSegment, moveEndpoint } from './drawing'
import { openWiki } from '../codex/wikiReference'
import { defaultLeyPos } from '../../core/economy/game'
import { t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { LEY_PRESET_LIMIT, restoreLey } from '../../core/ley/presets'
import { useGameChange, useUI } from '../store'
import { Help, TermTipBody, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { LeyThumbDef } from './LeyThumb'
import { curioRewardSummary } from '../curio'
import { referenceTargetForNamed } from '../codex/wikiReference'
import { sfx } from '../audio/sfx'
import { buildLeySnapIndex, LEY_DISK_LIMIT as LIMIT, snap } from './snap'
import { leyRuleDesc } from '../kit/ruleText'
import { wheelGesture } from '../kit/wheelGesture'
import { LeyLineSharing } from './LeyLineSharing'
import { TouchSelection } from '../kit/TouchSelection'
import { TouchNavigation } from '../kit/touchNavigation'
import { useDevice } from '../kit/device'

type Tool = 'move' | 'line' | 'segment' | 'tangent' | 'arc' | 'pan'
const clone = (s: LeyState): LeyState => JSON.parse(JSON.stringify(s))
const d2 = (a: LeyVec, b: LeyVec) => Math.hypot(a.x - b.x, a.y - b.y)

const LeyCrosses = memo(function LeyCrosses({ points }: { points: LeyVec[] }) {
  return <>{points.map((c, i) => <circle key={i} className="ley-cross" cx={c.x} cy={c.y} r={0.008} />)}</>
})
/** Does segment c0–c1 touch the axis-aligned box? (Liang–Barsky clip) */
function segHitsBox(c0: LeyVec, c1: LeyVec, lo: LeyVec, hi: LeyVec): boolean {
  let t0 = 0, t1 = 1
  const dx = c1.x - c0.x, dy = c1.y - c0.y
  const clip = (pp: number, q: number) => {
    if (Math.abs(pp) < 1e-12) return q >= 0
    const r = q / pp
    if (pp < 0) { if (r > t1) return false; if (r > t0) t0 = r } else { if (r < t0) return false; if (r < t1) t1 = r }
    return true
  }
  return clip(-dx, c0.x - lo.x) && clip(dx, hi.x - c0.x) && clip(-dy, c0.y - lo.y) && clip(dy, hi.y - c0.y)
}
const add = (a: LeyVec, b: LeyVec): LeyVec => ({ x: a.x + b.x, y: a.y + b.y })
const sub = (a: LeyVec, b: LeyVec): LeyVec => ({ x: a.x - b.x, y: a.y - b.y })
type Drag =
  | { kind: 'pan'; x: number; y: number; scale: number; view: { x: number; y: number; k: number } }
  | { kind: 'node'; node: string; cur: LeyVec; snapKind?: string }
  | { kind: 'draw'; start: LeyVec; cur: LeyVec; finite?: boolean; snapKind?: string }
  | { kind: 'move'; ids: string[]; from: LeyVec; cur: LeyVec; moved: boolean }
  | { kind: 'handle'; id: string; end: 'a' | 'b'; cur: LeyVec; snapKind?: string }
  | { kind: 'box'; from: LeyVec; cur: LeyVec; base: string[] }
const clampDisk = (p: LeyVec): LeyVec => {
  const r = Math.hypot(p.x, p.y)
  return r > LIMIT ? { x: (p.x / r) * LIMIT, y: (p.y / r) * LIMIT } : p
}

export function LeyMap() {
  const panelStyle = usePanelLayout('ley')
  useLocale()
  const change = useGameChange()
  const mobile = useDevice(d => d.mobile)
  const fontScale = useUI(s => s.settings.fontScale)
  const thumbPrefix = `ley${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const thumbId = (id: string) => `${thumbPrefix}-${id}`
  const [tool, setTool] = useState<Tool>('move')
  const [arcCenter, setArcCenter] = useState<LeyVec | null>(null)
  const [arcStart, setArcStart] = useState<LeyVec | null>(null)
  const [tangentFrom, setTangentFrom] = useState<string | null>(null)
  const [tangentSide, setTangentSide] = useState(1)
  const [pointer, setPointer] = useState<LeyVec | null>(null)
  const [focusRelation, setFocusRelation] = useState<string | null>(null)
  const [showToolsGuide, setShowToolsGuide] = useState(() => !game.state.seen.includes('help.ley.tools'))
  const [sel, setSel] = useState<string[]>([])
  const [multi, setMulti] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [hoverNode, setHoverNode] = useState<string | null>(null)
  const undo = useRef<LeyState[]>([])
  const redo = useRef<LeyState[]>([])
  const svg = useRef<SVGSVGElement>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const navigation = useRef(new TouchNavigation<typeof view>())
  const gestureSelection = useRef<string[]>([])
  const cancelInput = () => { navigation.current.cancel(); setDrag(null); setArcCenter(null); setArcStart(null); setTangentFrom(null); setPointer(null) }
  useEffect(() => {
    const hide = () => { if (document.hidden) cancelInput() }
    window.addEventListener('blur', cancelInput)
    window.addEventListener('pagehide', cancelInput, true)
    window.addEventListener('resize', cancelInput)
    document.addEventListener('visibilitychange', hide, true)
    return () => {
      window.removeEventListener('blur', cancelInput)
      window.removeEventListener('pagehide', cancelInput, true)
      window.removeEventListener('resize', cancelInput)
      document.removeEventListener('visibilitychange', hide, true)
    }
  }, [])
  const [thumbSize, setThumbSize] = useState(40)
  const [presetId, setPresetId] = useState('')
  const [presetName, setPresetName] = useState('')
  const [presetNote, setPresetNote] = useState('')

  useEffect(() => {
    const el = svg.current!
    const update = () => {
      const m = el.getScreenCTM()
      if (m) setThumbSize(Math.max(1, Math.round(0.088 * Math.hypot(m.a, m.b))))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [view.k])

  useEffect(() => {
    const el = svg.current!
    const wheel = (e: WheelEvent) => {
      const matrix = el.getScreenCTM()
      if (!matrix) return
      e.preventDefault()
      const gesture = wheelGesture(e, el.clientHeight, true), inverse = matrix.inverse()
      if (gesture.zoom) {
        const anchor = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse)
        setView(v => {
          const k = Math.max(.35, Math.min(8, v.k * Math.exp(-gesture.delta * .0015)))
          return { k, x: anchor.x + (v.x - anchor.x) * v.k / k, y: anchor.y + (v.y - anchor.y) * v.k / k }
        })
      } else {
        const from = new DOMPoint(0, 0).matrixTransform(inverse)
        const to = new DOMPoint(gesture.dx, gesture.dy).matrixTransform(inverse)
        setView(v => ({ ...v, x: v.x + to.x - from.x, y: v.y + to.y - from.y }))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const ley = game.state.ley
  const snapIndex = useMemo(() => buildLeySnapIndex(ley.lines), [ley.lines])
  const an = game.ley()
  const pts = useMemo(() => [...an.model.byId.values()], [an])
  const maxLines = Math.floor(game.stats.get('ley.lines'))
  const canTangent = game.hasResearch('r.ley.tangent')
  const canArc = game.hasResearch('r.ley.orbit')
  const clearDraft = () => { setArcCenter(null); setArcStart(null); setTangentFrom(null); setPointer(null); setDrag(null) }
  const chooseTool = (next: Tool) => { clearDraft(); setTool(next) }
  const owner = game
  useEffect(() => {
    undo.current = []; redo.current = []; setSel([]); setDrag(null)
    setArcCenter(null); setArcStart(null); setTangentFrom(null); setPointer(null); setFocusRelation(null)
  }, [owner])
  const nodesById = useMemo(() => new Map(game.state.blueprint.nodes.map(n => [n.id, n])), [change])
  const activeNodes = useMemo(() => game.activeSigilNodes(), [change])
  const amplifiers = useMemo(() => new Set(pts.filter(p => {
    const n = nodesById.get(p.id)
    return n?.type === 'sigil' && n.design && game.productionShape(n.design)?.kind === 'amplifier'
  }).map(p => p.id)), [pts, nodesById, change])
  const beneficiaries = useMemo(() => {
    const lens = game.stats.get('ley.lens') >= 1
    return new Set(pts.filter(p => p.gen || lens && activeNodes.has(p.id) && amplifiers.has(p.id)).map(p => p.id))
  }, [pts, activeNodes, amplifiers, change])
  const designs = useMemo(() => {
    const ids = new Set(game.state.blueprint.nodes.flatMap(n => n.type === 'sigil' && n.design ? [n.design] : []))
    return [...ids].flatMap(id => {
      const design = game.state.designs[id]
      return design ? [{ design, version: game.referencedDesignKey(design.doc) }] : []
    })
  }, [change])
  const nodeLabel = (id: string): string => {
    const n = nodesById.get(id)
    if (!n) return id
    if (n.type === 'sigil' && n.design) return game.state.designs[n.design]?.name ?? t('node.sigil')
    return t(R.nodes.get(n.type)?.nameKey ?? n.type)
  }

  const commit = useCallback((next: LeyState) => {
    undo.current.push(clone(game.state.ley))
    if (undo.current.length > 80) undo.current.shift()
    redo.current = []
    game.setLey(next)
    saveNow()
  }, [])
  const appendStroke = (line: LeyLine) => {
    if (game.state.ley.lines.length >= LEY_SHARE_LINE_LIMIT || !validStroke(line)) return
    const next = clone(game.state.ley)
    for (const q of pts) next.pos[q.id] ??= { x: q.x, y: q.y }
    line = { ...line, id: `l${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}` }
    next.lines.push(line); commit(next); setSel([line.id]); sfx('place')
  }
  const step = useCallback((back: boolean) => {
    const from = back ? undo.current : redo.current
    const to = back ? redo.current : undo.current
    const s = from.pop()
    if (!s) return
    to.push(clone(game.state.ley))
    game.setLey(s)
    saveNow()
  }, [])
  const removeLines = useCallback((ids: string[]) => {
    if (!ids.length) return
    const next = clone(game.state.ley)
    next.lines = next.lines.filter(l => !ids.includes(l.id))
    commit(next)
    setSel([])
    sfx('tap')
  }, [commit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); step(!e.shiftKey) }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); step(false) }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) removeLines(sel)
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(game.state.ley.lines.map(l => l.id)) }
      else if (e.key.toLowerCase() === 'v') chooseTool('move')
      else if (e.key.toLowerCase() === 'l') chooseTool('line')
      else if (e.key.toLowerCase() === 's' && canTangent) chooseTool('segment')
      else if (e.key.toLowerCase() === 't' && canTangent) chooseTool('tangent')
      else if (e.key.toLowerCase() === 'a' && canArc && !e.ctrlKey && !e.metaKey) chooseTool('arc')
      else if (e.key.toLowerCase() === 'h') chooseTool('pan')
      else if (e.key === 'Escape') { setSel([]); clearDraft() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sel, step, removeLines, canTangent, canArc])

  const toUnit = (e: { clientX: number; clientY: number }): LeyVec => {
    const el = svg.current!
    const m = el.getScreenCTM()!.inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    return { x: p.x, y: -p.y }
  }
  const nodeAt = (p: LeyVec) => {
    let best: string | null = null, bd = 0.06
    for (const q of pts) { const d = d2(p, q); if (d < bd) { bd = d; best = q.id } }
    return best
  }

  const capture = (e: React.PointerEvent) => { try { svg.current?.setPointerCapture?.(e.pointerId) } catch { /* A cancelled contact may already be released. */ } }
  const pinAll = (next: LeyState) => { for (const q of pts) next.pos[q.id] = next.pos[q.id] ?? { x: q.x, y: q.y } }

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    if (tool === 'pan') {
      e.preventDefault()
      capture(e)
      setDrag({ kind: 'pan', x: e.clientX, y: e.clientY, scale: Math.hypot(svg.current!.getScreenCTM()!.a, svg.current!.getScreenCTM()!.b), view })
      return
    }
    const p = toUnit(e)
    const hit = nodeAt(p)
    if (tool === 'tangent') {
      if (!hit) return
      if (!tangentFrom || hit === tangentFrom) { setTangentFrom(hit); setPointer(p); return }
      const from = pts.find(q => q.id === tangentFrom), target = pts.find(q => q.id === hit)
      const line = from && target ? tangentStroke('draft', from, target, tangentSide) : null
      if (line) appendStroke(line)
      return
    }
    if (tool === 'arc') {
      const s = snap(p, ley.lines, pts, false, snapIndex)
      if (!arcCenter) { setArcCenter(clampDisk(s.p)); setPointer(s.p); return }
      if (!arcStart) { if (d2(arcCenter, s.p) > LEY_GEOMETRY_TOL) setArcStart(s.p); return }
      const line = drawArc('draft', arcCenter, arcStart, p, pts)
      if (line) { appendStroke(line); setArcStart(null) }
      return
    }
    capture(e)
    if (tool === 'move' && hit) { const q = pts.find(x => x.id === hit)!; setDrag({ kind: 'node', node: hit, cur: { x: q.x, y: q.y } }); return }
    if (tool === 'line' || tool === 'segment') {
      const s = snap(p, ley.lines, pts, false, snapIndex)
      setDrag({ kind: 'draw', start: s.p, cur: s.p, finite: tool === 'segment', snapKind: s.kind })
      return
    }
    // Select tool on empty space: box selection (Shift adds to the current selection).
    setDrag({ kind: 'box', from: p, cur: p, base: e.shiftKey || e.pointerType === 'touch' && multi ? sel : [] })
    if (!e.shiftKey && !(e.pointerType === 'touch' && multi)) setSel([])
  }
  const onLineDown = (e: React.PointerEvent, id: string) => {
    if (e.button === 2 && tool === 'move') { e.stopPropagation(); removeLines(sel.includes(id) ? sel : [id]); return }
    if (tool !== 'move' || e.button !== 0) return
    e.stopPropagation()
    capture(e)
    let ids = sel
    if (e.shiftKey || e.pointerType === 'touch' && multi) { ids = sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]; setSel(ids); return }
    if (!sel.includes(id)) { ids = [id]; setSel(ids) }
    const p = toUnit(e)
    setDrag({ kind: 'move', ids, from: p, cur: p, moved: false })
  }
  const onHandleDown = (e: React.PointerEvent, id: string, end: 'a' | 'b') => {
    if (tool !== 'move' || e.button !== 0) return
    e.stopPropagation()
    capture(e)
    const l = ley.lines.find(x => x.id === id)!
    setSel([id])
    setDrag({ kind: 'handle', id, end, cur: l[end] })
  }
  const onMove = (e: React.PointerEvent) => {
    if (drag?.kind === 'pan') {
      setView({ ...drag.view, x: drag.view.x - (e.clientX - drag.x) / drag.scale, y: drag.view.y - (e.clientY - drag.y) / drag.scale })
      return
    }
    const p = toUnit(e)
    if (tool === 'arc' || tool === 'tangent') setPointer(p)
    if (!drag) { setHoverNode(nodeAt(p)); return }
    if (drag.kind === 'node') {
      const s = snap(p, ley.lines, [], false, snapIndex)
      setDrag({ ...drag, cur: clampDisk(s.p), snapKind: s.kind })
    } else if (drag.kind === 'draw') {
      const s = snap(p, ley.lines, pts, false, snapIndex)
      setDrag({ ...drag, cur: s.p, snapKind: s.kind })
    } else if (drag.kind === 'handle') {
      const s = snap(p, ley.lines, pts, false, snapIndex, drag.id)
      setDrag({ ...drag, cur: clampDisk(s.p), snapKind: s.kind })
    } else if (drag.kind === 'move') {
      setDrag({ ...drag, cur: p, moved: drag.moved || d2(p, drag.from) > 0.01 })
    } else if (drag.kind === 'box') {
      setDrag({ ...drag, cur: p })
      const lo = { x: Math.min(drag.from.x, p.x), y: Math.min(drag.from.y, p.y) }
      const hi = { x: Math.max(drag.from.x, p.x), y: Math.max(drag.from.y, p.y) }
      const inBox = ley.lines.filter(l => { const c = strokePoints(l); return c.slice(1).some((p, i) => segHitsBox(c[i], p, lo, hi)) }).map(l => l.id)
      setSel([...new Set([...drag.base, ...inBox])])
    }
  }
  const onUp = () => {
    if (!drag) return
    if (drag.kind === 'node') {
      const next = clone(ley)
      // Pin every node's current place so later blueprint edits keep the drawing intact.
      pinAll(next)
      next.pos[drag.node] = drag.cur
      commit(next)
      sfx('tap')
    } else if (drag.kind === 'draw' && d2(drag.start, drag.cur) > 0.03) {
      const line = drag.finite ? drawSegment('draft', drag.start, drag.cur, pts) : { id: 'draft', a: drag.start, b: drag.cur }
      if (line) appendStroke(line)
    } else if (drag.kind === 'handle') {
      const l = ley.lines.find(x => x.id === drag.id)
      const other = l ? (drag.end === 'a' ? l.b : l.a) : null
      if (l && other && d2(other, drag.cur) > 0.03 && d2(l[drag.end], drag.cur) > 1e-6) {
        const next = clone(ley)
        pinAll(next)
        const nl = next.lines.find(x => x.id === drag.id)!
        Object.assign(nl, moveEndpoint(nl, drag.end, drag.cur))
        if (validStroke(nl)) commit(next)
        sfx('tap')
      }
    } else if (drag.kind === 'move' && drag.moved) {
      const dv = sub(drag.cur, drag.from)
      const next = clone(ley)
      pinAll(next)
      for (const l of next.lines) if (drag.ids.includes(l.id)) {
        const moved = { ...l, a: add(l.a, dv), b: add(l.b, dv) }
        // A line that would leave the disk entirely keeps its place.
        if (validStroke(moved)) { l.a = moved.a; l.b = moved.b }
      }
      commit(next)
      sfx('tap')
    }
    setDrag(null)
  }

  // Positions shown (a dragged node follows the pointer).
  const nodeDrag = drag?.kind === 'node' ? drag : null
  const shown = useMemo(() => nodeDrag ? pts.map(q => (nodeDrag.node === q.id ? { ...q, x: nodeDrag.cur.x, y: nodeDrag.cur.y } : q)) : pts, [pts, nodeDrag])
  const info = useMemo(() => new Map(an.model.lines.map(l => [l.id, l])), [an])
  const labelAt = useMemo(() => placeLabels(
    shown.map(q => ({ id: q.id, x: q.x, y: -q.y })),
    shown.filter(q => beneficiaries.has(q.id) && (an.mul[q.id] ?? 1) > 1.0001).map(q => q.id),
    fontScale,
  ), [shown, an, fontScale, beneficiaries])
  /** Lines through the hovered node stay lit; everything else steps back. */
  const focused = an.spellcraft.relations.find(r => r.id === focusRelation)
  const hoverCanonical = hoverNode ? an.model.aliases.get(hoverNode) : undefined
  const hoverLines = useMemo(() => focused ? new Set(focused.lines) : hoverNode ? new Set([
    ...an.model.lines.filter(l => hoverCanonical && l.members.includes(hoverCanonical)).map(l => l.id),
    ...an.spellcraft.relations.filter(r => r.points.includes(hoverNode)).flatMap(r => r.lines),
  ]) : null, [hoverNode, hoverCanonical, an, focused])
  const hoverPeers = useMemo(() => {
    if (focused) return new Set(focused.points)
    if (!hoverNode) return null
    const peers = new Set<string>([hoverNode])
    for (const l of an.model.lines) if (hoverCanonical && l.members.includes(hoverCanonical))
      for (const p of pts) if (l.members.includes(an.model.aliases.get(p.id)!)) peers.add(p.id)
    for (const r of an.spellcraft.relations) if (r.points.includes(hoverNode)) r.points.forEach(m => peers.add(m))
    return peers
  }, [hoverNode, hoverCanonical, pts, an, focused])
  const from = pts.find(q => q.id === tangentFrom), target = pointer ? pts.find(q => q.id === nodeAt(pointer)) : undefined
  const preview: LeyLine | null = tool === 'tangent' && from && target && from !== target ? tangentStroke('preview', from, target, tangentSide)
    : tool === 'arc' && arcCenter && arcStart && pointer ? drawArc('preview', arcCenter, arcStart, pointer, pts)
    : drag?.kind === 'draw' && d2(drag.start, drag.cur) > .01 ? drag.finite ? drawSegment('preview', drag.start, drag.cur, pts) : { id: 'preview', a: drag.start, b: drag.cur } : null
  const previewRelations = preview ? analyzeSpellcraft(pts, [...ley.lines, preview].slice(0, maxLines), game.leyCtx().spellcraft).relations.length : null
  /** Lines as shown: a moved selection or a dragged handle follows the pointer. */
  const shownLines: LeyLine[] = ley.lines.map(l => {
    if (drag?.kind === 'move' && drag.moved && drag.ids.includes(l.id)) {
      const dv = sub(drag.cur, drag.from)
      const m = { ...l, a: add(l.a, dv), b: add(l.b, dv) }
      return validStroke(m) ? m : l
    }
    if (drag?.kind === 'handle' && drag.id === l.id) { const next = moveEndpoint(l, drag.end, drag.cur); return validStroke(next) ? next : l }
    return l
  })
  const snapAt = drag && drag.kind !== 'move' && drag.kind !== 'box' && drag.kind !== 'pan' && drag.snapKind && drag.snapKind !== 'free' ? drag.cur : null
  const handleLine = tool === 'move' && sel.length === 1 && drag?.kind !== 'move' ? shownLines.find(l => l.id === sel[0]) : undefined
  const selectedArc = handleLine ? arcGeometry(handleLine) : null
  const seal = game.leySealFactor()
  const namedAll = R.leyNamed.all()
  const unknown = namedAll.filter(n => !n.minor && !game.namedDiscovered(n.id, true) && !game.namedCollected(n.id, true)).length
  const supportingLines = new Set(an.supportingLines)
  const contributions = [
    ...R.leyRules.all().map(r => ({ id: r.id, nameKey: r.nameKey })),
    ...(['tangent', 'orbit', 'junction'] as const).map(id => ({ id, nameKey: `ley.spellcraft.${id}` })),
    ...namedAll.map(n => ({ id: `named.${n.id}`, nameKey: n.nameKey })),
  ]
  const sharing = <LeyLineSharing standalone={mobile} onApply={lines => {
    commit({ ...game.state.ley, lines }); setSel([]); setDrag(null)
  }} />

  return (
    <div className="ley-view" data-panel-layout="ley" style={panelStyle}>
      <div className="ley-tools panel">
        <TouchSelection enabled={multi} count={sel.length} onToggle={() => { chooseTool('move'); setMulti(!multi) }} onAll={() => setSel(ley.lines.map(l => l.id))} onClear={() => setSel([])} />
        <Tip content={<TipBody title={t('ley.tool.move')} body={t('ley.tool.move.help')} target={{ id: 'ley', section: 'controls' }} />}>
          <button className={`tool ${tool === 'move' ? 'on' : ''}`} aria-label={t('ley.tool.move')} aria-pressed={tool === 'move'} onClick={() => chooseTool('move')}><Icon name="select" /></button>
        </Tip>
        <Tip content={<TermTipBody id="leyTool.line" />}>
          <button className={`tool ${tool === 'line' ? 'on' : ''}`} aria-label={t('ley.tool.line')} aria-pressed={tool === 'line'} onClick={() => chooseTool('line')}><Icon name="ley" /></button>
        </Tip>
        {(['segment', 'tangent', 'arc'] as const).map(kind => {
          const unlocked = kind === 'arc' ? canArc : canTangent
          return <Tip key={kind} content={<TermTipBody id={`leyTool.${kind}`} facts={unlocked ? t(`ley.tool.${kind}.steps`) : t('ley.spellcraft.study', { name: t(`rs.ley.${kind === 'arc' ? 'orbit' : 'tangent'}`) })} />}>
            <span className="ley-tool-slot">
              <button className={`tool ${tool === kind ? 'on' : ''}`} aria-label={t(`ley.tool.${kind}`)} aria-pressed={tool === kind} disabled={!unlocked} onClick={() => chooseTool(kind)}>
                <Icon name={kind === 'segment' ? 'segment' : kind === 'tangent' ? 'tangent' : 'arc'} />
              </button>
            </span>
          </Tip>
        })}
        <Tip content={<TipBody title={t('ley.tool.pan')} body={t('ley.tool.pan.help')} target={{ id: 'ley-spellcraft', section: 'wiki.spellcraft.tools.0' }} />}>
          <button className={`tool ${tool === 'pan' ? 'on' : ''}`} aria-label={t('ley.tool.pan')} aria-pressed={tool === 'pan'} onClick={() => chooseTool('pan')}><Icon name="move" /></button>
        </Tip>
        <span className="tool-sep" />
        <Tip content={t('studio.undo')}><button className="tool" aria-label={t('studio.undo')} onClick={() => { clearDraft(); step(true) }} disabled={!undo.current.length}><Icon name="undo" /></button></Tip>
        <Tip content={t('studio.redo')}><button className="tool" aria-label={t('studio.redo')} onClick={() => { clearDraft(); step(false) }} disabled={!redo.current.length}><Icon name="redo" /></button></Tip>
        <Tip content={<TipBody title={t('ley.tool.delete')} body={t('ley.tool.delete.help')} />}>
          <button className="tool" aria-label={t('ley.tool.delete')} onClick={() => removeLines(sel)} disabled={!sel.length}><Icon name="trash" /></button>
        </Tip>
        <Tip content={<TipBody title={t('keys.s.fit')} body={t('ley.camera.fit.help')} target={{ id: 'ley', section: 'controls' }} />}>
          <button className="tool" aria-label={t('keys.s.fit')} onClick={() => setView({ x: 0, y: 0, k: 1 })}><Icon name="fit" /></button>
        </Tip>
      </div>

      <div className="ley-stage">
        <div className="ley-camera panel" aria-label={t('ley.camera.title')}>
          <button className="tool" aria-label={t('ley.camera.out')} onClick={() => setView(v => ({ ...v, k: Math.max(.35, v.k / 1.25) }))}>−</button>
          <button className="tool" aria-label={t('ley.camera.in')} onClick={() => setView(v => ({ ...v, k: Math.min(8, v.k * 1.25) }))}><Icon name="plus" size={18} /></button>
        </div>
        {(tool === 'tangent' || tool === 'arc' || tool === 'segment') && <div className="ley-construction panel" role="status">
          <div className="ley-construction-head"><Icon name={tool === 'arc' ? 'arc' : 'segment'} size={16} /><strong>{t(`ley.tool.${tool}`)}</strong>
            <Help title={t('ley.spellcraft.title')} article="ley-spellcraft" section="relationships" term="leySpellcraft">{t('ley.spellcraft.help')}</Help>
          </div>
          <p>{t(tool === 'tangent' ? tangentFrom ? 'ley.draw.tangent.target' : 'ley.draw.tangent.source' : tool === 'arc' ? !arcCenter ? 'ley.draw.arc.center' : !arcStart ? 'ley.draw.arc.start' : 'ley.draw.arc.end' : 'ley.draw.segment')}</p>
          {tool === 'tangent' && <div className="ley-construction-actions">{[1, -1].map(side => <button key={side} className={`btn sm ${tangentSide === side ? 'ley' : 'ghost'}`} aria-pressed={tangentSide === side} onClick={() => setTangentSide(side)}>{t(side === 1 ? 'ley.draw.side.left' : 'ley.draw.side.right')}</button>)}</div>}
          {(arcCenter || tangentFrom) && <button className="btn sm ghost" onClick={clearDraft}>{t(tool === 'arc' ? 'ley.draw.arc.restart' : 'ley.draw.tangent.restart')}</button>}
          {previewRelations !== null && <span className="ley-construction-preview mono">{t('ley.draw.preview', { n: previewRelations })}</span>}
          {ley.lines.length >= maxLines && <p className="faint">{t('ley.draw.dormant', { n: maxLines })}</p>}
        </div>}
        {selectedArc && <div className="ley-arc-readout panel mono">{t('ley.draw.arc.measure', { radius: selectedArc.radius.toFixed(3), angle: Math.round(Math.abs(selectedArc.sweep) * 180 / Math.PI) })}</div>}
        {showToolsGuide && (tool === 'move' || tool === 'line') && <aside className="ley-tools-guide panel" aria-label={t('ley.tools.guide.title')}>
          <strong className="serif">{t('ley.tools.guide.title')}</strong><Help title={t('ley.tools.guide.title')} article="ley" section="controls">{t('ley.tools.guide.move')}</Help>
          <button className="btn sm" onClick={() => { game.markSeen(['help.ley.tools']); saveNow(); setShowToolsGuide(false) }}>{t('guide.ack')}</button>
        </aside>}
        <svg ref={svg} data-longpress="off" className={`ley-svg tool-${tool}`} viewBox={`${view.x - 1.12 / view.k} ${view.y - 1.12 / view.k} ${2.24 / view.k} ${2.24 / view.k}`}
          onPointerDownCapture={e => {
            if (e.pointerType !== 'touch') return
            const nav = navigation.current
            if (!nav.points.size || e.isPrimary) gestureSelection.current = sel
            if (nav.down(e, view)) { clearDraft(); setSel(gestureSelection.current) }
            if (nav.active) { e.preventDefault(); e.stopPropagation(); capture(e) }
          }}
          onPointerMoveCapture={e => {
            const nav = navigation.current, next = nav.move(e), start = nav.start
            if (!nav.active) return
            e.preventDefault(); e.stopPropagation()
            if (!next || !start) return
            const r = svg.current!.getBoundingClientRect(), unit = Math.min(r.width, r.height) / 2.24
            const k = Math.min(8, Math.max(.35, start.view.k * next.distance / start.distance))
            const ax = start.view.x + (start.x - r.left - r.width / 2) / (unit * start.view.k)
            const ay = start.view.y + (start.y - r.top - r.height / 2) / (unit * start.view.k)
            setView({ k, x: ax - (next.x - r.left - r.width / 2) / (unit * k), y: ay - (next.y - r.top - r.height / 2) / (unit * k) })
          }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={e => { const active = navigation.current.active; navigation.current.up(e.pointerId); if (!active) onUp() }}
          onPointerCancel={cancelInput} onLostPointerCapture={e => { if (navigation.current.points.has(e.pointerId)) cancelInput() }} onPointerLeave={() => setHoverNode(null)}
          onContextMenu={e => e.preventDefault()}>
          <defs>
            <clipPath id={`${thumbPrefix}-art`} clipPathUnits="userSpaceOnUse"><rect x={-0.044} y={-0.044} width={0.088} height={0.088} /></clipPath>
            {designs.map(({ design: d, version }) => <LeyThumbDef key={d.id} id={thumbId(d.id)} doc={d.doc} version={version} size={thumbSize} />)}
          </defs>
          <circle className="ley-disk" r={1} />
          <circle className="ley-ring" r={0.5} />
          {Array.from({ length: 24 }, (_, i) => {
            const a = (i * Math.PI) / 12
            const r0 = i % 2 ? 0.985 : 0.97
            return <line key={i} className="ley-tick" x1={r0 * Math.cos(a)} y1={r0 * Math.sin(a)} x2={Math.cos(a)} y2={Math.sin(a)} />
          })}
          <g transform="scale(1,-1)">
            {shownLines.map(l => {
              const path = strokePath(l)
              if (!path) return null
              const li = info.get(l.id)
              const cls = li?.dormant ? 'dormant' : supportingLines.has(l.id) ? 'active' : 'idle'
              return (
                <g key={l.id} className={`ley-line ${cls} ${sel.includes(l.id) ? 'sel' : ''} ${hoverLines && !hoverLines.has(l.id) ? 'dim' : ''}`}
                  onPointerDown={e => onLineDown(e, l.id)}>
                  <path className="hit" d={path} />
                  <path className="vis" d={path} />
                </g>
              )
            })}
            {preview && <path className="ley-preview" d={strokePath(preview)} />}
            {arcCenter && <g className="ley-compass">
              <circle cx={arcCenter.x} cy={arcCenter.y} r={.016} />
              {arcStart && <><circle cx={arcCenter.x} cy={arcCenter.y} r={d2(arcCenter, arcStart)} /><line x1={arcCenter.x} y1={arcCenter.y} x2={arcStart.x} y2={arcStart.y} /></>}
            </g>}
            {from && <circle className="ley-snap" cx={from.x} cy={from.y} r={LEY_RADIUS + .012} />}
            <LeyCrosses points={snapIndex.points} />
          </g>
          {shown.map(q => {
            const n = nodesById.get(q.id)
            const mul = an.mul[q.id] ?? 1
            const design = n?.type === 'sigil' && n.design ? game.state.designs[n.design] : undefined
            const on = mul > 1
            return (
              <g key={q.id} className={`ley-node ${q.gen ? 'gen' : 'aux'} ${on ? 'on' : ''} ${hoverNode === q.id ? 'hover' : ''} ${hoverPeers && !hoverPeers.has(q.id) ? 'dim' : ''}`} transform={`translate(${q.x},${-q.y})`}>
                <circle className="ley-node-ring" r={LEY_RADIUS} />
                {/* Bound nested SVG/use paint to the node before applying hover opacity. */}
                <g className="ley-node-art" clipPath={`url(#${thumbPrefix}-art)`}>{design
                  ? <use className="ley-thumb" href={`#${thumbId(design.id)}`} transform={`translate(-0.044 -0.044) scale(${0.088 / 40})`} />
                  : <g className="ley-icon" transform={`translate(-0.03 -0.03) scale(${0.06 / 24})`}><Icon name={R.nodes.get(n?.type ?? '')?.icon ?? 'sigil'} size={24} /></g>}</g>
                {beneficiaries.has(q.id) && mul > 1.0001 && labelAt[q.id] && <text className="ley-mul" x={labelAt[q.id].dx} y={labelAt[q.id].dy + 0.012 * fontScale}>{fmtMul(mul)}</text>}
              </g>
            )
          })}
          <g transform="scale(1,-1)">
            {handleLine && (['a', 'b'] as const).map(end => (
              <g key={end} className="ley-handle" onPointerDown={e => onHandleDown(e, handleLine.id, end)}>
                <circle className="hit" cx={handleLine[end].x} cy={handleLine[end].y} r={0.045} />
                <circle className="vis" cx={handleLine[end].x} cy={handleLine[end].y} r={0.02} />
              </g>
            ))}
            {snapAt && <circle className="ley-snap" cx={snapAt.x} cy={snapAt.y} r={0.022} />}
            {drag?.kind === 'box' && <rect className="ley-box" x={Math.min(drag.from.x, drag.cur.x)} y={Math.min(drag.from.y, drag.cur.y)} width={Math.abs(drag.cur.x - drag.from.x)} height={Math.abs(drag.cur.y - drag.from.y)} />}
          </g>
          {hoverNode && (() => { const q = shown.find(x => x.id === hoverNode); return q ? <text className="ley-label" x={q.x} y={-q.y - 0.07}>{nodeLabel(q.id)}</text> : null })()}
        </svg>
      </div>

      <SidePanel id="ley.right" title={t('ley.title')}><MobileSheet id="ley" tabs={[
        { id: 'main', label: <span className="m-peek"><span className="m-peek-title">{t('ley.title')}</span><span className="mono gold" aria-label={t('ley.mean')}>{fmtMul(an.mean)}</span></span>, content: <aside className="ley-panel panel">
        <div className="panel-title">
          <Icon name="ley" size={15} />
          <span>{t('ley.title')}</span>
          <span className="spacer" />
          <Help title={t('ley.title')}>{t('ley.help')}</Help>
        </div>
        <div className="an-head">
          <div className="ley-mean-label">{t('ley.mean')}</div>
          <Tip content={<TermTipBody id="ley.mean" />}>
            <div className="an-big"><span className="mono">{fmtMul(an.mean)}</span></div>
          </Tip>
          <Tip content={<TipBody title={t('ley.seal')} body={t('ley.seal.help')} />}>
            <div className="an-sub mono">{t('ley.seal')} {fmtMul(seal)}</div>
          </Tip>
        </div>
        <div className="an-load">
          <div className="an-load-row">
            <span>{t('ley.lines')}</span>
            <Help title={t('ley.lines')} article="ley" section="wiki.ley.geometry.0">{t('ley.lines.help')}</Help>
            <span className="spacer" />
            <span className="mono">{Math.min(ley.lines.length, maxLines)} / {maxLines}</span>
          </div>
          <div className="gauge"><i style={{ width: `${Math.min(1, ley.lines.length / Math.max(1, maxLines)) * 100}%` }} /></div>
          <div className="ley-count mono">{t('ley.active', { n: supportingLines.size })}</div>
        </div>
        <div className="an-lines scroll">
          <div className="an-group ley-spellcraft-panel">
            <div className="an-eyebrow eyebrow">{t('ley.spellcraft.title')} <Help title={t('ley.spellcraft.title')} article="ley-spellcraft" section="relationships" term="leySpellcraft">{t('ley.spellcraft.help')}</Help></div>
            {(['tangent', 'orbit', 'junction'] as const).map(family => {
              const unlocked = game.hasResearch(`r.ley.${family}`), count = an.spellcraft.relations.filter(r => r.family === family).length
              return <Tip key={family} content={<TermTipBody id={`leySpellcraft.${family}`} />}>
                <button className={`an-line ${count ? 'active' : ''}`} onClick={() => useUI.getState().focusCodex(`r.ley.${family}`)}>
                  <Icon name={family === 'tangent' ? 'segment' : family === 'orbit' ? 'arc' : 'junction'} size={14} /><span className="an-name">{t(`ley.spellcraft.${family}`)}</span><span className="spacer" /><span className="mono">{unlocked ? t('ley.spellcraft.count', { n: count }) : t('ley.spellcraft.research')}</span>
                </button>
              </Tip>
            })}
            {an.spellcraft.relations.length > 0 && <details><summary>{t('ley.spellcraft.relations')}</summary>
              {an.spellcraft.relations.map(r => {
                const count = r.usedBy.filter(id => beneficiaries.has(id)).length
                const kind = r.type === 'paired' ? 'tangent' : r.type
                return <Tip key={r.id} content={<TermTipBody id={`leySpellcraft.${kind}`} facts={r.usedBy.length ? undefined : <GlossaryText>{t('glossary.ley.shared.body')}</GlossaryText>} />}>
                <button className="an-line ley-relation" onPointerEnter={() => setFocusRelation(r.id)} onPointerLeave={() => setFocusRelation(null)} onFocus={() => setFocusRelation(r.id)} onBlur={() => setFocusRelation(null)} onClick={() => setFocusRelation(focusRelation === r.id ? null : r.id)}>
                  <span>{t(`ley.relation.${r.type}`)}</span><span className="spacer" /><span className="faint">{t(count ? 'ley.spellcraft.beneficiaries' : r.usedBy.length ? 'ley.spellcraft.supported' : 'ley.spellcraft.candidate', { n: count || r.usedBy.length })}</span>
                </button></Tip>
              })}
            </details>}
            <button className="btn sm ghost" onClick={() => openWiki({ id: 'ley-spellcraft' })}>{t('ley.spellcraft.read')}</button>
          </div>
          <div className="an-group ley-node-results">
            <div className="an-eyebrow eyebrow">{t('ley.nodes')} <Help title={t('ley.nodes')} article="ley" section="terms" term="ley.multiplier">{t('glossary.ley.multiplier.body')}</Help></div>
            {pts.filter(q => nodesById.get(q.id)?.type === 'sigil').map(q => (
              <details key={q.id} className="ley-node-result" data-ley-node={q.id}>
                <summary data-search-title={nodeLabel(q.id)} className={`an-line ${hoverNode === q.id ? 'focus' : ''} ${(an.mul[q.id] ?? 1) > 1.0001 ? 'active' : ''}`}
                  onPointerEnter={() => setHoverNode(q.id)} onPointerLeave={() => setHoverNode(null)} onFocus={() => setHoverNode(q.id)} onBlur={() => setHoverNode(null)}>
                  <span className="an-ico"><Icon name={amplifiers.has(q.id) ? 'amplifier' : 'sigil'} size={14} /></span>
                  <span className="an-name">{nodeLabel(q.id)}</span><Help title={t('studio.bonuses.ley')} article="ley" section="studio.bonuses.ley.sum">{t('studio.bonuses.ley.sum')}</Help>
                  <span className="spacer" />
                  <span className="an-val mono">{fmtMul(an.mul[q.id] ?? 1)}</span>
                  <Icon name="chevronRight" size={12} />
                </summary>
                <div className="ley-node-detail">
                  {!activeNodes.has(q.id) && <div className="dim">{t('studio.bonuses.instance.inactive')}</div>}
                  <div className="an-eyebrow-row">{t(amplifiers.has(q.id) ? 'studio.kind.amplifier' : 'studio.kind.generator')}<Help title={t('studio.bonuses.ley')} article="ley" section="settlement">{t(!activeNodes.has(q.id) ? 'studio.bonuses.instance.inactive.help' : !amplifiers.has(q.id) ? 'ley.node.generator.help' : beneficiaries.has(q.id) ? 'ley.node.amplifier.help' : 'ley.node.lens.help')}</Help></div>
                  {contributions.filter(c => (an.byFamily[c.id]?.[q.id] ?? 0) > 0).map(c => <div key={c.id} className="ley-contribution" data-ley-family={c.id}>
                    <span><GlossaryText>{t(c.nameKey)}</GlossaryText></span><span className="mono">+{fmtPct(an.byFamily[c.id][q.id])}</span>
                  </div>)}
                  <div className="ley-contribution"><span>{t('ley.occupancy')} <Help title={t('ley.occupancy')} article="ley" section="terms" term="ley.occupancy">{t('ley.occupancy.help')}</Help></span><span className="mono">{fmtPct(an.freedom[q.id] ?? 1)}</span></div>

                </div>
              </details>
            ))}
          </div>
          <div className="an-group">
            <div className="an-eyebrow eyebrow">{t('ley.rules')} <Help title={t('ley.rules')} article="ley" section="laws">{t('ley.rules.help')}</Help></div>
            {R.leyRules.all().map(r => {
              const h = an.hits.find(x => x.rule === r.id)
              const desc = leyRuleDesc(r)
              return (
                <Tip key={r.id} content={() => <TipBody title={t(r.nameKey)} body={leyRuleDesc(r)} target={{id:'ley',section:'ley-'+r.id}} />}>
                  <div data-search-title={t(r.nameKey)} data-search-text={desc} className={`an-line ${h ? 'active' : ''}`}>
                    <span className="an-ico"><Icon name={r.icon} size={14} /></span>
                    <span className="an-name">{t(r.nameKey)}</span>
                    {h && <span className="an-note faint">{t('ley.points', { n: h.points })}</span>}
                    <span className="spacer" />
                    <span className="an-val mono">{h ? `+${fmtPct(h.mean - 1)}` : '—'}</span>
                  </div>
                </Tip>
              )
            })}
          </div>
          <div className="an-group">
            <div className="an-eyebrow eyebrow">{t('ley.named')} <Help title={t('ley.named')} article="ley" section="laws">{t('wiki.named.leyIntro')}</Help></div>
            {namedAll.filter(n => game.namedCollected(n.id, true) || game.namedDiscovered(n.id, true) || an.named.includes(n.id)).map(n => {
              const collected = game.namedCollected(n.id, true)
              const now = collected && an.named.includes(n.id)
              return (
                <Tip key={n.id} content={<TipBody title={t(n.nameKey)} body={t(`${n.nameKey}.desc`)} target={referenceTargetForNamed(n.id,true)} facts={n.minor?curioRewardSummary(n.minor.reward):t('wiki.named.leyWeight',{weight:fmt(n.weight)})} />}>
                  <button data-observed-ley-named={n.id} data-search-title={t(n.nameKey)} className={`an-line named ${now ? 'active' : collected ? '' : 'pending'}`} onClick={() => useUI.getState().focusCodex(`ley:${n.id}`)}>
                    <span className="an-ico"><Icon name={n.icon} size={14} /></span>
                    <span className="an-name">{t(n.nameKey)}</span>
                    <span className="spacer" />
                    <span className="an-val mono">{collected ? now && !n.minor ? t('ley.named.participants', { n: an.namedMembers[n.id]?.length ?? 0 }) : t('named.collection.collected') : t(game.canCollectNamed(n.id, true) ? 'named.collection.ready' : 'named.collection.locked')}</span>
                  </button>
                </Tip>
              )
            })}
            {unknown > 0 && <div className="an-line hint"><span className="an-ico"><Icon name="junction" size={14} /></span><span className="an-name faint">{t('ley.named.more', { n: unknown })}</span></div>}
          </div>

          {!mobile && sharing}
          <details className="an-group ley-presets ley-fold">
            <summary className="an-eyebrow eyebrow">{t('ley.presets')} <Help title={t('ley.presets')} article="ley" section="layouts">{t('ley.preset.help', { n: LEY_PRESET_LIMIT })}</Help></summary>
            <select className="field" aria-label={t('ley.presets')} value={presetId} onChange={e => {
              const id = e.target.value
              setPresetId(id)
              setPresetName(game.state.leyPresets.find(p => p.id === id)?.name ?? '')
              setPresetNote('')
            }}>
              <option value="">{t('ley.preset.new')}</option>
              {game.state.leyPresets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input className="field" aria-label={t('ley.preset.name')} placeholder={t('ley.preset.name')} maxLength={40} value={presetName} onChange={e => setPresetName(e.target.value)} />
            <div className="ley-preset-actions">
              <button className="btn sm" disabled={!presetName.trim() || (!presetId && game.state.leyPresets.length >= LEY_PRESET_LIMIT)} onClick={() => {
                const id = game.saveLeyPreset(presetName, presetId || undefined)
                if (id) { setPresetId(id); setPresetNote(t('ley.preset.saved')); saveNow(); sfx('tap') }
              }}>{t(presetId ? 'ley.preset.update' : 'ley.preset.save')}</button>
              <button className="btn sm" disabled={!presetId} onClick={() => {
                const preset = game.state.leyPresets.find(p => p.id === presetId)
                if (!preset) return
                const restored = restoreLey(preset, game.leyPoints())
                commit(restored.layout)
                setSel([]); setDrag(null)
                setPresetNote(t('ley.preset.restored', { missing: restored.missing, added: restored.added }))
                sfx('tap')
              }}>{t('ley.preset.restore')}</button>
              <button className="btn sm ghost" disabled={!presetId} onClick={() => {
                game.removeLeyPreset(presetId); saveNow()
                setPresetId(''); setPresetName(''); setPresetNote(''); sfx('tap')
              }}>{t('ley.preset.delete')}</button>
            </div>
            {presetNote && <div className="an-sub" role="status">{presetNote}</div>}
          </details>
        </div>
        <div className="ley-foot">
          <button className="btn sm ghost" onClick={() => {
            const next = clone(ley)
            const nodes = game.leyPoints()
            nodes.forEach((n, i) => { next.pos[n.id] = defaultLeyPos(i, nodes.length) })
            commit(next)
          }}>{t('ley.reset.pos')}</button>
        </div>
        </aside> },
        ...(mobile ? [{ id: 'sharing', label: t('ley.share.title'), content: sharing }] : []),
      ]} /></SidePanel>
    </div>
  )
}
