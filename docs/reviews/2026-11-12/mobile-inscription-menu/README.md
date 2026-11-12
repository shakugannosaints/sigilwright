# 移动端铭文菜单溢出修复

版本 **0.4.0.7**，开发基线 `2a451998`。

## 问题与修复

玩家截图中的问题已在真实应用的独立浏览器上下文复现：打开工坊“更多 → 铭文”，输入 12 个字母并展开字根，字根超出背景，与后面的解算、清理等操作重叠。

移动端通用 `.dm-pop` 被设置为最多 240 px 高，而铭文子菜单没有内部滚动。390×844、中文 100% 的复现中，背景高 **240 px**，内容实际占 **419 px**；字根底部超出背景 **94 px**，外层同时出现横向溢出。原“更多”菜单以固定 140 px 扣除顶栏，实际菜单顶部偏低时，底部也会越过视口。

修复后，展开的铭文占满一行，使用自然内容高度，由“更多”菜单统一滚动。菜单按实测顶栏下边界、可见视口及底部安全区计算剩余高度。字根家族改为单列，按钮至少 44×44 px；排布按钮按两列排列，校准滑杆独占一行，适应英文与 150% 字体。铭文输入框至少 16 px、44 px 高。补充展开状态和字根按钮的可访问名称。

铭文编辑继续使用原有 `live / commit` 与撤销数据路径；桌面使用现有布局。

## 验证

| 尺寸 | 语言／字体 |
| --- | --- |
| 320×568 | 中文 100%、英文 150% |
| 390×844 | 中文 150% |
| 430×932 | 英文 100% |
| 844×390 | 中文 100% |
| 820×1180 | 英文 150% |
| 1440×900 | 中文 100%，桌面对照 |

Edge **157.0.4341.46**、WebKit **26.6** 的完整矩阵各通过 **86 项检查**，共 **172 项**，未捕获页面异常为 0。覆盖背景对内容的包容、横向边界、菜单可见范围、单一外层滚动、触区、点选字根、排布切换、滑杆修改、折叠、抹去及 100 字符长铭文。

每个触屏用例将 VisualViewport 高度模拟为 320 px、顶部偏移 30 px，核对菜单及输入可达。WebKit 长文本与模拟视口组合曾出现一次触点不稳定；820 px 单例的 14 项检查和完整矩阵复测均通过。实际 Safari 软键盘、系统选词和刘海安全区仍需真机核验。

5 个文件的 **90 项相关测试**、`pnpm lint`、`pnpm build` 通过。最终脚本新增的事件诊断另通过 ESLint。构建 JS gzip **1379.9 KiB / 2073.5 KiB**，Worker JS **301.9 KiB**。

浏览器使用合成后期进度，开启铭文排布与校准能力；每个隔离 context 在首次导航前执行 `silenceBrowserContext`，Edge 另加 `--mute-audio`，全程静音。测试未读写用户浏览器档案或系统剪贴板。

详细记录：[修复前](before-results.json)、[Edge](edge-results.json)、[WebKit](webkit-results.json)、[WebKit 单例复测](webkit-keyboard-recheck.json)、[单元测试](tests.txt)、[lint](lint.txt)、[build](build.txt)。

## 复现入口

启动 Vite 后执行：

```powershell
node tools/audits/mobile-inscription-menu.mjs http://127.0.0.1:3224 F:/temp/codex/mobile-inscription-menu-edge
$env:PLAYWRIGHT_BROWSERS_PATH='D:/temp/codex/sigilwright-webkit-20261112'
$env:MOBILE_ENGINE='webkit'
node tools/audits/mobile-inscription-menu.mjs http://127.0.0.1:3224 F:/temp/codex/mobile-inscription-menu-webkit
```

`INSCRIPTION_WIDTH=820` 可单独运行该宽度，便于排查触点与可见视口组合。`INSCRIPTION_BASELINE=1` 用于修复前的 390 px 溢出断言，修复后预期不满足该故障断言。

## 截图

修复前，390×844，中文 100%：

![修复前内容溢出并覆盖后续操作](before.png)

修复后，相同尺寸、字体及铭文，滚动到完整字根：

![修复后字根位于统一滚动区域](after.png)

320×568、英文 150%，滚动到排布和校准：

![小屏英文排布与校准](small-calibration.png)
