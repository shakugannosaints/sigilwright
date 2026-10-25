# Wiki 搜索正文定位

版本保持 **0.4.0.6**，开发基线为 `ba2c5a72`。

## 修复

原搜索会检索文章正文，但结果点击仅传递文章编号，再将阅读区滚回顶部。现在侧栏与顶部 Ctrl+F 搜索都会保留查询，在文章挂载后定位匹配标题或正文段落，同时高亮实际词语。对同一篇文章再次搜索也会重新定位；输入框回车打开首项结果。

连续短语优先于各词散落的段落，完整具名标题优先于普通提及。跨名词链接的短语、大小写、全角字符及兼容字形采用原文偏移构造高亮范围。普通目录、文章内目录和相关文章导航会清除旧标记。

命中折叠示例的代码或参考说明时，定位到对应展开入口，继续由玩家主动确认展示。缺少 CSS Highlight API 时仍提供段落焦点和边框定位。浏览和搜索保持游戏进度与存档格式。

## 验证

- 5 文件 **33 项测试**通过：新增定位与归一化测试，以及 Wiki 索引、示例展开、浮窗和精确链接回归。
- `pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm build` 通过；最终 JS gzip 数值见下方验证摘要。
- Edge 与 WebKit 各 **82 项搜索检查**通过，共 164 项；页面异常为 0。每个浏览器覆盖桌面 1440×1000 中文、触屏 390×844 中文、触屏 320×568 英文 150%。
- 既有示例交互再经 Edge 七种尺寸 **127 项回归**，页面异常为 0；覆盖默认收起、完整复制、剪贴板拒绝、收起卸载、精确锚点及玩家进度保持。
- 搜索检查包含文章深处具名条目、同文再次跳转、正文短语、跨名词链接、隐藏与已展开代码、全局文章／名词结果、回车、清理标记、缺少高亮 API、标点输入与游戏状态保持。

浏览器上下文在首个导航前使用 `silenceBrowserContext`，Chromium 另加 `--mute-audio`。测试均为独立内存游戏与自动化浏览器；真机数量为 0。

最终构建 JS gzip 为 **1361.7 KiB / 2073.5 KiB**，剩余 **711.7 KiB**，Worker JS 共 **300.8 KiB**。日志见 [构建](build.txt) 与 [lint](lint.txt)。

详细断言见 [Edge 搜索](chromium-results.json)、[WebKit 搜索](webkit-results.json)、[示例回归](examples-regression.json)。

## 复现

```powershell
pnpm exec vitest run tests/wiki-search.test.ts tests/wiki-reference.test.ts tests/wiki-named-examples.test.tsx tests/wiki-tooltip.test.tsx tests/wiki-detail-links.test.tsx --maxWorkers=1
pnpm lint
pnpm build
pnpm exec vite --host 127.0.0.1 --port 5198 --strictPort
```

另开终端：

```powershell
node tools/audits/wiki-search.mjs
$env:PLAYWRIGHT_BROWSERS_PATH='F:\temp\codex\sigilwright-mobile-webkit-deps'
$env:WIKI_ENGINE='webkit'
node tools/audits/wiki-search.mjs
```

## 截图

390 px 正文短语定位，示例保持收起：

![正文定位](phone-prose.png)

320 px、英文 150% 的具名标题定位：

![窄屏标题定位](phone-large-font.png)
