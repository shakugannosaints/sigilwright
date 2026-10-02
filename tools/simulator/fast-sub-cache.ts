import { Game } from '../../src/core/economy/game'
import type { SubInfo } from '../../src/core/sigil/types'

/** Simulation-only memoization. On a DAG, a child's result is independent of its caller path.
 * Only analysis work is shared here; semantic deduplication belongs to the analyzer's sub contract.
 * Cyclic libraries fall back to the game's original path-sensitive resolver.
 */
export function installFastSubCache() {
  const original = Game.prototype.subResolver
  const memos = new WeakMap<Game, { revision: string; context: string; dag: boolean; values: Map<string, SubInfo | null> }>()
  Game.prototype.subResolver = function (depth, stack) {
    const resolve = original.call(this, depth, stack)
    return did => {
      this.ctx()
      const revision = this.designsKey()
      const context = (this as unknown as { _ctxKey: string })._ctxKey
      let memo = memos.get(this)
      if (!memo || memo.revision !== revision || memo.context !== context) {
        let dag = true
        if (memo?.revision === revision) dag = memo.dag
        else {
          const done = new Set<string>(), active = new Set<string>()
          const visit = (id: string) => {
            if (active.has(id)) { dag = false; return }
            if (done.has(id)) return
            active.add(id)
            for (const s of this.state.designs[id]?.doc.shapes ?? []) if (s.prim === 'sub') visit(`d${s.p.did}`)
            active.delete(id); done.add(id)
          }
          for (const id of this.state.designOrder) visit(id)
        }
        memo = { revision, context, dag, values: new Map() }; memos.set(this, memo)
      }
      const id = `d${did}`, doc = this.state.designs[id]?.doc
      if (!memo.dag || stack.includes(id) || !doc) return resolve(did)
      const key = `${depth}|${JSON.stringify(doc)}`
      if (memo.values.has(key)) return memo.values.get(key)!
      const value = resolve(did)
      memo.values.set(key, value)
      return value
    }
  }
  return () => { Game.prototype.subResolver = original }
}
