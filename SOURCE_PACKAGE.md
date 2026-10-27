# 法阵工学 0.4.0.7 源码包

> **测试版本**
> 游戏尚处于测试版本，如果有问题请反馈。

图书馆新进了一批辅导书！

本版在大书库加入按当前能力生成的法阵推荐，补全具名阵、拾遗及地脉构型资料。界面说明统一使用悬浮窗与 Wiki 跳转，示例经主动确认后展开，搜索可定位具体词句。Wiki 预览独立设置，设置分类重新整理，大书库位于导航末尾；中英文术语与计算口径同步校准。同版本修复还包括手机研究卡片拖动、测试工具后台时间推进及失败操作的完整提交。完整公告见 [docs/releases/0.4.0.7.md](docs/releases/0.4.0.7.md)，首页公告来源为 `src/ui/title/release4007.ts`。

发行号为 0.4.0.7，存档 schema 18、经济版本 17。二维旧档按新版规则迁移，保留可识别作品与已购染色权益；含三维内容的旧档需保留原件，用支持三维的旧版打开，或明确选择兼容恢复。兼容恢复可选择保留作品与探索后重开，或确认风险后尝试恢复旧进度；先预览结果，优先写入空存档位。暂不支持的内容随原始档案封存，可再次导出。更新前先导出备份，遇到启动异常请使用恢复提示并先导出备份；仅在你没有其他办法时删除网站数据。

## 源码包内容

默认生成 `sigilwright-0.4.0.7-source-deploy-<提交号>.zip`，包含全部游戏源码、构建脚本、字体、音乐、分享图片和运行资源，可独立解压后安装、构建。排除 `.git`、`node_modules`、`dist`、测试、开发工具及历史审查输入。每个包附 SHA-256 校验和及 Git blob 文件清单。

`pnpm source:package` 从干净的已提交 HEAD 导出部署包；`--mode sync` 复用已有 `public` 与 `assets`，不能独立构建；`--mode full` 保留开发、测试和历史验证输入。本地打包不执行 push 或部署，部署方法见 [docs/deployment.md](docs/deployment.md)。

## 开发与构建

使用 Node.js 20.19+、22.13+ 或 24+ 与 pnpm 10.18.0，覆盖 Vite 8 与 ESLint 10 的运行要求。项目使用 TypeScript、React 与 Vite。

项目已移除 Three.js，部署不需要保留或重新添加该依赖。背景使用 Canvas 2D，复杂二维子阵使用的原生 WebGL2 后端仍需保留。包内 `AGENTS.md`、`README.md` 和 `template.json` 说明当前技术栈，不能沿用旧三维模板的要求。

Windows 上请在 NTFS 目录安装依赖和构建。本机 F 盘为 exFAT，适合保存 ZIP，不适合 pnpm 隔离依赖布局所需的链接。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm lint
pnpm typecheck
pnpm build
```

`pnpm dev` 启动开发服务；`pnpm build` 执行类型检查、Vite 生产构建、包体检查及现有分享元数据生成，输出到 `dist`。该命令不发布到服务器。

`pnpm manus:build-source` 执行类型检查、生产构建和包体检查；`pnpm preview` 在 4173 端口预览构建结果。

源码包包含 `eslint.config.mjs`。`pnpm lint` 检查包内保留的源码与脚本；完整开发仓库另覆盖测试与开发工具。`pnpm lint:hooks` 提供 React 依赖数组的专项诊断。

## 向已有部署更新

按完整部署包的文件清单同步源码及运行资源。ZIP 覆盖不会删除旧文件；清理旧源码前，先备份部署端的开发、测试与历史资料。不要沿用已退役无穷／墨水玩法的旧同步清单。

当前绘图、生产与染色入口位于 `src/core/sigil`、`src/core/economy`、`src/core/paint` 及对应 UI。

## 代码入口

- `src/main.ts`、`src/ui/App.tsx`：启动与界面外壳。
- `src/core/`：几何、生产链、配色与存档。
- `src/content/`：阵律、图元、研究与数值配置。
- `src/ui/`：工坊、蓝图、大书库及游戏界面。
- `public/`、`assets/`：音乐、分享和运行资源；字体位于 `src/ui/styles/fonts/`。
- `tests/`、`tools/`、`docs/agent-handoff.md`：完整开发仓库中的回归、模拟和技术交接资料，默认部署包不包含这些文件。

根目录 `README.md` 提供项目概览；技术交接记录当前开发约定与验证边界。
