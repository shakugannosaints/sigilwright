import type { ElementId, Params, SigilDoc } from '../sigil/types'
import type { ConfluenceGroup } from './confluence'
import type { ClosedCurveRelation } from './topology'
import type { SpatialDuality } from './duality'
export interface V3 { x:number; y:number; z:number }
export type SolidKind = 'tetrahedron' | 'cube' | 'octahedron' | 'icosahedron' | 'dodecahedron'
export type SpatialKind = 'point' | 'plane' | 'segment' | 'circle' | 'sphere' | 'solid' | 'planar' | 'reference'
export type SpatialConstruct = 'spherePlane' | 'sphereSphere' | 'triplePoint' | 'circumsphere' | 'insphere' | 'planePoints' | 'planeCircle' | 'planeCenter' | 'segmentPoints'
export interface SpatialObject {
  id:string; seq:number; kind:SpatialKind; p:Params; name?:string; guide?:boolean; solid?:SolidKind
  paint?: import('../paint/types').PaintBand[]
  bind?: { construct:SpatialConstruct; sources:string[]; branch?:number }
  /** A real earlier plane object and an editable local pose; never an unlock receipt. */
  frame?: { plane:string; local:Params }
}
export interface SpatialBody { objects:SpatialObject[]; nextSeq:number; workPlane:Params; workPlaneId?:string }
export interface SpatialSigilDoc extends SigilDoc { dimension:3; spatial:SpatialBody }
export const isSpatial = (doc:SigilDoc|undefined):doc is SpatialSigilDoc => doc?.dimension === 3 && !!doc.spatial
export const emptySpatialDoc = ():SpatialSigilDoc => ({ dimension:3, shapes:[], nextSeq:1, spatial:{ objects:[], nextSeq:1, workPlane:{ x:0,y:0,z:0,rx:0,ry:0,rz:0 } } })
export interface SpatialCore {
  aliases?: string[]
  deployment?:string
  id:string; objectIds:string[]; element:ElementId; center:V3; vertices:V3[]; radius:number; value:number
  solid?:SolidKind
  planar?: { did:number; geometryValue:number }
}
export interface SpatialSphere { id:string; c:V3; r:number; ids:string[];color?:string;opacity?:number }
export interface SpatialPath { id:string; ids:string[]; points:V3[]; closed?:boolean; guide?:boolean;color?:string;opacity?:number }
export interface SpatialContact { ids:string[]; point:V3; kind:'point'|'circle'; radius?:number }
export interface SpatialConfluenceProof { route?:'geometric'|'linked'|'planar'; rings?:string[]; links?:ClosedCurveRelation[]; stability?:number; fixedValue?:string; paintGain?:number }
export interface SpatialFusion extends SpatialConfluenceProof { product:ElementId; sources:string[]; spheres:string[]; points:V3[]; angle:number; value:number }
export interface SpatialIssue { key:string; ids:string[]; detail?:string }
export interface SpatialResult {
  /** Planar modules retain local source provenance until the single economic allocation. */
  planarModules?: {did:number;owner:string;scale:number;factor:number}[]
  baseOnly?: boolean
  circles?: {id:string;c:V3;r:number;n:V3}[]
  confluences?:ConfluenceGroup[]
  curveRelations?:ClosedCurveRelation[]
  dualities?:SpatialDuality[]
  imports?: {did:number;scale:number;elements:ElementId[];owner?:string}[]
  complete:boolean; paths:SpatialPath[]; spheres:SpatialSphere[]; cores:SpatialCore[]; contacts:SpatialContact[]
  fusions:SpatialFusion[]; issues:SpatialIssue[]; symmetry:number; elapsedMs:number; candidateCount:number
}
