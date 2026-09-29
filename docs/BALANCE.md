# 数值校准记录

由 `SIM_WRITE=1 pnpm vitest run tests/balance.test.ts` 生成。模拟器使用真实 Game 类与一套“熟练玩家”策略（参考设计 + 贪心购买），结果代表接近最优的节奏。

首次重铸：**40:04**；模拟结束累计星尘 67，游戏时间 240:00。

| 时间 | 事件 |
|---|---|
| 2:34 | rule st.incircle |
| 5:24 | research r.square |
| 5:29 | named named.hexagram |
| 5:54 | mana 1e3 |
| 6:19 | research r.rotcopy |
| 7:04 | research r.splitter |
| 7:44 | research r.concentric |
| 8:49 | research r.mirrorTool |
| 10:14 | research r.hex |
| 12:14 | mana 1e4 |
| 13:24 | research r.symbrush |
| 16:54 | research r.amplifier |
| 18:38 | mana 1e5 |
| 21:04 | research r.orbit |
| 25:49 | research r.segment |
| 33:39 | research r.anchor |
| 40:00 | mana 1e6 |
| 40:04 | reforge +3 (run 40.1 min) |
| 40:04 | star s.dawn |
| 40:09 | star s.ward |
| 56:19 | research r.ray |
| 57:49 | research r.junction |
| 58:34 | reforge +3 (run 18.5 min) |
| 58:34 | star s.ink |
| 69:04 | research r.star |
| 70:14 | reforge +4 (run 11.7 min) |
| 70:14 | star s.k1 |
| 100:09 | research r.symcap |
| 101:14 | reforge +6 (run 31.0 min) |
| 101:14 | star s.insight |
| 139:09 | reforge +10 (run 37.9 min) |
| 139:09 | star s.condense |
| 139:09 | star s.night |
| 175:44 | reforge +16 (run 36.6 min) |
| 175:44 | star s.ring |
| 175:44 | star s.fine |
| 175:44 | star s.slot |
| 215:49 | reforge +25 (run 40.1 min) |
| 215:49 | star s.four |
| 215:49 | star s.k2 |
