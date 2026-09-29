# 数值校准记录

由 `SIM_WRITE=1 pnpm vitest run tests/balance.test.ts` 生成。模拟器使用真实 Game 类与一套“熟练玩家”策略（参考设计 + 贪心购买），结果代表接近最优的节奏。

首次重铸：**41:34**；模拟结束累计星尘 51，游戏时间 240:00。

| 时间 | 事件 |
|---|---|
| 0:04 | rule ld.anchor |
| 2:34 | rule st.incircle |
| 6:29 | research r.square |
| 6:34 | rule st.echo |
| 6:34 | named named.hexagram |
| 7:04 | mana 1e3 |
| 7:54 | research r.splitter |
| 8:29 | research r.d.incircle |
| 11:09 | research r.hex |
| 11:49 | research r.d.incircle |
| 14:04 | research r.d.incircle |
| 14:07 | mana 1e4 |
| 16:59 | research r.div6 |
| 19:04 | research r.amplifier |
| 20:51 | mana 1e5 |
| 25:14 | research r.segment |
| 25:19 | rule gl.junction |
| 27:54 | research r.d.incircle |
| 40:09 | research r.ray |
| 40:19 | research r.d.echo |
| 40:34 | research r.d.rotation |
| 40:39 | research r.d.echo |
| 40:49 | research r.d.rotation |
| 41:04 | research r.d.echo |
| 41:19 | research r.d.rotation |
| 41:34 | mana 1e6 |
| 41:34 | reforge +3 (run 41.6 min) |
| 41:34 | star s.dawn |
| 41:39 | star s.ward |
| 60:14 | research r.d.echo |
| 60:34 | research r.d.incircle |
| 61:19 | research r.div12 |
| 61:34 | research r.star |
| 62:04 | research r.d.incircle |
| 62:04 | reforge +3 (run 20.5 min) |
| 62:04 | star s.ink |
| 66:39 | rule st.starglow |
| 83:59 | reforge +4 (run 21.9 min) |
| 83:59 | star s.k1 |
| 102:34 | research r.symcap |
| 103:49 | reforge +6 (run 19.8 min) |
| 103:49 | star s.insight |
| 108:09 | research r.div5 |
| 111:14 | research r.div7 |
| 114:39 | research r.div10 |
| 119:19 | research r.div16 |
| 132:09 | research r.div24 |
| 143:54 | reforge +7 (run 40.1 min) |
| 143:54 | star s.condense |
| 143:54 | star s.night |
| 183:59 | reforge +12 (run 40.1 min) |
| 183:59 | star s.ring |
| 183:59 | star s.fine |
| 224:04 | reforge +16 (run 40.1 min) |
| 224:04 | star s.slot |
| 224:04 | star s.k2 |
