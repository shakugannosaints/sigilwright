# 遗留测试失败核查

基线为 `7ffbdbd`。先单独运行 14 个相关文件，复现全部 20 项失败；共 159 项，139 通过、20 失败。未将已有失败直接视为过时，也未通过跳过或删除有意义的回归来消除失败。逐项结论见 [findings.json](findings.json)。

## 分类与处理

- 17 项属于旧断言、旧夹具或已失效的历史经济金标。保留当前行为、存档权益、扣款、权限和物理几何覆盖，修改其检验口径。
- 1 项暴露游戏被动解锁与永久保底的结算时序问题。按半秒事件时钟处理祭坛和凝华升级保底，解锁后即用于下一生产段；部分时钟存档在没有生产时也能恢复已可用保底。
- 2 项暴露审计工具候选输入问题。此前候选读取几何品质产出，漏掉真实生产的阵核重叠减益，预测偏高约 26%。`productionAnalysis` 只取得候选的本地／有限引用结算，独立配送、串联与地脉计算继续使用手工公式；不调用原生流求解器。相关审计 CLI 统一该入口，已保存的自引用候选显式带作品身份。

| 编号 | 原失败 | 判断 | 依据与修复 |
|---|---|---|---|
| 1 | chapter3.test.ts — chapter III game nesting depth follows sub.depth | 过时测试 | a.depth 已撤下新购入口；当前有限引用深度由 r.sub.depth2 等能力研究控制。保留一层截止、解锁二层后贯通的行为断言。 |
| 2 | economy-v3-preservation.test.ts — economy v3 preserves actual paid v2 production preserves chapter 2 paid economy and drawings | 过时测试 | 历史 v2 的绝对产速下限早于当前阵核重叠减益与逐层面积负载；二章源阵的 16 核各重叠 15 次，η重叠=0.9^8。迁移未丢普通升级或钱包。保留实付等级、旧章收入权利下限、原稿、钱包和幂等性，并用独立配送验证当前产速，不恢复旧几何／经济错误。 |
| 3 | economy-v6.test.ts — staged economic coupling keeps the public first-layer aether construction within the entry growth budget at fixed paid investment | 过时测试 | 旧 3～10 倍区间早于子阵面积负载。固定实付夹具中根层负载约 209.875、承载 125，η约 0.3547；改为核对真实过载、完整引用和学习结构耦合后收益增加，几何品质不变。 |
| 4 | economy-v6.test.ts — v5 earned-right preservation keeps legacy coupling and earned wallets at just-sub and migrates idempotently | 过时测试 | v5 产速金标早于当前真实重叠与面积负载，深层差异被递归放大。改为验证已获 reference/power/legacy 耦合权利不减少、完整钱包及升级保留、当前独立配送一致和迁移幂等，不把旧错误产速当作永久权益。 |
| 5 | economy-v6.test.ts — v5 earned-right preservation keeps legacy coupling and earned wallets at ward5 and migrates idempotently | 过时测试 | v5 产速金标早于当前真实重叠与面积负载，深层差异被递归放大。改为验证已获 reference/power/legacy 耦合权利不减少、完整钱包及升级保留、当前独立配送一致和迁移幂等，不把旧错误产速当作永久权益。 |
| 6 | economy-v6.test.ts — v5 earned-right preservation keeps legacy coupling and earned wallets at work6 and migrates idempotently | 过时测试 | v5 产速金标早于当前真实重叠与面积负载，深层差异被递归放大。改为验证已获 reference/power/legacy 耦合权利不减少、完整钱包及升级保留、当前独立配送一致和迁移幂等，不把旧错误产速当作永久权益。 |
| 7 | manual-economy-audit.test.ts — independent hand-designed economy audit checks seven distinct hand-built methods, including actual triple intersections | 过时测试 | v10 已恢复有限精研，绘制发现不再自动补满。改为核对可购买下一等级、完整扣费，并保留七种真实构图、方法份额和三线交点／室利证明。 |
| 8 | manual-economy-audit.test.ts — independent hand-designed economy audit ranks and predicts chains with the actually installed ley and lens 0 | 审计工具问题 | 真实阵核重叠减益已进入生产，而候选排序仍读取几何品质产出，预测相差约 26%。新增候选生产结算接口，保留独立配送／增幅公式，与实际安装蓝图对照。 |
| 9 | manual-economy-audit.test.ts — independent hand-designed economy audit ranks and predicts chains with the actually installed ley and lens 1 | 审计工具问题 | 真实阵核重叠减益已进入生产，而候选排序仍读取几何品质产出，预测相差约 26%。新增候选生产结算接口，保留独立配送／增幅公式，与实际安装蓝图对照。 |
| 10 | mixed-rose-player.test.ts — accounts for rose removal at junction upgrade 0 in draft, save and Worker | 过时测试 | 旧断言假定全部层 η=1，并使用旧 93/45 交汇数。独立解析核验当前 97/49，无漏检、误检或成员不符；两个升级档均饱和。原稿根层受真实子阵面积负载影响，η≈0.9521，删曲线后恢复 1，收益按根层 η 比例提高。保留草稿／保存／Worker 一致性和全部层引用核验。 |
| 11 | mixed-rose-player.test.ts — accounts for rose removal at junction upgrade 5 in draft, save and Worker | 过时测试 | 旧断言假定全部层 η=1，并使用旧 93/45 交汇数。独立解析核验当前 97/49，无漏检、误检或成员不符；两个升级档均饱和。原稿根层受真实子阵面积负载影响，η≈0.9521，删曲线后恢复 1，收益按根层 η 比例提高。保留草稿／保存／Worker 一致性和全部层引用核验。 |
| 12 | pending-layout.test.ts — stable layout while recalculating renders the trial constraints and disabled action before its first result | 过时测试 | 类名的尾空格不改变布局；未解算现在显示独立品质标题和破折号。仍检查 aria-busy、约束、占位及禁用提交。 |
| 13 | r6_3.test.ts — guide stages positions a step inside its stage | 过时测试 | 第三引导阶段已加入 g.projects，共六步；stagePos 的排序与定位正确。 |
| 14 | round2.test.ts — guide teaches editing and improving while the altar gathers insight | 过时测试 | 当前引导在改图后先介绍课题面板，再进行研究；旧断言遗漏 g.projects。 |
| 15 | scribe.test.ts — research history save compatibility merges current research into saved history, preserving unknown IDs and removing invalid entries | 过时测试 | 加载器的完整存档校验先于历史合并，明确要求 ID 列表为字符串。将有效历史合并与 malformed 输入拒绝分为独立回归；未知字符串 ID、去重和当前研究补齐仍保留。 |
| 16 | simulator-growth-search.test.ts — goal-directed growth search keeps delivery and purchases on the same decision clock at different tick sizes | 游戏问题 | 被动祭坛解锁后未立即应用已获的可见升级保底，短 tick 提前获得奖励并改变购买与配送。解锁固定到原半秒事件时钟，门槛读取 BAL；新解锁后、下一生产段前立即应用保底，已达门槛的零产出存档也能唤醒。 |
| 17 | stars-ui.test.ts — persistent star bulk action explains the inner crown tier gate with enough currency, then enables purchases at tier III | 过时测试 | v5 以后冕晶固定价格已提高，1e6 不足购买十个外环星位，3310 也不足购买内环。按实际完整账单筹资，仍验证章数锁定、不扣费、读档解锁与单星／批购。 |
| 18 | studio-inspection.test.ts — core correspondence and scoped search searches only revealed research and rules and never performs a purchase | 过时测试 | 说明可见性已改为实际观察或初始阵律；ruleKnown 区分未解锁与未发现，不能再用它判定搜索是否公开具体说明。额外验证发现后进入索引，搜索不分析、不购买、不改稿。 |
| 19 | sub-radius-boundaries.test.ts — rejects old geometric and production caches while accepting current saved results | 过时测试 | 几何语义版本从 8 升到 11；原测试固定当前版本为 8。改为验证所有旧版本均拒绝、无版本键拒绝及当前结果接纳。 |
| 20 | workshop-improvements.test.ts — routing and catalogue progress shares chapter and research gates between riddles and discoveries | 过时测试 | 十九圆花只要求初始圆工具；图谱分组章节不再阻挡正式收录。保留黄金图样的原生工具门槛与隐藏发现检查。 |

## 独立复核

玫瑰玩家图经现有独立解析接触核验器重新检查：原稿 97 个三成员交点、移除玫瑰后 49 个，均有 12 个三线共点。漏检、误检、成员不符均为零。证据见 [原稿报告](rose-before.json.gz)、[删曲线报告](rose-after.json.gz) 和可复现的 [删曲线分享码](rose-after.txt)。核验采用六章几何、固定 `1e-6` 接触容差；该分享码不代表玩家研究或承载。

真实生产夹具承载为 390，原稿根层因递归面积负载而有 η≈0.9521，子层全部有效；删曲线后根层恢复 η=1。两个交汇升级档都达到各自上限，收益变化由根层承载改善解释，测试按实际 η 比值核对，不替换为新的收益金标。

历史 v2 二章源阵有 16 个核、各有 15 次重叠，当前重叠系数为 `0.9^8`。历史 v5 深层子阵的负载和减益逐层传递，旧产速不再是不可变权益。新回归保留其钱包、已付升级、原稿、legacy 传递参数及幂等性，并与当前独立配送公式核对。详细拆解见 [旧经济记录](economic-diagnosis.json.gz) 与 [玫瑰负载记录](rose-diagnosis.json.gz)。历史审计文件及原金标记录未回写。

## 验证

最终全量：257 个文件、3707 项测试，3701 通过、6 项原有跳过、0 失败。共新增 6 项回归，覆盖损坏历史输入、结算时钟、零产出保底恢复和审计模型独立性。类型检查、生产构建、JS 包体预算与四个审计 CLI 的语法检查均通过。

首轮全量为 3699 通过、6 跳过、0 失败；新增最后两项边界回归后，相关两个文件 41 项通过，再执行最终全量。完整机器结果（原始失败、首轮全量、最终重点回归及最终全量）见 [测试报告](test-reports.json.gz)。没有新增跳过或删掉有效测试。
