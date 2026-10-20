/** Bounded, drawable amplifier references for paid campaign audits.
 * All candidates are analyzed with the current save's precision and research.
 * This is a public construction policy, not an all-research optimizer. */
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import type { Game } from '../../src/core/economy/game'

export const STRUCTURE_RESEARCH = ['wheel', 'petals', 'tangent', 'align', 'outlets'].map(id => `r.amp.${id}`)

export function campaignAmplifiers(g: Game, optimized = false): SigilDoc[] {
  if (!g.hasResearch('r.amplifier')) return []
  const docs: SigilDoc[] = []
  const length = Math.min(36, Math.floor(g.stats.get('ins.slots')))
  for (const n of optimized ? [6, 8, 12, 16, 24, 32] : [6, 8, 12]) {
    for (const [q, layers] of [[Math.sin(Math.PI / n), 1], [.65, 1], [.28, 2]]) {
      for (const ports of g.hasResearch('r.ray') ? [false, true] : [false]) {
        let doc = emptyDoc()
        const d = .96 / (1 + q), r = d * q
        for (let layer = 0; layer < layers; layer++) {
          const scale = layer ? 1 / 2.3 : 1, phase = layer ? Math.PI / n : 0
          for (let i = 0; i < n; i++) {
            const a = i * 2 * Math.PI / n + phase
            doc = addShape(doc, 'circle', { cx: d * scale * Math.cos(a), cy: d * scale * Math.sin(a), r: r * scale }).doc
            if (ports && layer === 0) doc = addShape(doc, 'ray', { x: .96 * Math.cos(a), y: .96 * Math.sin(a), a }).doc
          }
        }
        doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: (d - r) / (layers === 2 ? 2.3 : 1) }).doc
        if (length >= 3) doc.ins = { text: `T${'U'.repeat(length - 2)}W` }
        docs.push(doc)
      }
    }
  }
  return docs
}
