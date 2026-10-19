# 旧存档与背景空屏排查

## 结论及边界

本次未复现反馈的“进入网页卡住，等待后只有背景、没有控件”。不能因此认定反馈不存在，也不能认定 main 已修复该故障。用户补充的现场是 **3d-color 分支、Edge、未点击继续**；尚未取得本次故障存档、网页地址、实际部署提交、Edge 版本或控制台异常。

已核对 main `eff37800b3dad4e6e84559cce96e82ddc597c525` 与 3d-color `19f433dab8d144d689e85ae4388eb21c89c86d7e`，并在 Edge 155 中实测两者的正式 Vite 构建。此前另一轮由用户提供的真实排障档（36 个 IndexedDB 记录、35 张阵图）在两分支均显示标题和可点击的“继续”，未捕获控制台错误。它不是本次反馈者的已确认故障样本。

**两分支共同存在容错缺口：根界面没有 React Error Boundary，入口也没有独立于 App 的启动失败界面。** 若挂载后的组件抛出未捕获异常，存档恢复 UI 也可能随组件树消失，独立的 canvas 背景则可能继续存在。这是与现象吻合的可调查方向，不是本次已捕获的根因；本次没有用推测性修改冒充修复。

## 当前启动路径

- `src/main.ts` 不等待 `initializeSaves()` 就挂载 App。`runtime.ts` 模块初始只构造空 Game，不同步迁移活动旧档。
- 存档读取经 `BackgroundSaves` 和 `createSaveLoader`；原始旧档的迁移与构造修复先在 saveLoad Worker 执行，读取单次超时 10 秒。失败隔离活动位并保留原字节。
- 无 Worker 时，文本大小和迁移循环有额外工作量限制；不会把十亿级升级退款直接放回主线程运行。
- 标题页的 `awaitingEntry` 阻止常规 tick。点击继续后才开始离线准备与交接，每个后台解算请求有 60 秒超时。
- 返回主线程仍有 JSON 反序列化、验证、快照复制、Game 构造和界面挂载成本。超时定时器不能中断已经运行的主线程任务；本次样本通过不等于这些成本在任意存档与设备上都安全。
- 3d-color 使用 Three.js WebGL 背景，main 已改为 Canvas 2D；维度过渡组件也已从 main 移除。因此背景层与整页表现不能直接视为两分支完全相同。

## 浏览器验证

所有数据写入仅发生在本次使用的独立 localhost 测试源，没有访问玩家实际站点或清除其存档。

| 场景 | 实测结果 |
| --- | --- |
| main，历史通关档，109 图、559593 字节、离线八小时 | 标题显示，继续可用；两次首页最大心跳间隔 310.5 / 192.6 ms，无主线程 Game 解算记录；后者保存于 `historical-title.json` |
| main，306 图元密集阵图，离线八小时 | 标题最大间隔 243.1 ms；点击继续后约 4.5 秒交接完成并进入蓝图，最大间隔 308 ms，离线收益弹窗正常；见 `dense-entry.json` 和截图 |
| main，schema 1 正常旧档 | 成功迁移、按钮响应，见 `healthy-schema1.json` |
| main，schema 1、旧升级十亿级 | Worker 约十秒后读取超时，首页与恢复弹窗正常；关闭弹窗后响应按钮可点击，原文保留；本项为现场观察，未另存完整计时文件 |
| main，上述极端档且 Worker 不可用 | 拒绝主线程昂贵迁移，显示恢复入口，原文保留且响应按钮可点击；见 `no-worker.json` |
| Edge，main，109 图历史档 | 标题读取成功，最大间隔 272.4 ms；点击继续后成功进入蓝图，过程中出现约 1.36 秒心跳间隔，不能称为全程无卡顿；见 `edge-main-title.json` / `edge-main-entry.json` |
| Edge，3d-color 开发入口，109 图历史档 | 成功显示标题和继续，无错误；见 `edge-3d-color-dev.json` |
| Edge，main 与 3d-color 正式构建，先前真实玩家排障档 | 两者均显示可用继续按钮，无控制台错误；见 `production-comparison.json`、两张 `*-production-player.png` 与对应 DOM 文本 |

心跳是夹具每 100 ms 的定时观察，包含界面绘制、JSON 展示和开发服务器开销；不是纯引擎耗时或生产性能承诺。密集夹具含人工设置的研究与规则，只用于启动压力，不代表合法成长路线。`rawRetained=false` 在成功迁移场景表示 localStorage 副本迁往 IndexedDB，不表示存档丢失。

正式构建使用正常 `index.html` 入口，复用原始数据库头和压缩记录，在本次独立测试源播种后刷新；未向生产代码注入测试组件。测试源留有这些隔离副本，未改动实际站点数据。正式构建测试尚未覆盖本次故障样本、对应部署环境及旧版 Edge。

## 验证与复现

79 项相关回归通过：

```powershell
pnpm exec vitest run tests/save-loader.test.ts tests/save-recovery-runtime.test.ts tests/background-saves.test.ts tests/save-limits.test.ts tests/save-compatibility.test.ts --maxWorkers=1
```

两分支 `vite build` 通过，输出位于本次临时目录，未部署；未运行全量测试，也未把单独构建等同于完整发行检查。

复现夹具：`tests/fixtures/save-startup-performance.html?case=historical|dense-offline` 和 `tests/fixtures/legacy-save-boot.html?case=healthy|active|no-worker`。前者仅允许其源码列出的专用测试端口；夹具会重建该测试源数据，禁止用于玩家站点。本次 3d-color 临时副本仅将前者的隔离端口从 3214 改为 3215，游戏实现未改。

下一步最有判别力的证据是：**本次故障的原始排障存档、实际网页地址/部署版本、背景出现后 F12 Console 的第一条未捕获错误及堆栈**。如控件全无无法导出，保留网站数据，不应通过清空存储来消除现场。只有获得这些信息，才能将存档异常、模块加载/缓存故障、界面异常或主线程长任务定位到具体路径。

![Edge 中 main 正式构建读取此前玩家旧档](edge-main-production-player.png)
