import { useMemo, useState } from 'react'
import { R } from '../../core/registry'
import { analyzeLey, type LeyCtx } from '../../core/ley/ley'
import { LEY_RADIUS, strokePath } from '../../core/ley/geometry'
import { SPELLCRAFT_EXAMPLES } from '../../content/ley/spellcraft-examples'
import { BAL } from '../../content/economy/balance'
import { t } from '../../i18n'
import { fmtMul } from '../../core/math/format'
import { ExampleReveal } from './ExampleReveal'
import { WikiCode } from './WikiCode'
import { exportLeyLines } from '../../core/ley/share'
import { PreviewPlaceholder, useWikiPreviews } from '../kit/PreviewPolicy'

const base = BAL.ch5
const context: LeyCtx = { tol: base.tol, maxLines: 24, tune: (_key, fallback) => fallback, namedActive: () => false,
  spellcraft: { tangent: true, orbit: true, junction: true, strength: 1, familyStrength: { tangent: 1, orbit: 1, junction: 1 },
    crossingValue: base.rules.cross - 1 } }

export function LeySpellcraftExample({ id }: { id: string }) {
  return <section className="wiki-ley-example" data-ley-example={id}>
    <h3>{t(`wiki.spellcraft.example.${id}`)}</h3>
    <p>{t(`wiki.spellcraft.example.caption.${id}`)}</p>
    <ExampleReveal key={id} id={'spellcraft-' + id}>{() => <LeySpellcraftDrawing id={id}/>}</ExampleReveal>
  </section>
}
function LeySpellcraftDrawing({ id }: { id: string }) {
  const e = SPELLCRAFT_EXAMPLES.find(e => e.id === id)!
  const previews = useWikiPreviews()
  return <>
    {previews ? <LeySpellcraftPreview example={e}/> : <PreviewPlaceholder size={180}/>}
    <p>{t('wiki.example.leyShare')}</p>
    <WikiCode title={t('wiki.example.leyCode')} value={exportLeyLines(e.strokes)}/>
    <div className="wiki-table-wrap"><table className="wiki-table"><thead><tr><th>{t('wiki.example.node')}</th><th>X</th><th>Y</th></tr></thead><tbody>{e.points.map((p,i)=><tr key={p.id}><td>{i+1}</td><td>{Number(p.x.toFixed(6))}</td><td>{Number(p.y.toFixed(6))}</td></tr>)}</tbody></table></div>
  </>
}
function LeySpellcraftPreview({ example: e }: { example: typeof SPELLCRAFT_EXAMPLES[number] }) {
  const [step, setStep] = useState(0)
  const lines = useMemo(() => e.strokes.slice(0, step), [e, step])
  const analysis = useMemo(() => analyzeLey(e.points, lines, context, R.leyRules.all(), R.leyNamed.all()), [e, lines])
  return <>
    <svg viewBox="-1.04 -1.04 2.08 2.08" role="img" aria-label={t(`wiki.spellcraft.example.${e.id}`)}>
      <g transform="scale(1,-1)">{lines.map((l, i) => <path key={l.id} d={strokePath(l)} className={i === step - 1 ? 'latest' : ''} />)}</g>
      {e.points.map((p, i) => <g key={p.id} transform={`translate(${p.x} ${-p.y})`}>
        <circle r={LEY_RADIUS} /><path className="array-mark" d="M0 -.032L.028 .016L-.028 .016ZM-.028 -.016L.028 -.016L0 .032Z" />
        <text y={-.072}>{i + 1}</text>
      </g>)}
    </svg>
    <div className="wiki-ley-controls">
      <button className="btn sm" disabled={step === 0} onClick={() => setStep(step - 1)}>{t('wiki.spellcraft.previous')}</button>
      <span className="mono" aria-live="polite">{t('wiki.spellcraft.step', { n: step, max: e.strokes.length })}</span>
      <button className="btn sm" disabled={step === e.strokes.length} onClick={() => setStep(step + 1)}>{t('wiki.spellcraft.next')}</button>
    </div>
    <p className="mono">{t('wiki.spellcraft.example.measure', { value: fmtMul(analysis.mean), n: analysis.spellcraft.relations.length })}</p>
  </>
}
