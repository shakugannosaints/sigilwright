import { MobileSheet } from '../kit/MobileSheet'
import { placeLabels } from './labels'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { fmtMul } from '../../core/math/format'
import { chord, lineCross, type LeyLine, type LeyState, type LeyVec } from '../../core/ley/ley'
import { defaultLeyPos } from '../../core/economy/game'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker } from '../store'
import { Help, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { SigilThumb } from '../sigil/render'
import { curioRewardText } from '../curio'
import { sfx } from '../audio/sfx'

type Tool = 'move' | 'line'
const SNAP = 0.04
const LIMIT = 0.97
const clone = (s: LeyState): LeyState => JSON.parse(JSON.stringify(s))
const d2 = (a: LeyVec, b: LeyVec) => Math.hypot(a.x - b.x, a.y - b.y)

/** Snap targets: node centres (line tool), crossings of drawn lines, then the nearest point on a line. */
function snap(p: LeyVec, lines: LeyLine[], nodes: LeyVec[], skipLines = false): { p: LeyVec; kind: 'node' | 'cross' | 'line' | 'free' } {
  let best: { p: LeyVec; kind: 'node' | 'cross' | 'line' | 'free'; d: number } = { p, kind: 'free', d: SNAP }
  for (const n of nodes) { const d = d2(p, n); if (d < best.d) best = { p: n, kind: 'node', d } }
  if (best.kind === 'node') return best
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const c = lineCross(lines[i], lines[j])
    if (c && Math.hypot(c.x, c.y) <= LIMIT) { const d = d2(p, c); if (d < best.d) best = { p: c, kind: 'cross', d } }
  }
  if (best.kind === 'cross' || skipLines) return best
  for (const l of lines) {
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, L2 = dx * dx + dy * dy
    if (L2 < 1e-12) continue
    const s = ((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / L2
    const q = { x: l.a.x + s * dx, y: l.a.y + s * dy }
    const d = d2(p, q)
    if (d < best.d) best = { p: q, kind: 'line', d }
  }
  return best
}
const clampDisk = (p: LeyVec): LeyVec => {
  const r = Math.hypot(p.x, p.y)
  return r > LIMIT ? { x: (p.x / r) * LIMIT, y: (p.y / r) * LIMIT } : p
}

function nodeLabel(id: string): string {
  const n = game.state.blueprint.nodes.find(x => x.id === id)
  if (!n) return id
  if (n.type === 'sigil' && n.design) return game.state.designs[n.design]?.name ?? t('node.sigil')
  return t(R.nodes.get(n.type)?.nameKey ?? n.type)
}

export function LeyMap() {
  useGameChange()
  useTicker(2)
  const [tool, setTool] = useState<Tool>('line')
  const [sel, setSel] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ node?: string; start?: LeyVec; cur?: LeyVec; kind?: string } | null>(null)
  const [hoverNode, setHoverNode] = useState<string | null>(null)
  const undo = useRef<LeyState[]>([])
  const redo = useRef<LeyState[]>([])
  const svg = useRef<SVGSVGElement>(null)

  const ley = game.state.ley
  const an = game.ley()
  const pts = an.model.points
  const maxLines = Math.floor(game.stats.get('ley.lines'))

  const commit = useCallback((next: LeyState) => {
    undo.current.push(clone(game.state.ley))
    if (undo.current.length > 80) undo.current.shift()
    redo.current = []
    game.setLey(next)
  }, [])
  const step = useCallback((back: boolean) => {
    const from = back ? undo.current : redo.current
    const to = back ? redo.current : undo.current
    const s = from.pop()
    if (!s) return
    to.push(clone(game.state.ley))
    game.setLey(s)
  }, [])
  const removeLine = useCallback((id: string) => {
    const next = clone(game.state.ley)
    next.lines = next.lines.filter(l => l.id !== id)
    commit(next)
    setSel(null)
    sfx('tap')
  }, [commit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); step(!e.shiftKey) }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); step(false) }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) removeLine(sel)
      else if (e.key.toLowerCase() === 'v') setTool('move')
      else if (e.key.toLowerCase() === 'l') setTool('line')
      else if (e.key === 'Escape') { setSel(null); setDrag(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sel, step, removeLine])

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

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const p = toUnit(e)
    const hit = nodeAt(p)
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    if (tool === 'move' && hit) { setDrag({ node: hit, cur: { x: pts.find(q => q.id === hit)!.x, y: pts.find(q => q.id === hit)!.y } }); return }
    if (tool === 'line') {
      const s = snap(p, ley.lines, pts)
      setDrag({ start: s.p, cur: s.p, kind: s.kind })
      return
    }
    setSel(null)
  }
  const onMove = (e: React.PointerEvent) => {
    const p = toUnit(e)
    if (!drag) { setHoverNode(nodeAt(p)); return }
    if (drag.node) {
      const s = snap(p, ley.lines, [])
      setDrag({ ...drag, cur: clampDisk(s.p), kind: s.kind })
    } else if (drag.start) {
      const s = snap(p, ley.lines, pts)
      setDrag({ ...drag, cur: s.p, kind: s.kind })
    }
  }
  const onUp = () => {
    if (!drag) return
    if (drag.node && drag.cur) {
      const next = clone(ley)
      // Pin every node's current place so later blueprint edits keep the drawing intact.
      for (const q of pts) next.pos[q.id] = next.pos[q.id] ?? { x: q.x, y: q.y }
      next.pos[drag.node] = drag.cur
      commit(next)
      sfx('tap')
    } else if (drag.start && drag.cur && d2(drag.start, drag.cur) > 0.03) {
      const next = clone(ley)
      for (const q of pts) next.pos[q.id] = next.pos[q.id] ?? { x: q.x, y: q.y }
      const id = `l${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
      next.lines.push({ id, a: drag.start, b: drag.cur })
      commit(next)
      sfx('place')
    }
    setDrag(null)
  }

  // Positions shown (a dragged node follows the pointer).
  const shown = pts.map(q => (drag?.node === q.id && drag.cur ? { ...q, x: drag.cur.x, y: drag.cur.y } : q))
  const info = new Map(an.model.lines.map(l => [l.id, l]))
  const labelAt = useMemo(() => placeLabels(
    shown.map(q => ({ id: q.id, x: q.x, y: -q.y })),
    shown.filter(q => q.gen && (an.mul[q.id] ?? 1) > 1.0001).map(q => q.id),
  ), [shown, an])
  /** Lines through the hovered node stay lit; everything else steps back. */
  const hoverLines = useMemo(() => hoverNode ? new Set(an.model.lines.filter(l => l.members.includes(hoverNode)).map(l => l.id)) : null, [hoverNode, an])
  const hoverPeers = useMemo(() => {
    if (!hoverNode) return null
    const peers = new Set<string>([hoverNode])
    for (const l of an.model.lines) if (l.members.includes(hoverNode)) l.members.forEach(m => peers.add(m))
    return peers
  }, [hoverNode, an])
  const crosses = useMemo(() => {
    const out: LeyVec[] = []
    const L = ley.lines
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const c = lineCross(L[i], L[j])
      if (c && Math.hypot(c.x, c.y) <= LIMIT) out.push(c)
    }
    return out
  }, [ley.lines])
  const preview: LeyLine | null = drag?.start && drag.cur && d2(drag.start, drag.cur) > 0.01 ? { id: 'preview', a: drag.start, b: drag.cur } : null
  const seal = game.leySealFactor()
  const namedAll = R.leyNamed.all()
  const unknown = namedAll.filter(n => !n.minor && !game.state.flags[`ley.${n.id}`]).length

  return (
    <div className="ley-view">
      <div className="ley-tools panel">
        <Tip content={<TipBody title={t('ley.tool.move')} body={t('ley.tool.move.help')} />}>
          <button className={`tool ${tool === 'move' ? 'on' : ''}`} onClick={() => setTool('move')}><Icon name="select" /></button>
        </Tip>
        <Tip content={<TipBody title={t('ley.tool.line')} body={t('ley.tool.line.help')} />}>
          <button className={`tool ${tool === 'line' ? 'on' : ''}`} onClick={() => setTool('line')}><Icon name="ley" /></button>
        </Tip>
        <span className="tool-sep" />
        <Tip content={t('studio.undo')}><button className="tool" onClick={() => step(true)} disabled={!undo.current.length}><Icon name="undo" /></button></Tip>
        <Tip content={t('studio.redo')}><button className="tool" onClick={() => step(false)} disabled={!redo.current.length}><Icon name="redo" /></button></Tip>
        <Tip content={<TipBody title={t('ley.tool.delete')} body={t('ley.tool.delete.help')} />}>
          <button className="tool" onClick={() => sel && removeLine(sel)} disabled={!sel}><Icon name="trash" /></button>
        </Tip>
      </div>

      <div className="ley-stage">
        <svg ref={svg} className={`ley-svg tool-${tool}`} viewBox="-1.12 -1.12 2.24 2.24"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => setHoverNode(null)}
          onContextMenu={e => e.preventDefault()}>
          <circle className="ley-disk" r={1} />
          <circle className="ley-ring" r={0.5} />
          {Array.from({ length: 24 }, (_, i) => {
            const a = (i * Math.PI) / 12
            const r0 = i % 2 ? 0.985 : 0.97
            return <line key={i} className="ley-tick" x1={r0 * Math.cos(a)} y1={r0 * Math.sin(a)} x2={Math.cos(a)} y2={Math.sin(a)} />
          })}
          <g transform="scale(1,-1)">
            {ley.lines.map(l => {
              const c = chord(l)
              if (!c) return null
              const li = info.get(l.id)
              const cls = li?.dormant ? 'dormant' : li?.active ? 'active' : 'idle'
              return (
                <g key={l.id} className={`ley-line ${cls} ${sel === l.id ? 'sel' : ''} ${hoverLines && !hoverLines.has(l.id) ? 'dim' : ''}`}
                  onPointerDown={e => { if (tool === 'move' || e.button === 2) { e.stopPropagation(); if (e.button === 2) removeLine(l.id); else setSel(l.id) } }}>
                  <line className="hit" x1={c[0].x} y1={c[0].y} x2={c[1].x} y2={c[1].y} />
                  <line className="vis" x1={c[0].x} y1={c[0].y} x2={c[1].x} y2={c[1].y} />
                </g>
              )
            })}
            {preview && (() => { const c = chord(preview); return c ? <line className="ley-preview" x1={c[0].x} y1={c[0].y} x2={c[1].x} y2={c[1].y} /> : null })()}
            {crosses.map((c, i) => <circle key={i} className="ley-cross" cx={c.x} cy={c.y} r={0.008} />)}
            {drag?.cur && drag.kind && drag.kind !== 'free' && <circle className="ley-snap" cx={drag.cur.x} cy={drag.cur.y} r={0.022} />}
          </g>
          {shown.map(q => {
            const n = game.state.blueprint.nodes.find(x => x.id === q.id)
            const mul = an.mul[q.id] ?? 1
            const design = n?.type === 'sigil' && n.design ? game.state.designs[n.design] : undefined
            const on = (an.model.degree.get(q.id) ?? 0) > 0
            return (
              <g key={q.id} className={`ley-node ${q.gen ? 'gen' : 'aux'} ${on ? 'on' : ''} ${hoverNode === q.id ? 'hover' : ''} ${hoverPeers && !hoverPeers.has(q.id) ? 'dim' : ''}`} transform={`translate(${q.x},${-q.y})`}>
                <circle className="ley-node-ring" r={0.052} />
                {design
                  ? <g className="ley-thumb" transform={`translate(-0.044 -0.044) scale(${0.088 / 40})`}><SigilThumb doc={design.doc} size={40} ward={false} /></g>
                  : <g className="ley-icon" transform={`translate(-0.03 -0.03) scale(${0.06 / 24})`}><Icon name={R.nodes.get(n?.type ?? '')?.icon ?? 'sigil'} size={24} /></g>}
                {q.gen && mul > 1.0001 && labelAt[q.id] && <text className="ley-mul" x={labelAt[q.id].dx} y={labelAt[q.id].dy + 0.012}>{fmtMul(mul)}</text>}
              </g>
            )
          })}
          {hoverNode && (() => { const q = shown.find(x => x.id === hoverNode); return q ? <text className="ley-label" x={q.x} y={-q.y - 0.07}>{nodeLabel(q.id)}</text> : null })()}
        </svg>
      </div>

      <MobileSheet id="ley" peek={<span className="m-peek"><span className="m-peek-title">{t('ley.title')}</span></span>}><aside className="ley-panel panel">
        <div className="panel-title">
          <Icon name="ley" size={15} />
          <span>{t('ley.title')}</span>
          <span className="spacer" />
          <Help title={t('ley.title')}>{t('ley.help')}</Help>
        </div>
        <div className="an-head">
          <Tip content={<TipBody title={t('ley.mean')} body={t('ley.mean.help')} />}>
            <div className="an-big"><span className="mono">{fmtMul(an.mean)}</span></div>
          </Tip>
          <Tip content={<TipBody title={t('ley.seal')} body={t('ley.seal.help')} />}>
            <div className="an-sub mono">{t('ley.seal')} {fmtMul(seal)}</div>
          </Tip>
        </div>
        <div className="an-load">
          <div className="an-load-row">
            <span>{t('ley.lines')}</span>
            <Help title={t('ley.lines')}>{t('ley.lines.help')}</Help>
            <span className="spacer" />
            <span className="mono">{Math.min(ley.lines.length, maxLines)} / {maxLines}</span>
          </div>
          <div className="gauge"><i style={{ width: `${Math.min(1, ley.lines.length / Math.max(1, maxLines)) * 100}%` }} /></div>
          <div className="ley-count mono">{t('ley.active', { n: an.model.active.length })}</div>
        </div>
        <div className="an-lines scroll">
          <div className="an-group">
            <div className="an-eyebrow eyebrow">{t('ley.rules')}</div>
            {R.leyRules.all().map(r => {
              const h = an.hits.find(x => x.rule === r.id)
              return (
                <Tip key={r.id} content={<TipBody title={t(r.nameKey)} body={t(`${r.nameKey}.desc`)} />}>
                  <div className={`an-line ${h ? 'active' : ''}`}>
                    <span className="an-ico"><Icon name={r.icon} size={14} /></span>
                    <span className="an-name">{t(r.nameKey)}</span>
                    {h && <span className="an-note faint">{t('ley.points', { n: h.points })}</span>}
                    <span className="spacer" />
                    <span className="an-val mono">{h ? fmtMul(h.mean) : '—'}</span>
                  </div>
                </Tip>
              )
            })}
          </div>
          <div className="an-group">
            <div className="an-eyebrow eyebrow">{t('ley.named')}</div>
            {namedAll.filter(n => game.state.flags[`ley.${n.id}`]).map(n => {
              const now = an.named.includes(n.id)
              return (
                <Tip key={n.id} content={<TipBody title={t(n.nameKey)} body={n.minor ? curioRewardText(n.minor.reward) : t(`${n.nameKey}.desc`)} flavor={n.flavorKey ? t(n.flavorKey) : undefined} />}>
                  <div className={`an-line named ${now ? 'active' : ''}`}>
                    <span className="an-ico"><Icon name={n.icon} size={14} /></span>
                    <span className="an-name">{t(n.nameKey)}</span>
                    <span className="spacer" />
                    <span className="an-val mono">{now && !n.minor ? fmtMul(n.bonus) : ''}</span>
                  </div>
                </Tip>
              )
            })}
            {unknown > 0 && <div className="an-line hint"><span className="an-ico"><Icon name="junction" size={14} /></span><span className="an-name faint">{t('ley.named.more', { n: unknown })}</span></div>}
          </div>
          <div className="an-group">
            <div className="an-eyebrow eyebrow">{t('ley.nodes')}</div>
            {pts.filter(q => q.gen).map(q => (
              <div key={q.id} className={`an-line ${hoverNode === q.id ? 'focus' : ''} ${(an.mul[q.id] ?? 1) > 1.0001 ? 'active' : ''}`} onMouseEnter={() => setHoverNode(q.id)} onMouseLeave={() => setHoverNode(null)}>
                <span className="an-ico"><Icon name="sigil" size={14} /></span>
                <span className="an-name">{nodeLabel(q.id)}</span>
                <span className="an-note faint">{t('ley.degree', { n: an.model.degree.get(q.id) ?? 0 })}</span>
                <span className="spacer" />
                <span className="an-val mono">{fmtMul(an.mul[q.id] ?? 1)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="ley-foot">
          <button className="btn sm ghost" onClick={() => {
            const next = clone(ley)
            const nodes = game.state.blueprint.nodes
            nodes.forEach((n, i) => { next.pos[n.id] = defaultLeyPos(i, nodes.length) })
            commit(next)
          }}>{t('ley.reset.pos')}</button>
        </div>
      </aside></MobileSheet>
    </div>
  )
}
