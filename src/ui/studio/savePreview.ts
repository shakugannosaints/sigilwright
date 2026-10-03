import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { game } from '../runtime'
import { useUI } from '../store'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { useStudio } from './studioStore'
import { unpackPreview, type PreviewReply } from './preview'

let job: { game: typeof game; document: string; id?: string; cancel: () => void } | undefined

/** Saving a trial or a still-pending large preview must not force analysis back onto the input thread. */
export function prepareSave(doc: SigilDoc, id: string | undefined, done: (baseline?: { key: string; analysis: SigilAnalysis }) => void): void {
  const document = JSON.stringify(doc), owner = game
  if (job?.game === owner && job.document === document && job.id === id) return
  job?.cancel()
  const context = owner.geometryContextKey(), version = owner.designsKey()
  const saved = id ? owner.state.designs[id] : undefined
  const baseKey = saved ? owner.savedAnalysisKey(saved.id)! : undefined
  let baseline: { key: string; analysis: SigilAnalysis } | undefined
  const needsBase = !!saved && !owner.peekAnalysis(saved.id)
  let worker: Worker | undefined, timer: ReturnType<typeof setTimeout>
  let cancelled = false
  const finish = () => { cancelled = true; clearTimeout(timer); worker?.terminate(); if (job?.cancel === finish) job = undefined }
  const fail = () => { if (cancelled) return; finish(); useUI.getState().toast({ tone: 'plain', titleKey: 'analysis.failed' }) }
  job = { game: owner, document, id, cancel: finish }
  try {
    worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
      if (cancelled) return
      if (data.type === 'error') { fail(); return }
      if (data.type !== 'analysis') return
      const current = useStudio.getState()
      if (game !== owner || current.designId !== id || JSON.stringify(current.doc) !== document) { finish(); return }
      if (owner.geometryContextKey() !== context || owner.designsKey() !== version) {
        finish(); prepareSave(current.doc, id, done); return
      }
      if (needsBase && data.id === 1) {
        const analysis = unpackPreview(data)
        baseline = { key: baseKey!, analysis }
        owner.rememberAnalysis(id!, saved!.doc, analysis, owner.ctx(), version, context)
        if (owner.draftAnalysis(doc, id)) { finish(); done(baseline); return }
        clearTimeout(timer); timer = setTimeout(fail, 30000)
        worker!.postMessage({ id: 2, doc, selfId: id, namedFound: [] }); return
      }
      finish()
      if (owner.rememberDraftAnalysis(doc, id, unpackPreview(data), context, version)) done(baseline)
      else useUI.getState().toast({ tone: 'plain', titleKey: 'analysis.failed' })
    }
    worker.onerror = fail
    timer = setTimeout(fail, 30000)
    worker.postMessage({ id: 1, snapshot: analysisSnapshot(owner), doc: needsBase ? saved!.doc : doc, selfId: id, namedFound: [] })
    useUI.getState().toast({ tone: 'plain', titleKey: 'studio.save.pending' })
  } catch { fail() }
}
