import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { PAINT_DETAIL_LIMIT, paintContributionSummary } from '../src/core/paint/details'
import { PAINT_LINE_LIMIT } from '../src/core/paint/types'

it('settles millions of colored instances with bounded details, complete quota and full contribution counts', () => {
  const g = new Game()
  g.state.ward=6
  g.state.flags['album.0.3']=1 // Fixture certificate opens the real seven-layer capability.
  g.state.research=R.research.all().filter(r=>!r.retired&&!r.disabled).map(r=>r.id)
  g.state.research.push('r.coating.entry')
  for (const rule of R.rules.all()) g.state.rules[rule.id]='mastered'
  g.invalidate()
  const plain=addShape(emptyDoc(),'tri',{ cx:0,cy:0,R:.3,rot:0 }).doc
  const leaf=g.createDesign('colored leaf',{ ...plain,shapes:plain.shapes.map(s=>({ ...s,paint:[{ from:0,to:1,color:'fire' as const,strength:1 }] })) })
  let root=leaf
  for (let depth=0;depth<7;depth++) {
    let doc=addShape(emptyDoc(),'tri',{ cx:0,cy:0,R:.35,rot:0 }).doc
    doc.shapes[0].paint=[{ from:0,to:1,color:'fire',strength:1 }]
    for(let i=0;i<8;i++)doc=addShape(doc,'sub',{ did:Number(root.slice(1)),cx:0,cy:0,r:.95,rot:i*Math.PI/12 }).doc
    root=g.createDesign('layer '+depth,doc)
  }
  const painted=g.productionShape(root)!.economy!,paint=painted.paint!
  expect(g.economicSubDepth()).toBeGreaterThanOrEqual(7)
  expect(paint.complete).toBe(true)
  expect(paint.linesTruncated).toBe(true)
  expect(paint.used).toBeCloseTo(8)
  expect(Object.keys(paint.source).length).toBeLessThanOrEqual(PAINT_DETAIL_LIMIT)
  expect(paint.lines.length).toBeLessThanOrEqual(PAINT_LINE_LIMIT)
  expect(JSON.stringify(paint).length).toBeLessThan(1_500_000)
  expect(paintContributionSummary(paint,'source').count).toBe(String((8**8-1)/7))
  g.saveDesign(leaf,plain)
  for(const id of g.state.designOrder.filter(id=>id!==leaf)) {
    const doc=g.state.designs[id].doc
    g.saveDesign(id,{ ...doc,shapes:doc.shapes.map(s=>({ ...s,paint:undefined })) })
  }
  const unpainted=g.productionShape(root)!.economy!
  expect(unpainted.output.fire.gt(0)).toBe(true)
  expect(painted.output.fire.div(unpainted.output.fire).toNumber()).toBeCloseTo(1.15,9)
},30000)
