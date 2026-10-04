# 暂停后继续经济 v3 校准

2026-10-04 已恢复执行，无新的停止时间。`v3-cadence-training-b` 从新档测得 I／II／III 为 1.51／7.19／28.63h，停止检查点为 39.0083h、IV 初段；[节奏数据](cadence-training-b/cadence.json) 的最长成长与有效机会同时空白为 720s，III 十分钟成长及三十分钟优化窗口覆盖均为 100%。它仍是费用训练，不能当作固定规则验收。

当前训练 **`v3-cadence-training-f`** 从无资金新档开始，只带入 II 的八项完整费用。新价格对实际选中目标逐级测定，避免平行分支提前按过期收入定价。C 在 70.425h 进入 V，第四章约 33.09h，却因队列十五分钟无条件保护仅归一一次，已停止并归档。D 的续档只观察了新规则开始执行，因新规则也影响 III 冠冕投资，已切换 F 新档重新训练 III～VI。旧 `v3-fixed-fine-b` 十五小时空白已记录为失败候选；旧 `resume-fine-grades-h` 的 VI 来源过期且未完成，禁止混入当前费用。编译后仍须全部无注资新档重跑。

当前启动变量：不设 `SIM_START`，`SIM_PRICE_MAP=F:/temp/codex/sigilwright-v3/cadence-fixed-ii-input.json`，`SIM_PRICE_SKIP=1,2`，`SIM_PRICE_DESIGN=1`，`SIM_PRICE_SPAN=1`，`SIM_DT=30`，`SIM_HOURS=350`；不设 `SIM_PRICE_STEPS`／`SIM_TUNING`。不要再次启动正在写入的同标签进程。完整表仍需 II～VI 63 项，当前正式表为旧 II～V 42 项候选。

用户要求本机凌晨 04:30 附近暂停，已于 2026-10-04 明确恢复任务。此前实际停止时间、检查点与文件散列以 [中断训练清单](data/interrupted-training.json) 为准；恢复没有新的时间界限。本轮仍未完成全部实施验收。

恢复后的研修阶段数为 `1,16,24,24,48,24`。加载旧训练价格时必须传 `SIM_PRICE_STEPS='1,16,6,6,24,12'`，编译旧输入时用 `--source-steps=1,16,6,6,24,12`；新输出已经细分，不能再重复细分。存档自动换算 paid fraction，价格文件的来源必须显式给出。用户已将总时长／章预算放宽为参考，后续优先成长密度与手动负担；仍需完成无注资完整流程、恢复及步长验证。

实际停止于 **2026-10-04 04:28:40 Asia/Shanghai**，自己的 Node 校准进程 41884 已结束；最新完整检查点为 **146.9167h、VI 入口**。固定 II～V 候选写入后相关 33 项回归和生产构建通过，原始日志见 [联合验证](data/joined-verification.json)。

## 已保存的稳定结果

- Decimal 费用／批量累计、大数配送、69 项工程、共享目标与队列、资金保护、分时供给、旧投资快速恢复、schema 6 迁移已实现。旧投资效果保留；正式价格固定，不读取玩家产量或历史。
- 最新联合回归 813 项通过、6 项跳过，类型检查通过。大数覆盖 `1e1000000`、真实 layer 2／3；十年压力状态来自明确标记的合成投资，不能作为流程计时。
- II～V 的 42 项费用已固定为候选；无资金新档 I～IV 为 1.83／16.67／24.94／42.14h，第四章 14 次归一。运行中 5 个规则文件发生合法的协作修改，不能当作当前完整验收。V 训练整章 63.10h，预算偏差 +26.2%，尚未达标。
- 独立手工核验复用了真实绘图和投资。固定价格 IV 中／末段约 2447／2317s，训练 V 中段约 760s；配送误差不超过 1.31e-13。报告保存实际存档、费用输入及计算源码散列。
- 小成长密度尚未达标：III／IV 十分钟窗口覆盖约 52%／41%；I／II 三十分钟主动机会覆盖约 56%／47%。应增加有实际作用的中间成长和配置机会，不能改统计口径或重复恢复凑数。

## 历史训练来源与续档（不用于当前 C 候选）

第五章真实入口在 `v3-price-design-iv2` 的 **83.8167h**。`late-a`、`late-b`、`late-c` 都是续档训练，后续 stage 的首项只是恢复起点；第五章整章耗时应以最终 VI 入口减去 83.8167h。中断清单分别保存原价格、进度、真实存档和规则散列；它不虚构毕业或最终验收报告。

原始工作目录为 `F:\temp\codex\sigilwright-v3`。恢复当前费用训练时沿用该目录最新 `late-c-checkpoint.txt` 及 `late-c-price-map.json`，新运行标签使用 `v3-price-design-late-d`。这些文件也已 gzip 归档，丢失原目录时先解压到任务临时目录并核对清单中的未压缩散列。

```powershell
$env:SIM_OUT='F:/temp/codex/sigilwright-v3'
$env:SIM_LABEL='v3-price-design-late-d'
$env:SIM_START='F:/temp/codex/sigilwright-v3/v3-price-design-late-c-checkpoint.txt'
$env:SIM_PRICE_MAP='F:/temp/codex/sigilwright-v3/v3-price-design-late-c-price-map.json'
$env:SIM_PRICE_DESIGN='1'
$env:SIM_PRICE_SKIP='1,2,3,4'
$env:SIM_PRICE_SPAN='1.3'
$env:SIM_DT='30'
$env:SIM_HOURS='300'
Remove-Item Env:SIM_STOP_WARD,Env:SIM_TUNING,Env:SIM_RESET_POLICY -ErrorAction SilentlyContinue
node tools/simulator/calibrate.mjs skilled
```

先补齐全部 VI 费用，再运行 `compile-prices.mjs --complete`。合并输入必须包含第二章的 `v3-price-design-j-price-map.json` 和最新后期价格（或已归档 II～V 完整输入 `data/fixed-ii-v-price-input.json`）；编译器要求 II～VI 全部 63 项以及全部内部等级齐全。VI 尚未固定的项目仍使用候选 fallback，不能当作正式校准参数。

## 下一轮必须完成

1. 完成 V～VI 训练，核对 V 线路／地镜实际使用时机、VI 21 档真实奖励分布；把训练价格编译成固定表。超预算候选按固定参数重新搜索，不能削减增长搜索。
2. 补齐上述小成长及主动机会密度，逐章独立手工核验；正常归一样本最终要覆盖 IV～VI，不能用仅第四章的样本数替代。
3. 冻结规则后，清除 `SIM_START`、`SIM_PRICE_MAP`、`SIM_PRICE_STEPS`、`SIM_PRICE_DESIGN`、`SIM_TUNING`、`SIM_STOP_WARD`、`SIM_PRICE_SKIP`，运行普通／熟练／极限无资金新档完整毕业。总时长与章预算作为参考，优先消除空等与手动爆发；合法好构筑允许更快。
4. 熟练精细 `SIM_DT=5` 对照仍使用 30s 决策与半秒使魔时钟；再运行短周期／峰值策略。当前未完成全流程精细资源对照和两种重置策略，不能宣布通过。
5. 用 `report.mjs` 汇总当前相同规则来源的全部结果，再检查迁移、真实 UI、保存读取、大数、几何防滥用和最终构建。保留失败与未验证项，更新 BALANCE、报告与交接文档，形成本地提交。

另一个绘图任务已提交 `fe1ff9c`（整流器单入口及九元素分类），当前无需继续修改其文件。未修改自动化的资金保护来强迫归一：V 后续自然出现多轮 ×4 归一，先前的疑似长期保护阻塞没有证实。
