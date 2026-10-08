import type { Locale } from '../../i18n'
/** Editor-only copy stays out of the independent solver Worker catalogs. */
export const changeText = (locale: Locale) => locale === 'en-US' ? {
  details: 'Bonus changes', noRules: 'No changes to bonus types, counts or multipliers',
  help: 'Hover or tap: current evidence lights up; old evidence appears dashed. Nested entries highlight their containing references. For junctions: rewarded / actual matches.',
  evidence: 'Structure changed', layer: (name: string, depth: number) => `${name} · nesting level ${depth}`,
} : {
  details: '展开加成变化', noRules: '加成种类、数量和倍率未变化',
  help: '悬停或点击查看：当前结构高亮，旧版结构以虚线叠显。子阵条目高亮其所在引用。交汇显示：计入收益数 / 实际命中数。',
  evidence: '结构变化', layer: (name: string, depth: number) => `${name} · 嵌套第 ${depth} 层`,
}
