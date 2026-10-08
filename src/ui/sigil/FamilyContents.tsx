import { isFamilyShape } from '../../core/sigil/family'
import type { SigilDoc } from '../../core/sigil/types'
import { NestedContents } from './render'

/** Selected finite illustration; all other surfaces use the shared projection DAG. */
export function FamilyContents({ doc, index, stroke = 1 }: { doc: SigilDoc; index: number; stroke?: number }) {
  return <g data-family-preview><NestedContents shapes={doc.shapes.filter(s => !s.guide && isFamilyShape(s))} sourceShapes={doc.shapes} familyIndex={index} width={stroke} /></g>
}
