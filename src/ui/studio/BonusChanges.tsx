import { useEffect, useMemo, useState } from 'react'
import { R } from '../../core/registry'
import { fmtMul } from '../../core/math/format'
import type { AnalysisLine, SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import type { SubInspection } from '../../core/sigil/sub-inspection'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useStudio } from './studioStore'
import { ruleChanges, type RuleChange } from './ruleChanges'
import { changeText } from './changeText'
import { Help } from '../kit/Tip'

function incoming(inspection?: SubInspection) {
  const paths = new Map<number, Set<string>>([[0, new Set()]])
  inspection?.nodes.map((node, i) => ({ node, i })).sort((a, b) => b.node.remaining - a.node.remaining).forEach(({ node, i }) => {
    for (const edge of node.edges) if (edge.target !== undefined) {
      const ids = paths.get(edge.target) ?? new Set<string>()
      for (const id of i === 0 ? [edge.shapeId] : paths.get(i) ?? []) ids.add(id)
      paths.set(edge.target, ids)
    }
  })
  return paths
}
function value(line?: AnalysisLine) {
  if (!line) return '—'
  const count = line.count === undefined ? '' : line.rule === 'gl.junction' && line.value !== undefined
    ? `${line.count}/${line.value}` : String(line.count)
  const factors = [line.mul, line.ampMul, line.tMul].filter((n): n is number => n !== undefined)
  return [count, ...factors.map(n => fmtMul(n))].filter(Boolean).join(' · ') || (line.value === undefined ? '✓' : String(line.value))
}

export function RuleChanges({ before, after, saved, doc, baseline, inspection }: {
  before: SigilAnalysis; after: SigilAnalysis; saved: SigilDoc; doc: SigilDoc
  baseline?: SubInspection; inspection?: SubInspection
}) {
  const locale = useLocale()
  const copy = changeText(locale)
  const [open, setOpen] = useState(false), [pinned, pin] = useState<string>(), [hovered, hover] = useState<string>()
  const groups = useMemo(() => {
    const rows: { key: string; label: string; changes: RuleChange[] }[] = []
    const root = ruleChanges(baseline?.nodes[0]?.lines ?? before.lines, inspection?.nodes[0]?.lines ?? after.lines, saved, doc)
    if (root.length) rows.push({ key: 'root', label: t('studio.sub.root'), changes: root })
    const oldPaths = incoming(baseline), newPaths = incoming(inspection)
    const oldLayers = new Map(baseline?.nodes.slice(1).map((n, i) => [`${n.design}:${n.remaining}`, { n, i: i + 1 }]))
    const newLayers = new Map(inspection?.nodes.slice(1).map((n, i) => [`${n.design}:${n.remaining}`, { n, i: i + 1 }]))
    for (const key of new Set([...oldLayers.keys(), ...newLayers.keys()])) {
      const x = oldLayers.get(key), y = newLayers.get(key), layer = (y ?? x)!.n
      const self = layer.design === inspection?.nodes[0]?.design || layer.design === baseline?.nodes[0]?.design
      const source = game.state.designs[layer.design]?.doc ?? doc
      const changes = ruleChanges(x?.n.lines ?? [], y?.n.lines ?? [], self ? saved : source, self ? doc : source)
      if (!changes.length) continue
      // Nested evidence lives in child coordinates; highlight its containing root references.
      const current = [...(newPaths.get(y?.i ?? -1) ?? [])], oldIds = oldPaths.get(x?.i ?? -1) ?? new Set<string>()
      const old = saved.shapes.filter(s => oldIds.has(s.id))
      rows.push({ key, label: copy.layer(game.state.designs[layer.design]?.name ?? layer.design,
        (inspection?.limit ?? baseline?.limit ?? 0) - layer.remaining),
        changes: changes.map(c => ({ ...c, current: c.after ? current : [], old: c.before ? old : [], points: [], oldPoints: [] })) })
    }
    return rows
  }, [before, after, saved, doc, baseline, inspection, locale])
  const active = open ? pinned ?? hovered : undefined
  useEffect(() => {
    const change = groups.flatMap(g => g.changes.map(c => ({ key: `${g.key}:${c.rule}`, c }))).find(r => r.key === active)?.c
    useStudio.setState({ changeFocus: change && { current: change.current, old: change.old, points: change.points, oldPoints: change.oldPoints } })
    return () => { useStudio.setState({ changeFocus: undefined }) }
  }, [active, groups])
  useEffect(() => { pin(undefined); hover(undefined) }, [doc, saved])
  return <details className="an-delta-details" open={open} onToggle={e => { setOpen(e.currentTarget.open); if (!e.currentTarget.open) { pin(undefined); hover(undefined) } }}>
    <summary>{copy.details} <span className="dim">{groups.reduce((n, g) => n + g.changes.length, 0)}</span> <Help title={copy.details} article="workshop-analysis" section="comparison">{copy.help}</Help></summary>
    {!groups.length && <div className="dim">{copy.noRules}</div>}
    {groups.map(group => <div key={group.key} className="an-delta-group">
      <div className="eyebrow">{group.label}</div>
      {group.changes.map(c => {
        const key = `${group.key}:${c.rule}`
        return <button type="button" className="an-delta-change" key={key} aria-pressed={pinned === key} data-kind={!c.before ? 'added' : !c.after ? 'lost' : 'changed'}
          onPointerEnter={e => { if (e.pointerType === 'mouse') hover(key) }} onPointerLeave={() => hover(undefined)}
          onFocus={() => hover(key)} onBlur={() => hover(undefined)} onClick={() => { pin(pinned === key ? undefined : key); hover(undefined) }}>
          <span>{!c.before ? '+ ' : !c.after ? '− ' : '↔ '}{t(R.rules.get(c.rule)?.nameKey ?? c.rule)}</span>
          <span className="mono">{value(c.before)} → {value(c.after)}{c.before && c.after && value(c.before) === value(c.after) && ` · ${copy.evidence}`}</span>
        </button>
      })}
    </div>)}
  </details>
}
