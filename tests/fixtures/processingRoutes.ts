import { processingShowcase, orbit, ring, radialCoat, wheel, starSeal, bilateral, type ProcessingShowcase } from './processingShowcase'
import { emptyDoc } from '../../src/core/sigil/types'
import { coat, route } from './processingExamples'

export function closedStar(R = .84) {
  let doc = starSeal(R, 0, .88)
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + i * Math.PI / 3
    doc = route(doc, [[R*Math.cos(a),R*Math.sin(a)],[.88*Math.cos(a),.88*Math.sin(a)]])
  }
  return doc
}

/** Ordinary native geometry, identical 220-point paint budgets. Each family
 * shows an editable sequence rather than granting a special prefab bonus. */
export function processingRoutes(amount = 220): Record<string, ProcessingShowcase> {
  const item = (name: string, doc: ProcessingShowcase['doc'], recipe: ProcessingShowcase['recipe'] = 'fire'): ProcessingShowcase => ({ name, doc, recipe, role: 'scheme' })
  const controls = processingShowcase(amount)
  return {
    'route-ring-start': item('环域① 单环', coat(ring(emptyDoc(), .96), amount)),
    'route-ring-thin': item('环域② 添加内环', coat(ring(ring(emptyDoc(), .96), .85), amount)),
    'route-ring-balanced': item('环域③ 调整内外比例', coat(ring(ring(emptyDoc(), .96), .68), amount)),
    'route-ring-layered': { ...item('对照·继续加环', coat(ring(ring(ring(emptyDoc(), .96), .68), .44), amount)), role: 'control' },
    'route-dual-start': item('调和① 两仪分区', wheel(2, [], amount), 'steam'),
    'route-dual-ring': { ...item('对照·过早加环', wheel(2, [.62], amount), 'steam'), role: 'control' },
    'route-dual-six': item('调和② 六方墨印', wheel(6, [], amount), 'steam'),
    'route-dual-eight': item('调和③ 八方环印', wheel(8, [.62], amount), 'steam'),
    'route-flower-start': item('轮转① 三叶', radialCoat(orbit(3, .42, .42), 3, amount)),
    'route-flower-six': item('轮转② 六瓣·调整间距', radialCoat(orbit(6, .52, .439), 6, amount)),
    'route-flower-center': item('轮转③ 中央环印', radialCoat(orbit(6, .44, .44, .3), 6, amount)),
    'route-flower-fast': item('轮转·侧重加工速度', radialCoat(orbit(6, .6, .359), 6, amount)),
    'route-star-start': item('星印① 六芒', radialCoat(starSeal(.84, 0), 6, amount)),
    'route-star': item('星印② 围合外部空白', radialCoat(closedStar(), 6, amount)),
    'route-bilateral': { ...item('对照·双色星莲', bilateral(orbit(6, .44, .44, .3), amount), 'steam'), role: 'control' },
    ...Object.fromEntries(['show-single', 'show-collapse', 'show-grid', 'show-flower', 'show-flower-skew', 'show-steam-flat', 'show-bilateral-flat'].map(k => [k, { ...controls[k], role: 'control' as const }])),
  }
}
