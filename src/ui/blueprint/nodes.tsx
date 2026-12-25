import { memo, useEffect, useLayoutEffect, useRef, type ComponentProps } from 'react'
import { create } from 'zustand'
import { BaseEdge, EdgeLabelRenderer, Handle as FlowHandle, Position, getBezierPath, useNodeId, useUpdateNodeInternals, type EdgeProps, type NodeProps } from '@xyflow/react'
import { R } from '../../core/registry'
import { ELEMENTS, type ElementId } from '../../core/sigil/types'
import { ELEMENT_COLORS, FUSION_RECIPES } from '../../core/elements'
import { type BPLink, type Flow } from '../../core/graph/types'
import Decimal from 'break_eternity.js'
import { fmt, fmtMul, fmtPct } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useTicker, useUI } from '../store'
import { SigilThumb } from '../sigil/render'
import { Icon } from '../kit/Icon'
import { TermTipBody, Tip, TipBody } from '../kit/Tip'
import { referenceTargetForNode } from '../codex/wikiReference'
import { ResGlyph } from '../shell/TopBar'
import { sfx } from '../audio/sfx'
import { routingCount, routingLimit } from '../../content/economy/nodes'
import { useBlueprintDisplay } from './BlueprintDisplay'

export interface BPData extends Record<string, unknown> { nodeId: string }
/** Canvas owns the edit history; node controls record before changing the graph. */
export const nodeActions = { beforeEdit: () => {} }

const EL_VAR: Record<string, string> = Object.fromEntries(ELEMENTS.map(e => [e, `var(--${e}, ${ELEMENT_COLORS[e]})`]))

export function dominant(f?: Flow): ElementId | undefined {
  if (!f) return undefined
  let best: ElementId | undefined
  let bv = new Decimal(0)
  // Aether is carried in raw units, element channels in flow units.
  const units = game.flowUnit()
  for (const e of ELEMENTS) { const v = new Decimal(f[e]).mul(e === 'aether' ? units.aetherUnit : units.unit); if (v.gt(bv)) { bv = v; best = e } }
  return best
}

// Hold only painted values while the worker catches up. Never expose them to
// graph edits, slot checks, or another save. Keep each flow with its own scale.
function usePaintedValue<T>(id: string, value: T | undefined) {
  const owner = game.state
  const last = useRef<{ owner: typeof owner; id: string; value: T } | undefined>(undefined)
  useLayoutEffect(() => {
    if (value !== undefined) last.current = { owner, id, value }
    else if (last.current?.owner !== owner || last.current.id !== id) last.current = undefined
  }, [owner, id, value])
  return value ?? (last.current?.owner === owner && last.current.id === id ? last.current.value : undefined)
}

function useNode(id: string) {
  useTicker(3)
  const display = useBlueprintDisplay()
  const node = game.state.blueprint.nodes.find(n => n.id === id)
  const flow = display?.nodes.get(id)
  const design = node?.type === 'sigil' ? node.design : undefined
  const analysis = design ? display?.designs[design] ?? game.peekGeometryAnalysis(design) : undefined
  const frame = usePaintedValue(design ?? id, flow && (!design || analysis) ? {
    flow, analysis, doc: design ? game.state.designs[design]?.doc : undefined,
    units: game.flowUnit(), multiplier: display?.multipliers?.[id],
    rate: node?.type === 'condenser' ? game.produceUnit('mana').mul(flow.info.mana ?? 0)
      : node?.type === 'altar' ? game.produceUnit('insight').mul(flow.produce.insight ?? 0)
        .add(game.produceUnit('insight.aether').mul(flow.produce['insight.aether'] ?? 0)) : undefined,
  } : undefined)
  return { node, display, ...frame }
}

const useEdgeUI = create<{ hover?: string; first?: string; trace?: BPLink }>(() => ({}))

export function clearPortTrace() {
  if (useEdgeUI.getState().trace) useEdgeUI.setState({ trace: undefined })
}

function Handle(props: ComponentProps<typeof FlowHandle>) {
  const node = useNodeId()
  const source = props.type === 'source'
  const traced = useEdgeUI(({ trace }) => !!trace && (source
    ? trace.from === node && trace.fromPort === props.id
    : trace.to === node && trace.toPort === props.id))
  return <FlowHandle {...props} data-traced={traced || undefined}
    onPointerEnter={source ? e => {
      if (e.pointerType === 'touch' || e.buttons || useUI.getState().settings.skin !== 'default') return
      const trace = game.state.blueprint.links.find(l => l.from === node && l.fromPort === props.id)
      if (trace) useEdgeUI.setState({ trace })
    } : undefined}
    onPointerLeave={source ? clearPortTrace : undefined}
    onPointerDownCapture={source ? clearPortTrace : undefined} />
}

function Frame({ selected, inactive, kind, guide, children, minHeight, onDoubleClick }: { selected?: boolean; inactive?: boolean; kind: string; guide?: string; children: React.ReactNode; minHeight?: number; onDoubleClick?: () => void }) {
  return <div data-guide={guide} style={minHeight ? { minHeight } : undefined} className={`bp-node ${kind} ${selected ? 'sel' : ''} ${inactive ? 'inactive' : ''}`} onDoubleClick={onDoubleClick}>{children}</div>
}

export const SigilNode = memo(function SigilNode({ data, selected }: NodeProps) {
  useLocale()
  const { nodeId } = data as BPData
  const { node, flow, display, units, doc, analysis, multiplier: previewMultiplier } = useNode(nodeId)
  const nf = useUI(s => s.settings.numberFormat)
  const openStudio = useUI(s => s.openStudio)
  const updateNodeInternals = useUpdateNodeInternals()
  const d = node?.design ? game.state.designs[node.design] : undefined
  const solved = !!d && game.designReady(d.id)
  const a = solved ? analysis : undefined
  const previewReady = solved && !!a && !!flow
  const inputs = new Set<string>(), outputs = new Set<string>()
  if (!previewReady) for (const link of game.state.blueprint.links) {
    if (link.from === nodeId) outputs.add(link.fromPort)
    if (link.to === nodeId) inputs.add(link.toPort)
  }
  const portKey = previewReady ? `ready|${flow.ports.map(p => `${p.dir}:${p.id}`).join(',')}`
    : `held|${[...inputs].join(',')}|${[...outputs].join(',')}`
  useEffect(() => { updateNodeInternals(nodeId) }, [nodeId, portKey, updateNodeInternals])
  if (!node?.design || !d) return null
  if (!a || !flow || !units) {
    const handles = (ids: Set<string>, input: boolean) => [...ids].map((id, index) =>
      <Handle key={id} id={id} type={input ? 'target' : 'source'} position={input ? Position.Left : Position.Right}
        className={`bp-handle ${input ? 'in' : 'out'}`} style={{ top: `${100 * (index + 1) / (ids.size + 1)}%` }} />)
    const minHeight = (1 + Math.max(inputs.size, outputs.size)) * 24
    if (!solved) return (
      <Frame kind="sigil" selected={selected} inactive minHeight={minHeight} onDoubleClick={() => openStudio(d.id)}>
        <div className="bpn-head"><span className="bpn-title serif">{d.name}</span><span className="bpn-kind">{t('studio.solve.unresolved')}</span>
          <Tip content={t('studio.solve.saved')}>
            <span className="nodrag nopan" onDoubleClick={e => e.stopPropagation()}>
              <button className="bpn-toggle" type="button" disabled role="switch" aria-checked={false} aria-label={t('bp.generator.switch', { name: d.name })}><Icon name="power" size={16} /></button>
            </span>
          </Tip>
        </div>
        <div className="bpn-body"><SigilThumb doc={d.doc} size={78} glow={false} />
          <button className="btn sm ghost nodrag nopan" onClick={() => openStudio(d.id)}>{t('studio.solve.open')}</button>
        </div>
        <div className="bpn-inactive">{t('studio.solve.unresolved')}</div>
        {handles(inputs, true)}{handles(outputs, false)}
      </Frame>
    )
    return <Frame kind="sigil" selected={selected} minHeight={minHeight} onDoubleClick={() => openStudio(d.id)}>
      <div className="bpn-head"><span className="bpn-title serif">{d.name}</span><span className="bpn-toggle dim" aria-hidden="true">…</span></div>
      <div className="bpn-body"><SigilThumb doc={d.doc} size={78} glow={false} /><span className="bpn-pending" role="status">{t('analysis.updating')}</span></div>
      {handles(inputs, true)}{handles(outputs, false)}
    </Frame>
  }
  const active = flow?.active !== false
  const ports = flow?.ports ?? []
  const outs = ports.filter(p => p.dir === 'out')
  const ins = ports.filter(p => p.dir === 'in')
  const amp = a.kind === 'amplifier'
  const multiplier = flow?.info.m ?? previewMultiplier
  const enabled = node.cfg?.solveHeld !== 1 && (node.cfg?.disabled !== 1 || a.kind === 'processing')
  const full = !enabled && (!display || display.slotsUsed >= display.slotsMax)
  const separate = node.cfg?.separate === 1
  const wires = game.state.blueprint.links.filter(l => l.from === nodeId)
  const canMerge = !wires.length || (wires.length === ELEMENTS.length && new Set(wires.map(l => `${l.to}:${l.toPort}`)).size === 1)
  const outputHandle = (p: typeof outs[number]) => <Handle key={p.id} id={p.id} type="source" position={Position.Right} className="bp-handle out"
    style={{ borderColor: p.element ? EL_VAR[p.element] : undefined, ['--h-color' as string]: p.element ? EL_VAR[p.element] : 'var(--ley)' }} />
  return (
    <Frame kind={amp ? 'sigil amp' : 'sigil'} guide="node-sigil" selected={selected} inactive={!active || a.kind === 'processing'} onDoubleClick={() => openStudio(node.design)}>
      <div className="bpn-head">
        <span className="bpn-title serif">{d.name}</span>
        <span className={`bpn-kind ${amp ? 'ley' : ''}`}>{t(`studio.kind.${a.kind}`)}</span>
        {(a.kind==='generator' || amp || node.cfg?.solveHeld === 1) && (
          <Tip content={t(full ? 'bp.generator.full' : enabled ? amp ? 'bp.amplifier.turnOff' : 'bp.generator.turnOff' : amp ? 'bp.amplifier.turnOn' : 'bp.generator.turnOn')}>
            <button type="button" className="bpn-toggle nodrag nopan" role="switch" aria-checked={enabled}
              aria-label={t(amp ? 'bp.amplifier.switch' : 'bp.generator.switch', { name: d.name })}
              onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation()
                if (full) { useUI.getState().toast({ tone: 'plain', titleKey: 'bp.generator.full' }); return }
                nodeActions.beforeEdit()
                if (game.setSigilEnabled(nodeId, !enabled)) { saveNow(); sfx('tap') }
              }}><Icon name="power" size={16} /></button>
          </Tip>
        )}
      </div>
      <div className="bpn-body">
        <SigilThumb doc={doc ?? d.doc} analysis={a} size={78} glow={active && a.kind !== 'processing'} />
        <div className="bpn-ports">
          {a.kind === 'processing' ? outs.map(p => <div key={p.id} className="bpn-out"><span className="dim">—</span>{outputHandle(p)}</div>) : amp ? (
            <>
              <div className="bpn-stat"><span className="dim">m</span><span className="mono">{multiplier === undefined ? '…' : fmtMul(multiplier)}</span></div>
              {ELEMENTS.filter(e => new Decimal(flow?.info[`in.${e}`] ?? 0).gt(0) && Number(flow?.info[`m.${e}`] ?? 1) > Number(flow?.info.m ?? 1) * (1 + 1e-10)).map(e =>
                <Tip key={e} content={t('studio.ink.amp.help')}>
                  <div className="bpn-stat" data-amplifier-element={e}>
                    <span className="dim">{t('studio.ink.amp.element', { element: t(`res.${e}`) })}</span><span className="mono">{fmtMul(flow!.info[`m.${e}`], nf)}</span>
                  </div>
                </Tip>)}
              <div className="bpn-stat"><span className="dim">T</span><span className="mono">{fmt(units.unit.mul(flow.info.T ?? 0), nf, true)}/s</span></div>
              {Number(flow?.info.paintFollow ?? 0) > 0 && <div className="bpn-stat"><span className="dim">{t('coating.ampFollow')}</span><span className="mono">+{(Number(flow?.info.paintFollow)*100).toFixed(2)}%</span></div>}
              <div className="gauge thin"><i style={{ width: `${Number(flow?.info.util ?? 0) * 100}%` }} /></div>
              <Tip label={t('stat.amp.chain')} target={{ id: 'amplifier', section: 'progression', term: 'ampChain' }} content={t('bp.amp.chain.help')}>
                <div className="bpn-stat"><span className="dim">{t('stat.amp.chain')}</span>
                  <span className="mono">{Number(flow?.info.chainDepth ?? 1)} / {Number(flow?.info.chainLimit ?? game.stats.get('amp.chain'))}</span></div>
              </Tip>
              <Tip label={t('stat.amp.efficiency')} target={{ id: 'amplifier', section: 'progression', term: 'ampEfficiency' }} content={t('bp.amp.efficiency.help', { d: Number(flow?.info.chainFullDepth ?? game.stats.get('amp.fullDepth')) })}>
                <div className="bpn-stat"><span className="dim">{t('bp.amp.effective')}</span>
                  <span className="mono">{fmtMul(flow?.info.effectiveM ?? 1)}</span></div>
              </Tip>
              <Tip label={t('stat.amp.efficiency')} target={{ id: 'amplifier', section: 'progression', term: 'ampEfficiency' }} content={t('bp.amp.efficiency.help', { d: Number(flow?.info.chainFullDepth ?? game.stats.get('amp.fullDepth')) })}>
                <div className="bpn-stat"><span className="dim">{t('stat.amp.efficiency')}</span>
                  <span className="mono">{Math.round(Number(flow?.info.chainEfficiency ?? game.stats.get('amp.efficiency')) * 100)}%</span></div>
              </Tip>
              {Number(flow?.info.chainFullDepth ?? game.stats.get('amp.fullDepth')) > 3 && <div className="bpn-note">{t('bp.amp.legacy', { n: Number(flow?.info.chainFullDepth ?? game.stats.get('amp.fullDepth')) })}</div>}
              {new Decimal(flow?.info.chainBlocked ?? 0).gt(0) && <div className="bpn-note">{t('bp.amp.chain.blocked')}</div>}
              {separate && outs.map(p => <div key={p.id} className="bpn-out">
                <ResGlyph id={p.element!} size={13} /><span className="mono">{fmt(game.flowTotalD(flow?.out[p.id], units), nf, true)}</span><span className="dim">/s</span>
                {outputHandle(p)}
              </div>)}
            </>
          ) : outs.map(p => {
            const f = flow?.out[p.id]
            return (
              <div key={p.id} className="bpn-out">
                <ResGlyph id={p.element!} size={15} />
                <span className="mono">{fmt(game.flowTotalD(f, units), nf, true)}</span><span className="dim">/s</span>
                {outputHandle(p)}
              </div>
            )
          })}
        </div>
      </div>
      {amp && <Tip content={<TipBody title={t('bp.amp.output')} target={{ id: 'amplifier', section: 'calculation' }} body={t(separate && !canMerge ? 'bp.amp.merge.help' : 'bp.amp.output.help')} />}>
        <button className="btn sm ghost nodrag" disabled={separate && !canMerge} onClick={() => {
          if (game.setAmplifierSeparate(nodeId, !separate)) { saveNow(); sfx('tap') }
        }}>{t(separate ? 'bp.amp.merge' : 'bp.amp.separate')}</button>
      </Tip>}
      {a.kind === 'processing' ? <div className="bpn-inactive">{t('processing.apparatus')}</div> : !active && <div className="bpn-inactive">{t(enabled ? 'bp.slotHint' : 'bp.generator.off')}</div>}
      {ins.map(p => <Handle key={p.id} id={p.id} type="target" position={Position.Left} className="bp-handle in" />)}
      {amp && !separate && outs.map(outputHandle)}
    </Frame>
  )
})

export const CondenserNode = memo(function CondenserNode({ data, selected }: NodeProps) {
  useLocale()
  const { nodeId } = data as BPData
  const { rate } = useNode(nodeId)
  const nf = useUI(s => s.settings.numberFormat)
  const def = R.nodes.must('condenser')
  return (
    <Frame kind="system condenser" guide="node-condenser" selected={selected}>
      <Tip content={<TipBody title={t(def.nameKey)} body={t(def.descKey)} target={referenceTargetForNode(def.id)} />}>
        <div className="bpn-head"><Icon name="condenser" size={15} /><span className="bpn-title serif">{t(def.nameKey)}</span></div>
      </Tip>
      <div className="bpn-sys">
        <ResGlyph id="mana" size={20} />
        <span className="bpn-big mono">{fmt(rate ?? 0, nf, true)}</span><span className="dim">/s</span>
      </div>
      <Handle id="in" type="target" position={Position.Left} className="bp-handle in" />
    </Frame>
  )
})

export const AltarNode = memo(function AltarNode({ data, selected }: NodeProps) {
  useLocale()
  const { nodeId } = data as BPData
  const { flow, rate } = useNode(nodeId)
  const nf = useUI(s => s.settings.numberFormat)
  const def = R.nodes.must('altar')
  const kinds = flow?.info.kinds ?? 0
  return (
    <Frame kind="system altar" guide="node-altar" selected={selected}>
      <Tip content={<TipBody title={t(def.nameKey)} body={t(def.descKey)} target={referenceTargetForNode(def.id)} />}>
        <div className="bpn-head"><Icon name="altar" size={15} /><span className="bpn-title serif">{t(def.nameKey)}</span></div>
      </Tip>
      <div className="bpn-sys">
        <ResGlyph id="insight" size={20} />
        <span className="bpn-big mono">{fmt(rate ?? 0, nf, true)}</span><span className="dim">/s</span>
      </div>
      {Number(kinds) > 1 && <div className="bpn-note mono">{t('bp.altar.kinds', { n: Number(kinds) })}</div>}
      <Handle id="in" type="target" position={Position.Left} className="bp-handle in" />
    </Frame>
  )
})

export const SplitterNode = memo(function SplitterNode({ data, selected }: NodeProps) {
  useLocale()
  const { nodeId } = data as BPData
  const { node, flow, units } = useNode(nodeId)
  const nf = useUI(s => s.settings.numberFormat)
  const updateNodeInternals = useUpdateNodeInternals()
  const portKey = flow?.ports.map(p => p.id).join(',') ?? ''
  useEffect(() => { updateNodeInternals(nodeId) }, [nodeId, portKey, updateNodeInternals])
  if (!node) return null
  const env = game.nodeEnv(node), n = routingCount(node, env)
  const w = Array.from({ length: n }, (_, i) => Math.max(0, node.cfg?.[`w${i + 1}`] ?? 1))
  const sw = w.reduce((a, b) => a + b, 0) || 1
  const def = R.nodes.must('splitter')
  const setW = (i: number, v: number) => { game.setNodeCfg(node.id, { [`w${i + 1}`]: Math.max(0, Math.min(9, v)) }); sfx('tap') }
  return (
    <Frame kind="system splitter" selected={selected}>
      <Tip content={<TipBody title={t(def.nameKey)} body={t(def.descKey)} target={referenceTargetForNode(def.id)} />}>
        <div className="bpn-head"><Icon name="splitter" size={15} /><span className="bpn-title serif">{t(def.nameKey)}</span></div>
      </Tip>
      <div className="bpn-split">
        {w.map((x, i) => (
          <div key={i} className="bpn-split-row nodrag">
            <button className="btn sm icon ghost" onClick={() => setW(i, x - 1)}>−</button>
            <span className="mono">{x}</span>
            <button className="btn sm icon ghost" onClick={() => setW(i, x + 1)}>+</button>
            <span className="mono dim">{fmtPct(x / sw)}</span>
            <span className="mono">{fmt(game.flowTotalD(flow?.out[`o${i + 1}`], units), nf, true)}/s</span>
          </div>
        ))}
        <RoutingControls nodeId={node.id} n={n} max={routingLimit(env)} />
      </div>
      <Handle id="in" type="target" position={Position.Left} className="bp-handle in" />
      {w.map((_, i) => <Handle key={i} id={`o${i + 1}`} type="source" position={Position.Right} className="bp-handle out" style={{ top: `${44 + i * 33}px` }} />)}
    </Frame>
  )
})

function RoutingControls({ nodeId, n, max }: { nodeId: string; n: number; max: number }) {
  useLocale()
  const connected = game.state.blueprint.links.some(l => l.from === nodeId && l.fromPort === `o${n}`)
  return <div className="nodrag">
    <Tip content={connected ? t('bp.routing.disconnect') : undefined}><button className="btn sm ghost" disabled={n <= 2 || connected} onClick={() => game.setNodeCfg(nodeId, { n: n - 1 })}>−</button></Tip>
    <span className="mono"> {n} {t('bp.splitter.port')} </span>
    <button className="btn sm ghost" disabled={n >= max} onClick={() => game.setNodeCfg(nodeId, { n: n + 1 })}>+</button>
  </div>
}

export const MergerNode = memo(function MergerNode({ data, selected }: NodeProps) {
  useLocale()
  const { nodeId } = data as BPData
  const { node, flow, units } = useNode(nodeId)
  const nf = useUI(s => s.settings.numberFormat)
  const updateNodeInternals = useUpdateNodeInternals()
  const portKey = flow?.ports.map(p => p.id).join(',') ?? ''
  useEffect(() => { updateNodeInternals(nodeId) }, [nodeId, portKey, updateNodeInternals])
  if (!node) return null
  const def = R.nodes.must('merger'), separate = node.cfg?.separate === 1
  const ports = def.ports({ ...node, cfg: { ...node.cfg, separate: 1 } }, game.nodeEnv(node)).filter(p => p.dir === 'out')
  const wires = game.state.blueprint.links.filter(l => l.from === nodeId)
  const canMerge = !wires.length || (wires.length === ports.length && new Set(wires.map(l => l.fromPort)).size === ports.length
    && new Set(wires.map(l => `${l.to}:${l.toPort}`)).size === 1)
  return <Frame kind="system splitter" selected={selected}>
    <Tip content={<TipBody title={t(def.nameKey)} body={t(def.descKey)} target={referenceTargetForNode(def.id)} />}><div className="bpn-head"><Icon name={def.icon} size={15} /><span className="bpn-title serif">{t(def.nameKey)}</span></div></Tip>
    <div className="bpn-split">
      <Tip label={t('node.merger')} target={referenceTargetForNode('merger')} content={t(separate && !canMerge ? 'bp.merger.merge.help' : 'bp.merger.output.help')}>
        <button className="btn sm ghost nodrag" disabled={separate && !canMerge} onClick={() => {
          if (game.setMergerSeparate(nodeId, !separate)) { saveNow(); sfx('tap') }
        }}>{t(separate ? 'bp.merger.merge' : 'bp.merger.separate')}</button>
      </Tip>
      {separate ? ports.map((p, i) => <div className="bpn-split-row bpn-merge-row" key={p.id}>
        <ResGlyph id={p.id} size={14} /><span className="mono">{fmt(game.flowTotalD(flow?.out[p.id], units), nf, true)}/s</span>
        <Handle id={p.id} type="source" position={Position.Right} className="bp-handle out" style={{ top: `${74 + i * 33}px`, borderColor: EL_VAR[p.id], ['--h-color' as string]: EL_VAR[p.id] }} />
      </div>) : <div className="bpn-split-row bpn-merge-row"><span className="mono">{fmt(game.flowTotalD(flow?.out.out, units), nf, true)}/s</span></div>}
    </div>
    <Handle id="in" type="target" position={Position.Left} className="bp-handle in" />
    {!separate && <Handle id="out" type="source" position={Position.Right} className="bp-handle out" />}
  </Frame>
})

export const FusionNode = memo(function FusionNode({ data, selected }: NodeProps) {
  useLocale()
  const { nodeId } = data as BPData
  const { node, flow, units } = useNode(nodeId)
  const nf = useUI(s => s.settings.numberFormat)
  if (!node) return null
  const def = R.nodes.must('fusion')
  const recipes=FUSION_RECIPES.map((entry,index)=>({...entry,index})).filter(r=>!r.research||game.hasResearch(r.research))
  const configured=Math.max(0,Math.min(FUSION_RECIPES.length-1,Math.floor(node.cfg?.recipe??0)))
  const selectedRecipe={...FUSION_RECIPES[configured],index:configured}
  const locked=selectedRecipe.research&&!game.hasResearch(selectedRecipe.research)
  const idx=selectedRecipe.index,recipe=selectedRecipe.product
  const products=[...new Set(recipes.map(r=>r.product))]
  const variants=recipes.filter(r=>r.product===recipe)
  const recipeText=(r:typeof selectedRecipe)=>r.ingredients.map(x=>t('res.'+x.element)).join(' + ')+' → '+t('res.'+r.product)
  return (
    <Frame kind="system fusion" selected={selected}>
      <Tip content={<TipBody title={t(def.nameKey)} body={t(def.descKey)} target={referenceTargetForNode(def.id)} />}>
        <div className="bpn-head"><Icon name="fusion" size={15} /><span className="bpn-title serif">{t(def.nameKey)}</span></div>
      </Tip>
      <div className="bpn-recipes nodrag">
        {products.map(e => (
          <Tip key={e} content={<TermTipBody id={e} facts={recipeText(recipes.find(r=>r.product===e)!)} />}>
            <button className={`bpn-recipe ${e === recipe ? 'on' : ''}`} onClick={() => { game.setNodeCfg(node.id, { recipe: recipes.find(r=>r.product===e)!.index }); sfx('tap') }}><ResGlyph id={e} size={14} /></button>
          </Tip>
        ))}
      </div>
      {locked&&<small className="dim">{t('bp.fusion.licence',{research:t(R.research.must(selectedRecipe.research!).nameKey)})}</small>}
      {variants.length>1&&<select className="nodrag" aria-label={t('node.fusion')} value={idx} onChange={e=>game.setNodeCfg(node.id,{recipe:Number(e.target.value)})}>
        {variants.map(r=><option key={r.id} value={r.index}>{recipeText(r)}</option>)}
      </select>}
      <div className="bpn-fuse mono">
        {selectedRecipe.ingredients.map((x,i)=><span key={x.element}>{i>0&&<span className="dim">+</span>}<ResGlyph id={x.element} size={14}/></span>)}<span className="dim">→</span><ResGlyph id={recipe} size={15} />
        <span>{fmt(units?.unit.mul(flow?.info.made ?? 0) ?? 0, nf, true)}</span><span className="dim">/s</span>
      </div>
      <Handle id="in" type="target" position={Position.Left} className="bp-handle in" />
      <Handle id="out" type="source" position={Position.Right} className="bp-handle out" style={{ ['--h-color' as string]: EL_VAR[recipe], borderColor: EL_VAR[recipe] }} />
    </Frame>
  )
})

export const nodeTypes = { sigil: SigilNode, condenser: CondenserNode, altar: AltarNode, splitter: SplitterNode, merger: MergerNode, fusion: FusionNode }

// ── Edge hover + cut ─────────────────────────────────────────────
/** Game flag set once the player's first link carries energy. */
export const DEPLOY_FLAG = 'fx.deploy'
/** Links made this session that may carry the first-deploy light. */
export const deployFx = { armed: new Set<string>(), arriveMs: 1300 }

/** Asks the top bar to lift a resource figure once (first deploy). */
export function bumpResource(ids: string[]): void {
  window.dispatchEvent(new CustomEvent('sw:bump', { detail: ids }))
}
let leaveTimer = 0
export const edgeHover = {
  enter(id: string) { window.clearTimeout(leaveTimer); if (useEdgeUI.getState().hover !== id) useEdgeUI.setState({ hover: id }) },
  leave(id: string) {
    window.clearTimeout(leaveTimer)
    leaveTimer = window.setTimeout(() => { if (useEdgeUI.getState().hover === id) useEdgeUI.setState({ hover: undefined }) }, 280)
  },
}
/** Set by the blueprint canvas so edge controls share its undo stack. */
export const edgeActions = { cut: (_id: string) => {} }

export function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected }: EdgeProps) {
  useLocale()
  useTicker(2)
  const nf = useUI(s => s.settings.numberFormat)
  const reduce = useUI(s => s.settings.reduceMotion)
  const hover = useEdgeUI(s => s.hover === id)
  const traced = useEdgeUI(s => s.trace?.id === id)
  const show = hover || !!selected
  const f = useBlueprintDisplay()?.links.get(id)
  const painted = usePaintedValue(id, f && { total: game.flowTotalD(f), el: dominant(f) })
  const total = painted?.total ?? new Decimal(0)
  const lg = total.gt(0) ? total.add(1).log10().toNumber() : 0
  const el = painted?.el
  const color = el ? EL_VAR[el] : 'var(--gold)'
  const [path, lx, ly] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.35 })
  const first = useEdgeUI(s => s.first === id)
  const live = total.gt(0)
  useEffect(() => {
    if (!live || !deployFx.armed.has(id) || game.state.flags[DEPLOY_FLAG]) return
    game.state.flags[DEPLOY_FLAG] = 1
    deployFx.armed.clear()
    const ids = [...(el ? [el] : []), 'mana']
    if (reduce) { bumpResource(ids); return }
    useEdgeUI.setState({ first: id })
    const a = window.setTimeout(() => bumpResource(ids), deployFx.arriveMs)
    const b = window.setTimeout(() => { if (useEdgeUI.getState().first === id) useEdgeUI.setState({ first: undefined }) }, deployFx.arriveMs + 700)
    return () => { window.clearTimeout(a); window.clearTimeout(b) }
  }, [live])
  const width = live ? Math.min(3, 1 + lg * 0.45) : 1
  const speed = Math.max(0.6, 3.2 - lg * 0.5)
  return (
    <>
      <BaseEdge id={id} path={path} className={traced ? 'bp-edge-traced' : undefined} interactionWidth={24} style={{ stroke: color, strokeOpacity: show ? 0.95 : 0.45, strokeWidth: width }} />
      {live && !reduce && <path d={path} className="bp-edge-flow" style={{ stroke: color, animationDuration: `${speed}s`, animationTimingFunction: `steps(${Math.max(6, Math.round(speed * 20))})` }} />}
      {first && !reduce && <path d={path} pathLength={1} className="bp-edge-first" style={{ animationDuration: `${deployFx.arriveMs}ms` }} />}
      <EdgeLabelRenderer>
        <div className={`bp-edge-ctl nodrag nopan ${show ? 'show' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          onPointerEnter={() => edgeHover.enter(id)} onPointerLeave={() => edgeHover.leave(id)}>
          <span className="bp-edge-rate mono">{fmt(total, nf, true)}/s</span>
          <Tip content={<>{t('bp.edge.cut')} <span className="kbd">{t('bp.edge.cut.keys')}</span></>}>
            <button className="bp-edge-cut" onClick={e => { e.stopPropagation(); edgeActions.cut(id) }}><Icon name="cut" size={13} /></button>
          </Tip>
        </div>
      </EdgeLabelRenderer>
    </>
  )
}

export const edgeTypes = { flow: FlowEdge }
