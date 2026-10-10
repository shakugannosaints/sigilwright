# 增幅阵色契验收

当前规则与固定账单见 [设计说明](../../../design/ink-amplifier-v1.md)。

- [results.json](results.json)：重建此前第五轮归一的成熟投资与普通研究，先逐币种核对无色蓝图产速，再测八色 × 五种剂量 × 两个色力等级。80 个案例均校验保存材料账单、读档产出和几何品质／基础倍率／吞吐保持一致。这些是免费静态预览，未声称实际筹资购买或全局最优。
- [recovered-budget.json](recovered-budget.json)：成熟经济检查点、新报价、原策略，实际支付全部 64 级研究，2457 点研究墨费，另实付生成阵 30 点，推进 20100 秒。
- [colored-recovered-budget.json](colored-recovered-budget.json)：同一检查点，色泽共鸣达到 4 级后追加有限炎墨订单，实际支付约 100 点染色同心增幅阵，再付完全部研究；推进 14040 秒。恢复检查点已预置普通经济，两者都不是自然重开流程或玩家时间下限。
- [browser.json](browser.json)：内存隔离夹具验证真实经济 Worker、免费编辑、分元素保存变化、保存扣款、蓝图输入元素倍率、中英 WIKI 和 150% 字体滚动显示。

复现命令：

```powershell
node tools/audits/ink-amplifier.mjs
node tools/audits/ink-replay.mjs docs/reviews/2026-10-10/ink-amplifier/recovered-budget.json --recovered
node tools/audits/ink-replay.mjs docs/reviews/2026-10-10/ink-amplifier/colored-recovered-budget.json --recovered --paint-amplifier
node tools/audits/verify-ink-amplifier.mjs
```

浏览器默认使用 3013 端口，可通过 `SW_INK_QA_URL` 指向隔离夹具 `tests/fixtures/ink-analysis.html?amplifier=1`。浏览器与 SSR 缓存均位于 F 盘临时目录，不加载玩家存档。

## 检查范围

类型检查通过。17 个相关测试文件共 157 项，155 项通过；`production-delta.test.ts` 两项既有递归变化百分比断言失败。在独立临时目录中提取改动前提交 `0b89259a00315cfd268401f0300210e346efa4a0` 的源码，重跑该文件，同样两项失败：预期 −99.99%／−33.9%，实际为 >−100%／−93.2%。本次未修改这些旧断言或递归计算。新增色契、共享吞吐、串联、支付、缓存及相关回归通过。

实际浏览器 8 项检查通过，错误为零；中文、英文 150% 字体逐行滚动检查均无横向截断。WIKI 系数从实际计算常量读取。截图见 [工坊](analysis-zh.png)、[蓝图](blueprint-zh-150.png)、[中文 WIKI](wiki-zh-CN-150.png)、[英文 WIKI](wiki-en-US-150.png)。没有执行全量测试或把成熟检查点回放视为完整玩家通关验证。
