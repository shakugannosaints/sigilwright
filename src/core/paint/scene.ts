import type { SigilDoc, ElementId, Params } from '../sigil/types'
import { isSpatial } from '../spatial/types'
import { resolveSpatial } from '../spatial/ops'
import { localPaintGeometry, measurePaint, transformPaintGeometry, type PaintGeometry, type PaintMeasure } from './geometry'
import { correspondingCoverage, paintCoverage } from './profile'
import { paintCaps, paintCoefficient, type PaintContext } from './types'

export interface PaintScene {
  layers: Map<string, PaintGeometry>
  references: { prefix: string; gains: Partial<Record<ElementId, number>> }[]
  used: number; dilution: number; complete: boolean
}
/** Geometry is compiled from finite document references; meshes and camera state are irrelevant. */
export function paintScene(root: SigilDoc, ctx: PaintContext, lookup: (did:number)=>SigilDoc|undefined,
  planarDepth = 10, spatialDepth = 3, pose: Params = {}, owner = ''): PaintScene {
  const measures = new WeakMap<SigilDoc, Map<string, PaintMeasure>>()
  const measureFor = (doc: SigilDoc, planar: number, spatial: number): PaintMeasure => {
    const key = planar + ':' + spatial, rows = measures.get(doc) ?? new Map<string, PaintMeasure>(), old = rows.get(key)
    if (old) return old
    const value = measurePaint(doc, lookup, planar, spatial); rows.set(key, value); measures.set(doc, rows); return value
  }
  const measure = measureFor(root, planarDepth, spatialDepth), dilution = measure.used > 0 ? Math.min(1, ctx.budget / measure.used) : 1
  const scene: PaintScene = { layers: new Map(), references: [], used: measure.used, dilution, complete: measure.complete }
  const empty: PaintGeometry = { strokes: [], line: 0, surface: 0, complete: true }
  let work = 0
  const visit = (doc: SigilDoc, poses: Params[], prefix: string, planar: number, spatial: number) => {
    if (!scene.complete) return
    const measured = measureFor(doc, planar, spatial)
    if (!measured.complete) { scene.complete = false; return }
    // An empty layer blocks parent paint from leaking into an unpainted child.
    // Its whole finite subtree has already been proven empty by the DAG measure.
    if (measured.used === 0) { scene.layers.set(prefix, empty); return }
    if (++work > 4096) { scene.complete = false; return }
    const layer = transformPaintGeometry(localPaintGeometry(doc), poses, prefix)
    scene.layers.set(prefix, layer); scene.complete &&= layer.complete
    const refs = isSpatial(doc) ? resolveSpatial(doc).objects.filter(o => o.kind === 'planar' || o.kind === 'reference').map(o => ({
      id: o.id, did: o.p.did, pose: o.p, paint: o.paint, space: o.kind === 'reference', angle: 0, mirror: false,
    })) : doc.shapes.filter(s => s.prim === 'sub').map(s => ({ id: s.id, did: s.p.did,
      pose: {x:s.p.cx,y:s.p.cy,z:0,scale:s.p.r,rz:s.p.rot??0,w:s.p.w??1}, paint: s.paint, space: false, angle:s.p.rot??0, mirror:s.p.w===-1,
    }))
    for (const ref of refs) {
      if ((ref.space ? spatial : planar) <= 0) continue
      const child = lookup(ref.did)
      if (!child) { scene.complete = false; continue }
      const path = prefix + ref.id + '/', gains: Partial<Record<ElementId,number>> = {}
      for (const e of ctx.colors) {
        const match = ref.space ? Math.min(paintCoverage(ref.paint,e),paintCoverage(child.paint?.bands,e))
          : correspondingCoverage(ref.paint,child.paint?.bands,e,ref.angle,ref.mirror)
        gains[e] = ctx.laws.includes('reference') ? Math.min(paintCaps(ctx)[2], paintCoefficient(ctx,'reference')*(match*dilution)**2) : 0
      }
      scene.references.push({prefix:path,gains})
      visit(child,[...poses,ref.pose],path,planar-(ref.space?0:1),spatial-(ref.space?1:0))
    }
  }
  visit(root,[pose],owner ? owner+'/' : '',planarDepth,spatialDepth)
  if(!scene.complete)scene.layers.clear()
  return scene
}
export function paintLayer(scene: PaintScene, id: string): PaintGeometry | undefined {
  const prefix = [...scene.layers.keys()].filter(prefix => id.startsWith(prefix)).sort((a,b)=>b.length-a.length)[0]
  return prefix === undefined ? undefined : scene.layers.get(prefix)
}
export function inheritedPaint(scene: PaintScene, id: string): Partial<Record<ElementId,number>> {
  const gains: Partial<Record<ElementId,number>> = {}
  for(const ref of scene.references)if(id.startsWith(ref.prefix))for(const [e,n]of Object.entries(ref.gains))gains[e as ElementId]=Math.max(gains[e as ElementId]??0,n!)
  return gains
}
