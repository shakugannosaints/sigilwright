# 部署包差异核查与选择性合并

输入为 `D:/downloads/sigilwright-0.4.0.7-source-deploy-568d30c.zip`，SHA-256：

`055b5ab21e7689c75448b37c48cececcd48b4b8d8f0bea50190ecf4f1e2705ff`

ZIP 注释记录提交 `568d30cc09d8959e6ac803ec9cf75c1a4dd81450`；本地比较基线为 `b7ad64ff7f6565404ac612591e9f8e855da18f1e`。包中共 539 个文件：522 个与本地提交一致，13 个有修改，4 个新增；原部署包的 535 个文件均存在。清单见 [inventory.json](inventory.json)。

## 处理结果

| 改动 | 处理与依据 |
| --- | --- |
| 三指介入后的手势衔接 | 采用阻塞至全部抬指的思路，并修正输入占用契约。原补丁将 `active` 置为 false，而阵位图以它决定是否拦截绘图；合并版本继续占有触点，清除相机起点并暂停移动。全部抬指、取消或新的主触点可以开始新序列。 |
| Wiki 搜索归一化 | 采用 `toLowerCase()`，同时贯通 Wiki 文章筛选、全局搜索和正文命中定位。原包仅改定位阶段，宿主为土耳其语大小写规则时，筛选阶段仍会漏掉 SIGIL、INSCRIPTION 等英文查询。 |
| 布局验证脚本 | 加入大书库，等待启动按钮可用、处理离线弹窗；窄屏触屏模拟覆盖宽度小于 1024 px 的布局。每个隔离 context 在首次导航前安装静音保护，浏览器启动参数同时静音。 |
| 生产 smoke | 设置分类断言随当前界面改为六项，并补齐首个导航前的媒体／Web Audio 静音保护和浏览器静音参数。 |
| 0.4.0.7 公告补充 | 采用两项功能修复说明，统一为“触控与搜索修复”，同步游戏内公告、中英文译文、独立公告和 CHANGELOG。 |
| `mobile.css` 布局调整 | 保留本地布局。完整解锁时，输入包的三列工具栏在 844×390 有 3 个按钮落到屏外，568×320 有 9 个；其 `overflow: visible` 使超出的工具缺少原有滚动通路。该组工具栏、弹出菜单与提示位置调整整体留待完善。 |
| `template.json` 及四份项目说明 | 保留当前 React 标识与现行技术栈说明。输入包恢复 `engine: threejs`，依据仅为旧初始化身份，当前源码与构建均以 React、SVG、Canvas 2D 和原生 WebGL2 为基础。平台侧若有额外元数据约束，需要独立证据后再处理。 |
| 新增四份历史公告 | 保持当前发行目录。`1.1.0`／`1.1.1` 使用旧编号，现有对应公告使用四段版本；`0.3.x` 描述退役三维玩法，本轮专注现行修复。 |
| `legacy-stars.ts` | 保留本地内容；差异只有末尾空行。 |

版本保持 **0.4.0.7**，游戏规则、经济数值、存档 schema 和依赖沿用当前实现。原始 ZIP 保留。

## 验证

- 6 个相关测试文件 **48 项测试**通过。新增案例先复现三指换指和宿主大小写差异，再验证完整释放、重新导航、明确取消、文章筛选、全局结果和原文偏移。记录见 [tests.txt](tests.txt)。
- 生产构建包含类型检查、Vite、体积检查与分享元数据生成；`pnpm lint` 和 `pnpm build` 通过。新增浏览器脚本最后修改后另执行文件 lint。记录见 [lint.txt](lint.txt)、[build.txt](build.txt)。
- Edge 触屏仿真在 390×844、844×390 完成 **19 项检查**：双指缩放、第三指加入、换指和逐指抬起、全部抬起后恢复、地图文档一致性，以及英文 Wiki／全局搜索与文字高亮。土耳其语宿主大小写规则通过测试适配器注入；Chromium context 的语言选项本身没有改变引擎默认大小写规则。页面异常为 0，真机数量为 0。见 [browser-results.json](browser-results.json)。
- CSS 对照在 844×390、568×320、390×844、820×1180 和 844×390 的 150% 字体下完成；保存本地／输入包共 10 组测量。工具栏越界的依据见 [css-results.json](css-results.json)。
- 布局 CLI 在新档的 1440×900 与 390×844、100% UI 比例下检查绘图、蓝图与大书库，共 **6 项检查，失败 0**。见 [layout.txt](layout.txt)、[layout-results.json](layout-results.json)。
- `pnpm smoke` 在生产构建中完成语言与设置刷新、实际鼠标绘图、解算保存、蓝图放置与连线、魔力增长、刷新恢复和大书库导航，结果通过。见 [smoke.txt](smoke.txt)、[smoke-result.json](smoke-result.json)。

全部浏览器检查均在隔离 context 中进行，并在首个导航前静音。浏览器与生产 smoke 使用合成测试进度。

## 复现

```powershell
pnpm exec vitest run tests/mobile-interactions.test.ts tests/search-normalization.test.ts tests/wiki-search.test.ts tests/layout-check-options.test.mjs tests/release-notes.test.tsx tests/wiki-reference.test.ts --maxWorkers=1
pnpm lint
pnpm build
pnpm smoke
pnpm exec vite --host 127.0.0.1 --port 5202 --strictPort
```

另开终端运行：

```powershell
node tools/audits/deployment-touch-search.mjs http://127.0.0.1:5202 F:/temp/codex/sigilwright-deployment-review
```

## 输入包横屏布局记录

![844×390 输入包样式](deployment-844x390.png)

![568×320 输入包样式](deployment-568x320.png)
