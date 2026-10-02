# 数值校准记录

经济版本 2 正在实施增量数值与重置流程重构，当前参数是待标定候选。已实现的机制、回归验证和本轮暂停时的模拟检查点见 [2026-10-03 实现记录](reviews/2026-10-03/economy-v2/README.md)。**当前尚未完成同一源码下三类新档毕业与精细对照，180–220 小时目标尚未验收。** 后续将通过 `tools/simulator/calibrate.mjs`、`report.mjs` 和 `plot.py` 生成完整数据、验收表与增长曲线；下文历史耗时不代表经济 v2。

1.0.3 已将毕业设计改为七个指定方法课题，门槛与正常构图样例见 [1.0.3 校准](reviews/2026-10-02/release103.md)。下文旧版风格限制及其通关耗时属于对应版本的历史记录。

以下是早期版本的历史校准记录，由 `SIM_WRITE=1 pnpm vitest run tests/balance.test.ts` 等命令生成。它们不代表当前六章约 200 小时的目标已通过验收。当前结构修正与新档模拟见 [增长结构修正与六章节奏校准](reviews/2026-10-02/progression-rebalance-results.md)。有限参考设计和贪心购买不能证明全局最优。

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

## 长程校准（v0.6 · 第 I – III 章，80 小时）

由 `SIM_H=80 SIM_EV=1 npx vitest run tests/zz_long.test.ts` 生成（约 50 分钟；`SIM_NAIVE=1` 切换为“不优化”策略，`SIM_DUMP=<file>` 导出终局存档）。策略：参考设计库逐时择优；第 II 章起在“星尘 / 分钟过峰”或本轮满 30 分钟时重铸；升阶收益 ≥ 已有冕晶一半时升阶；第 III 章嵌入两层子法阵（十二室框架 + 子阵）并以一个五边形阵供玄质。

| 里程碑 | 最优策略 | 不优化（仅基础图形） |
|---|---|---|
| 第 II 界环 | 4:52 | 40 小时内未达成（最佳 P 6.8，本轮魔力约 1e7） |
| 首次升阶 | 10:18 | — |
| 第 III 界环 | 21:19 | — |
| 第三星座首星 / 第 8 星 | 21:39 / 29:31 | — |
| 升阶（第 III 章） | 21.8、23.0、23.5、24.3、25.7、34.7、42.2、62.4 h（冕晶 +11 → +201） | — |
| 第三星座第 9 / 10 星 | 47:22 / 51:29 | — |
| 内冕环「次恒」 | 62:22 | — |
| 80 小时终局 | 星辰 49，冕晶累计约 566，最佳 P 311，共鸣 k 1.91，本轮魔力 1e55 | — |

**调校轨迹**（详见 DECISIONS D-065 – D-068）：

| 轮次 | 变更 | 结果 |
|---|---|---|
| 1 | 初版（门槛 P ≥ 60） | 60 小时未达第 III 界环；第 II 章约 30 小时后饱和 |
| 2 | 门槛 P ≥ 40 | 21.8 小时达第 III 界环；模拟策略因产出持续上升从未重铸（策略缺陷），玄质升级约 1 小时买满 |
| 3 | 30 分钟重铸上限、玄质升级提价 | 玄质乘上全局倍率滚雪球至 1e77，线性嵌套逐层复利至 P 4.5e14，28 小时点亮全部星辰 |
| 4 | 玄质独立经济、子阵核 P^0.7 | 节奏合理，但第三星座 3 小时内全亮，26 – 51 小时平台期 |
| 5 | 第三星座成本 1e16 – 3e32 | 采用：第三章稳定展开到约 62 小时，末两星与内冕环留作长尾 |

结论：第 I – III 章最优节奏约 62 小时（完整版规划为 25 – 70 小时，第 III 章实际起点提前到约 21 小时）；不优化的策略停在第 I 界环，几何优化是推进的必要条件。

## 分段校准（v0.7 · 第 IV 章，80 → 120 小时）

起点 `tests/fixtures/sim/ch4_start.txt`（第 III 章终局，80 h）。命令：`SEG_START=tests/fixtures/sim/ch4_start.txt SEG_H=40 npx vitest run tests/zz_seg.test.ts`（约 2 分钟）。

| 时刻 | 事件 |
|---|---|
| 80.0 h | 研究圆弧、玫瑰线 |
| 81.9 h | 研究内摆线 |
| 82.6 h | 最优设计切换为曲线（RL12，P 762）；升阶 +755 冕晶（曲线凝冕 ×2.9） |
| 83.2 h | 首次归一（+1 律印） |
| 93.2 / 99.8 / 106.6 / 112.7 / 118.7 h | 归一 +1 / +1 / +2 / +3 / +4 |
| 120 h | 6 次归一，累计 12 律印；改写已购：三五和声、长回响、律心 ×2、广环 ×2 等 |

归一周期由 10 h 缩短至 6 h；每周期内升阶约 15 次，冕晶由个位数增长到数千（律印冕晶加成与曲线凝冕叠加）。

## 分段校准（v0.8 · 第 V – VI 章，120 → 220 小时）

方法：从 `tests/fixtures/sim/ch4_120h.txt`（第 IV 章结束时的真实模拟存档）开始分段模拟（`SEG_START` / `SEG_H`），不再全量从零跑；差策略验证已取消（前期即无法推进）。

| 事件 | 模拟时刻 |
|---|---|
| 界环 V（开局存档） | 120.0 h |
| 研究「地脉」/「地脉 II」 | 122.5 h / 124.2 h |
| 界环 VI（改写 12 + 累计律印 9 000 + 德萨格构型） | 137.7 h |
| 室利耶陀罗（具名阵）首次成立 | ≈ 140 h |
| 图录 3 → 6 件（格位随律印开放：20k / 45k / 100k） | 137.7 → 179.7 h |
| 累计律印 126k / 176k（归一间隔约 21 h） | 179.3 h / 200.6 h |
| 第 7 格开放（160k）→ **毕业设计（终局）** | ≈ 200.6 h |
| 其后第 8 – 12 格（240k – 1M）为终局后内容 | 200 h + |

要点：
- 引入“作品集规划”后，若格位不设门槛，7 件作品可在界环 VI 后约 3 小时凑齐（148 h 终局），因此格位改为与累计律印绑定（D-095）。
- 第 VI 章约 63 小时，节奏由归一 → 开格 → 收录新风格 → 图录倍率提升律印的闭环决定；每个新格位都要求一件**风格上不同**的新作品（与已收录作品至多共享一条结构阵律）。
- 已知局限：200 h 附近律印增长减速（每轮 +25 % 左右），第 8 格以后更慢；终局后内容尚未单独校准。
