# 资源栏重铸刷新回归

基线为 `aef4401`。真实计时使魔的 `act` 触发重铸后，生产上下文键改变；资源栏原来只读取当前有效 `display`，后台新结果到达前重新显示省略号。用真实 React Provider 和资源栏、可控延迟的 Worker 回包复现，首次重铸即失败，见 [修复前](before.json)。测试在隔离浏览器上下文运行，不启动主循环，不接触玩家存档。

修复仅增加资源栏专用的最后有效产速：同 Game 期间连续刷新保持数字，钱包始终读当前状态；首次未解算和切换 Game 仍清空。通用显示及重置确认仍按 owner、语义键校验；延迟结果不能跨存档恢复旧产速，生产和结算没有改变。

[修复后](after.json) 的 Edge 无头浏览器 22 项检查通过，覆盖连续五次计时使魔重铸、等待期间保留产速、当前回包更新、确认结果失效、后台失败／重试、切换存档和旧回包迟到；无页面运行错误。另有 shell-preview、resource-order、prestige-display-performance 三个文件共 31 项通过，类型检查通过。可复跑：

```text
node tools/audits/resource-refresh.mjs <Vite地址> <输出目录>
node node_modules/vitest/vitest.mjs run tests/shell-preview.test.ts tests/resource-order.test.ts tests/prestige-display-performance.test.ts --maxWorkers=2
node node_modules/typescript/bin/tsc --noEmit
```
