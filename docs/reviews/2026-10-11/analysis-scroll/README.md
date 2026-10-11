# 编辑分析侧栏低高度检查

在没有设备及浏览器信息的情况下，复核了现有滚动修复，并找到两个可以稳定复现的同类问题；不能据此断定玩家遇到的就是这两种情况。

- 1024×320、英文、150% 字体、125% 面板缩放：分析侧栏约 25px 高，固定标签占满侧栏，正文滚动区高度为零，展开明细无法点击或查看。
- 320×568、英文、150% 字体：手机工具栏换行后，编辑画布区域约 99px 高；抽屉只占该区域的 64%，其约 63px 高度不足以容纳约 70px 的抽屉标题栏，正文被挤成零高度。

分析侧栏现在根据自身实际高度切换滚动方式：不超过 200 个 CSS 像素时，标签和正文共同滚动；高度充足时保留固定标签与正文滚动。加工阵的分析正文也使用这一规则。手机抽屉统一以整个编辑区定位，包括工具栏所占区域，避免窄屏换行挤掉正文。

实际截图：[极低高度侧栏](very-short-desktop-changes.png)、[缩小窗口后查看变化](resize-desktop-changes.png)。截图展示可见片段，完整内容通过滚动查看。

## 验证

```powershell
pnpm exec vite --host 127.0.0.1 --port 3012 --strictPort
$env:SW_QA_OUT = 'docs/reviews/2026-10-11/analysis-scroll'
node tools/audits/verify-analysis-scroll.mjs
node tools/audits/verify-analysis-scroll.mjs --processing
```

[分析检查](verification.json) 覆盖 13 个 Edge 浏览器场景：原有 8 个场景，加上极低高度桌面、窄桌面、320px 小屏手机、触摸横屏布局，以及从普通桌面缩小窗口。覆盖中英文、100%～150% 字体、面板缩放，实际滚轮、末条变化的点击与高亮、阵核长说明的首尾、展开全部全局加成、标签切换与收起。低高度下允许标签随内容滚动，普通高度仍检查标签固定。

[加工阵检查](processing-verification.json) 覆盖普通桌面、极低高度桌面及小屏手机，使用真实加工侧栏，检查最后一项说明和入口能够滚入视口。浏览器使用内存存档夹具，不读取玩家存档；触摸场景配置触摸设备能力，滚动检查仍使用模拟滚轮，没有验证真实手机手势。

脚本语法与 Git 差异检查通过。Vite 开发服务器仍出现原有的 `ResizeObserver loop completed with undelivered notifications` 提示；本次使用布局稳定后的测量，浏览器检查记录的 `pageerror` 和 `console.error` 为零，未处理这条既有提示。未进行 Firefox、Safari 或实体设备验收，也没有因为本次 CSS 修改重跑完整数值回归及生产构建。
