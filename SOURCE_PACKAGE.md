# 法阵工学 0.5.0.0 源码包

> **测试版本**
> 游戏尚处于测试版本，如果有问题请反馈。

学院即将在其他位面开办分校，这是分校创立前的最后一次更新。

本版新增黄铜、蓝图、黑曜三套皮肤，支持在研究节点下方直接研究，调整了阶段工程清单的位置，并改善大阵图库存档归一后的画面流畅度。完整公告见 [docs/releases/0.5.0.0.md](docs/releases/0.5.0.0.md)，首页公告来源为 `src/ui/title/release5000.ts`。

发行号为 0.5.0.0，存档 schema 18、经济版本 17。二维旧档按新版规则迁移，保留可识别作品与已购染色权益；含三维内容的旧档需保留原件，用支持三维的旧版打开，或明确选择兼容恢复。兼容恢复可选择保留作品与探索后重开，或确认风险后尝试恢复旧进度；先预览结果，优先写入空存档位。暂不支持的内容随原始档案封存，可再次导出。更新前先导出备份，遇到启动异常请使用恢复提示并先导出备份；仅在你没有其他办法时删除网站数据。

## 源码包内容

包内的 `desktop/` 包含桌面版入口、预加载脚本和图标。安装依赖后，在 Windows、Linux 或 macOS 上用 `pnpm desktop:package` 构建当前平台的桌面版。构建正式 Steam 包时加 `--steam-sdk <SDK目录>`，支持 Windows x64、Linux x64 和 macOS。正式应用 ID 为 `5797700`，由 Steam 客户端传入。

默认生成 `sigilwright-0.5.0.0-source-deploy-<提交号>.zip`，包含全部游戏源码、构建脚本、字体、音乐、分享图片和运行资源，可独立解压后安装、构建。排除 `.git`、`node_modules`、`dist`、测试、开发工具及历史审查输入。每个包附 SHA-256 校验和及 Git blob 文件清单。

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
