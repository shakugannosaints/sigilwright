import Decimal from 'break_eternity.js'
import { R } from '../../src/core/registry'
import { Game } from '../../src/core/economy/game'

/** The same nominal prerequisite contract in quotation and frozen replay.
 * A separate empty state reads prices without touching the paid campaign. */
export function researchPriceFloors() {
  const active=R.research.all().filter(r=>!r.retired),g=new Game()
  const floors:{id:string;parent:string;currency:string;cost:string}[]=[]
  for(let pass=0;pass<=active.length;pass++){
    let changed=false
    for(const r of active){
      const parents=new Set([...r.requires,...Object.keys(r.requiresLevels??{})])
      if(r.gateRule)for(const parent of active)if(parent.unlocks.rules?.includes(r.gateRule)||R.rules.get(r.gateRule)?.research===parent.id)parents.add(parent.id)
      for(const parent of parents){
        const level=Math.max(0,(r.requiresLevels?.[parent]??1)-1)
        g.state.research=level?[parent]:[];g.state.researchLv={[parent]:level}
        const predecessor=g.researchCost(parent)
        g.state.research=[];g.state.researchLv={}
        for(const [currency,current]of Object.entries(g.researchCost(r.id))){
          const needed=predecessor[currency]
          if(!needed?.gt(current.mul(1+1e-12)))continue
          if(r.costAt)throw Error(`A custom research bill needs explicit calibration: ${r.id}`)
          const rounded=new Decimal(needed.toPrecision(3))
          const cost=(rounded.lt(needed.mul(1-1e-12))?rounded.add(Decimal.pow(10,needed.log10().floor().sub(2))):rounded).toPrecision(3)
          r.cost[currency]=cost;r.costCurves??={}
          r.costCurves[currency]={...r.costCurves[currency],base:cost,linear:r.costCurves[currency]?.linear??0}
          floors.push({id:r.id,parent,currency,cost});changed=true
        }
      }
    }
    if(!changed)return floors
  }
  throw Error('Price prerequisite closure did not converge')
}
