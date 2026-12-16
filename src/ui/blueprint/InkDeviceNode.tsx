import { designOptions } from '../DesignFolders'
import { useEffect, useState } from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { game, saveNow } from '../runtime'
import { useTicker, useUI } from '../store'
import { INK_IDS, inkResource, type InkId } from '../../core/ink/types'
import { inkUnlocked } from '../../core/ink/progression'
import { dyeCost, queueInk } from '../../core/ink/production'
import { t, useLocale } from '../../i18n'
import { SigilThumb } from '../sigil/render'
import { fmt, fmtMul } from '../../core/math/format'
import { useStudio } from '../studio/studioStore'
import { ResGlyph } from '../shell/TopBar'
import { Help } from '../kit/Tip'
import { explanationSummary } from '../codex/wikiReference'
import '../studio/ink.css'
import { useLibrarySummaries } from './useLibrarySummaries'
import { useBlueprintDisplay } from './BlueprintDisplay'

export function InkDeviceNode({ data, selected }: NodeProps) {
  useLocale(); useTicker(3)
  const display = useBlueprintDisplay()
  const node = game.state.blueprint.nodes.find(n => n.id === data.nodeId)
  const [choosingProcessing, setChoosingProcessing] = useState(false)
  const summaries = useLibrarySummaries(game, !!node && node.type !== 'ink-source' && game.hasResearch('r.ink.processing'), choosingProcessing ? undefined : node?.design ? [node.design] : [])
  const nf = useUI(s => s.settings.numberFormat), [amount, setAmount] = useState('1')
  const updateInternals = useUpdateNodeInternals()
  const portKey = `${node?.type}:${node?.cfg?.color}`
  useEffect(() => { if (node) updateInternals(node.id) }, [node?.id, portKey, updateInternals])
  if (!node) return null
  const source = node.type === 'ink-source', mixer = node.type === 'ink-mixer'
  const available = INK_IDS.filter((id, i) => (i >= 4) === mixer && inkUnlocked(game, id))
  const configured = INK_IDS[node.cfg?.color ?? (mixer ? 4 : 0)]
  const color: InkId = available.includes(configured) ? configured : available[0] ?? 'fire'
  const n = Number(amount), valid = Number.isFinite(n) && n > 0 && n <= 1e9
  const status = display?.devices?.[node.id], queued = node.cfg?.queued ?? 0
  const cost = status ? dyeCost(color, valid ? n : 1, status.processingYield) : {}
  const limiter = status?.limitedBy
  const limitText = !status ? t('analysis.updating') : limiter === 'idle' ? t('ink.limit.idle') : limiter === 'locked' ? t('ink.limit.locked')
    : limiter === 'element' ? t('ink.limit.element', { name: t(`res.${color}`) })
    : limiter === 'processing' ? t('processing.limit') : limiter ? t('ink.limit.material', { name: t(`res.${limiter}`) }) : t('ink.limit.running')
  return <div className={`bp-node ink-device ${selected ? 'sel' : ''}`} data-guide={`node-${node.type}`} data-ink-source={source || undefined}>
    <div className="bpn-head"><span className="bpn-title serif">{t(`node.${node.type}`)}</span>
      <span className="nodrag nopan"><Help title={t(`node.${node.type}`)} article="ink-production">{t(source ? 'ink.source.help' : mixer ? 'ink.mixer.help' : 'ink.dyer.help')}</Help></span>
    </div>
    <Handle id="in" type="target" position={Position.Left} className="bp-handle in" />
    {source ? <div className="bpn-body ink-device-controls">
      {game.state.inkWorld && <SigilThumb doc={game.state.inkWorld.sourceDoc} size={96} glow />}
      <div className="ink-device-stat"><span>{t('ink.feed')}</span><span className="mono">{fmt(status?.feed ?? 0, nf, true)}/s</span></div>
      <div className="ink-device-stat"><span>{t('ink.output')}</span><span className="mono">{fmt(status?.rate.mul(60) ?? 0, nf, true)}/min</span></div>
    </div> : <div className="ink-device-controls nodrag nopan">
      <label className="ink-device-recipe">{t('ink.recipe')}<span className="ink-choice"><span className="ink-color-mark" aria-hidden="true"><ResGlyph id={inkResource(color)} size={16} /></span><select className="field" aria-label={t('ink.recipe')} value={color} onChange={e => { game.setNodeCfg(node.id, { color: INK_IDS.indexOf(e.target.value as InkId) }); saveNow() }}>{available.map(id => <option key={id} value={id}>{t(`res.ink.${id}`)}</option>)}</select></span></label>
      {available.length === 0 && <button className="btn sm" onClick={() => useUI.getState().focusCodex('r.ink.fire')}>{t('ink.unlockColor')}</button>}
      {game.hasResearch('r.ink.processing') && <div className="ink-processing-choice" onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) setChoosingProcessing(false)
      }}>
        <label className="ink-device-recipe"><span className="ink-help-label">{t('processing.design')}<Help title={t('processing.design')} article="ink-processing">{t('processing.help')}</Help></span><select className="field" aria-label={t('processing.design')} value={node.design ?? ''}
          onFocus={() => setChoosingProcessing(true)}
          onChange={e => { if (game.setInkProcessingDesign(node.id, e.target.value || undefined)) saveNow() }}>
          <option value="">{t('processing.builtin')}</option>
          {designOptions(game.state.designOrder.filter(id=>summaries.cache.current(game,id)?.kind==='processing'||id===node.design), id => <option key={id} value={id} disabled={!game.designReady(id)||summaries.cache.current(game,id)?.kind!=='processing'}>{game.state.designs[id].name}</option>)}
        </select></label>
        {choosingProcessing && summaries.pending && <span className="dim" role="status">{t('analysis.updating')}</span>}
        {choosingProcessing && summaries.error && <button className="btn sm" onClick={summaries.retry}>{t('ui.text.9439b96d51')}</button>}
        {node.design && game.state.designs[node.design] && <>
          <SigilThumb doc={game.state.designs[node.design].doc} size={78} glow />
          <div className="ink-device-stat"><span>{t('processing.factor')}<Help title={t('processing.factor')} article="ink-processing">{t('processing.factor.help')}</Help></span><span className="mono" data-device-processing-factor>{fmtMul(status?.processingFactor ?? 0, nf)}</span></div>
          <div className="ink-device-stat"><span>{t('processing.yield')}<Help title={t('processing.yield')} article="ink-processing">{t('processing.yield.help')}</Help></span><span className="mono" data-device-processing-yield>{fmtMul(status?.processingYield ?? 1, nf)}</span></div>
          <button className="btn sm ghost" onClick={() => { useUI.getState().openStudio(node.design); useStudio.getState().set({ processingRecipe: color }) }}>{t('processing.edit')}</button>
        </>}
      </div>}
      <div className="ink-device-stat"><span><ResGlyph id={color} size={13} /> {t('ink.feed')}</span><span className="mono">{fmt(status?.feed ?? 0, nf, true)}/s</span></div>
      <div className="ink-device-stat"><span>{t('ink.output')}</span><span className="mono">{fmt(status?.rate.mul(60) ?? 0, nf, true)}/min</span></div>
      <div className="mono dim">{t('ink.processing', { n: fmt(status?.capacity.mul(60) ?? 0, nf, true) })}</div>
      <div className={`ink-device-limit ink-help-label ${limiter && limiter !== 'idle' ? 'warn' : 'dim'}`} role="status"><span>{limiter === 'processing' ? explanationSummary(limitText) : limitText}</span>{limiter === 'processing' && <Help title={t('processing.design')} article="ink-processing">{limitText}</Help>}</div>
      <label>{t('ink.batch')}<input className="field mono" aria-label={t('ink.batch')} value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></label>
      <div className="mono">{t('ink.stock', { n: fmt(game.state.res[inkResource(color)], nf) })}</div>
      {Object.entries(cost).map(([res, value]) => <div key={res} className={`ink-cost mono ${game.state.res[res]?.gte(value) ? '' : 'warn'}`}><ResGlyph id={res} size={13} />{fmt(value, nf)}</div>)}
      <button className="btn sm" disabled={!status || !valid || !inkUnlocked(game, color) || node.cfg?.auto === 1} onClick={() => { if (queueInk(game, node.id, n)) saveNow() }}>{t('ink.make')}</button>
      {queued > 0 && <div className="ink-device-stat"><span>{t('ink.queue', { n: fmt(queued, nf) })}</span><button className="btn sm ghost" onClick={() => { game.setNodeCfg(node.id, { queued: 0 }); saveNow() }}>{t('ink.cancel')}</button></div>}
      <label><input type="checkbox" disabled={!available.length} checked={node.cfg?.auto === 1} onChange={e => { game.setNodeCfg(node.id, { auto: e.target.checked ? 1 : 0, queued: 0, color: INK_IDS.indexOf(color) }); saveNow() }} />{t('ink.auto')}</label>
    </div>}
  </div>
}
