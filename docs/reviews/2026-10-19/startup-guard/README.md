# 启动与旧档读取防卡死加固

基于 main `2a51c323`。本次补充通用启动保护，未取得最初反馈者的故障档，不能将故障注入验收等同于已确认其原始根因。未回写 3d-color，未部署或修改发行号。

## 原有保护与本次修复

原流程已经有读取 Worker 的 10 秒超时、存档位隔离与恢复面板、无 Worker 时的工作量限制，以及离线解算每次请求 60 秒超时。

本次确认并修复以下缺口：

- Worker 回执会提前移除超时和取消记录，再等待迁移备份。备份不返回时，读取可能永久等待。现在直到备份与接纳完成才释放该记录；兼容通道同样计时，取消、超时和迟到回执不会再接纳旧任务。
- 主线程会对 Worker 已迁移、已构造修复的结果再次 deserialize 并重新构造修复。现在用当前状态快照恢复 Decimal／速通记录，再以 `Game.fromPreparedSave` 接纳；不重复历史迁移、归档压缩和引用扫描。新建 Game 与未校验来源仍走普通构造路径。
- 迁移备份的 IndexedDB 不可用时，原流程可能在主线程压缩大旧档。现在由迁移 Worker 预先准备压缩副本；没有预压缩副本的同步压缩受 1 MiB 限制，拒绝时保留原始来源并显示恢复提示。
- 直接数据库兼容通道增加 30 秒等待上限和立即取消。超时后的迟到连接不会发起已过期的排队写入；已经提交的事务仍遵守原有序号保护。
- 启动与界面异常以前没有独立出口。现在静态 HTML 先显示提示，轻量入口建立原生 DOM 守护，再动态加载 React、游戏模块及样式；加载失败、渲染／effect 异常、未捕获异步错误和 30 秒未挂载均显示恢复控件。致命异常停止计时／保存、取消读取，并在 React 提交结束后卸载界面、释放显示订阅和背景渲染。
- 第一次渲染前只锁定“开始／继续”，不读档；App 挂载后的 effect 才开始读取。这样既显示控件，也避免初始化前短暂允许新建空档。标题与加载期间不再生成游戏显示上下文键。

**读档仍然发生在点击继续之前。** 本次将这段流程限制在后台和有界接纳路径，并提供异常出口；离线结算仍在点击继续后执行。

## 玩家看到的行为

普通读取期间可查看标题、取消读取和进入存档管理。读档失败沿用原有存档恢复面板；整个界面无法挂载或崩溃时，则显示独立原生恢复面板，提供错误详情、重新载入、诊断下载、原始排障备份和选择其他存档位后重新加载。

尚未加载到存档读取模块时，备份按钮禁用并明确说明“诊断详情不包含存档”；不会拿空 Game 冒充玩家备份。原生备份按钮另有 15 秒界面等待上限，迟到结果不触发下载。切换只改活动存档位，不删除或重置原位。所有界面均提示保留网站数据。

## 验证

- 10 个测试文件、142 项回归通过：`migration-backup`、`save-loader`、`save-transport`、`save-recovery-runtime`、`background-saves`、`save-limits`、`save-compatibility`、`save-simulation`、`shell-preview`、`saved-preview-reuse`。涵盖备份永不返回、无 Worker、取消／超时后的迟到回执、数据库事务不返回、取消后的排队写入、快照拒绝旧版本、首次入口锁定和预压缩原始备份往返。
- `pnpm run manus:build-source` 通过，包含 TypeScript、Vite 正式构建和体积检查；gzip JavaScript 约 1.24 MiB，现有预算通过。未运行全项目测试。
- Edge 155 验证渲染异常、effect 异常及缩短计时的超时夹具，恢复控件可见，备份失败有提示。随后 Edge 连接中断；以下后续验收使用内置 Chromium 155。
- 实际拦截开发入口的 mount 模块：原生恢复面板可见。恢复网络后通过原生面板选择第三位并重新加载，正常首页显示第三位，见 `module-load-failed.*` 和 `recovered-slot3.*`。
- 正式构建实际拦截 mount 样式：显示明确的 CSS 加载错误及独立恢复控件，见 `production-css-failed.png`。
- 正式构建读取此前另一次由用户提供的真实排障档（35 图、36 个数据库记录），继续按钮可用且无读取异常。随后主动抛出未捕获异步错误：React 根元素隐藏且子元素数为 0；原生备份结果保留全部 36 个记录，数据库头及压缩记录内容逐项一致，见 `production-fatal.json`。验收以临时 anchor 替身读取备份 Blob，避免向下载目录写入文件，替身已恢复。
- 109 图历史档成功显示标题并可响应测试按钮；源夹具的计时与进入记录见 `historical-*.json`。这些是本机观察，不能当成所有设备的延迟保证。

故障注入只发生在独立 localhost 测试源，未访问或清除玩家实际站点的数据。生产验证运行正常 `index.html`，没有向发行文件加入故障测试开关。源夹具为 `tests/fixtures/startup-guard.html?case=render|effect|async|timeout`，限专用 127.0.0.1:3214；timeout 夹具将守护计时缩为一秒，产品默认仍为 30 秒。

## 能力边界

定时器不能抢占已在主线程执行的同步代码。本次移除了重复迁移、重复构造修复、标题显示上下文及大备份压缩；JSON 解析、受限兼容读取和有界快照复制仍有同步成本，进入蓝图后的挂载也可能出现长帧。浏览器进程崩溃、内存耗尽或脚本完全被禁用无法由页面 JavaScript 恢复；入口脚本本身无法执行时仍有静态提示与重新载入链接。

![正式构建遇到致命异常后的独立恢复界面](production-fatal.png)


## 线上 Edge 补充：可选统计脚本被误判为致命错误

2026-10-19 直接访问 `https://sigilwright.manus.game/`，在已连接的 Edge 155 页面读取到实际恢复界面，错误为：

```text
Script load failed: https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092
at https://sigilwright.manus.game/assets/index-CVLtebfx.js:2:2895
```

这是独立于存档内容的确定缺陷：捕获阶段的资源 error 会冒泡到启动守护，旧实现将所有 HTMLScriptElement 加载错误都视为致命错误。宿主注入的可选 Cloudflare classic 统计脚本因此也会隐藏并停止游戏，甚至可在标题已经可用后发生。修复后只把同源 module script 的资源错误直接交给致命处理；游戏动态 import 和 Vite CSS 预载失败仍通过入口 Promise 的 catch 进入恢复，运行异常／超时保护保持有效。没有给统计服务器添加放行或修改浏览器的安全、扩展、网络设置。

诊断新增阶段时间线、总等待时间、是否已挂接存档接口、文档状态、最近 32 个已完成资源和最多 24 个 modulepreload／stylesheet 链接状态；资源 URL 去掉查询与片段。采集失败仍须显示恢复控件。`stylesheetAvailable=false` 或缺少资源记录本身不能证明网络失败，只供下一次故障对照。

验证：

- 新增 `tests/startup-guard.test.ts`，6 项测试通过，涵盖实际统计资源失败、标题可用后的统计失败、外部 module／同源 classic 可选资源、真正游戏 module 错误、CSS import 拒绝、超时诊断 API 不可用和运行／扩展错误。
- `pnpm run manus:build-source` 通过；新增记录令 JavaScript gzip 增加约 0.4 KiB，现有预算通过。
- 浏览器夹具 `?case=optional-script` 实际收到可选 classic 脚本的资源错误（`Optional script failed: true`），修复后按钮从 `Healthy interface 0` 点击至 `Healthy interface 1`，没有进入致命恢复界面。夹具在内置 Chromium 验证；线上错误证据来自 Edge。
- Edge 后续连接中断，内置浏览器访问线上及部分恢复页的诊断调用也发生工具超时；没有把工具超时认作游戏卡死，没有取得本次的完整 Network 记录。

玩家另发的 `sigilwright-recovery-slot1-1792122471723 (1).json` 与此前排障文件逐字节一致，SHA-256 为 `62b9194414b66ee08d813fce44e88b77b883c4738c8719c01f7c30318f0d222e`。本轮用隔离 localhost 正式构建恢复其原始 schema 13 / economy 11 数据库与 localStorage，35 图 / 36 记录正常读入、点击继续后正常完成 24 小时上限的离线结算并进入蓝图，未跳过逐步结算。原文件及实际网站存储未被修改。

**边界：玩家原截图报的是 30 秒超时，而本轮 Edge 抓到的是统计脚本资源错误。两者不能直接等同。已修复确定的统计误判，但尚未证明它解释全部旧版本卡死或原截图中的超时。修复仅在本地，不曾推送或部署。**

![线上 Edge 实际错误](live-host-script/cloudflare-script-fatal.png)
![可选资源确实失败后仍可点击](live-host-script/optional-script-fixed.png)


## 运行期补充：使魔与魔力操作后的 ResizeObserver 通知

玩家新提供 `sigilwright-startup-1792424463020.json`，报告关闭钟灵等使魔、操作魔力相关界面时进入恢复页。该文件的阶段时间线显示：85ms 游戏模块已加载，86ms 接入运行期，146ms 已完成首次挂载；38,536ms 时记录的原因是 `ResizeObserver loop completed with undelivered notifications.`，存档读取接口可用。这次是已进入游戏后的浏览器布局通知被误判为致命错误，不能称为启动超时或据此判定存档损坏。

[Resize Observer 规范](https://www.w3.org/TR/resize-observer/#deliver-resize-loop-error) 定义此 ErrorEvent；尚未递送的尺寸通知可留待下轮。旧全局 error 处理会对这类没有抛出值的事件调用 fail，主动隐藏 React 根界面、停止计时与保存。修复只忽略两条精确消息且没有 event.error 抛出值的浏览器通知（另一条为 `ResizeObserver loop limit exceeded`），不调用 preventDefault，原生控制台报告仍然保留。真正抛出的 Error 即使使用相同文字也继续进入恢复。已挂载后的真实异常标题改为“游戏运行中断”，首次启动失败仍沿用启动提示。

验证：

- 9 项 `startup-guard` 回归通过，包括原有统计脚本、游戏模块、CSS 导入、超时与代码错误；新增布局通知在挂载前后均不停止游戏、同文本真实异常仍停止、忽略布局通知不会取消启动超时。
- `pnpm run manus:build-source`（类型、正式构建、体积预算）通过；中文字体覆盖检查无缺字。
- 原生浏览器夹具 `?case=resize-observer` 用 ResizeObserver 在首次回调里修改被观察元素一次，真实产生浏览器通知而非合成 ErrorEvent，然后稳定。观察到 filename 是页面 URL、line/column 为 0、没有 error 对象；不能要求 filename 为空才判为此通知。通知计数为 1 后仍能将按钮从 Healthy interface 0 点击到 1，根界面保持可用。
- 用此前提供的 schema 13 / economy 11 原始 35 图、36 记录存档在独立 `127.0.0.1:3221` 恢复并进入新正式构建，完成离线结算后逐个关闭钟灵、书灵、匠灵、元灵、炉灵、星灵、复原使魔、研修使魔；各开关值均为 0，未出现恢复页。继续切换 ×10、最大、×1 报价，界面仍可操作且显示存档已保存。没有改变用户原件或线上存储。

本轮浏览器为内置 Chromium；没有在玩家 Edge 配置中完成同一操作，也没有声称所有 ResizeObserver 的布局反馈或持续抖动都已消除。没有改动使魔、魔力、生产、报价或存档规则；当前修复针对错误分类。尚未推送／部署。

![真实浏览器通知出现后仍可点击](resize-notice/native-resize-fixed.png)
![玩家存档关闭全部上述使魔后仍可操作](resize-notice/familiars-off.png)
