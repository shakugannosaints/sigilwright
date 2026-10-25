# 具名资料、精确跳转与示例展开

版本保持 **0.4.0.6**，开发基线为 `78f3cf4c`。范围为大书库 Wiki、阵律典资料入口及相关名词浮窗。

## 行为与资料

- 注册表包含 9 种主要具名阵、36 种普通拾遗、4 种主要地脉构型与 2 种地脉拾遗。公开条目的文字资料在收藏前即可查阅；秘密高斯条目沿用发现后的可见边界。
- 每条资料提供实际几何条件、原生工具要求、收藏资格、奖励和当前发现／收藏状态。普通拾遗各有独立的中英文条件说明；地脉条目解释完整点线关联及实际支撑口径。
- 具名名词、阵律典卡片、工坊与阵位图提示、图录来源及收藏通知使用对应 Wiki 锚点。发现通知继续导向阵律典，以便完成收藏。
- Wiki 中的参考图、控制台代码和地脉逐笔示例统一默认折叠。显式展开才挂载图形与复制按钮，收起后卸载，返回文章时重新确认。检索索引只读取示例说明，避免提前构造原生样例。
- 展开地脉示例后提供节点坐标和可导入的 SWL 线条分享码；工坊位置示意指令单列。地脉图以原生贯盘轨迹绘制，德萨格十个节点分散排布并编号，对应透视中心、两组三角形及共线交点。
- 复制被拒绝时选中完整代码并显示手动复制说明。实际规则、经济、收藏流程和存档格式沿用现有实现；主要具名奖励文字直接读取实际修饰器。

## 验证结果

18 文件 **655 项相关测试**通过，覆盖全部参考构图、具名识别、拾遗奖励、秘密条目边界、资料完整性、懒生成、双语及精确跳转。最终编号说明调整后，另运行 3 文件 **20 项文字相关测试**并通过。`pnpm lint` 和 `pnpm build` 通过；最后的历史审查脚本适配另经定向 ESLint 检查。

| 浏览器 | 尺寸与字号组合 | 检查 |
| --- | --- | --- |
| Edge 桌面／触屏仿真 | 1440×1000 中文 100%、390×844 中文 100%、320×568 英文 150%、430×932 中文 150%、844×390 英文 100%、820×1180 英文 150%、1180×820 中文 100% | 127 项 |
| WebKit 触屏仿真 | 390×844 中文 100%、320×568 英文 150% | 37 项 |

**164 项浏览器检查通过，页面异常为 0。** 检查默认无图形／代码 DOM、显式展开、完整复制、模拟剪贴板拒绝、收起卸载、再次进入重置、逐笔控件、44 px 展开触区、正文横向边界、名词键盘跳转和玩家进度保持。地脉分享码经原生导入后重新识别德萨格；所有参考地脉构型及逐笔示例另有分享往返测试。

测试使用独立浏览器上下文及内存游戏夹具；剪贴板成功／拒绝通过测试替身控制。首次导航前使用 `silenceBrowserContext`，Chromium 另加 `--mute-audio`。本记录为桌面自动化与触屏仿真，真机数量为 0，Safari 硬件交互属于后续验证范围。

最终构建 JS gzip 为 **1360.6 KiB / 2073.5 KiB**，剩余 **712.9 KiB**；Worker JS 共 **300.8 KiB**。实际构建输出见 [build.txt](build.txt)，其余日志见 [tests.txt](tests.txt)、[text-checks.txt](text-checks.txt)、[lint.txt](lint.txt)。浏览器检查明细见 [Edge](chromium-results.json) 与 [WebKit](webkit-results.json)。

## 复现

```powershell
pnpm exec vitest run tests/wiki-named-examples.test.tsx tests/wiki-detail-links.test.tsx tests/wiki-reference.test.ts tests/wiki-tooltip.test.tsx tests/wiki-content-coverage.test.ts tests/glossary.test.tsx tests/ley-terminology.test.tsx tests/i18n.test.ts tests/localization.test.ts tests/curios.test.ts tests/reference-examples.test.ts tests/named-collection-ui.test.tsx tests/named-progress.test.ts tests/named-purchase.test.ts tests/curio-rewards.test.ts tests/content-visibility.test.tsx tests/terminology.test.ts tests/interface-help.test.tsx --maxWorkers=1
pnpm lint
pnpm build
pnpm exec vite --host 127.0.0.1 --port 5197 --strictPort
```

另开终端运行：

```powershell
node tools/audits/wiki-examples.mjs
$env:PLAYWRIGHT_BROWSERS_PATH='F:\temp\codex\sigilwright-mobile-webkit-deps'
$env:WIKI_ENGINE='webkit'
node tools/audits/wiki-examples.mjs
```

## 界面记录

默认文字与折叠入口：

![390 px 默认文字](text-only-phone.png)

显式展开后的德萨格参考图与分享码：

![390 px 展开](revealed-phone.png)

![桌面展开](revealed-desktop.png)

WebKit、320 px、英文 150%：

![大字体窄屏](large-font-phone.png)
