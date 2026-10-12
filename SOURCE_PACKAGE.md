# 法阵工学 0.2.1.1 源码包

发行版本采用四段编号。0.2.1.1 汇总工作台、启动与后台准备优化，继续包含阿列夫零与墨律的实验内容，整体无穷阶段尚未完成，仅供预览。醒目提醒与趣味文本见 [更新公告](docs/releases/0.2.1.1.md)，历史公告保留在 CHANGELOG.md；首页公告来源为 `src/ui/title/release2101.ts`。

本版汇总启动准备与缓存复用、蓝图预览和经济显示解耦、可见缩略图优先与后台编码、离线结算提速、内容缩放与大书库入口、法阵用途切换，以及五项阶段末研究重新定价与作弊码解锁修正。经济版本仍为 11，存档结构版本仍为 13；整体无穷阶段与平衡仍未定稿。此前手机崩溃问题暂时没有修复计划，推荐电脑浏览器游玩。

默认交付 `sigilwright-0.2.1.1-source-deploy-<提交号>.zip`，含全部游戏源码、构建脚本、字体、音乐、分享图片和运行资源，可解压到空目录后按锁文件安装并构建。排除 `.git`、`node_modules`、`dist`、测试、开发工具和历史审查资料。每个包附 SHA-256 校验和及 Git blob 文件清单。

`pnpm source:package` 从干净的已提交 HEAD 导出默认部署包，拒绝未提交或未跟踪文件；有无关未跟踪资料时可在同一提交的干净临时 checkout 打包，保留原工作区。`--mode sync` 复用已有 `public` 与 `assets`，不适合空目录；`--mode full` 保留开发、测试与审查输入。本地打包不代表服务器已更新，具体部署步骤见 [docs/deployment.md](docs/deployment.md)。

## 向已有部署更新

优先使用完整部署包，按文件清单同步当前源码。ZIP 覆盖不会删除旧文件，不要继续按历史版本的“撤下无穷”清单删除当前玩法文件。本版相关玩法位于 `src/core/ink`、`src/ui/studio/InkControls.tsx` 与 `src/ui/shell/InkTransition.tsx`；确已不在当前清单中的历史源码应在备份后移出部署项目。保留玩家存档及完整本地开发资料。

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
- `docs/agent-handoff.md`：当前架构、运行约束与 agent 交接信息（完整仓库内）。

根目录 `README.md` 保留了项目最初的模板说明；当前游戏的入口和开发方法以本文及完整仓库中的 `docs/agent-handoff.md` 为准。
