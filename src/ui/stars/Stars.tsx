import { R } from '../../core/registry'
import { fmt } from '../../core/math/format'
import Decimal from 'break_eternity.js'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Help, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { ResGlyph } from '../shell/TopBar'
import { sfx } from '../audio/sfx'
import { BAL } from '../../content/economy/balance'

const W = 1000, H = 600
const FAR = [[880, 70], [925, 110], [905, 160], [955, 150], [940, 60], [870, 130], [980, 95]]

function ReforgePanel() {
  useTicker(4)
  const nf = useUI(s => s.settings.numberFormat)
  const setModal = useUI(s => s.setModal)
  const s = game.state
  const gain = game.reforgeGain()
  const can = game.canReforge()
  const total = s.run.manaTotal
  const threshold = new Decimal(BAL.reforge.threshold)
  const progress = Math.min(1, total.max(1).log10().toNumber() / threshold.log10().toNumber())
  // Mana needed for the next whole stardust.
  const mul = game.stats.get('stardust.mul')
  const nextAt = new Decimal(gain.div(mul).floor().add(1).pow(2).mul(BAL.reforge.div)).max(threshold)
  return (
    <div className="reforge panel">
      <div className="rf-head">
        <Icon name="reforge" size={18} />
        <span className="serif rf-title">{t('reforge.name')}</span>
        <span className="spacer" />
        <Help title={t('reforge.name')}>{t('reforge.help')}</Help>
      </div>
      <div className="rf-body">
        <div className="rf-col">
          <span className="eyebrow">{t('reforge.runMana')}</span>
          <span className="mono rf-num"><ResGlyph id="mana" size={16} />{fmt(total, nf)}</span>
          {!can && <div className="gauge thin"><i style={{ width: `${progress * 100}%` }} /></div>}
          {!can && <span className="dim mono rf-sub">{t('reforge.goal', { n: fmt(threshold, nf) })}</span>}
          {can && <span className="dim mono rf-sub">{t('reforge.next', { n: fmt(nextAt, nf) })}</span>}
        </div>
        <div className="rf-col right">
          <span className="eyebrow">{t('reforge.gain')}</span>
          <span className="mono rf-num gold"><ResGlyph id="stardust" size={16} />+{fmt(gain, nf)}</span>
          <button data-guide="reforge-go" className="btn primary" disabled={!can} onClick={() => setModal({
            kind: 'confirm', titleKey: 'reforge.confirm.title', bodyKey: 'reforge.confirm.body', params: { n: fmt(gain, nf) }, confirmKey: 'reforge.confirm.go',
            onConfirm: () => { game.reforge(); sfx('reforge') },
          })}>{t('reforge.do')}</button>
        </div>
      </div>
    </div>
  )
}

export function Stars() {
  useGameChange()
  useTicker(2)
  const nf = useUI(s => s.settings.numberFormat)
  const s = game.state
  const all = R.stars.all()
  const lit = new Set(s.stars)
  const allLit = all.every(x => lit.has(x.id))
  return (
    <div className="view stars">
      <div className="st-chart">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="st-svg">
          <g className="st-grid">
            {[120, 220, 320, 420].map(r => <circle key={r} cx={500} cy={560} r={r} />)}
            {Array.from({ length: 9 }, (_, i) => {
              const a = Math.PI + (i * Math.PI) / 8
              return <line key={i} x1={500} y1={560} x2={500 + 470 * Math.cos(a)} y2={560 + 470 * Math.sin(a)} />
            })}
          </g>
          <g className="st-far">
            {FAR.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.6} />)}
            {[[0, 1], [1, 2], [1, 3], [0, 4], [2, 5], [3, 6]].map(([a, b], i) => <line key={i} x1={FAR[a][0]} y1={FAR[a][1]} x2={FAR[b][0]} y2={FAR[b][1]} />)}
          </g>
          {all.flatMap(st => st.requires.map(q => {
            const a = R.stars.must(q)
            return <line key={`${q}-${st.id}`} x1={a.x} y1={a.y} x2={st.x} y2={st.y} className={`st-link ${lit.has(q) && lit.has(st.id) ? 'on' : lit.has(q) ? 'half' : ''}`} />
          }))}
          {all.map(st => {
            const on = lit.has(st.id)
            const ready = game.starReady(st.id)
            const afford = ready && s.res.stardust.gte(st.cost)
            return (
              <Tip key={st.id} content={() => <TipBody title={t(st.nameKey)} body={t(st.descKey)}
                extra={!on ? <div className="mono" style={{ marginTop: 6 }}><ResGlyph id="stardust" size={12} /> {st.cost}</div> : undefined} />}>
                <g data-guide={`star-${st.id}`} className={`st-star ${on ? 'on' : ready ? (afford ? 'ready afford' : 'ready') : 'locked'}`}
                  onClick={() => { if (game.lightStar(st.id)) sfx('star') }}>
                  <circle cx={st.x} cy={st.y} r={22} className="st-hit" />
                  {on && <circle cx={st.x} cy={st.y} r={11} className="st-halo" />}
                  <path d={`M${st.x},${st.y - 7} L${st.x + 1.6},${st.y - 1.6} L${st.x + 7},${st.y} L${st.x + 1.6},${st.y + 1.6} L${st.x},${st.y + 7} L${st.x - 1.6},${st.y + 1.6} L${st.x - 7},${st.y} L${st.x - 1.6},${st.y - 1.6}Z`} className="st-core" />
                  <text x={st.x} y={st.y + 24} className="st-label">{t(st.nameKey)}</text>
                  {!on && <text x={st.x} y={st.y + 37} className="st-cost">{st.cost}</text>}
                </g>
              </Tip>
            )
          })}
        </svg>
        <Tip content={<TipBody title={t('stars.far')} body={t(allLit ? 'stars.far.open' : 'stars.far.help')} />}>
          <div className="st-far-label"><span className="eyebrow">{t('stars.far')}</span></div>
        </Tip>
        <div className="st-header">
          <div className="eyebrow">{t('stars.eyebrow')}</div>
          <div className="st-title serif">{t('nav.stars')}</div>
          <div className="st-dust mono"><ResGlyph id="stardust" size={16} /> {fmt(s.res.stardust, nf)}</div>
        </div>
      </div>
      <ReforgePanel />
    </div>
  )
}
