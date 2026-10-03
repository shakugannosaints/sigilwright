# 升阶后升级卡顿修复验收

## 修复

蓝图列表通过 `LibrarySummaries` 为每个保存法阵保留一份轻量摘要：类型、几何产量、铭文前四元素量、倍率和缩略图绘制字段。没有交点图、规则命中明细、子阵解析回调或已换算的经济收入。摘要按语义上下文、文档修订及递归引用修订失效；删除法阵清理对应条目，不同 Game 使用不同缓存。每次显示收入仍走原 `designRates / generatorRates`，读取最新经济属性，保持逐元素筛选及排序。

纯经济购买不会重跑列表分析。首次进入和容量／规则／引用变化在独立 `library.worker.ts` 中分析，使用隔离 Game，不插入主游戏的完整分析缓存。列表保留上次摘要并标记更新中，新图案暂显示省略号。每次响应都检查当前上下文及文档修订；过期响应拒绝提交，离开列表或发生新语义变化会销毁旧 Worker。Worker 30 秒超时或错误提供局部重试；兼容环境每个任务只分析一个法阵，不同步扫描整个库。实际生产始终使用主 Game 的当前完整分析，不能用旧摘要结算。

后台快照去除设计历史和速通日志，避免为不参与分析的数据增加传输。缩略图与生产率 API 的输入类型缩窄到实际读取的字段，没有改变 Game 失效规则、生产公式、价格、存档或几何识别。并行会话正在补几何识别缓存，本次未提交其文件。

## 验收

`AUDIT_LIBRARY_SUMMARY=1` 运行现有升级审计，输出 [修复测量](upgrade-latency-fixed-result.json)。该模式在 Node 中模拟后台摘要计算，单独记录其 CPU 时间；实际线程隔离通过下述浏览器夹具验证。80 个 136 图元法阵升阶后的墨力购买结果：

| 指标 | 调查时旧列表 | 新摘要列表 |
| --- | ---: | ---: |
| 购买之后的列表检查 | 2452.83 ms | 0.46 ms |
| 图案未变再次检查 | 2526.22 ms | 0.45 ms |
| 同次流量重算 | 36.81 ms | 0.87 ms |
| 列表规则 evaluate 调用 | 2291 次 | 0 次 |

这是列表缓存层和流量计算的测量，不包含 React 或图片解码。首次完整摘要及容量变化后摘要仍需约 2.5–2.6 秒 CPU，但该工作已移到列表 Worker。当前主线程仍负责真实蓝图重新结算，不能将新流程描述为所有升级耗时为零。

应用内浏览器打开 `tests/fixtures/upgrade-latency.html`：使用内存 localStorage、关闭使魔，实际渲染 Library 和 Upgrades；测试按钮调用真实升阶和购买，升阶后重新提供隔离测试资金。升阶成功得到 3162 冕晶；后台列表仍更新时，墨力购买成功，包含强制 React 刷新的处理耗时约 20.3 ms。容量购买约 119.2 ms 后显示“更新中”，响应探针可立即点击，游戏时钟继续推进，最终列表更新完成。随后通过真正升级列表的价格按钮将墨力 Lv1 升至 Lv2，显示收入从 `8.43e54/s` 变为 `1.12e55/s`，列表保持 ready。

首次测试布局中蓝图浮层覆盖了夹具顶栏，点击未抵达目标；调整仅属于夹具的布局后重新验收，上述结果来自真正触发的按钮。没有读取或修改玩家存储。合成压力库不能代替反馈用户的真实存档。

验证：类型检查与生产打包／体积检查通过；6 个相关 Vitest 文件共 50 项通过、1 项已有私有存档测试跳过。新增测试验证 80 法阵摘要不会淘汰在用完整分析、纯经济升级复用、容量／引用修订失效、拒绝过期响应、删除清理、跨 Game 隔离，以及缩略图和生产率等价、元素排序。

重跑命令（PowerShell）：

```powershell
$env:AUDIT_LIBRARY_SUMMARY='1'
$env:AUDIT_OUT='F:/temp/codex/sigilwright-upgrade-latency-fixed'
node tools/audits/upgrade-latency.mjs
pnpm exec vitest run tests/library-summaries.test.ts tests/thumbnail.test.ts tests/render.test.ts tests/workshop-improvements.test.ts tests/performance.test.ts tests/inscription-settle.test.ts
pnpm manus:build-source
```
