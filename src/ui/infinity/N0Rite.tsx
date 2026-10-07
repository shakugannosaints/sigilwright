import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../i18n'
import { infinityAnalysis } from '../../core/infinity/analysis'
import { acknowledgeN0 } from '../../core/infinity/entry'
import { game, saveNow } from '../runtime'
import { useUI } from '../store'
import { InfinityCanvas } from './InfinityCanvas'
import { SigilVector } from '../sigil/render'
import './infinity.css'

/** Gameplay has already committed. Motion is bounded, optional and skippable. */
export function N0Rite() {
  const dialog = useRef<HTMLDialogElement>(null), reduceMotion = useUI(s => s.settings.reduceMotion)
  const [stage, setStage] = useState(0)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    saveNow()
    const reduced = reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) setStage(3)
    const timers = reduced ? [] : [1600, 3300, 5300].map((ms, i) => setTimeout(() => setStage(i + 1), ms))
    return () => { timers.forEach(clearTimeout); el.close(); document.getElementById('inf-title')?.focus() }
  }, [reduceMotion])
  const finish = () => { acknowledgeN0(game); useUI.getState().setView('infinity'); saveNow() }
  const program = game.state.infinity!.active
  const source = game.state.designs[game.state.infinity!.sourceDesign]
  return createPortal(<dialog ref={dialog} className={`inf-n0-dialog stage-${stage}`} aria-labelledby="inf-n0-title" onCancel={e => { e.preventDefault(); finish() }}>
    <div className="inf-n0-stage" aria-hidden="true">
      <div className="inf-n0-array">{source ? <SigilVector doc={source.doc} size={320} nestedContent /> : <InfinityCanvas program={program} analysis={infinityAnalysis(program, [])} moduleId={program.root} depth={5} paint="gold" readOnly onSelect={() => {}} onMove={() => {}} onPaint={() => {}} />}</div>
      <svg className="inf-n0-shell" viewBox="-120 -120 240 240">{Array.from({ length: 8 }, (_, i) => <g key={i} transform={`rotate(${i * 45})`}><path d="M-38,-92 A100,100 0 0 1 38,-92" /><path d="M0,-87V-112M-4,-110H4" /></g>)}</svg>
      <span className="inf-n0-cardinal">ℵ₀</span>
    </div>
    <div className="inf-n0-copy">
      <span className="inf-overline">{t('infinity.threshold.rite.overline')}</span>
      <div className="inf-n0-counter mono" aria-hidden="true">{t('infinity.threshold.rite.layers')} · {['8 → 16', '32 → 64', '∞', '∞'][stage]}</div>
      <h2 id="inf-n0-title" className="serif">{t(`infinity.threshold.rite.title${stage}`)}</h2>
      <p>{t(stage === 3 ? 'infinity.threshold.rite.arrived' : 'infinity.threshold.rite.body')}</p>
      <button className="btn primary" autoFocus onClick={finish}>{t(stage === 3 ? 'infinity.threshold.rite.enter' : 'infinity.threshold.rite.skip')}</button>
    </div>
  </dialog>, document.body)
}
