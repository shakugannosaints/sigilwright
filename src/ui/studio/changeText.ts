import type { Locale } from '../../i18n'
/** Editor-only copy stays out of the independent solver Worker catalogs. */
const copy = { 'en-US': {
  details: 'Bonus changes', noRules: 'No changes to bonus types, counts or multipliers',
  help: 'Hover or tap: current evidence lights up; old evidence appears dashed. Nested entries highlight their containing references. For junctions: rewarded / actual matches.',
  evidence: 'Structure changed', layer: (name: string, depth: number) => `${name} · nesting level ${depth}`,
}, 'zh-CN': {
  details: '展开加成变化', noRules: '加成种类、数量和倍率未变化',
  help: '悬停或点击查看：当前结构高亮，旧版结构以虚线叠显。子阵条目高亮其所在引用。交汇显示：计入收益数 / 实际命中数。',
  evidence: '结构变化', layer: (name: string, depth: number) => `${name} · 嵌套第 ${depth} 层`,
}, 'ja-JP': {
  details: 'ボーナスの変化', noRules: 'ボーナスの種類、件数、倍率に変化はありません',
  help: 'カーソルを重ねるかタップすると、現在の構造が強調表示され、以前の構造が破線で表示されます。入れ子の項目では参照元が強調されます。交点の表示は「ボーナスに算入された数 / 実際の一致数」です。',
  evidence: '構造が変化しました', layer: (name: string, depth: number) => `${name} · 入れ子の深さ ${depth}`,
}, 'ru-RU': {
  details: 'Изменения бонусов', noRules: 'Виды, количество и множители бонусов не изменились',
  help: 'Наведите указатель или коснитесь строки: текущая структура подсветится, прежняя будет отмечена пунктиром. Для вложенных записей подсвечиваются содержащие их ссылки. Для пересечений показано число учтённых и фактических совпадений.',
  evidence: 'Структура изменилась', layer: (name: string, depth: number) => `${name} · уровень вложенности ${depth}`,
} }

export const changeText = (locale: Locale) => copy[locale]
