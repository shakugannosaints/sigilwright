# 法阵工学 1.0.4 源码包

包含游戏源码、资源、依赖锁文件、测试、开发工具与设计／审计文档。更新内容见 `CHANGELOG.md`，首页最新公告位于 `src/ui/title/release104.ts`。`ReleaseNotes.tsx` 按最新版本优先的顺序登记公告，玩家通过上一页／下一页查看；新增版本时保留历史公告文件并加入登记列表。

源码通过 `git archive` 从打包提交导出，包名记录版本号与短提交号，ZIP 注释记录完整提交号；随包提供 SHA-256 校验文件。不包含 `.git`、`node_modules` 和 `dist`。解压后需安装依赖再运行；本包是源码包。

本版包含阵位方案、增幅元素分流、七项毕业课题、多存档与速通记录、右侧加成明细和手机升级按钮修复。旧版存档沿用原迁移逻辑，已有速通存档的计时与操作记录随存档保留。

1.0.3 的全部文案优化、122 项名词解释与浮窗固定功能、首页右上角设置入口、首次蓝图提示修复继续保留。1.0.4 增加浮窗停驻与慢速移入保护、第二至第四章的独立星座形态，并纳入暗色精密工坊样式与复杂子阵画质改进。

本次 1.0.4 发布包同时包含工坊删除／复制／导入／分享阵图、铭文独立渲染与几何结果复用、Shift 点击／右键／手机长按快捷重铸、法阵分析悬停性能修复，以及归一取整与极大数收益修复。

速通存档停留在主界面，或查看设置、速通记录与存档管理时，计时、资源产出和自动化同步暂停；返回前台游戏页面后继续。普通存档继续正常运行。

星图“全部点亮”固定显示，切换页面保留所选星图。名词解释停留后打开，窗内链接逐层展开并保留上层；返回上层时收起下层，离开关联浮窗与移动通道后关闭整组，固定浮窗独立保留。

分享构建脚本 `scripts/manus-game-sharing/build.mjs` 的发布域名已统一为 `https://sigilwright.manus.game`。`pnpm build` 使用该域名生成 Open Graph 链接与分享元数据；无需在覆盖源码后另行修改域名。

## 开发与构建

使用支持 Vite 8 的 Node.js（20.19+ 或 22.12+）与 pnpm 10.18.0。项目采用 TypeScript、React 与 Vite。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm manus:build-source
```

`pnpm dev` 启动本地开发服务；`pnpm manus:build-source` 执行类型检查、生产构建与包体检查，输出到 `dist`；`pnpm preview` 在 4173 端口预览构建结果。`pnpm build` 在相同构建基础上附加已有分享元数据，不执行部署。

## 代码入口

- `src/main.ts`、`src/ui/App.tsx`：启动与界面外壳。
- `src/core/`：几何解析、经济与生产链、存档。
- `src/content/`：阵律、图元、具名阵和成长配置。
- `src/ui/`：工坊、蓝图、阵图库及其他游戏界面。
- `public/`、`assets/`：运行与分享资源；字体位于 `src/ui/styles/fonts/`。
- `tests/`：回归检查；`tools/`：模拟器和辅助工具。
- `docs/IMPLEMENTATION_PLAN.md`：当前架构、运行约束与 agent 交接信息。

根目录 `README.md` 保留了项目最初的模板说明；当前游戏的入口和开发方法以本文及 `docs/IMPLEMENTATION_PLAN.md` 为准。
