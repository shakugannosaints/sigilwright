import { defineTechnique } from '../core/registry'
import { circleOrbit, concentricSet, mirrorPair, offCenter, rotationCopies } from '../core/sigil/patterns'
import { mirrorAxis, rotationalOrder } from '../core/sigil/symmetry'
import type { Features, ShapeDef } from '../core/sigil/types'

// Drafting techniques: the first hand-made construction of each kind teaches the
// matching one-click tool. Detection runs on the strict (exact) features only.

const defsOf = (f: Features): ShapeDef[] => f.active.map(s => f.src.get(s.id)).filter((d): d is ShapeDef => !!d)

defineTechnique({
  id: 't.rotate', order: 1, icon: 'rotate',
  nameKey: 'tech.rotate', descKey: 'tech.rotate.desc', hintKey: 'tech.rotate.hint',
  grants: { constructs: ['rotate'] },
  detect: f => rotationCopies(f, 3),
})

defineTechnique({
  id: 't.mirror', order: 2, icon: 'mirror',
  nameKey: 'tech.mirror', descKey: 'tech.mirror.desc', hintKey: 'tech.mirror.hint',
  grants: { constructs: ['mirror'] },
  detect: f => mirrorPair(f),
})

defineTechnique({
  id: 't.ring', order: 3, icon: 'ring',
  nameKey: 'tech.ring', descKey: 'tech.ring.desc', hintKey: 'tech.ring.hint',
  grants: { constructs: ['ring'] },
  detect: f => concentricSet(f, 2),
})

defineTechnique({
  id: 't.orbit', order: 4, icon: 'orbit',
  nameKey: 'tech.orbit', descKey: 'tech.orbit.desc', hintKey: 'tech.orbit.hint',
  grants: { constructs: ['orbit'] },
  detect: f => circleOrbit(f, 4),
})

// A kaleidoscope drawn by hand: three or more off-center shapes carrying both
// rotational (order ≥ 3) and mirror symmetry.
defineTechnique({
  id: 't.symbrush', order: 5, icon: 'symbrush', requires: ['t.rotate', 't.mirror'],
  nameKey: 'tech.symbrush', descKey: 'tech.symbrush.desc', hintKey: 'tech.symbrush.hint',
  grants: { tools: ['symbrush'] },
  detect: f => {
    const off = offCenter(f)
    if (off.length < 3) return null
    const defs = defsOf(f)
    if (rotationalOrder(defs, 12) < 3 || mirrorAxis(defs) === undefined) return null
    return off.map(s => s.id)
  },
})
