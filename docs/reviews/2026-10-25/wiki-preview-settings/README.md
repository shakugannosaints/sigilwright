# 独立 Wiki 预览与设置分类

版本保持 **0.4.0.6**，开发基线为 `2fe944c9`。

## 预览偏好

此前 `WikiExampleContent` 与页面缩略图订阅同一个 `useSigilPreviews`，页面预览关闭后，Wiki 参考图也显示占位。

现在“设置 → 画面与预览”分别提供：

| 选项 | 范围 |
| --- | --- |
| 页面法阵预览 | 阵图库、图录、图谱、蓝图节点、引用选择器与分享窗口 |
| Wiki 示例预览 | 大书库的参考图、对照图、地脉逐笔演示与法阵推荐结果图 |

两个选项分别持久化。旧本机设置缺少 `wikiPreviews` 时默认开启，并保留原页面预览选择。参考解法仍需手动展开；Wiki 图形关闭时，文字、坐标和复制代码继续提供。逐笔图形与测量随预览卸载，重新开启后从首步开始；推荐结果数值与复制功能保留。

预览通道由 UI store 同步到独立策略模块，渲染器保持原依赖方向。游戏存档 schema、规则、数值和版本号沿用现有实现。

## 设置分类

- 界面：布局、界面缩放、游标、字体、阅读缩放复位和数字格式。
- 画面与预览：两项预览、画面性能、减少动效和性能提醒。
- 声音与引导：音乐、音效、几何发声、引导、重新引导、编辑提醒和快捷键。
- 存档、统计、关于保留各自入口；速通记录按当前存档提供。

桌面使用纵向侧栏，支持方向键、Home／End 和单一 Tab 焦点；窄屏或矮屏使用原生分类选择器。正文统一在 `set-content` 滚动，底部返回标题入口固定可达。开关、分段按钮和音量滑杆提供至少 44 px 的主要触控区域，并补充开关状态与控件名称。原 `general`／`save` 跳转语义保留。

## 验证

- 12 文件 **140 项相关测试**通过，覆盖四种预览组合、旧偏好迁移、分别保存、代码保留、Wiki 内容与链接、字体、图录可见性、工坊草稿及速通生命周期。
- `pnpm lint`、`pnpm build` 通过。构建 JS gzip **1363.1 KiB / 2073.5 KiB**，剩余 **710.3 KiB**；Worker JS **300.8 KiB**。日志见 [lint.txt](lint.txt)、[build.txt](build.txt)。

| 浏览器 | 尺寸与文字比例 | 检查 |
| --- | --- | --- |
| Edge 桌面／触屏仿真 | 1440×1000 中文 100%、390×844 中文 100%、320×568 英文 150%、844×390 英文 100%、430×932 中文 150%、820×1180 英文 150%、1180×820 中文 100% | 207 项 |
| WebKit 桌面／触屏仿真 | 前四组尺寸与文字比例 | 121 项 |
| Edge 存档设置导航回归 | 1440／390 px、中英文、150% | 39 项 |

共 **367 项浏览器检查**通过，页面异常为 0。检查全部分类与末尾控件可达、横向边界、44 px 开关、桌面键盘切换、两个开关的实际显示、逐笔演示恢复、推荐结果保留和刷新恢复。390 px 另缩小可见视口至 440 px 检查输入时的正文与底部操作；430 px 模拟顶部 24 px、底部 34 px 安全区。存档回归使用独立浏览器上下文内的测试存档，核对直接跳转、导入导出、删除确认、取消与档位保留。

所有测试 context 在首次导航前调用 `silenceBrowserContext`，Chromium 另加 `--mute-audio`。本记录为自动化浏览器与触屏仿真，真机数量为 0；Safari 真机的系统键盘和原生选择器交互属于后续验证范围。

详细断言见 [Edge](chromium-results.json)、[WebKit](webkit-results.json)、[存档导航](save-navigation.json)。

## 复现

```powershell
pnpm exec vitest run tests/wiki-named-examples.test.tsx tests/font-size.test.ts tests/wiki-detail-links.test.tsx tests/wiki-reference.test.ts tests/glossary.test.tsx tests/i18n.test.ts tests/interface-help.test.tsx tests/wiki-content-coverage.test.ts tests/studio-draft.test.ts tests/content-visibility.test.tsx tests/localization.test.ts tests/speedrun-runtime.test.ts --maxWorkers=1
pnpm lint
pnpm build
pnpm exec vite --host 127.0.0.1 --port 5199 --strictPort
```

另开终端：

```powershell
node tools/audits/wiki-preview-settings.mjs
node tools/audits/save-settings-navigation.mjs http://127.0.0.1:5199 F:/temp/codex/sigilwright-wiki-preview-settings-20261025/save-navigation
$env:PLAYWRIGHT_BROWSERS_PATH='F:\temp\codex\sigilwright-mobile-webkit-deps'
$env:WIKI_ENGINE='webkit'
node tools/audits/wiki-preview-settings.mjs
```

## 界面记录

![桌面分类](desktop-settings.png)

![手机分类](phone-settings.png)

![WebKit 英文 150%](phone-large-font.png)
