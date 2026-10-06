import { memo } from 'react'
import type { SigilDoc } from '../../core/sigil/types'
import { SigilThumb } from '../sigil/render'

const SIZE = 40

/**
 * One definition per placed design, shared by all of its instances with <use>.
 * Prepare the preview at its actual display size so constant-width strokes
 * keep the same weight when the map scales the forty-unit frame.
 */
export const LeyThumbDef = memo(function LeyThumbDef({ id, doc, version, size }: {
  id: string
  doc: SigilDoc
  version: string
  size: number
}) {
  return (
    <g id={id} data-ley-thumb="cached">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${size} ${size}`} overflow="hidden">
        <SigilThumb doc={doc} size={size} ward={false} drawingVersion={version} />
      </svg>
    </g>
  )
})
