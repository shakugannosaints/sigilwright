import { R, defineFamiliar } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { goalStatus, type ProgressGoal } from '../../core/economy/goals'
import type { StageProjectDef } from '../../core/economy/types'

const research = (id: string): ProgressGoal => ({ kind: 'research', id })
const upgrade = (id: string): ProgressGoal => ({ kind: 'upgrade', id, level: 1 })
const ordinals = new Map<number, number>()
const add = (chapter: number, title: string, description: string, goals: ProgressGoal[]) => {
  const n = (ordinals.get(chapter) ?? 0) + 1; ordinals.set(chapter, n)
  return R.projects.register({ id: `project.${chapter}.${n}`, chapter, title, description, goals })
}
const course = (chapter: number, n: number) => research(`r.course.${chapter}.${n}`)

for (const [i, title] of ['元素供给', '分流与储备', '放大回路', '星尘基础'].entries())
  add(1, title, '完成工程研究，稳定产出提高四倍、绘图预算增加两点；以新投资缩短下一轮重建。', [course(1, i + 1)])
for (const [title, ids] of [
  ['融合供给', [1]], ['星炉发展', [2]], ['串联配置', [3, 4]], ['冕晶投资', [5]], ['资源回响', [6]], ['持续共振', [7, 8]],
] as [string, number[]][]) add(2, title, '研究等级立即增加实际产出；每项研修逐步开放六点绘图预算，调整构筑参与后续成长。', ids.map(n => course(2, n)))
const third = ['黄金阵核', '玄质支路', '匹配子阵', '嵌套供给', '铭文配置', '子阵效率', '双路分配', '嵌套预算', '高阶承载', '嵌套整合']
third.forEach((title, i) => add(3, title, i === 2 ? '提高普通产出与玄质，完成后可投资第二层嵌套。'
  : i === 6 ? '发展双路配送，完成后可投资第三层嵌套。'
    : '同步发展普通产出与玄质；中段和完成时扩大绘图预算。', [course(3, i + 1)]))
const fourth = ['流线构筑', '花瓣供给', '归一基础', '永久灌注', '冠冕循环', '玄质循环', '规则容量', '曲线匹配', '铭文发展', '规则深度', '复合曲线', '永久整合']
fourth.forEach((title, i) => add(4, title, i === 0 ? '发展曲线经济与归一收益，完成后开放玫瑰线研究。'
  : i === 3 ? '永久投资推动后续循环，完成后开放摆线研究。'
    : i === 7 ? '匹配曲线与嵌套支路，完成后开放螺旋线研究。'
      : '发展曲线经济、归一收益与绘图预算，永久投资推动后续循环。', [course(4, i + 1)]))
add(5, '地脉入门', '解锁地脉配置，让真实生产节点获得布局奖励。', [research('r.ley')])
for (let i = 1; i <= 12; i++) {
  add(5, ['集中供给', '交汇支路', '比例配置', '地脉承载', '交轴布局', '多点联动', '嵌套地脉', '高产中心', '曲线支路', '律印回响', '高级布局', '地脉整合'][i - 1],
    '每级提高生产、玄质和归一收益；每六小级扩大绘图预算。', [course(5, i)])
  if (i === 3) add(5, '线路扩展', '增加可配置地脉线路，为高级构型提供空间。', [upgrade('rw.lines')])
  if (i === 6) add(5, '地镜配置', '让放大器实际获得地脉增益，发展布局与串联的组合。', [upgrade('rw.lens')])
  if (i === 9) add(5, '进阶地脉', '开放高级地脉研究，并以真实构型完成能力验证。', [research('r.ley2')])
}
for (let slot = 0; slot < 7; slot++) for (let stage = 1; stage <= 3; stage++)
  add(6, `作品${slot + 1} · ${['入门', '进阶', '毕业'][stage - 1]}`, '研修每级立即成长，完成对应作品认可后获得永久经济奖励。', [research(`r.album.${slot}.${stage}`)])

export function projectProgress(g: Game, p: StageProjectDef): { fraction: number; complete: boolean } {
  if (g.state.flags[`legacy.project.${p.id}`]) return { fraction: 1, complete: true }
  const values = p.goals.map(goal => goal.kind === 'research' ? Math.min(1, g.researchLevel(goal.id) / (R.research.get(goal.id)?.levels ?? 1)) : Number(goalStatus(g, goal).complete))
  const reviewed = p.chapter !== 6 || Boolean(g.state.flags[`album.${Number(p.goals[0].id.split('.')[2])}.${Number(p.goals[0].id.split('.')[3])}`])
  const fraction = values.reduce((a, b) => a + b, 0) / values.length
  return { fraction: reviewed ? fraction : fraction * .9, complete: reviewed && values.every(v => v === 1) }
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
