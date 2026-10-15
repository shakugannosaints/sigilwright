import { useMemo, useState } from 'react'
import Decimal from 'break_eternity.js'
import { fmt, fmtLoad, fmtPct } from '../../core/math/format'
import type { InspectionEdge, InspectionLayer, SubInspection } from '../../core/sigil/sub-inspection'
import { listSeparator, t, useLocale } from '../../i18n'
import { CoreOverlapBreakdown } from './CoreOverlapBreakdown'
import { InkBreakdown } from './InkBreakdown'

type NumberFormat = NonNullable<Parameters<typeof fmt>[1]>
interface Props {
  inspection: SubInspection; pending: boolean; nf: NumberFormat
  name: (id: string) => string; focus: (ids?: string[]) => void
}
function groups(edges: InspectionEdge[]) {
  const result = new Map<string, { edges: InspectionEdge[]; target?: number; stop?: InspectionEdge['stop']; total: Decimal; load: number; area: number }>()
  for (const e of edges) {
    const key = e.target === undefined ? `${e.stop}:${e.did}` : `${e.target}`
    const row = result.get(key) ?? { edges: [], target: e.target, stop: e.stop, total: new Decimal(0), load: 0, area: 0 }
    row.edges.push(e); row.total = row.total.add(e.transferred); row.load += e.load; row.area += e.area; result.set(key, row)
  }
  return [...result.entries()]
}
function Layer({ layer, level, incoming, incomingLoad, incomingArea, highlight, inspection, pending, nf, name, focus }: Props & {
  layer: InspectionLayer; level: number; incoming?: Decimal; incomingLoad?: number; incomingArea?: number; highlight?: string[]
}) {
  useLocale()
  const [page, setPage] = useState(0), rows = useMemo(() => groups(layer.edges), [layer.edges])
  const pages = Math.ceil(rows.length / 12), current = Math.min(page, Math.max(0, pages - 1))
  const refs = layer.references, nest = layer.nest
  return <div className="an-sub-layer" data-layer={level}>
    {!level && <div className="an-sub-heading">{t('studio.sub.root')} · {name(layer.design)}</div>}
    <div className="an-bonus-sources">
      <div><span>{t('studio.sub.localLoad')}</span><span className={`mono ${layer.load > layer.capacity ? 'warn' : ''}`}>{fmtLoad(layer.load, layer.capacity)}</span></div>
      {layer.edges.length > 0 && <div><span>{t('studio.sub.referenceLoad')}</span><span className="mono">{rows.reduce((sum, [, row]) => sum + row.load, 0).toFixed(2)}</span></div>}
      <div><span>{t('studio.sub.localEfficiency')}</span><span className="mono">{fmtPct(layer.eta)}</span></div>
      <div><span>{t('studio.sub.base')}</span><span className="mono">{fmt(layer.total, nf, true)}</span></div>
      {incoming && <div><span>{t('studio.sub.transferred')}</span><span className="mono gold">{fmt(incoming, nf, true)}</span></div>}
      {incomingLoad !== undefined && <div><span>{t('studio.sub.parentLoad')}</span><span className="mono">{incomingLoad.toFixed(2)}</span></div>}
      {incomingArea !== undefined && <div><span>{t('studio.sub.parentArea')}</span><span className="mono">{fmtPct(incomingArea)}</span></div>}
    </div>
    {refs.total > 0 && <button className="an-sub-reference" disabled={pending}
      onPointerEnter={() => { if (!pending) focus(highlight ?? [...layer.edges.map(e => e.shapeId), ...refs.mergedIds]) }}
      onPointerLeave={() => focus()} onFocus={() => { if (!pending) focus(highlight ?? [...layer.edges.map(e => e.shapeId), ...refs.mergedIds]) }}
      onBlur={() => focus()} onClick={() => { if (!pending) focus(highlight ?? [...layer.edges.map(e => e.shapeId), ...refs.mergedIds]) }}>
      {t('studio.sub.references', { total: refs.total, effective: refs.effective, merged: refs.merged })}
      {refs.inactive > 0 && <span className="dim"> · {t('studio.sub.inactive', { n: refs.inactive })}</span>}
    </button>}
    {!level && refs.merged > 0 && <p className="an-sub-note dim">{t('studio.sub.mergedHelp')}</p>}
    {nest.instances > 0 && <p className="an-sub-note">
      {t('studio.sub.nest', { instances: nest.instances, channels: nest.channelHits })}
      <span className="dim"> · {nest.channels.map(e => t(`res.${e}`)).join(listSeparator())}</span>
      {!nest.applied && <span className="dim"> · {t('studio.sub.structureLocked')}</span>}
    </p>}
    {layer.remaining === 0 && <p className="an-sub-note gold">{t('studio.sub.boundary')}</p>}
    {level > 0 && layer.overlap && <CoreOverlapBreakdown overlap={layer.overlap} pending={pending} focus={ids => focus(ids ? highlight : undefined)} />}
    {level > 0 && layer.ink && <InkBreakdown bonuses={layer.ink} pending={pending} nf={nf} focus={ids => focus(ids ? highlight : undefined)} />}
    {rows.slice(current * 12, (current + 1) * 12).map(([key, row]) => {
      if (row.target === undefined) return row.stop === 'depth' ? null : <p key={key} className="an-sub-note dim">{t(`studio.sub.stop.${row.stop}`)}</p>
      return <Branch key={key} inspection={inspection} pending={pending} nf={nf} name={name} focus={focus}
        layer={inspection.nodes[row.target]} level={level + 1} incoming={row.total} incomingLoad={row.load} incomingArea={row.area}
        count={row.edges.length} highlight={highlight ?? row.edges.map(e => e.shapeId)} />
    })}
    {pages > 1 && <div className="an-sub-pages">
      <button className="btn sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('studio.geometry.previousPage')}</button>
      <span className="mono">{current + 1} / {pages}</span>
      <button className="btn sm" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>{t('studio.geometry.nextPage')}</button>
    </div>}
  </div>
}
function Branch(props: Props & { layer: InspectionLayer; level: number; incoming: Decimal; incomingLoad: number; incomingArea: number; count: number; highlight: string[] }) {
  useLocale()
  const [open, setOpen] = useState(false)
  return <details className="an-sub-branch" onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open) }}>
    <summary onPointerEnter={() => { if (!props.pending) props.focus(props.highlight) }} onPointerLeave={() => props.focus()}>
      <span>{t('studio.sub.layer', { n: props.level })} · {props.name(props.layer.design)}</span>
      {props.count > 1 && <span className="dim">{t('studio.sub.placements', { n: props.count })}</span>}
    </summary>
    {open && <Layer {...props} />}
  </details>
}

export function SubarrayBreakdown(props: Props) {
  useLocale()
  const [open, setOpen] = useState(false)
  const { inspection, pending } = props
  return <details className="an-subarray an-bonus-section" data-testid="subarray-breakdown" aria-busy={pending}
    onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open) }}>
    <summary className="eyebrow an-eyebrow">
      {t('studio.sub.title')}
      <span className="an-sub-overview">
        <span>{inspection.self && `${t('studio.sub.containsSelf')} · `}{t('studio.sub.depth', { n: inspection.used })}</span>
        <span className="mono">{t('studio.sub.budget', { n: inspection.limit, used: inspection.used, limit: inspection.limit })}</span>
      </span>
    </summary>
    {pending && <p className="an-sub-note dim">{t('studio.sub.updating')}</p>}
    {open && <>
      <p className="an-sub-note dim">{t('studio.sub.help')}</p>
      <Layer {...props} layer={inspection.nodes[0]} level={0} />
    </>}
  </details>
}
