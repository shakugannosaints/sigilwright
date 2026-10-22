/** Generate a static geometry comparison directly from the experiment data. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const sharp = require('sharp')
const out = path.resolve('docs/reviews/2026-10-23/ley-density-experiment')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))))
const layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
const labels = { plain: '疏排直线', dense: '高密度直线', crafted: '精心编排' }
const texts = []
const text = (x, y, size, value, fill = '#e9e7df') => texts.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${fill}">${value}</text>`)
text(56, 58, 16, 'SIGILWRIGHT   /   BALANCE EXPERIMENT   /   2026.10.23', '#dfbb78')
text(56, 110, 34, '同样的笔画：密集保留强度，精构保留优势')
text(56, 148, 19, '候选规则：饱和上沿 6　·　齐备精构成长　·　同一源阵与增幅阵', '#a6b3b5')
let cards = ''
for (const [j, [example, caption]] of [['beams', '4 阵 / 8 笔 · 3 级增幅链'], ['orbits-17', '17 阵 / 14 笔 · 16 级增幅链']].entries()) {
  const row = data.results.find(r => r.variant === 'soft-6' && r.profile === 'full' && r.amplifier === 'reference' && r.input === 'actual' && r.example === example && r.depth === r.nodes - 1)
  const top = 195 + j * 500
  text(56, top, 23, caption, '#dfbb78')
  for (const [i, category] of ['plain', 'dense', 'crafted'].entries()) {
    const x = 56 + i * 488, y = top + 20, w = row.winners[category], l = layouts[w.layout]
    cards += `<rect x="${x}" y="${y}" width="468" height="430" rx="4" fill="#182125" stroke="#304044"/>
      <svg x="${x + 48}" y="${y + 40}" width="372" height="306" viewBox="-1.08 -1.08 2.16 2.16">
      <circle r="1" fill="#111a1d" stroke="#34474b" stroke-width=".004"/>
      <g transform="scale(1,-1)" fill="none" stroke="#dfbb78" stroke-width=".004">${l.path.map(d => `<path d="${d}"/>`).join('')}</g>
      ${l.points.map((p, k) => `<circle cx="${p.x}" cy="${-p.y}" r=".052" fill="${k === w.source ? '#584627' : '#192b2f'}" fill-opacity=".75" stroke="${k === w.source ? '#dfbb78' : '#8ed8d2'}" stroke-width=".004"/>`).join('')}</svg>`
    text(x + 20, y + 31, 20, labels[category])
    text(x + 20, y + 376, 28, `${(w.value / row.winners.plain.value).toFixed(2)} ×`)
    text(x + 20, y + 408, 16, `相对疏排产出 · 点位倍率 ${Math.min(...l.analysis.full['soft-6'].mul).toFixed(2)}–${Math.max(...l.analysis.full['soft-6'].mul).toFixed(2)}`, '#a6b3b5')
  }
}
text(56, 1192, 18, '金色点：生成阵　青色点：增幅阵　·　各组所有增幅阵均投入生产', '#a6b3b5')
text(56, 1224, 17, '本图使用前三个增幅级完整生效、后续衰减的实际归档；旧档长链与正常具名构型的代价详见报告。', '#a6b3b5')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1580" height="1260" viewBox="0 0 1580 1260"><rect width="1580" height="1260" fill="#111719"/><g font-family="Microsoft YaHei, sans-serif">${cards}${texts.join('')}</g></svg>`
await fs.writeFile(path.join(out, 'comparison.svg'), svg)
await sharp(Buffer.from(svg)).png().toFile(path.join(out, 'comparison.png'))
console.log(JSON.stringify({ figure: path.join(out, 'comparison.png') }))
