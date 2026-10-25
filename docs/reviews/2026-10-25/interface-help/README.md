# 界面说明与 Wiki 统一

版本：0.4.0.6。修改前源码：3f1e7969。截图使用七件毕业作品完成的普通路线校准档，实际手机参与数为 0。

## 信息分层

- 阵核重叠、几何品质、逐核评分、子阵层级、全局属性和已保存实例的长说明改为标题旁的 Help。保留数值、条件、来源、当前状态和定位操作。
- 染色操作、精确设置、边际收益、阵位方案与线条分享、蓝图替换、图录认可、图片分享、存档位与速通说明使用同一组件。待预览星位名称保留在操作按钮上，风险与失败提示继续直接显示。
- 悬停显示一句摘要，点击或 Enter／空格定位实际 Wiki 文章及章节；Help 拦截原生 details 标题的默认折叠动作。
- 新增工坊解析、阵图分享、存档管理与速通文章。补齐现有重叠、子阵、染色、阵位图、蓝图和图录正文，并保留全文检索。
- 重叠正文涵盖面核正面积、包含、岚的有限辐条、端点接触与共线重合、子阵圆盘、逐层结算及高亮。阈值、保留比例与计算示例读取正式常量。
- 两种语言同步。岚的同色成核补充总辐条长度加权覆盖与评分解释。

| 修改前 | 修改后 |
| --- | --- |
| ![常驻重叠长说明](before-overlap.png) | ![标题帮助与逐核数值](after-overlap.png) |

![统一悬浮窗](hover-desktop.png)

![手机 Wiki 精确章节](wiki-phone.png)

## 验证

- 8 个相关测试文件，68 项通过，覆盖正文完整性、搜索、翻译、参数、名词与 Wiki 路由。
- pnpm lint、pnpm build 通过。最终染色候选名称调整另通过定向 ESLint 和构建。
- Edge 覆盖 1440×1000、390×844、320×568，中英文及 100%／150% 字体，共 12 组；WebKit 覆盖 390×844 的四组语言／字体组合。
- Edge 的 131 项检查、WebKit 的 43 项检查全部通过，页面异常均为 0。
- 鼠标悬停、触屏点按、键盘 Enter、章节焦点、明细状态、阵图不变及阻挡弹窗关闭均由浏览器操作检查。浏览器启动前预置静音设置并拦截媒体与 Web Audio 输出。
- 浏览器记录见 [Edge](chromium-results.json) 与 [WebKit](webkit-results.json)。软键盘、系统分享与 Safari 真机属于原有独立验收范围。

回归命令：

```powershell
pnpm exec vite --host 127.0.0.1 --port 5195 --strictPort
node tools/audits/interface-help.mjs
$env:HELP_ENGINE='webkit'
node tools/audits/interface-help.mjs
pnpm exec vitest run tests/interface-help.test.tsx tests/wiki-tooltip.test.tsx tests/wiki-reference.test.ts tests/wiki-content-coverage.test.ts tests/terminology.test.ts tests/glossary.test.tsx tests/i18n.test.ts tests/localization.test.ts
```

浏览器脚本使用独立上下文并等待读档初始化完成；在新启动的 Vite 上注入校准状态，以保持页面和动态导入持有同一份模块实例。WebKit 使用 PLAYWRIGHT_BROWSERS_PATH 选择已安装的浏览器。
