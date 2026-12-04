import { measureMainThread } from '../../core/performance'
import { t, useLocale } from '../../i18n'
import { coloredPaths } from './inkDrawing'
import { useCallback, useContext, useMemo, useState } from 'react'
import { SkinContext } from '../skin'
import { TiledNested } from './TiledNested'
import { SIGIL_APPEARANCE as A, insideWard, studioColor } from './appearance'
import { curvesPath, polyPath, rayFadeRange, type RayFade } from './render'
import { R } from '../../core/registry'
import type { ShapeDef, ShapeGeom, SigilAnalysis } from '../../core/sigil/types'
import type { PaintJunctions, PaintPath, PaintPlan, PaintView } from './tile-plan'

const cachedPaths = new WeakMap<ShapeGeom, string>()
const cachedJunctions = new WeakMap<SigilAnalysis['features']['points'], PaintJunctions>()

export function paintJunctions(points: SigilAnalysis['features']['points']): PaintJunctions {
  let packed = cachedJunctions.get(points)
  if (!packed) {
    const xy = new Float64Array(points.length * 2), strong = new Uint8Array(points.length)
    points.forEach((point, i) => { xy[2 * i] = point.p.x; xy[2 * i + 1] = point.p.y; strong[i] = point.ids.length >= 3 ? 1 : 0 })
    packed = { xy, strong }; cachedJunctions.set(points, packed)
  }
  return packed
}
/** Editor documents preserve unchanged shape objects through shareDoc. */
export function studioGeometries(shapes: ShapeDef[], cache: WeakMap<ShapeDef, ShapeGeom>) {
  return measureMainThread('geometry', () => {
    return shapes.flatMap(s => {
      let g = cache.get(s)
      if (!g) { g = R.primitives.get(s.prim)?.geom(s.p); if (g) cache.set(s, g) }
      return g ? [{ s, g }] : []
    })
  })
}

export function studioPaintPlan(geoms: {s: ShapeDef; g: ShapeGeom}[], analysis: SigilAnalysis, fade: RayFade, colors: Record<string,string>, emphasis = new Set<string>(), dim = false, selected = new Set<string>(), direct = new Set<string>(), unscored = false): PaintPlan {
  return measureMainThread('paint', () => {
    const active = new Set(analysis.features.shapes.filter(s=>s.active).map(s=>s.id))
    const paths: PaintPath[] = []
    for(const c of analysis.cores) if(c.core.kind==='polygon') paths.push({d:polyPath(c.core.vertices),fade:null,fill:colors[c.core.element],opacity:dim&&!c.core.shapeIds.some(id=>emphasis.has(id))?.02:.07})
    let extent=1
    for(const {s,g} of geoms) {
      let d=cachedPaths.get(g); if(!d) { d=curvesPath(g.curves); cachedPaths.set(g,d) }
      const f=rayFadeRange(g.curves,fade)
      extent=Math.max(extent,g.extent,f?.to??0)
      const sel=selected.has(s.id),hi=emphasis.has(s.id)
      const onFace = colors.faceInk && insideWard(g)
      const ink = sel || s.guide ? (onFace ? colors.faceSelect : colors.ley) : (onFace ? colors.faceInk : colors.gold)
      paths.push({d,fade:f,ink,opacity:direct.has(s.id)?0:s.guide?A.guideOpacity:sel?1:!unscored&&!active.has(s.id)?A.inactiveOpacity:hi?1:dim?.28:A.activeOpacity,width:hi||sel?A.selectedStroke:A.studioStroke,dash:s.guide?[3,5]:unscored||active.has(s.id)?undefined:[2,4]})
      paths.push(...coloredPaths(s, { opacity: direct.has(s.id) ? 0 : sel || hi ? 1 : !unscored && !active.has(s.id) ? A.inactiveOpacity : dim ? .28 : 1 }))
    }
    return {roots:[{id:'studio',ref:'studio',c:{x:0,y:0},r:1,rot:0}],definitions:[{key:'studio',depth:0,paths,extent,children:[]}],junctions:paintJunctions(analysis.features.points)}
  })
}

/** The painter owns no Game state and never blocks production or input on a frame. */
export function StudioPaint({geoms,analysis,fade,view,emphasis,dim,selected,direct,panning,unscored=false}: {unscored?:boolean;panning:boolean;geoms:{s:ShapeDef;g:ShapeGeom}[];analysis:SigilAnalysis;fade:RayFade;view:PaintView;emphasis:Set<string>;dim:boolean;selected:Set<string>;direct:Set<string>}) {
  useLocale()
  const [failed,setFailed]=useState(false), [attempt,setAttempt]=useState(0)
  const onError=useCallback(()=>setFailed(true),[])
  const skin = useContext(SkinContext)
  const colors = useMemo(() => {
    const css = getComputedStyle(document.documentElement)
    const palette = Object.fromEntries(['gold', 'ley', ...R.resources.all().map(r => r.id)].map(k => [k, studioColor(css, `--${k}`) || A.fallbackInk]))
    palette.faceInk = css.getPropertyValue('--skin-face-ink').trim()
    palette.faceSelect = css.getPropertyValue('--skin-face-select').trim()
    return palette
  }, [skin])
  // Camera input may change ray fade every frame. Build the exact plan only
  // when the renderer requests it, after the existing camera debounce.
  const plan = useMemo(() => {
    let prepared: PaintPlan | undefined
    return () => prepared ??= studioPaintPlan(geoms, analysis, fade, colors, emphasis, dim, selected, direct, unscored)
  }, [unscored,geoms,analysis,fade.from,fade.span,colors,emphasis,dim,selected,direct])
  return <><TiledNested key={attempt} plan={plan} view={view} ink={colors.gold} onError={onError} renderer="studio-worker" timeoutMs={15000} panning={panning}/>{failed&&<g transform={`translate(${-view.ox/view.ppu} ${view.oy/view.ppu}) scale(${1/view.ppu} ${-1/view.ppu})`}><foreignObject x={80} y={65} width={240} height={72}><div style={{color:'var(--text-1)',background:'var(--bg-1)',padding:8,fontSize:'.75rem'}}>{t('ui.text.bc153546f9')}<button className="btn sm" onClick={()=>{setFailed(false);setAttempt(x=>x+1)}}>{t('ui.text.e41b32e21f')}</button></div></foreignObject></g>}</>
}
