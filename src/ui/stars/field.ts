import type { StarDef, StarSky } from '../../core/economy/types'
import { SKY_CURRENCY } from '../../core/economy/types'
import { isPaintSky, type PaintSky } from '../../core/paint/stars'

export const STAR_CHARTS = ['stardust', 'crown', 'seal'] as const
export type StarChart = typeof STAR_CHARTS[number]
export const DUST_CONSTELLATIONS = ['I', 'II', 'III', 'IV', 'V'] as const
export const CHART_PAINT: Record<StarChart, PaintSky> = {stardust:'paintDust',crown:'paintCrown',seal:'paintSeal'}
export const STAR_FIELD_BOUNDS = {minX:-650,maxX:1650,minY:-460,maxY:1380}
export const STAR_FIELD_OVERVIEW = {x:500,y:460,zoom:.32}
export const chartForSky = (sky: StarSky): StarChart => SKY_CURRENCY[sky]
export type FieldStar = StarDef & {paint:boolean;angle?:number}

// Compose connected branches in their own open sectors. These are fixed display
// coordinates, never a force simulation: ownership and locale cannot move a key.
const FIELD_POSITIONS: Record<string, readonly [number, number]> = {
  's4.crown':[940,30], 's4.gate':[1080,230],
  's.paintDust.entry':[-210,200], 's.paintDust.earth':[-470,70],
  's.paintDust.water':[-440,-140], 's.paintDust.wind':[-230,-260],
  's.paintDust.source1':[-40,10], 's.paintDust.source2':[100,-170],
  's.paintDust.section':[-30,380], 's.paintDust.reference':[40,600],
  's.paintDust.region':[-200,530], 's.paintDust.fusion':[-200,800],
  's.paintDust.quota1':[-450,380], 's.paintDust.ampCapacity1':[-440,650],
  's.paintDust.ampCapacity2':[-400,900],
  's.paintSeal.quota5':[500,760], 's.paintSeal.quota4':[650,1150],
  's.paintSeal.ampCapacity6':[1420,850], 's.paintSeal.ampCapacity7':[1250,1050],
  's.paintSeal.ampCapacity8':[1150,750],
  's.paintSeal.ampFollow':[0,1000], 's.paintSeal.ampFollow1':[100,1180],
  's.paintSeal.ampFollow2':[330,1250], 's.paintSeal.ampFollow3':[500,1000],
  's.paintSeal.fireWaterWind':[270,520], 's.paintSeal.fireWind':[-150,650],
  's.paintSeal.earthWaterWind':[260,850],
}

/** Layout is presentation only: IDs, prices and economic chart membership stay intact. */
export function starField(defs: readonly StarDef[], sky: StarSky): FieldStar[] {
  const paintSky=CHART_PAINT[chartForSky(sky)]
  return defs.filter(s=>(s.sky??'I')===sky&&!isPaintSky(sky)||s.sky===paintSky).map(s=>{
    if(s.sky===paintSky){
      const [x,y]=FIELD_POSITIONS[s.id]??[s.x,s.y]
      return {...s,paint:true,x,y}
    }
    if(s.sky==='crown'){
      const scale=s.id.startsWith('c2.')?1.2:1.65
      return {...s,paint:false,x:500+(s.x-500)*scale,y:320+(s.y-320)*scale}
    }
    const [x,y]=FIELD_POSITIONS[s.id]??[s.x,s.y]
    return {...s,paint:false,x,y}
  })
}
/** Real branch edges connect stable star positions. */
export function fieldLink(a:FieldStar,b:FieldStar):string {
  return `M${a.x} ${a.y}L${b.x} ${b.y}`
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
    if(!best)for(let y=STAR_FIELD_BOUNDS.minY+20;y<STAR_FIELD_BOUNDS.maxY-20;y+=25)for(let x=STAR_FIELD_BOUNDS.minX+50;x<STAR_FIELD_BOUNDS.maxX-50;x+=35)consider(x,y)
    const selected=best??{x:item.x,y:item.y+22,box:{left:item.x-width/2,top:item.y+22,right:item.x+width/2,bottom:item.y+22+height}}
    placed.push(selected.box)
    result.set(item.id,{x:selected.x,y:selected.y+font*.9,costY:selected.y+item.lines.length*line+22*scale+10,leader:Math.abs(selected.x-item.x)>1||Math.abs(selected.y-item.y-22)>1})
  }
  return result
}
