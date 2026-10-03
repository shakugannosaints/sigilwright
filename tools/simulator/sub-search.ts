import type { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import type { SimOpts } from './sim'
import { plainGeneratorQuality } from './plain-kind-cache'

/** Exploit-inclusive audit: pure shells, maximum unlocked depth, and identity-distinct clones. */
export function subSearch({ clones = true, feedback = true, cacheTrials = true } = {}) {
  const quality=plainGeneratorQuality()
  let leaf = '', leafP = 0, leafContext = ''
  let best: { d: Game['state']['designs'][string]; a: NonNullable<ReturnType<Game['analysisFor']>> } | undefined
  const layers: string[] = []
  const copies: string[] = []
  const frames = new Map<number, string>()
  const curveDocs = new Map<string, { key: string; doc: SigilDoc }>()
  const trialScores = new Map<string, number>()
  let lastFeedback = 0
  let restored = false
  const sub = (did: string) => addShape(emptyDoc(), 'sub', { did: Number(did.slice(1)), cx: 0, cy: 0, r: 0.95, rot: 0 }).doc
  return (g: Game): NonNullable<SimOpts['builders']> => {
    if (!g.hasResearch('r.sub')) return []
    if (!restored) {
      restored = true
      // A resumed diagnostic already owns these drawings. Bind the same valid
      // family instead of adding another leaf/shell/frame set on every resume.
      const old = g.state.designOrder.map(id => g.state.designs[id]).reverse()
      const frozen = old.find(d => d.name === 'audit frozen leaf' && !d.doc.shapes.some(s => s.prim === 'sub'))
      if (frozen) {
        leaf = frozen.id; leafP = g.analysisFor(leaf)?.total ?? 0
        for (let i = 0; i < Math.floor(g.stats.get('sub.depth')); i++) {
          const doc = sub(i ? layers[i - 1] : leaf)
          const shell = old.find(d => d.name === `audit shell ${i + 1}` && JSON.stringify(d.doc) === JSON.stringify(doc))
          if (!shell) break
          layers.push(shell.id)
        }
        for (const r of [.35, .48, .96 / Math.SQRT2, .9]) {
          const frame = old.find(d => d.name === `audit ability SUB-frame-${r}` && d.doc.shapes.some(s => s.prim === 'sub' && s.p.did === Number(leaf.slice(1))))
          if (frame) frames.set(r, frame.id)
        }
      }
    }
    // Freeze a legal, non-nested leaf. Library copies cost no game currency.
    const pure = Object.values(g.state.designs).filter(d => !d.doc.shapes.some(s => s.prim === 'sub') && d.doc.shapes.every(s => g.isUnlocked('prim', s.prim)))
    const key = `${g.geometryContextKey()}|${pure.map(d => `${d.id}:${d.rev}`).join(',')}`
    if (key !== leafContext) {
      const highest = pure.map(d => ({ d, p: quality(g,d.id) })).filter(x => x.p > 0).sort((a, b) => b.p - a.p)[0]
      best = highest ? { d: highest.d, a: g.analysisFor(highest.d.id)! } : undefined
      leafContext = key
    }
    if (!leaf && best) { leaf = g.createDesign('audit frozen leaf', best.d.doc); leafP = best.a.total }
    else if (best && best.a.total > leafP * 1.2 && best.d.id !== leaf) { g.saveDesign(leaf, best.d.doc); leafP = best.a.total }
    if (!leaf) return []
    const depth = Math.max(0, Math.floor(g.stats.get('sub.depth')))
    for (let i = layers.length; i < depth; i++) layers.push(g.createDesign(`audit shell ${i + 1}`, sub(i ? layers[i - 1] : leaf)))
    const rows: NonNullable<SimOpts['builders']> = []
    // Search real frames as well as exploit probes; legal noncoincident embeddings remain useful.
    for (const r of [0.35, 0.48, 0.96 / Math.SQRT2, 0.9]) {
      let doc = addShape(emptyDoc(), 'sub', { did: Number(leaf.slice(1)), cx: 0, cy: 0, r, rot: 0 }).doc
      const n = best?.a.symmetry.n ?? 6
      if (n % 3 === 0) for (let j = 0; j < n / 3; j++) doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: 0.96, rot: Math.PI / 2 + j * 2 * Math.PI / n }).doc
      else doc = addShape(doc, n % 5 === 0 ? 'pent' : 'square', { cx: 0, cy: 0, R: 0.96, rot: Math.PI / 2 }).doc
      doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.96 }).doc
      const id = frames.get(r)
      if (!id) frames.set(r, g.createDesign(`audit ability SUB-frame-${r}`, doc))
      else if (JSON.stringify(g.state.designs[id].doc) !== JSON.stringify(doc)) g.saveDesign(id, doc)
      // Reuse unchanged immutable candidates so per-document analysis caches remain effective.
      const saved = g.state.designs[frames.get(r)!].doc
      rows.push({ id: `SUB-frame-${r}`, tier: 3, needs: ['r.sub'], build: () => saved })
    }
    for (let i = 0; i < depth; i++) {
      const doc = g.state.designs[layers[i]].doc
      rows.push({ id: `SUB-${i + 1}`, tier: 3, needs: ['r.sub'], build: () => doc })
    }
    const inner = depth > 1 ? layers[depth - 2] : leaf
    // Same contents, different IDs: retain this negative probe against semantic deduplication.
    const one = g.analyzeDoc(sub(inner)), cap = g.stats.get('capacity')
    const count = Math.max(1, Math.min(60, Math.floor(cap / Math.max(one.load, 1))))
    if (clones) {
      while (copies.length < count) copies.push(g.createDesign(`audit identical copy ${copies.length}`, g.state.designs[inner].doc))
      for (const id of copies) if (JSON.stringify(g.state.designs[id].doc) !== JSON.stringify(g.state.designs[inner].doc)) g.saveDesign(id, g.state.designs[inner].doc)
      for (const n of [...new Set([Math.min(7, count), count])]) {
        let doc: SigilDoc = emptyDoc()
        for (let j = 0; j < n; j++) doc = addShape(doc, 'sub', { did: Number(copies[j].slice(1)), cx: 0, cy: 0, r: 0.95, rot: 0 }).doc
        rows.push({ id: `SUB-copies-${n}`, tier: 3, needs: ['r.sub'], build: () => doc })
      }
    }
    if (feedback && g.trialOpen('t.nest') && g.state.life.playTime >= lastFeedback) {
      // Trial geometry has a fixed benchmark. Economic upgrades cannot change
      // its score; avoid reanalyzing the same document inside every sort comparison.
      const trialScore = (doc: SigilDoc) => {
        const seen = new Set<string>(), revisions: string[] = []
        const visit = (d: SigilDoc) => {
          for (const s of d.shapes) if (s.prim === 'sub') {
            const id = `d${s.p.did}`
            if (seen.has(id)) continue
            seen.add(id)
            const child = g.state.designs[id]
            revisions.push(`${id}:${child?.rev ?? -1}`)
            if (child) visit(child.doc)
          }
        }
        visit(doc)
        const key = `${JSON.stringify(doc)}|${g.state.research.join(',')}|${revisions.sort().join(',')}`
        if (cacheTrials && trialScores.has(key)) return trialScores.get(key)!
        const score = g.trialCheck('t.nest', doc)?.score ?? 0
        trialScores.set(key, score)
        if (trialScores.size > 128) trialScores.delete(trialScores.keys().next().value!)
        return score
      }
      const trial = rows.map(r => r.build()).filter(d => d.shapes.length <= 7)
        .map(doc => ({ doc, score: trialScore(doc) })).sort((a, b) => b.score - a.score)[0]
      if (trial) for (let k = 0; k < 40 && g.submitTrial('t.nest', trial.doc); k++) { /* actual self-reward feedback */ }
      lastFeedback = g.state.life.playTime + 1800
    }
    if (g.hasResearch('r.rose')) for (const row of [...rows]) {
      const base = row.build(), key = JSON.stringify(base), cached = curveDocs.get(row.id)
      const doc = cached?.key === key ? cached.doc : addShape(base, 'rose', { cx: 0, cy: 0, R: 0.98, rot: Math.PI / 2, n: 12 }).doc
      curveDocs.set(row.id, { key, doc })
      rows.push({ id: `${row.id}-curve`, tier: 4, needs: ['r.sub', 'r.rose'], build: () => doc })
    }
    return rows
  }
}
