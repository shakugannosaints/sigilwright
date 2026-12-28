import type { LeyPoint, LeyState, LeyVec } from './ley'
import { validStroke } from './geometry'

export type LeyRole = 'generator' | 'amplifier' | 'unknown'
export interface LeyPreset { id: string; name: string; layout: LeyState; roles?: Record<string, LeyRole> }
export const LEY_PRESET_LIMIT = 12
export const cloneLey = (s: LeyState): LeyState => ({
  pos: Object.fromEntries(Object.entries(s.pos).map(([id, p]) => [id, { ...p }])),
  lines: s.lines.map(l => ({ ...l, a: { ...l.a }, b: { ...l.b } })),
})

/** Record resolved defaults too: adding nodes later must not rearrange saved points. */
export function captureLey(layout: LeyState, points: LeyPoint[]): LeyState {
  return cloneLey({ pos: Object.fromEntries(points.map(p => [p.id, { x: p.x, y: p.y }])), lines: layout.lines })
}

/** Match node identities; new nodes keep their current positions, removed nodes are skipped. */
export function restoreLey(preset: LeyPreset, points: LeyPoint[]): { layout: LeyState; missing: number; added: number } {
  const ids = new Set(points.map(p => p.id))
  return {
    layout: cloneLey({ pos: Object.fromEntries(points.map(p => [p.id, preset.layout.pos[p.id] ?? { x: p.x, y: p.y }])), lines: preset.layout.lines }),
    missing: Object.keys(preset.layout.pos).filter(id => !ids.has(id)).length,
    added: points.filter(p => !preset.layout.pos[p.id]).length,
  }
}

/** Damaged optional presets do not prevent loading the main game save. */
export function cleanLeyPresets(raw: unknown): LeyPreset[] {
  if (!Array.isArray(raw)) return []
  const vec = (p: unknown): p is LeyVec => !!p && typeof p === 'object' &&
    Number.isFinite((p as LeyVec).x) && Number.isFinite((p as LeyVec).y) && Math.hypot((p as LeyVec).x, (p as LeyVec).y) <= 1.001
  const ids = new Set<string>()
  return raw.flatMap((p: LeyPreset) => {
    if (!p || typeof p.id !== 'string' || ids.has(p.id) || typeof p.name !== 'string' || !p.name.trim() ||
      !p.layout || !p.layout.pos || typeof p.layout.pos !== 'object' || Array.isArray(p.layout.pos) || !Array.isArray(p.layout.lines)) return []
    if (!Object.values(p.layout.pos).every(vec) || p.layout.lines.some(l => !l || typeof l.id !== 'string' || !vec(l.a) || !vec(l.b) || (l.kind && !validStroke(l)))) return []
    ids.add(p.id)
    const roles = p.roles && Object.fromEntries(Object.keys(p.layout.pos).map((id): [string, LeyRole] => {
      const role = p.roles?.[id]
      return [id, role === 'generator' || role === 'amplifier' ? role : 'unknown']
    }))
    return [{ id: p.id, roles, name: p.name.trim().slice(0, 40), layout: cloneLey(p.layout) }]
  }).slice(0, LEY_PRESET_LIMIT)
}
