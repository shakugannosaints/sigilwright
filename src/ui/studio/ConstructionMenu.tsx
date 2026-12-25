import { useEffect, useState } from 'react'
import { useAvailableConstructs, CONSTRUCT_VARIANTS, constructSelection } from './actions'
import { useEditorState, useStudio } from './studioStore'
import { t, useLocale } from '../../i18n'
import { useUI } from '../store'
import { useDismiss } from '../kit/useDismiss'

const shortcuts = '1234567890'

export function ConstructionMenu() {
  useLocale()
  const st = useEditorState(), mode = st.commandMenu
  const modal = useUI(s => s.modal)
  const dismiss = useDismiss(!!mode, () => useStudio.getState().set({ commandMenu: undefined }))
  const root = dismiss.ref
  const [index, setIndex] = useState(0)
  const { constructs } = useAvailableConstructs(st.doc, mode ? st.selection : undefined, st.trial)
  const choices = constructs.filter(c => mode !== 'mirror' || c.id === 'mirror').flatMap(c =>
    (CONSTRUCT_VARIANTS[c.id] ?? [{ key: '', label: '', opts: {} }]).filter(v => !('unlock' in v) || !v.unlock || v.unlock()).map(v => ({
      id: `${c.id}:${v.key}`, construct: c.id, opts: v.opts,
      name: c.id === 'mirror' ? t(v.key === 'v' ? 'keys.s.mirrorVertical' : 'keys.s.mirrorHorizontal') : `${c.name} ${v.label}`,
    })))
  const close = () => useStudio.getState().set({ commandMenu: undefined })
  useEffect(() => { setIndex(0); if (mode) root.current?.querySelector<HTMLButtonElement>('button')?.focus() }, [mode])
  useEffect(() => { root.current?.querySelectorAll<HTMLButtonElement>('button')[index]?.focus() }, [index])
  const choose = (n: number) => {
    const choice = choices[n]
    if (!choice) return
    const current = useStudio.getState()
    const r = constructSelection(current.doc, current.selection, choice.construct, choice.opts, current.trial)
    if (r.ids.length) current.commit(r.doc, choice.construct === 'outline' ? r.ids : current.selection)
    close()
  }
  useEffect(() => { if (mode && modal) close() }, [mode, modal])
  if (!mode) return null
  return <div className="construction-menu panel" ref={root} role="dialog" aria-label={t('keys.s.construct')} onKeyDown={e => {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') { e.preventDefault(); close() }
    else if (e.key.startsWith('Arrow') && choices.length) { e.preventDefault(); setIndex(i => (i + (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1) + choices.length) % choices.length) }
    else if (e.key.length === 1 && shortcuts.includes(e.key)) { e.preventDefault(); choose(shortcuts.indexOf(e.key)) }
  }}>
    <div className="tip-title">{t(mode === 'mirror' ? 'keys.s.mirrorMenu' : 'keys.s.construct')}</div>
    {!choices.length && <p>{t('keys.s.noConstruct')}</p>}
    {choices.map((c, i) => <button key={c.id} className={`cmd-sug-row ${i === index ? 'on' : ''}`} onFocus={() => setIndex(i)} onClick={() => choose(i)}>
      <span className="kbd">{shortcuts[i]}</span>{c.name}
    </button>)}
    <button className="btn sm" onClick={close}>{t('common.back')} · Esc</button>
  </div>
}
