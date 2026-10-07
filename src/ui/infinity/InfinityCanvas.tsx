import { useRef, type PointerEvent } from 'react'
import { t } from '../../i18n'
import { exchangeColor, type InfinityAnalysis } from '../../core/infinity/analysis'
import type { InfinityProgram, InkColor } from '../../core/infinity/model'
import { R } from '../../core/registry'
import { FadedPath } from '../sigil/render'

export const INK_COLORS: Record<InkColor, string> = { gold: '#e8c47a', blue: '#7ec9ff', red: '#f18a94' }
const point = (i: number, n: number, radius: number) => [Math.cos(i * Math.PI * 2 / n - Math.PI / 2) * radius, Math.sin(i * Math.PI * 2 / n - Math.PI / 2) * radius]

export function InfinityCanvas({ program, analysis, moduleId, selected, depth, onSelect, onMove, onPaint, paint, readOnly = false }: {
  program: InfinityProgram; analysis: InfinityAnalysis; moduleId: string; selected?: string; depth: number
  onSelect(id: string): void; onMove(id: string, x: number, y: number): void; onPaint(index: number): void; paint: InkColor; readOnly?: boolean
}) {
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ id: string; x: number; y: number; px: number; py: number } | null>(null)
  let budget = 420
  const render = (id: string, level: number, swap = false) => {
    const m = program.modules.find(x => x.id === id)
    if (!m || --budget < 0) return null
    const n = m.colors.length
    return <g>
      <circle r=".98" className="inf-boundary" />
      <circle r=".84" className="inf-guide-ring" />
      {m.drawing?.map((shape, i) => <FadedPath key={`native-${i}`} curves={R.primitives.must(shape.prim).geom(shape.p).curves}
        transform="scale(1,-1)" stroke="#e8c47a" fill="none" strokeWidth={.8} vectorEffect="non-scaling-stroke" opacity={.65} />)}
      {m.colors.map((color, i) => {
        const [x, y] = point(i, n, .85), [ax, ay] = point(i - .18, n, .73), [bx, by] = point(i + .18, n, .73)
        return <g key={i} style={{ color: INK_COLORS[exchangeColor(color, swap)] }}>
          <path d={`M${x},${y}L${ax},${ay}L${bx},${by}Z`} className="inf-petal" />
          <circle cx={x} cy={y} r=".065" className="inf-petal" />
          {level === 0 && !readOnly && <circle cx={x} cy={y} r=".1" className="inf-paint-target" role="button" tabIndex={0}
            aria-label={t('infinity.paintPetal', { n: i + 1, color: t(`infinity.color.${paint}`) })}
            onClick={() => onPaint(i)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPaint(i) } }} />}
        </g>
      })}
      {m.portals.map(p => {
        const check = analysis.portals.find(e => e.module === id && e.portal.id === p.id)
        const tint = check?.live ? INK_COLORS[exchangeColor(p.color, swap)] : '#a88584'
        return <g key={p.id} transform={`translate(${p.x} ${p.y})`} style={{ color: tint }}>
          <circle r={p.scale} className={`inf-portal ${check?.live ? 'live' : 'dim'} ${level === 0 && selected === p.id ? 'selected' : ''}`} />
          {level < depth && budget > 0 && <g opacity={check?.live ? .85 : .3} transform={`scale(${p.scale}) rotate(${p.rotation}) scale(${p.mirror ? -1 : 1} 1)`}>
            {render(p.target, level + 1, swap !== p.swap)}
          </g>}
          {level === 0 && !readOnly && <>
            <text y={p.scale + .085} className="inf-portal-label" textAnchor="middle">{p.id} → {p.target}</text>
            <circle r={p.scale} className="inf-drag-target" role="button" tabIndex={0} aria-label={t('infinity.selectPortal', { id: p.id })}
              onPointerDown={e => {
                onSelect(p.id)
                const pos = coordinate(e)
                if (!pos) return
                drag.current = { id: p.id, x: p.x, y: p.y, px: pos.x, py: pos.y }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={e => {
                const d = drag.current, pos = coordinate(e)
                if (d && pos) onMove(d.id, Math.max(-.85, Math.min(.85, d.x + pos.x - d.px)), Math.max(-.85, Math.min(.85, d.y + pos.y - d.py)))
              }}
              onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(p.id) } }} />
          </>}
        </g>
      })}
    </g>
  }
  function coordinate(e: PointerEvent<SVGCircleElement>) {
    const matrix = svg.current?.getScreenCTM()
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : undefined
  }
  return <svg ref={svg} className="inf-canvas" viewBox="-1.18 -1.18 2.36 2.36" aria-label={t('infinity.canvas')}>
    <defs><radialGradient id="inf-light"><stop stopColor="#253552" stopOpacity=".5" /><stop offset="1" stopColor="#0b0e1a" stopOpacity="0" /></radialGradient></defs>
    <circle r="1.17" fill="url(#inf-light)" />
    <path d="M-1.12,0H1.12M0,-1.12V1.12" className="inf-axes" />
    {render(moduleId, 0)}
  </svg>
}
