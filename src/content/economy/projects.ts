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
  add(1, title, '完成工程研究后，稳定产出变为原来的四倍，承载增加两点。新增的投资能加快下一轮重建。', [course(1, i + 1)])
add(1, '二级串联', '首次重铸后，用星尘将串联上限永久提高一级。', [research('r.amp.2')], 'project.amp.2')
add(2, '熔合入门', '开始供应熔合元素，并让使魔自动购买元素升级和普通工坊升级。', [research('r.fusion')], 'project.workshop.fusion')
add(2, '星炉扩建', '承载增加十二点，解锁炉灵。扩建后可研究三级串联。', [research('r.forge.expand'), research('r.amp.3')], 'project.workshop.forge')
add(2, '联合供给', '承载增加十二点，解锁目标队列和供给预设轮换。生产多种材料时可以共用已有的增幅链。', [research('r.fusion.control')], 'project.workshop.supply')
add(2, '复合构筑', '应用任意一种第二章的结构阵律，承载增加十二点。发现阵律后，还能通过精研提高加成。', [research('r.matrix.composite')], 'project.workshop.composite')
add(2, '首次升阶', '完成升阶并投资冕晶后，可购买第四级串联。原有的星图和投资会自动恢复。', [{ kind: 'milestone', id: 'ability.crownInvestment' }], 'project.workshop.ascend')
add(2, '冕晶整合', '再增加十二点承载。使用两种熔合材料后进入第三章。', [research('r.crown.integration')], 'project.workshop.crown')
add(3, '黄金阵核', '解锁五角阵核，单独供应玄。精研可强化黄金阵核和嵌套结构。', [research('r.pent')])
add(3, '子阵传递', '解锁一层子阵，承载增加八点。可领取样机并复制使用。通过供给预设在原位替换源阵时，已有的增幅链会保留。', [research('r.sub')])
add(3, '结构耦合', '母阵的和声、同调等局部结构也能提高子阵传入的产出。解锁自动升阶和冕晶投资设置。', [research('r.sub.structure')], 'project.sub.structure')
add(3, '宽带嵌套', '传递阈值提高到三百，超出部分按四次方根传递。', [research('r.sub.bandwidth')])
add(3, '基础铭文', '研究铭文和布局。可以给内核配上元素铭文，给放大回路配上承载铭文。', [research('r.ins'), research('r.ins.layout')], 'project.sub.inscription-entry')
add(3, '第二层嵌套', '生产时最多计算两层子阵，承载增加六点。可以组合已有的子阵，再配置铭文。', [research('r.sub.depth2')])
add(3, '铭文编排', '解锁更长的铭文和自由布局，可同时调整子阵的结构和本层承载。', [research('r.ins2'), research('r.ins.free')])
add(4, '曲线入门', '解锁圆弧，承载增加六点。曲线对产出的贡献可用于满足归一条件。', [research('r.arc')])
add(4, '曲线耦合', '应用曲线后，传递阈值提高到十万，超出部分按平方根传递。归一后可投资永久生产。', [research('r.sub.curve')])
add(4, '首次永久投资', '用曲线满足归一条件，在重置面板结算律印，投资永久生产。恢复原有投资后，可继续研究随流承载和外围共鸣。', [upgrade('u.law.force')], 'project.sub.unity')
add(4, '动态调谐', '首次归一后，增幅阵的承载可随输入量增长，能处理更多子阵产出。', [research('r.sub.follow')], 'project.sub.4.6')
add(4, '外围共鸣', '首次归一后，母阵最外层的对称、射线和交点加成也能提高子阵产出。', [research('r.sub.resonance')], 'project.sub.resonance')
add(4, '八级串联', '掌握外围共鸣后，提高串联上限。试着比较增加源阵、延长增幅链和提高串联效率各能增加多少收益。', [research('r.amp.8')], 'project.amp.8')
add(4, '三层共振', '子阵可嵌套三层，承载增加六点。', [research('r.sub.depth3')])
add(4, '有限回环', '子阵可以循环引用。生产最多计算四层，最后一层只计算自身的阵核和结构。', [research('r.sub.cycle')])
add(4, '花瓣构筑', '解锁玫瑰线，承载增加六点。可调整子阵内部的匹配和覆盖范围。', [research('r.rose')])
add(4, '复合曲线', '解锁内摆线和黄金螺线，承载各增加六点。精研曲线可强化已用到的阵律。', [research('r.cycloid'), research('r.spiral')], 'project.sub.4.7')
add(5, '地脉入门', '解锁地脉配置，承载增加二十四点。参与生产的节点可获得布局加成。', [research('r.ley')])
add(5, '线路扩展', '可配置的地脉线路增加，承载提高二十四点。', [upgrade('rw.lines')])
add(5, '地镜配置', '增幅阵也能获得地脉加成，承载增加二十四点。', [upgrade('rw.lens')])
add(5, '进阶地脉', '增加阵位、线路和承载，为搭建十个节点的命名构型做准备。', [research('r.ley2')])
add(5, '跨阵铭文', '最外层的元素铭文也能提高整个子阵组合传入的产出。', [research('r.sub.inscription')], 'project.sub.inscription')
add(5, '通量匹配', '启用地镜配置后，传递阈值提高到一亿，超出部分的传递指数提高到四分之三。', [research('r.sub.flux')])
add(5, '通量承载', '提高随流承载，让串联的增幅阵能处理更多来自子阵的产出。', [research('r.sub.follow2')], 'project.sub.follow2')
add(5, '完整传递', '子阵中每种元素的产出都会完整传给母阵。章节和货币倍率只在实际生产的生成阵上计算一次。', [research('r.sub.full')])
add(5, '五层联接', '第五层子阵也能完整传递产出。满足德萨格构型的晋阶条件后，可解锁第六层，进入毕业作品阶段。', [research('r.sub.depth5'), { kind: 'milestone', id: 'ability.subLey' }])
for (let slot = 0; slot < 7; slot++) {
  add(6, `作品${slot + 1} · 毕业试制`, '入门和进阶认可免费。每件毕业作品只需支付一次材料费，可加入供给队列。完成第一、三、五、六件作品时，分别解锁第七、八、九、十层子阵。完成第二、四件时，增加承载和铭位。', [{ kind: 'album', id: '', slot, stage: 3 }])
  if (slot === 1) add(6, '作品联调', '完成两件作品后，可继续研究随流承载，调整生成阵和增幅阵的分工。', [research('r.sub.follow3')], 'project.sub.follow3')
  if (slot === 5) add(6, '终阶调谐', '研究最后一级随流承载，为最后一件毕业作品供应材料。', [research('r.sub.follow4')], 'project.sub.follow4')
}

for (const node of BAL.v9.amplifier.tuning) add(node.tier, `串联调谐 ${node.grade}`,
  `后续串联保留的倍率指数提高到 ${Math.round(node.efficiency * 100)}%，已有的增幅链也会立即获得加成。重铸、升阶和归一后都保留这项加成。`,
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
