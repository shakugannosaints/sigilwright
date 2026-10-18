import { emptyDoc, type ShapeDef, type SigilDoc } from '../../src/core/sigil/types'

/** Fixed seeds and geometry, shared by the browser audit and numerical checks. */
export function stressDrawing(kind: 'segments' | 'circles' | 'curves' | 'paint', count: number): SigilDoc {
  let seed = 74123
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  const side = Math.ceil(Math.sqrt(count))
  const shapes: ShapeDef[] = Array.from({ length: count }, (_, i) => {
    const x = ((i % side) - (side - 1) / 2) * 1.2 / side
    const y = (Math.floor(i / side) - (side - 1) / 2) * 1.2 / side
    const p: Record<string, number> = kind === 'segments' ? { x1: rand() * 1.3 - .65, y1: rand() * 1.3 - .65, x2: rand() * 1.3 - .65, y2: rand() * 1.3 - .65 }
        : kind === 'curves' ? { cx: x, cy: y, R: .22, rot: i * .071, n: 6 }
          : { cx: x, cy: y, r: .14 }
    return { id: `s${i + 1}`, seq: i + 1,
      prim: kind === 'segments' ? 'segment' : kind === 'curves' ? 'rose' : 'circle', p,
      ...(kind === 'paint' ? { paint: [{ from: 0, to: 1, color: i % 2 ? 'earth' as const : 'fire' as const, strength: 1 }] } : {}),
    }
  })
  return { ...emptyDoc(), shapes, nextSeq: count + 1 }
}
