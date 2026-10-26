# Web 作弊码核查

版本 **0.4.0.7**，检查基线 `c5f7f2a8`。本轮验证本地当前源码的正式 Web 构建，日期按客户端 2026-10-27 记录。

## 当前代码与效果

在桌面布局的阵图工坊底部指令栏输入完整代码，按 Enter 或点击“运行”。支持前后空白及大小写变化；循环中的作弊码作为非法绘图操作处理。手机自动布局当前隐藏指令栏，本轮浏览器验证采用 1440×1000 桌面视口。

| 代码 | 作用 | 验证结果 |
| --- | --- | --- |
| `fkxqsvivo50` | 普通档按当前生产与自动化推进 3000 秒；最终库存由生产、购买与重置共同决定 | 通过；速通档显示模式提示 |
| `iseedeadpeople` | 掌握探索型阵律，发现具名阵、拾遗、地脉构型与技法 | 通过；重复输入的资源与升级奖励保持一致 |
| `blacksheepwall` | 完成当前有效普通研究及研究等级，保持当前界环 | 通过；研究范围与当前注册表一致 |
| `whosyourdaddy` | 开放现行能力、星位、使魔与投资，完成真实毕业图录，赠送毕业生产阵图及预设 | 通过；重复输入复用阵图身份，部署引用的递归依赖保持可用 |

全解锁沿用既有显示策略：关闭普通法阵预览、暂停当前空白或未使用草稿的解算，部署中的作品及其递归依赖继续参与生产。既有蓝图布局、图库及历史付费权益由原有保留规则处理。

`thereisnospoon` 为历史退役输入，当前按未知指令处理。输入参数或将作弊码放入绘图循环时，界面显示相应失败提示。四个有效代码继续作为隐藏输入保留。

## 已发现并处理的问题

1. **速通模式的时间推进误报成功。** 原实现调用 `Game.simulate`，速通档会直接返回，但控制台仍将指令视为成功。现在先校验模式并给出中英文提示；操作记录与游戏内容保持原状。
2. **准备失败时提前写入速通记录。** 原实现先对当前存档记录 `test-tool`，再验证毕业预设。图录或生产预设校验失败时，操作记录已经增加。现在批量授予的记录写入隔离 Game，随成功结果一同提交。
3. **空 Worker 消息引发异常。** 原消息处理器直接访问回包字段，收到 `null` 时抛出异常。现在校验消息外壳，释放失败线程，并忽略已结束任务的迟到回包；线程运行错误通过既有控制台失败反馈呈现。
4. **时间推进占用主线程。** 初轮毕业存档实测指令完成约 8.2 秒，结算在主线程执行。现在复用独立 `testCode` Worker 处理同一原生结算，支持停止及离开工坊时取消；时间推进保留原显示偏好。

后台时间推进使用 `Game.fromPreparedSave(restoreSaveSnapshot(raw))` 读取当前快照，保留赠送星位的历史及已有付费层级。准备期间允许自动保存刷新 `lastSeen`，安装时采用最新检查点；存档归属、其他字段和当前页面继续严格校验。请求缺省时保持原全解锁行为，无 Worker API 的环境沿用同步入口。

## 验证

- **7 个文件、89 项相关测试通过**：[tests.txt](tests.txt)。覆盖四类效果、权限与退役内容、现有蓝图／递归依赖、图录判据、重复授予、历史权益、速通记录、准备失败回滚、原生结算一致、自动保存、取消、迟到消息及命令事务。
- [lint](lint.txt) 和 [build](build.txt) 通过。构建保持当前 JS 预算：1370.2 / 2073.5 KiB gzip，Worker JS 301.9 KiB。
- **Edge 36 项、WebKit 36 项正式构建检查通过，共 72 项，页面异常 0。** 记录为 [edge-results.json](edge-results.json)、[webkit-results.json](webkit-results.json)，逐项输出见 [Edge](edge.txt) 与 [WebKit](webkit.txt)。两者的 `index.html` SHA-256 均为 `2f8c6f95ad675b3a6aaaa2118402843cd0c26f955898a80456c27fe9f601773f`。

浏览器通过真实开始界面、指令栏和公开 SW1 导出读取状态，游戏逻辑保持正式构建实现。检查包括普通档与速通档、大小写及空白、精确匹配、循环拒绝、重复发现／全解锁、毕业后时间推进、保存重载、Worker 构造／运行错误、空回包、两类指令停止、时间推进中离开工坊，以及缺少 Worker API 时的同步入口。

最终两浏览器并行运行的毕业时间推进完成约 9.89／10.00 秒，50 ms 主线程计时器分别推进 197／190 次。该检查证明计算期间主线程可以响应；计算量继续由实际生产与自动化决定。停止场景使用受控在途消息，单元测试另计算迟到结果并验证实际存档保持一致。Safari 真机与手机处理器耗时另行验证。

测试在每个独立 context 首次导航前调用 `silenceBrowserContext`，Edge 额外使用 `--mute-audio`。浏览器使用隔离存储，生成的全解锁样例见 [generated-unlock-save.txt](generated-unlock-save.txt)。

## 截图

全解锁后的桌面工具与正常生产状态：

![Edge 全解锁](edge-unlocked.png)

WebKit 对照：

![WebKit 全解锁](webkit-unlocked.png)

## 复现

```powershell
pnpm exec vitest run tests/test-code-preparation.test.ts tests/cheats.test.ts tests/command-script.test.ts tests/speedrun.test.ts tests/speedrun-runtime.test.ts tests/command-selection.test.ts tests/test-production-cache-handoff.test.ts
pnpm lint
pnpm build
node tools/audits/cheat-codes.mjs F:/temp/codex/sigilwright-cheat-codes-20261027/edge

$env:CHEAT_ENGINE='webkit'
$env:PLAYWRIGHT_BROWSERS_PATH='F:/temp/codex/sigilwright-mobile-webkit-deps'
node tools/audits/cheat-codes.mjs F:/temp/codex/sigilwright-cheat-codes-20261027/webkit
```

脚本自行启动仅监听本机的静态服务器，并核对当前注册表与游戏导出。故障注入仅作用于隔离浏览器的测试 Worker；原生审计模块使用独立 Vite 缓存。
