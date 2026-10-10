import { useState } from 'react'
import type { NodeProps } from '@xyflow/react'
import { game, saveNow } from '../runtime'
import { useTicker, useUI } from '../store'
import { INK_IDS, inkResource, type InkId } from '../../core/ink/types'
import { dyeCost, inkProcessingRate, inkUnlocked, makeInk } from '../../core/ink/progression'
import { t, useLocale } from '../../i18n'
import { SigilThumb } from '../sigil/render'
import { fmt } from '../../core/math/format'
import { ResGlyph } from '../shell/TopBar'
import '../studio/ink.css'

export function InkDeviceNode({ data, selected }: NodeProps) {
  useLocale(); useTicker(3)
  const node = game.state.blueprint.nodes.find(n => n.id === data.nodeId)
  const nf = useUI(s => s.settings.numberFormat), [amount, setAmount] = useState('1')
  if (!node) return null
  const source = node.type === 'ink-source', mixer = node.type === 'ink-mixer'
  const available = INK_IDS.filter((id, i) => (i >= 4) === mixer && inkUnlocked(game, id))
  const configured = INK_IDS[node.cfg?.color ?? (mixer ? 4 : 0)]
  const color: InkId = available.includes(configured) ? configured : available[0] ?? 'fire'
  const n = Number(amount), valid = Number.isFinite(n) && n > 0 && n <= 1e9
  const cost = dyeCost(color, valid ? n : 1)
  return <div className={`bp-node ink-device ${selected ? 'sel' : ''}`} data-guide={`node-${node.type}`}>
    <div className="bpn-head"><span className="bpn-title serif">{t(`node.${node.type}`)}</span></div>
    {source ? <div className="bpn-body ink-device-controls">
      {game.state.inkWorld && <SigilThumb doc={game.state.inkWorld.sourceDoc} size={96} glow />}
      <div className="mono">{fmt(game.rate('ink.raw').mul(60), nf)}/min</div>
      <p className="dim">{t('ink.source.help')}</p>
    </div> : <div className="ink-device-controls nodrag nopan">
      <label>{t('ink.recipe')}<span className="ink-choice"><span className="ink-color-mark" aria-hidden="true"><ResGlyph id={inkResource(color)} size={16} /></span><select className="field" aria-label={t('ink.recipe')} value={color} onChange={e => { game.setNodeCfg(node.id, { color: INK_IDS.indexOf(e.target.value as InkId) }); saveNow() }}>{available.map(id => <option key={id} value={id}>{t(`res.ink.${id}`)}</option>)}</select></span></label>
      {available.length === 0 && <button className="btn sm" onClick={() => useUI.getState().focusCodex('r.ink.fire')}>{t('ink.unlockColor')}</button>}
      <label>{t('ink.amount')}<input className="field mono" aria-label={t('ink.amount')} value={amount} inputMode="decimal" onChange={e => setAmount(e.target.value)} /></label>
      <div className="mono">{t('ink.stock', { n: fmt(game.state.res[inkResource(color)], nf) })}</div>
      {Object.entries(cost).map(([res, value]) => <div key={res} className={`ink-cost mono ${game.state.res[res]?.gte(value) ? '' : 'warn'}`}><ResGlyph id={res} size={13} />{fmt(value, nf)}</div>)}
      <button className="btn sm" disabled={!valid || !inkUnlocked(game, color) || !game.canAfford(cost)} onClick={() => { if (makeInk(game, color, n)) saveNow() }}>{t('ink.make')}</button>
      <label><input type="checkbox" disabled={!available.length} checked={node.cfg?.auto === 1} onChange={e => { game.setNodeCfg(node.id, { auto: e.target.checked ? 1 : 0, color: INK_IDS.indexOf(color) }); saveNow() }} />{t('ink.auto')}</label>
      <div className="mono dim">{t('ink.processing', { n: fmt(inkProcessingRate(game), nf, true) })}</div>
      <p className="dim">{t(mixer ? 'ink.mixer.help' : 'ink.dyer.help')}</p>
    </div>}
  </div>
}
