# 移动端指令栏

版本沿用 **0.4.0.7**，开发基线为 `5d1e5ee0`。本次修改仅在本地验证和提交。

## 入口与操作

此前手机布局隐藏工坊底部指令栏。现在从 **阵图工坊 → 更多操作（向下箭头）→ 指令栏** 打开独立编辑面板；入口使用图标和文字，打开后收起更多菜单。

- 多行编辑框提供粘贴、全选、原生历史选择器和可展开的补全建议。手机回车换行，点运行执行整段；外接键盘支持 Ctrl／Command + 回车。桌面保留原键盘操作。
- 打开时聚焦面板，点输入框后再唤起键盘。输入字号至少 16 px，主要按钮触区至少 44×44 px。面板跟随 VisualViewport 的位置和尺寸，并计入安全区；正文独立滚动，运行／停止／关闭固定在页脚。
- 粘贴替换当前选区并保留光标。剪贴板读取失败时显示系统长按粘贴说明；关闭后到达的剪贴板结果被忽略。
- 关闭或往返教程保留当前会话的指令草稿和最近 40 条历史。问号直达大书库控制台教程，中英文教程与示例说明同步更新。
- 共用原执行器、权限检查及撤销规则。运行时可停止；关闭、离开工坊、切后台或 pagehide 请求取消。未提交循环保持原子回退，完成的普通命令保留，错误后的剩余指令继续留在编辑框。

草稿和历史为内存中的临时状态，刷新页面后结束。游戏存档、规则、分享协议和版本号保持现有实现。

## 验证

使用独立浏览器上下文与合成通关进度，关闭经济预览以聚焦输入交互。剪贴板成功、拒绝和延迟结果使用浏览器上下文替身，未读写用户系统剪贴板。每个 context 在导航前调用 `silenceBrowserContext`，Edge 同时使用 `--mute-audio`。

| 尺寸 | 语言／字体 | 范围 |
| --- | --- | --- |
| 320×568 | 中文 100%、英文 150% | 小屏、文字换行与触区 |
| 390×844 | 中文 150% | 长脚本停止、关闭、后台取消、教程往返、旋转与 dialog 回退 |
| 430×932 | 英文 100% | 常规竖屏 |
| 844×390 | 中文 100% | 矮横屏 |
| 820×1180 | 英文 150% | 触屏平板 |
| 1440×900 | 中文 100% | 桌面回车执行、Shift + 回车换行 |

每组手机／平板用例另将 VisualViewport 高度缩为 260 px、顶部偏移设为 30 px，模拟上下安全区 18／12 px，检查输入可滚动到可见区域、运行按钮保持可达。自动化覆盖选区粘贴、剪贴板拒绝、全选、触屏历史、错误剩余脚本、手机方向键、点选补全以及关闭重开。长脚本用延长协作让出的时机稳定验证取消，核对文档形状数量保持一致。

Edge **157.0.4341.46** 与 WebKit **26.6** 各通过 **144 项检查**，共 **288 项**，页面未捕获异常为 0。浏览器断言和布局实测见 [Edge](edge-results.json)、[WebKit](webkit-results.json)。

5 个文件的 **41 项相关测试**、`pnpm lint`、`pnpm build` 通过，日志见 [tests](tests.txt)、[lint](lint.txt)、[build](build.txt)。生产构建 JS gzip **1379.7 KiB / 2073.5 KiB**，Worker JS **301.9 KiB**。本次不涉及绘图调度或性能算法，未开展独立性能基准。

自动化使用 Windows Edge 触屏仿真和 Playwright WebKit。Safari 真机的系统键盘、系统粘贴菜单及实际刘海安全区仍需真机验证；模拟可见视口不等同于真机验收。

## 复现

```powershell
pnpm exec vitest run tests/command-script.test.ts tests/command-selection.test.ts tests/mobile-interactions.test.ts tests/i18n.test.ts tests/interface-help.test.tsx
pnpm lint
pnpm build
pnpm exec vite --host 127.0.0.1 --port 3224 --strictPort
```

另开终端，输出目录可自定：

```powershell
node tools/audits/mobile-console.mjs http://127.0.0.1:3224 F:/temp/codex/mobile-console-edge
$env:PLAYWRIGHT_BROWSERS_PATH='D:/temp/codex/sigilwright-webkit-20261112'
$env:MOBILE_ENGINE='webkit'
node tools/audits/mobile-console.mjs http://127.0.0.1:3224 F:/temp/codex/mobile-console-webkit
```

## 界面记录

![英文 150% 小屏编辑](small-editor.png)

![WebKit 模拟键盘和安全区](keyboard.png)

![WebKit 矮横屏](landscape.png)
