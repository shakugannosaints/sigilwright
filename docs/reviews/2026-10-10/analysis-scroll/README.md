# 法阵分析展开明细的滚动修复

用户截图中的“展开加成变化”在滚动区外，展开后不断增长；下面唯一可滚动的规则区被挤掉。真实工坊夹具展开 13 条变化时，规则区只剩 16px，滚轮不能到达超出面板的条目。复现记录见 [before.json](before.json) 与 [修复前截图](before.png)。

摘要、保存对比、负载、阵核和其他规则现在共用一个 `.an-sigil-page.scroll`；顶部两项标签固定，内部规则列表不再单独滚动。手机横屏的抽屉以整个编辑区定位，可覆盖工具栏，避免抽屉只容纳标题而把内容区挤成零高度。

实际滚轮与高亮回归还发现 `changeFocus` 未从编辑订阅中排除：高亮 Effect 更新状态后会重新渲染父级，重新生成变化组，再次清除和设置高亮，最终触发 React 更新深度错误。把这个显示字段加入 `useEditorState()` 的排除列表后，画布继续直接订阅高亮，工坊控件不再受到反馈。

## 验证

```
npm run dev -- --host 127.0.0.1 --port 3012
node tools/audits/verify-analysis-scroll.mjs
```

`SW_QA_URL`、`SW_QA_BROWSER` 可覆盖本地地址和浏览器路径；`--case=mobile-landscape` 仅跑指定案例并保存独立报告。`--before` 用于旧版滚动布局的复现，本目录保留了修改前的报告。

[verification.json](verification.json) 中 8 个 Edge 无界面浏览器案例全部通过，脚本捕获的 `pageerror` 和 `console.error` 为零：中英文、100%／115%／150% 字体、130% 面板缩放、1024×628 窗口、920×420 桌面、390×844 手机竖屏和 844×390 手机横屏。使用真实 `App`、持久设置入口、工坊绘图与经济 Worker；测试存储位于内存，不读取或覆盖玩家存档。开发服务器在布局变化时另记录了 `ResizeObserver loop completed with undelivered notifications` 通知提示，未处理该提示；上述检查均使用稳定后的布局。

检查实际滚轮、末条明细的点击与画布高亮、固定标签、展开几何与最后一个阵核说明、切换全局加成与收起明细。对于高度超过屏幕的说明，分别确认首行和末行可以滚入视口，不要求同时容纳全文。截图见 [小窗口变化](short-zh-changes.png)、[小窗口底部规则](short-zh-bottom.png)、[英文手机](mobile-en-changes.png) 和 [手机横屏](mobile-landscape-changes.png)。

类型检查通过。3 个相关测试文件共 17 项通过、2 项失败；失败均位于 `tests/production-delta.test.ts` 的旧递归数值断言：第 38 行期望 `-99.99%`，实际 `>-100%`；第 75 行期望 `-33.9%`，实际 `-93.2%`。从本次 UI 修改前的 Git 已提交源码导出隔离快照，重跑该文件得到同样的两处失败，因此本次没有修改这些数值断言或经济规则。未运行全量测试和 Firefox 验收。
