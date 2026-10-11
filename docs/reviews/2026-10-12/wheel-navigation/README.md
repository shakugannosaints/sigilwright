# 页面缩放与大书库导航

所有主页面的 Ctrl／⌘ + 滚轮均在游戏内处理；导航、资源栏、绘图工具栏和空白区域拦截浏览器整页缩放，保持控件大小。普通滚轮仍用于纵向滚动／画布平移，Shift + 滚轮用于横向滚动／画布平移。

| 区域 | 缩放效果 |
| --- | --- |
| 阵位图、工坊、地脉蓝图、星图、阵律典图形区 | 保留各自的相机，围绕指针缩放；不同时修改阅读大小 |
| 大书库 | 正文重新排版；目录与正文分别记住大小 |
| 首页 | 主要内容和公告放大；窄阅读宽度下换行 |
| 图录 | 卡片放大并调整列数；完整作品预览使用独立画布相机 |
| 研究项目、侧栏、手机抽屉、星图重置卡片 | 内容放大，保持滚动和操作可达；重置卡片在桌面换行 |
| 弹窗、全文搜索、固定说明窗 | 放大内容并限制在视口内，长内容可滚动 |

阅读区域保存 75%～175% 的独立偏好，刷新后恢复；设置中的「重置阅读区域大小」不改变字体大小或界面缩放。

大书库已从阵律典页签移到主导航，与阵律典并列。桌面顶部与手机底部共用入口，手机导航允许横向滚动，并显示当前页面的入口。名词、问号、全文搜索和触屏跳转仍定位到原来的条目／锚点。中英文查阅说明和技术交接已同步。

本机无头 Edge 验证通过：缩放与导航 50 项，知识库 214 项，未捕获 JavaScript 异常。缩放覆盖 1440×900、1200×540、390×750，以及 150% 字号、125% 界面缩放、175% 内容大小的组合；确认侧栏视口不缩小、正文和重置区可滚到底、浏览器倍率不变、阅读偏好可刷新恢复、首页 Continue 按钮文字不拆行。相关单测 46 项、TypeScript 检查和 Vite 生产构建通过。未执行全量测试或 Firefox／Safari／实体手机验证。

开发服务器运行期间另记录过 `ResizeObserver loop completed with undelivered notifications` 提示。Playwright 的 `pageerror` 没有捕获这类浏览器通知，对应布局与交互检查仍通过；本次没有定位其来源，也未将其算作已修复。

使用隔离的内存存档夹具重现，不读取玩家浏览器资料：

```powershell
node tools/audits/wheel-navigation.mjs http://127.0.0.1:3215 F:/temp/codex/wheel-navigation
node tools/audits/wiki-reference.mjs http://127.0.0.1:3215 F:/temp/codex/wiki-navigation
node node_modules/vitest/vitest.mjs run tests/wiki-tooltip.test.tsx tests/wiki-reference.test.ts tests/codex-navigation.test.tsx tests/wheel-gesture.test.ts tests/font-size.test.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vite/bin/vite.js build
```

前两项需要先启动本地 Vite，脚本会保存结构化结果与截图。
