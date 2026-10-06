import { R, defineFamiliar } from '../../core/registry'
import { BAL } from './balance'
import { Game } from '../../core/economy/game'
import { goalComplete, goalStatus, type ProgressGoal } from '../../core/economy/goals'
import type { StageProjectDef } from '../../core/economy/types'

const research = (id: string): ProgressGoal => ({ kind: 'research', id })
const upgrade = (id: string): ProgressGoal => ({ kind: 'upgrade', id, level: 1 })
const ordinals = new Map<number, number>()
const add = (chapter: number, title: string, description: string, goals: ProgressGoal[], id?: string) => {
  if (id) return R.projects.register({ id, chapter, title, description, goals })
  const n = (ordinals.get(chapter) ?? 0) + 1; ordinals.set(chapter, n)
  return R.projects.register({ id: `project.${chapter >= 3 ? 'sub.' : ''}${chapter}.${n}`, chapter, title, description, goals })
}
const course = (chapter: number, n: number) => research(`r.course.${chapter}.${n}`)

for (const [i, title] of ['元素供给', '分流与储备', '放大回路', '星尘基础'].entries())
  add(1, title, '完成工程研究，稳定产出提高四倍、绘图预算增加两点；以新投资缩短下一轮重建。', [course(1, i + 1)])
add(1, '二级串联', '首次重铸后，用星尘增加一级永久串联深度。', [research('r.amp.2')], 'project.amp.2')
add(2, '熔合入门', '建立熔合供给，元素和普通工坊交给使魔投资。', [research('r.fusion')], 'project.workshop.fusion')
add(2, '星炉扩建', '增加十二点绘图预算并开放炉灵，扩建后尝试三级串联。', [research('r.forge.expand'), research('r.amp.3')], 'project.workshop.forge')
add(2, '联合供给', '增加十二点绘图预算，开放目标队列和供给预设轮换；多种材料共用已有增幅链。', [research('r.fusion.control')], 'project.workshop.supply')
add(2, '复合构筑', '应用任一种第二章结构阵律，扩建十二点绘图预算。发现阵律后，可用精研继续强化结构收益。', [research('r.matrix.composite')], 'project.workshop.composite')
add(2, '首次飞升', '完成飞升并投入冕晶成长；可购买第四级串联，旧星图与投资自动恢复。', [{ kind: 'milestone', id: 'ability.crownInvestment' }], 'project.workshop.ascend')
add(2, '冕晶整合', '扩建最后十二点绘图预算，应用两种熔合材料后进入第三章。', [research('r.crown.integration')], 'project.workshop.crown')
add(3, '黄金阵核', '获得五角阵核，建立独立的玄质供给；用精研强化黄金阵核与嵌套结构。', [research('r.pent')])
add(3, '子阵传递', '开放单层子阵与八点绘图预算。领取可复制样机；供给预设在原位替换源阵，保留放大链。', [research('r.sub')])
add(3, '结构耦合', '让母体的和声、同调等局部结构增强引入的产出，并开放可配置的自动升阶与冕晶投资。', [research('r.sub.structure')], 'project.sub.structure')
add(3, '宽带嵌套', '提升传递阈值至三百，超额部分按四次根传递。强化子体构筑，保留更多传递收益。', [research('r.sub.bandwidth')])
add(3, '基础铭文', '研究铭文与布局，将元素铭文用于内核、承载铭文用于放大回路。', [research('r.ins'), research('r.ins.layout')], 'project.sub.inscription-entry')
add(3, '第二层嵌套', '经济展开深度提高至二层，增加六点绘图预算；组合已有子阵并配置铭文。', [research('r.sub.depth2')])
add(3, '铭文编排', '开放更长铭文与自由布局，改进同一个子体的结构与局部预算。', [research('r.ins2'), research('r.ins.free')])
add(4, '曲线入门', '解锁圆弧，增加六点绘图预算；让曲线实际参与产出和归一条件。', [research('r.arc')])
add(4, '曲线耦合', '用真实曲线应用提高传递阈值至十万，超额部分按平方根传递。下一步归一可以投资永久生产。', [research('r.sub.curve')])
add(4, '首次永久投资', '用曲线满足归一条件，在重置面板结算律印并投入永久生产。恢复已有投资后继续研究随流承载与外围共鸣。', [upgrade('u.law.force')], 'project.sub.unity')
add(4, '动态调谐', '首次归一后，放大器承载可随输入增长，改善子阵扩展后的实际交付。', [research('r.sub.follow')], 'project.sub.4.6')
add(4, '外围共鸣', '完成首次归一后，让最外层对称、射线与交点的全阵加成作用于子源。', [research('r.sub.resonance')], 'project.sub.resonance')
add(4, '八级串联', '掌握外围共鸣后扩展串联上限，比较增加源阵、延长链条与提高串联效率的收益。', [research('r.amp.8')], 'project.amp.8')
add(4, '三层共振', '开放三层子阵与六点绘图预算，编排更深的几何组合。', [research('r.sub.depth3')])
add(4, '有限回环', '允许子阵循环引用，按路径展开至四层。深度耗尽后只保留该层的本地阵核与结构。', [research('r.sub.cycle')])
add(4, '花瓣构筑', '解锁玫瑰线并增加六点绘图预算，调整子阵内部的匹配与覆盖。', [research('r.rose')])
add(4, '复合曲线', '解锁摆线和螺旋线，各增加六点绘图预算；用曲线精研强化实际应用的阵律。', [research('r.cycloid'), research('r.spiral')], 'project.sub.4.7')
add(5, '地脉入门', '解锁地脉配置，增加二十四点绘图预算，让真实生产节点获得布局奖励。', [research('r.ley')])
add(5, '线路扩展', '增加可配置地脉线路与二十四点绘图预算，为高级构型提供空间。', [upgrade('rw.lines')])
add(5, '地镜配置', '让放大器获得地脉增益，增加二十四点绘图预算，发展布局与串联的组合。', [upgrade('rw.lens')])
add(5, '进阶地脉', '增加设施位、线路与绘图预算，为十节点命名构型准备工作台。', [research('r.ley2')])
add(5, '跨阵铭文', '让最外层的元素铭文增强整个子阵组合引入的产出，尝试外围与内核的不同分工。', [research('r.sub.inscription')], 'project.sub.inscription')
add(5, '通量匹配', '运行实际地镜配置，把传递阈值提高至一亿，超额传递指数提高至四分之三。', [research('r.sub.flux')])
add(5, '通量承载', '提高随流承载，让串联放大器更充分地接收增长后的子阵产出。', [research('r.sub.follow2')], 'project.sub.follow2')
add(5, '完整传递', '子阵完整向量进入母体；外部章节与货币倍率在实际发生器结算一次。', [research('r.sub.full')])
add(5, '五层联接', '把完整传递用于第五层组合；完成多源命名地脉后获得第六层并进入毕业。', [research('r.sub.depth5'), { kind: 'milestone', id: 'ability.subLey' }])
for (let slot = 0; slot < 7; slot++) {
  add(6, `作品${slot + 1} · 毕业试制`, '入门与进阶认可免费；每项毕业作品支付一次材料费，可交给供给队列。完成一／三／五／六项获得七／八／九／十层，二／四项增加承载与铭文预算。', [{ kind: 'album', id: '', slot, stage: 3 }])
  if (slot === 1) add(6, '作品联调', '完成两项作品后，研究更强的随流承载，重新比较发生器与放大器的分工。', [research('r.sub.follow3')], 'project.sub.follow3')
  if (slot === 5) add(6, '终阶调谐', '研究最终随流承载档位，继续改善最后一项作品的材料供给。', [research('r.sub.follow4')], 'project.sub.follow4')
}

for (const node of BAL.v9.amplifier.tuning) add(node.tier, `串联调谐 ${node.grade}`,
  `后续串联保留的倍率指数提高至 ${Math.round(node.efficiency * 100)}%，立即增强已有增幅链；三种重置均保留。`,
  [research(`r.amp.eff.${node.grade}`)], `project.amp.eff.${node.grade}`)

export function projectProgress(g: Game, p: StageProjectDef): { fraction: number; complete: boolean } {
  if (g.state.flags[`legacy.project.${p.id}`]) return { fraction: 1, complete: true }
  const values = p.goals.map(goal => goal.kind === 'research' ? Math.min(1, g.researchLevel(goal.id) / (R.research.get(goal.id)?.levels ?? 1)) : Number(goalComplete(g, goal)))
  const fraction = values.reduce((a, b) => a + b, 0) / values.length
  return { fraction, complete: values.every(v => v === 1) }
}

Game.grantChecks.push((g, grant) => {
  if (grant === 'familiar.ascend') return g.hasResearch('r.sub.structure')
  if (grant === 'familiar.restore') return g.state.life.reforges > 0 || g.state.life.ascensions > 0 || g.state.life.unities > 0
  if (grant === 'automation.queue') return g.state.ward >= 3 || g.hasResearch('r.fusion.control')
  if (grant === 'familiar.workshop') return g.state.ward >= 2 && g.hasResearch('r.fusion')
  if (grant === 'familiar.element') return g.state.ward >= 2 && g.hasResearch('r.fusion')
  if (grant === 'familiar.forge') return g.state.ward >= 2 && (g.hasResearch('r.forge.expand') || g.researchMaxed('r.course.2.2'))
  if (grant === 'familiar.chart') return g.state.life.ascensions > 0
  if (grant === 'familiar.unity' && g.state.ward >= 5 && g.state.life.unities > 0) {
    if (g.recoveryInvestmentsReady()) g.state.flags['milestone.unityRecovery'] = 1
    return !!g.state.flags['milestone.unityRecovery']
  }
  return false
})
defineFamiliar({ id: 'fam.restore', grant: 'familiar.restore', nameKey: 'fam.restore', descKey: 'fam.restore.desc',
  nextIn: g => Math.min(...(['workshop', 'element', 'aether'] as const).map(group => g.nextPurchaseTime(group, true))),
  act: g => {
    for (const u of R.upgrades.all().filter(u => ['workshop', 'element', 'aether'].includes(u.group) && u.visible(g.state)))
      g.buyUpgradeN(u.id, Math.max(0, (g.state.flags[`rebuild.${u.id}`] ?? 0) - (g.state.upgrades[u.id] ?? 0)))
  } })
defineFamiliar({ id: 'fam.queue', grant: 'automation.queue', nameKey: 'fam.queue', descKey: 'fam.queue.desc',
  nextIn: g => g.activeGoal() ? goalStatus(g, g.activeGoal()!).seconds : Infinity })
Game.wardRequirementHooks.push((g, next) => {
  if (next !== 6) return []
  const ids = ['rw.lines', 'rw.lens']
  const done = ids.filter(id => (g.state.upgrades[id] ?? 0) > 0).length
  return [{ key: 'ward.req.leyInvestments', params: {}, progress: done / ids.length, ok: done === ids.length }]
})
