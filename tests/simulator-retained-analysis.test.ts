import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { retainCandidateAnalyses } from '../tools/simulator/retained-analysis'
import { fireStack } from '../tools/simulator/growth-designs'

describe('CLI candidate analysis retention', () => {
  it('preserves all atlas analyses and invalidates changed context, documents and nested references', () => {
    const g = new Game(), cold = g.analyzeDoc.bind(g), coldSaved = g.analysisFor.bind(g)
    retainCandidateAnalyses(g); retainCandidateAnalyses(g)
    const compare = (doc: ReturnType<typeof emptyDoc>) => {
      const warm = g.analyzeDoc(doc)
      expect(g.analyzeDoc(doc)).toBe(warm)
      expect(JSON.stringify(warm)).toBe(JSON.stringify(cold(doc)))
      return warm
    }
    for (const sample of R.named.all().filter(n => n.sample)) compare(sample.sample!())
    const doc = fireStack(3), initial = compare(doc)
    g.state.upgrades['u.condense'] = 10; g.invalidate()
    expect(compare(doc)).toBe(initial)
    g.state.upgrades['u.capacity'] = 10; g.invalidate()
    expect(compare(doc)).not.toBe(initial)
    doc.shapes[0].p.rot += .2; compare(doc)
    const child = g.createDesign('child', fireStack(2)), parent = g.createDesign('parent',
      addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .6, rot: .1, did: Number(child.slice(1)) }).doc)
    g.state.rules['core.sub'] = 'mastered'; g.invalidate()
    const before = g.analysisFor(parent)!
    expect(g.analysisFor(parent)).toBe(before)
    expect(JSON.stringify(before)).toBe(JSON.stringify(coldSaved(parent)))
    g.saveDesign(child, fireStack(4))
    const after = g.analysisFor(parent)!
    expect(after).not.toBe(before)
    expect(JSON.stringify(after)).toBe(JSON.stringify(coldSaved(parent)))
  }, 30000)
})
