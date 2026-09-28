# 数值校准记录

由 `SIM_WRITE=1 pnpm vitest run tests/balance.test.ts` 生成。模拟器使用真实 Game 类与一套“熟练玩家”策略（参考设计 + 贪心购买），结果代表接近最优的节奏。

首次重铸：**38:54**；模拟结束累计星尘 67，游戏时间 240:00。

| 时间 | 事件 |
|---|---|
| 2:34 | rule st.incircle |
| 5:24 | research r.square |
| 5:29 | named named.hexagram |
| 5:54 | mana 1e3 |
| 6:19 | research r.rotcopy |
| 6:59 | research r.splitter |
| 7:39 | research r.concentric |
| 8:44 | research r.mirrorTool |
| 10:04 | research r.hex |
| 12:06 | mana 1e4 |
| 13:14 | research r.symbrush |
| 16:29 | research r.amplifier |
| 18:04 | mana 1e5 |
| 20:19 | research r.orbit |
| 25:04 | research r.segment |
| 32:39 | research r.anchor |
| 38:51 | mana 1e6 |
| 38:54 | reforge +3 (run 38.9 min) |
| 38:54 | star s.dawn |
| 38:59 | star s.ward |
| 55:19 | research r.ray |
| 56:49 | research r.junction |
| 57:34 | reforge +3 (run 18.7 min) |
| 57:34 | star s.ink |
| 68:04 | research r.star |
| 69:14 | reforge +4 (run 11.7 min) |
| 69:14 | star s.k1 |
| 99:09 | research r.symcap |
| 100:14 | reforge +6 (run 31.0 min) |
| 100:14 | star s.insight |
| 137:44 | reforge +10 (run 37.5 min) |
| 137:44 | star s.condense |
| 137:44 | star s.night |
| 174:19 | reforge +16 (run 36.6 min) |
| 174:19 | star s.ring |
| 174:19 | star s.fine |
| 174:19 | star s.slot |
| 214:24 | reforge +25 (run 40.1 min) |
| 214:24 | star s.four |
| 214:24 | star s.k2 |
