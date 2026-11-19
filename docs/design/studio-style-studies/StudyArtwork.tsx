import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { R } from '../../../src/core/registry'
import { t } from '../../../src/i18n'
import { useUI } from '../../../src/ui/store'
import { useStudio } from '../../../src/ui/studio/studioStore'
import { curvesPath } from '../../../src/ui/sigil/render'
import { Icon } from '../../../src/ui/kit/Icon'

// All measures use the editor's own ward radius (1) and camera transform.
function ticks(count: number, inside: number, outside: number) {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * 2 * Math.PI / count
    return `M${inside * Math.cos(angle)},${inside * Math.sin(angle)}L${outside * Math.cos(angle)},${outside * Math.sin(angle)}`
  }).join('')
}

function Astrolabe({ rose }: { rose: string }) {
  return <g className="astrolabe">
    <circle r="1.19" fill="var(--rim-ink)" />
    <circle r="1.179" fill="var(--metal)" />
    <circle r="1.167" fill="url(#rim-lines)" />
    <circle r="1.148" fill="var(--metal)" />
    <circle r="1.073" fill="var(--rim-ink)" />
    <circle r="1.063" fill="var(--plate)" />
    <circle r="1.006" fill="none" stroke="var(--rim-ink)" strokeWidth=".003" />
    <path d={ticks(120, 1.158, 1.171)} fill="none" stroke="var(--rim-ink)" strokeWidth=".002" />
    <path d={ticks(12, 1.148, 1.176)} fill="none" stroke="var(--rim-ink)" strokeWidth=".0045" />
    <path d={rose} fill="url(#petal-lines)" mask="url(#clear-circles)" />
  </g>
}

function Cyanotype() {
  return <g className="cyanotype-plate" fill="none" stroke="var(--plate-rule)" strokeWidth=".0022">
    <circle r="1.176" strokeDasharray=".014 .015" />
    <path d="M-1.245 0H1.245 M0 -1.225V1.225" strokeDasharray=".06 .018 .006 .018" />
    <g className="blue-measure">
      <path d="M.04 1H1.395 M.04 -1H1.395" strokeDasharray=".009 .019" />
      <path d="M1.35 -1V1 M1.32 -1h.065 M1.32 1h.065" />
      <path d="m1.35 -1 .010 .029h-.020z M1.35 1l.010 -.029h-.020z" fill="var(--plate-rule)" />
      <g transform="translate(1.35 0) rotate(90) scale(1 -1)">
        <rect x="-.16" y="-.037" width=".32" height=".064" fill="var(--field)" stroke="none" />
        <text textAnchor="middle" dominantBaseline="central" className="dimension" stroke="none">Ø 2.00</text>
      </g>
    </g>
  </g>
}

function Intaglio({ rose }: { rose: string }) {
  return <g className="intaglio">
    <circle r="1.185" fill="var(--rim-ink)" stroke="var(--metal)" strokeWidth=".003" />
    <circle r="1.167" fill="none" stroke="var(--metal)" strokeWidth=".006" pathLength="360" strokeDasharray="26 4" />
    <circle r="1.066" fill="var(--plate)" />
    <circle r="1.037" fill="none" stroke="var(--field)" strokeWidth=".0016" />
    <circle r="1.013" fill="none" stroke="var(--field)" strokeWidth=".003" />
    <path d={ticks(72, 1.042, 1.06)} fill="none" stroke="var(--field)" strokeWidth=".0026" />
    <path d={rose} fill="url(#petal-lines)" mask="url(#clear-circles)" />
  </g>
}

function AngleLabels({ brass }: { brass: boolean }) {
  const step = brass ? 30 : 90
  return <g className="plate-angles" textAnchor="middle" dominantBaseline="central">
    {Array.from({ length: 360 / step }, (_, i) => {
      const degrees = i * step, radians = degrees * Math.PI / 180
      return <text key={degrees} data-minor={degrees % 90 !== 0}
        transform={`translate(${1.241 * Math.cos(radians)} ${1.241 * Math.sin(radians)}) scale(1 -1)`}>{degrees}°</text>
    })}
  </g>
}

export function StudyArtwork({ finish }: { finish: string }) {
  const view = useUI(s => s.view)
  const epoch = useStudio(s => s.canvasEpoch)
  const doc = useStudio(s => s.doc)
  const id = useStudio(s => s.designId)
  const [camera, setCamera] = useState<{ host: Element; transform: string }>()
  useLayoutEffect(() => {
    if (view !== 'studio') return
    const host = document.querySelector('.studio-canvas')
    const world = host?.querySelector('[data-studio-layer="geometry"] > g')
    if (!host || !world) return
    const sync = () => {
      const transform = world.getAttribute('transform')
      if (transform) setCamera(current => current?.host === host && current.transform === transform ? current : { host, transform })
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(world, { attributes: true, attributeFilter: ['transform'] })
    return () => observer.disconnect()
  }, [view, epoch])
  if (view !== 'studio' || !camera) return null

  const rose = doc.shapes.find(shape => shape.prim === 'rose')
  const rosePath = rose ? curvesPath(R.primitives.must('rose').geom(rose.p).curves) : ''
  const parts = new Map<string, number>()
  for (const shape of doc.shapes) parts.set(shape.prim, (parts.get(shape.prim) ?? 0) + 1)
  const studyId = id ? `D.${id.slice(1).padStart(2, '0')}` : '—'
  const period = finish === 'obsidian' ? .019 : .014
  return createPortal(<>
    <svg className="study-plate" width="100%" height="100%" aria-hidden="true">
      <defs>
        <mask id="clear-circles" maskUnits="userSpaceOnUse" x="-1" y="-1" width="2" height="2">
          <rect x="-1" y="-1" width="2" height="2" fill="white" />
          {doc.shapes.filter(shape => shape.prim === 'circle').map(({ id, p }) =>
            <circle key={id} cx={p.cx} cy={p.cy} r={p.r} fill="black" />)}
        </mask>
        <pattern id="petal-lines" width={period} height={period} patternUnits="userSpaceOnUse" patternTransform={`rotate(${finish === 'obsidian' ? -58 : 34})`}>
          <path d={`M0 0V${period}`} stroke="var(--engraving)" strokeWidth={finish === 'obsidian' ? .009 : .0025} />
        </pattern>
        <pattern id="rim-lines" width=".009" height=".009" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <path d="M0 0V.009" stroke="var(--rim-ink)" strokeWidth=".0028" />
        </pattern>
      </defs>
      <g transform={camera.transform}>
        {finish === 'brass' ? <Astrolabe rose={rosePath} /> : finish === 'cyanotype' ? <Cyanotype /> : <Intaglio rose={rosePath} />}
        <AngleLabels brass={finish === 'brass'} />
      </g>
    </svg>
    <div className="plate-index">
      <span className="plate-kicker" lang="en">// SIGIL INDEX</span>
      <b>{studyId}</b>
      <span>阵图编号</span>
    </div>
    <div className="plate-key">
      <span className="plate-kicker" lang="en">// PRIMITIVES</span>
      <dl>{Array.from(parts, ([key, count]) => {
        const def = R.primitives.must(key)
        return <div key={key}><dt><Icon name={def.icon} size={15} />{t(def.nameKey)}</dt><dd>{count}</dd></div>
      })}</dl>
    </div>
  </>, camera.host)
}
