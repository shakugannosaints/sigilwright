type Levels = Record<string, number>
type Growth = { at: number; levels: number; research: number }

/** Count newly earned grades from actual state, including aggregate purchase
 * events. High-water marks survive resets; rebuilding never adds new growth. */
export class RecentGrowth {
  private upgrades: Levels
  private research: Levels
  private rows: Growth[] = []
  constructor(upgrades: Levels, research: Levels, learned: Levels = {}) {
    this.upgrades = { ...upgrades }
    this.research = { ...research }
    this.keepLearned(learned)
  }
  private keepLearned(learned: Levels) {
    for (const [id, level] of Object.entries(learned)) this.upgrades[id] = Math.max(this.upgrades[id] ?? 0, level)
  }
  observe(at: number, upgrades: Levels, research: Levels, learned: Levels = {}) {
    this.keepLearned(learned)
    const count = (current: Levels, high: Levels) => {
      let n = 0
      for (const [id, level] of Object.entries(current)) {
        n += Math.max(0, level - (high[id] ?? 0))
        high[id] = Math.max(level, high[id] ?? 0)
      }
      return n
    }
    const levels = count(upgrades, this.upgrades), grades = count(research, this.research)
    if (!levels && !grades) return
    const last = this.rows.at(-1)
    if (last?.at === at) { last.levels += levels; last.research += grades }
    else this.rows.push({ at, levels, research: grades })
    this.totals(at)
  }
  totals(at: number): Omit<Growth, 'at'> {
    this.rows = this.rows.filter(row => row.at > at - 300)
    return this.rows.reduce((sum, row) => ({ levels: sum.levels + row.levels, research: sum.research + row.research }), { levels: 0, research: 0 })
  }
}
