import { defineRule } from '../../core/registry'
import { amplifierStructure, AMP_STRUCTURE, type AmplifierStructureLaw } from '../../core/sigil/amplifier-structure'

export const AMPLIFIER_STRUCTURE_LAWS: AmplifierStructureLaw[] = ['wheel', 'petals', 'tangent', 'align', 'outlets']
for (const [i, law] of AMPLIFIER_STRUCTURE_LAWS.entries()) {
  const coefficient = AMP_STRUCTURE[law]
  defineRule({
    id: `amp.${law}`, phase: 'structure', order: 80 + i, tier: i < 3 ? 2 : 3,
    nameKey: `rule.amp.${law}`, descKey: `rule.amp.${law}.desc`, icon: law === 'outlets' ? 'ray' : 'circle',
    discovery: 'research', research: `r.amp.${law}`,
    params: () => ({ weight: coefficient.weight, throughput: coefficient.throughput }),
    evaluate(f) {
      if (f.cores.length || f.subCores.length) return []
      const proof = amplifierStructure(f).proofs[law]
      if (!proof) return []
      return [{ highlight: proof.ids, points: proof.points, count: proof.count, value: proof.score,
        ampWeightShare: coefficient.weight * proof.score, ampThroughputShare: coefficient.throughput * proof.score }]
    },
  })
}
