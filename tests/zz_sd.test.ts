import { it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize } from '../src/core/save/save'
import { R } from '../src/core/registry'

// Reproduces "keep reforging and buying the star forge at the end of chapter II".
it.runIf(process.env.SD)('stardust loop', () => {
  const save = readFileSync(process.env.SD_SAVE ?? '/tmp/ch2end.txt', 'utf8')
  for (const tmin of (process.env.SD_T ?? '5,30,120').split(',').map(Number)) {
    const g = new Game(deserialize(save))
    const forge = R.upgrades.all().filter(u => u.group === 'forge').map(u => u.id)
    const other = R.upgrades.all().filter(u => u.currency !== 'stardust').map(u => u.id)
    const H = Number(process.env.SD_H ?? 1)
    const out: string[] = []
    let n = 0
    for (let t = 0; t < H * 3600; t++) {
      g.tick(1)
      for (const id of other) while (g.buyUpgrade(id, true)) { /* buy max */ }
      if (g.canReforge() && g.state.run.time >= tmin) {
        g.reforge(); n++
        let any = true
        while (any) { any = false; for (const id of forge) if (g.buyUpgrade(id, true)) any = true }
      }
      if ((t + 1) % 600 === 0) out.push(`${((t + 1) / 60).toFixed(0)}m sd=${g.state.res.stardust?.toExponential?.(2) ?? g.state.res.stardust} life=${g.state.life.stardustTotal.toExponential(2)} fire=${g.state.upgrades['f.fire'] ?? 0} runMana=${g.state.run.manaTotal.toExponential(2)} reforges=${n} canAscend=${g.canAscend()}`)
    }
    console.log(`== tmin ${tmin}s\n` + out.join('\n'))
  }
}, 3_600_000)
