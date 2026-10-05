import { R, defineFamiliar } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { goalStatus, type ProgressGoal } from '../../core/economy/goals'
import type { StageProjectDef } from '../../core/economy/types'

const research = (id: string): ProgressGoal => ({ kind: 'research', id })
const upgrade = (id: string): ProgressGoal => ({ kind: 'upgrade', id, level: 1 })
const ordinals = new Map<number, number>()
const add = (chapter: number, title: string, description: string, goals: ProgressGoal[]) => {
  const n = (ordinals.get(chapter) ?? 0) + 1; ordinals.set(chapter, n)
  return R.projects.register({ id: `project.${chapter >= 3 ? 'sub.' : ''}${chapter}.${n}`, chapter, title, description, goals })
}
const course = (chapter: number, n: number) => research(`r.course.${chapter}.${n}`)

for (const [i, title] of ['元素供给', '分流与储备', '放大回路', '星尘基础'].entries())
  add(1, title, '完成工程研究，稳定产出提高四倍、绘图预算增加两点；以新投资缩短下一轮重建。', [course(1, i + 1)])
for (const [title, ids] of [
  ['融合供给', [1]], ['星炉发展', [2]], ['串联配置', [3, 4]], ['冕晶投资', [5]], ['资源回响', [6]], ['持续共振', [7, 8]],
] as [string, number[]][]) add(2, title, '研究等级立即增加实际产出；每项研修逐步开放六点绘图预算，调整构筑参与后续成长。', ids.map(n => course(2, n)))
add(3, '黄金阵核', '获得五角阵核，建立独立的玄质供给。掌握规则时直接获得深化效果。', [research('r.pent')])
add(3, '子阵传递', '开放单层子阵与八点绘图预算。领取可复制样机；供给预设在原位替换源阵，保留放大链。', [research('r.sub')])
add(3, '宽带嵌套', '提升单层传递阈值至一千，超额部分按平方根传递。先让一项实际子阵参与和声或内切结构。', [research('r.sub.bandwidth')])
add(3, '第二层嵌套', '经济展开深度提高至二层，增加六点绘图预算；组合已有子阵并配置铭文。', [research('r.sub.depth2')])
add(3, '铭文编排', '开放更长铭文与自由布局，改进同一个子体的结构与局部预算。', [research('r.ins2'), research('r.ins.free')])
add(4, '曲线入门', '解锁圆弧，增加六点绘图预算；让曲线实际参与产出和归一条件。', [research('r.arc')])
add(4, '曲线耦合', '用真实曲线应用提高传递阈值至十万。下一步归一可以投资永久生产。', [research('r.sub.curve')])
add(4, '三层共振', '开放三层子阵，并把超额传递指数提高至四分之三。', [research('r.sub.depth3')])
add(4, '有限回环', '允许子阵循环引用，按路径展开至四层。深度耗尽后只保留该层的本地阵核与结构。', [research('r.sub.cycle')])
add(4, '花瓣构筑', '解锁玫瑰线并增加六点绘图预算，调整子阵内部的匹配与覆盖。', [research('r.rose')])
add(4, '动态调谐', '放大器承载可随输入增长，改善子阵扩展后的实际交付。', [research('r.sub.follow')])
add(4, '复合曲线', '解锁摆线和螺旋线，各增加六点绘图预算；掌握对应规则直接获得深化效果。', [research('r.cycloid'), research('r.spiral')])
add(5, '地脉入门', '解锁地脉配置，增加二十四点绘图预算，让真实生产节点获得布局奖励。', [research('r.ley')])
add(5, '线路扩展', '增加可配置地脉线路与二十四点绘图预算，为高级构型提供空间。', [upgrade('rw.lines')])
add(5, '地镜配置', '让放大器获得地脉增益，增加二十四点绘图预算，发展布局与串联的组合。', [upgrade('rw.lens')])
add(5, '进阶地脉', '增加设施位、线路与绘图预算，为十节点命名构型准备工作台。', [research('r.ley2')])
add(5, '通量匹配', '运行实际地镜配置，把传递阈值提高至一亿，随流承载提高至 0.005。', [research('r.sub.flux')])
add(5, '完整传递', '子阵完整向量进入母体；外部章节与货币倍率在实际发生器结算一次。', [research('r.sub.full')])
add(5, '五层联接', '把完整传递用于第五层组合；完成多源命名地脉后获得第六层并进入毕业。', [research('r.sub.depth5'), { kind: 'milestone', id: 'ability.subLey' }])
for (let slot = 0; slot < 7; slot++)
  add(6, `作品${slot + 1} · 毕业试制`, '入门与进阶认可免费；每项毕业作品支付一次材料费，可交给供给队列。完成一／三／五／六项获得七／八／九／十层，二／四项增加承载与铭文预算。', [{ kind: 'album', id: '', slot, stage: 3 }])

export function projectProgress(g: Game, p: StageProjectDef): { fraction: number; complete: boolean } {
  if (g.state.flags[`legacy.project.${p.id}`]) return { fraction: 1, complete: true }
  const values = p.goals.map(goal => goal.kind === 'research' ? Math.min(1, g.researchLevel(goal.id) / (R.research.get(goal.id)?.levels ?? 1)) : Number(goalStatus(g, goal).complete))
  const fraction = values.reduce((a, b) => a + b, 0) / values.length
  return { fraction, complete: values.every(v => v === 1) }
}

Game.grantChecks.push((g, grant) => {
  if (grant === 'familiar.restore') return g.state.life.reforges > 0 || g.state.life.ascensions > 0 || g.state.life.unities > 0
  if (grant === 'automation.queue') return g.state.ward >= 3
  if (grant === 'familiar.workshop') return g.state.ward >= 2 && g.hasResearch('r.fusion')
  if (grant === 'familiar.element') return g.state.ward >= 2 && g.researchLevel('r.course.2.1') > 0
  if (grant === 'familiar.forge') return g.state.ward >= 2 && g.researchMaxed('r.course.2.2')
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
