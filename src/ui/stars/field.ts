import type { StarDef, StarSky } from '../../core/economy/types'
import { SKY_CURRENCY } from '../../core/economy/types'
import { isPaintSky, type PaintSky } from '../../core/paint/stars'

export const STAR_CHARTS = ['stardust', 'crown', 'seal'] as const
export type StarChart = typeof STAR_CHARTS[number]
export const DUST_CONSTELLATIONS = ['I', 'II', 'III', 'IV', 'V'] as const
export const CHART_PAINT: Record<StarChart, PaintSky> = {stardust:'paintDust',crown:'paintCrown',seal:'paintSeal'}
export const STAR_FIELD_BOUNDS = {minX:-440,maxX:1440,minY:-230,maxY:910}
export const STAR_FIELD_OVERVIEW = {x:500,y:335,zoom:.5}
export const chartForSky = (sky: StarSky): StarChart => SKY_CURRENCY[sky]
export type FieldStar = StarDef & {paint:boolean;angle?:number}

/** Layout is presentation only: IDs, prices and economic chart membership stay intact. */
export function starField(defs: readonly StarDef[], sky: StarSky): FieldStar[] {
  const paintSky=CHART_PAINT[chartForSky(sky)],paint=defs.filter(s=>s.sky===paintSky)
  return defs.filter(s=>(s.sky??'I')===sky&&!isPaintSky(sky)||s.sky===paintSky).map(s=>{
    if(s.sky===paintSky){
      const angle=-Math.PI/2+paint.indexOf(s)*Math.PI*2/paint.length
      return {...s,paint:true,angle,x:500+780*Math.cos(angle),y:320+480*Math.sin(angle)}
    }
    if(s.sky==='crown'){
      const scale=s.id.startsWith('c2.')?1.2:1.65
      return {...s,paint:false,x:500+(s.x-500)*scale,y:320+(s.y-320)*scale}
    }
    return {...s,paint:false}
  })
}
/** Peripheral dependencies follow the sky's rim instead of crossing the main constellation. */
export function fieldLink(a:FieldStar,b:FieldStar):string {
  if(a.angle===undefined||b.angle===undefined)return `M${a.x} ${a.y}L${b.x} ${b.y}`
  const turn=Math.atan2(Math.sin(b.angle-a.angle),Math.cos(b.angle-a.angle))
  return `M${a.x} ${a.y}A780 480 0 0 ${turn>0?1:0} ${b.x} ${b.y}`
}

/** Keep labels readable across locale and font preferences without moving musical keys. */
export function fieldLabels(items:{id:string;x:number;y:number;lines:string[];cost?:string}[],scale:number){
  const placed:{left:number;top:number;right:number;bottom:number}[]=[],result=new Map<string,{x:number;y:number;costY:number;leader:boolean}>()
  const font=24*scale,line=30*scale
  const textWidth=(text:string,size:number)=>[...text].reduce((n,c)=>n+size*(c.charCodeAt(0)>0x2e80?1.07:.65),0)
  for(const item of [...items].sort((a,b)=>b.lines.length-a.lines.length||a.y-b.y)){
    const width=Math.max(70*scale,...item.lines.map(l=>textWidth(l,font)),textWidth(item.cost??'',22*scale))+12
    const height=item.lines.length*line+(item.cost?28*scale+16:6)
    const valid=(x:number,y:number)=>{
      const box={left:x-width/2,top:y,right:x+width/2,bottom:y+height}
      if(box.left<STAR_FIELD_BOUNDS.minX||box.right>STAR_FIELD_BOUNDS.maxX||box.top<STAR_FIELD_BOUNDS.minY||box.bottom>STAR_FIELD_BOUNDS.maxY)return
      if(placed.some(b=>box.left<b.right+10&&box.right>b.left-10&&box.top<b.bottom+10&&box.bottom>b.top-10))return
      if(items.some(s=>box.left<s.x+14&&box.right>s.x-14&&box.top<s.y+14&&box.bottom>s.y-14))return
      return box
    }
    let best:{x:number;y:number;score:number;box:NonNullable<ReturnType<typeof valid>>}|undefined
    const consider=(x:number,y:number)=>{
      const box=valid(x,y)
      if(!box)return
      const score=(x-item.x)**2+(y-item.y-22)**2
      if(!best||score<best.score)best={x,y,score,box}
    }
    for(const dx of [0,-width*.6,width*.6,-width,width])for(const dy of [22,-height-22,80,-height-80,160,-height-160])consider(item.x+dx,item.y+dy)
    if(!best)for(let y=-220;y<900;y+=25)for(let x=-350;x<1400;x+=35)consider(x,y)
    const selected=best??{x:item.x,y:item.y+22,box:{left:item.x-width/2,top:item.y+22,right:item.x+width/2,bottom:item.y+22+height}}
    placed.push(selected.box)
    result.set(item.id,{x:selected.x,y:selected.y+font*.9,costY:selected.y+item.lines.length*line+22*scale+10,leader:Math.abs(selected.x-item.x)>1||Math.abs(selected.y-item.y-22)>1})
  }
  return result
}
