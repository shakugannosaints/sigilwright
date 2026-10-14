import type { GameState } from '../economy/types'

export interface DimensionProgress {
  version: 1
  practices: Record<string, number>
  discoveries: Record<string, number>
  guideDone: string[]
  introSeen: boolean
  /** The editor arrival is independent of the retired explanatory popup. */
  studioArrivalSeen?: boolean
  guideHidden?:boolean
  firstDeployment?:{at:number;members:number;objects:number}
}
export const newDimensionProgress = (): DimensionProgress => ({ version: 1, practices: {}, discoveries: {}, guideDone: [], introSeen: false,guideHidden:false })
export const DIMENSION_CHAPTERS = [
  { id: 'entry', practice: 'orientation', lesson: 'orient', next: 'spheres' },
  { id: 'spheres', practice: 'binary', lesson: 'contact', next: 'binary' },
  { id: 'binary', practice: 'supply', lesson: 'routes', next: 'solids' },
  { id: 'solids', practice: 'solid', lesson: 'volume', next: 'ternary' },
  { id: 'ternary', practice: 'ternary', lesson: 'competition', next: 'compound' },
  { id: 'compound', practice: 'world', lesson: 'system', next: undefined },
] as const
export const DIMENSION_LEARNING = [
  { required:['entry'], optional:[], hint:'reuse' },
  { required:['spheres','binaryGeometry'], optional:['intersections','planeOffset'], hint:'contact' },
  { required:['binary'], optional:['link','planeConstruct','support'], hint:'materials' },
  { required:['solids'], optional:['octahedron','icosahedron','dodecahedron','duality','planeFree','supportSolid'], hint:'solids' },
  { required:['ternary'], optional:['ternaryDirect','ternaryMixed','link'], hint:'routes' },
  { required:['compound','worldCore'], optional:['array','symmetry','depth','capacity','worldCapacity','support'], hint:'world' },
] as const
export type DimensionPractice = typeof DIMENSION_CHAPTERS[number]['practice']

/** Chapters belong to the second campaign, never to the ordinary ward multiplier. */
export function dimensionChapter(s: Pick<GameState, 'research' | 'dimensionProgress'>): number {
  let chapter = 0
  for (const [i, d] of DIMENSION_CHAPTERS.entries()) {
    if (s.research.includes(`r.dimension.${d.id}`)) chapter = Math.max(chapter, i + 1)
    if (s.dimensionProgress?.practices[d.practice] !== undefined) chapter = Math.max(chapter, Math.min(6, i + 2))
  }
  return chapter
}
export function cleanDimensionProgress(raw: unknown): DimensionProgress {
  const d = raw as Partial<DimensionProgress> | undefined
  const times = (v: unknown) => Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})
    .filter(([, n]) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) as Record<string, number>
  return { version: 1, practices: Object.fromEntries(Object.entries(times(d?.practices)).filter(([id]) => DIMENSION_CHAPTERS.some(c => c.practice === id))),
    discoveries: times(d?.discoveries), guideDone: Array.isArray(d?.guideDone) ? [...new Set(d.guideDone.filter(id => typeof id === 'string'))] : [], introSeen: d?.introSeen === true, guideHidden:d?.guideHidden===true,
    ...(d?.studioArrivalSeen === true ? {studioArrivalSeen:true} : {}),
    ...(d?.firstDeployment&&Object.values(d.firstDeployment).every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0)?{firstDeployment:{...d.firstDeployment}}:{}) }
}
/** Only paid historical capabilities are expanded; no practices or world ending are granted. */
export function migrateDimensionResearch(s: Pick<GameState, 'research' | 'researchHistory' | 'rules' | 'flags'>): void {
  if (s.flags['fix.dimensionChapters']) return
  const grants: Record<string, string[]> = { spheres: ['intersections', 'binaryGeometry'], solids: ['octahedron', 'icosahedron', 'dodecahedron'], ternary: ['ternaryDirect', 'ternaryMixed'], compound: ['array', 'symmetry'] }
  for (const [old, children] of Object.entries(grants)) if (s.research.includes(`r.dimension.${old}`)) for (const child of children) {
    const id = `r.dimension.${child}`
    if (!s.research.includes(id)) s.research.push(id)
    if (!s.researchHistory.includes(id)) s.researchHistory.push(id)
  }
  s.flags['fix.dimensionChapters'] = 1
}
