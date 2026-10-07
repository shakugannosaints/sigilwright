import {expect,it} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {importDesignPackage} from '../src/core/save/designPackage'
const code='SWDP1.eNqlkEEOgjAQRa9iZt0YQSjSY-jSsEBotDG02KLBkN7DxHO49TYuvIVTImgiC42bTmY6__X_NnDg2gglgXkEtkLmwCDnRqwlEJBpwbG_ny6383VEPRxppSoDbOkl5LnnugYECpEwoMhVBqwByetqwXfAQgJmk5b8pQPj9oy7RESpRYGzkssKp6XTZjWwCYHs2JZ5u6ZVhXUcRpMoplOfRnEwiym1lnTQoIMGPdTsV8NMjecYnbVU7HOH8K1Nep7_Ec4fCDf9LtxvPry3UO7RFoZ-_v0pDJfYBy_0l1o'
it.each([false,true])('preserves the cycle research gate for supplied mutual pentagons (unlocked=%s)',unlocked=>{
  const g=new Game();g.state.ward=6;g.state.research=R.research.all().filter(r=>unlocked||r.id!=='r.sub.cycle').map(r=>r.id);g.state.rules=Object.fromEntries(R.rules.all().map(r=>[r.id,'mastered']));g.invalidate()
  g.importDesignBundle(importDesignPackage(code))
  expect(g.state.designOrder).toHaveLength(2)
  expect(g.stats.get('sub.cycles')).toBe(unlocked?1:0)
  for(const id of g.state.designOrder){
    const a=g.analysisFor(id)!
    expect(a.features.geometry?.order).toBe(unlocked?5:1)
    expect(a.symmetry.mirror).toBe(unlocked)
    expect(a.lines.some(l=>l.rule==='gl.rotation'&&l.active)).toBe(unlocked)
    expect(a.lines.some(l=>l.rule==='gl.mirror'&&l.active)).toBe(unlocked)
  }
})
