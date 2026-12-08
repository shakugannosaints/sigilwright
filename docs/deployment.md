# 本地构建与部署源码

部署使用已提交的游戏源码与完整运行资源，输出目录为 `dist`。源码同步与本地构建不会发布、push 或改变玩家存档。

当前技术栈为 TypeScript、React、SVG、Canvas 2D 与 Vite，项目元数据为 `template.json` 的 `engine: react`。Three.js 已随旧三维玩法移除，依赖与锁文件均不包含它；部署不要求保留或重新添加 Three.js／@types/three。复杂二维子阵仍有原生 WebGL2 绘图后端，它与 Three.js 无关，需要保留。技术要求以当前包中的 `AGENTS.md`、`package.json`、锁文件及实际入口为准，历史模板或旧会话中的三维要求已经过期。

## 构建

使用 Node.js 20.19+、22.13+ 或 24+、pnpm 10.18.0，覆盖 Vite 8 与 ESLint 10 的运行要求：

Windows 上应在 NTFS 目录安装依赖及构建。本机 F 盘是 exFAT，可保存交付 ZIP，但不支持 pnpm 隔离依赖布局所需的链接；独立构建验证使用 D 盘临时目录。

```powershell
pnpm install --frozen-lockfile
pnpm build
```

`pnpm build` 依次执行 TypeScript 检查、Vite 生产构建、现有包体预算检查及分享元数据生成。使用 Vite 8 原生 Oxc 压缩，依赖库单独输出为 vendor chunk；Worker 继续使用原来的 ASCII 字面量配置。公告数据与专用译文单独输出为 releases chunk，不递归纳入依赖；最新公告先于译文导入，以便 gzip 复用相邻文字。浏览器目标和包体上限不变，不需要 Terser。不要通过跳过类型检查或提高预算处理超时。

解算 Worker 共用 `src/ui/compute.worker.ts` 输出的一份程序资源，以 `name` 选择几何、经济、提示、导入、曲线、恢复、读档／结算或图库处理器；运行时仍是各自独立的线程。新增依赖完整解算器的任务应加入这个入口，避免重复打包注册表。图录绘图、保存压缩和分享码保留小型 Worker。包体检查统计全部 JS（包括 Worker），并输出 KiB 余量、预算占比及主要文件；不能仅靠拆 chunk 或排除延迟加载文件来绕过总量上限。

## 源码包

在工作区修改全部提交后执行：

```powershell
pnpm source:package
```

默认生成 `sigilwright-<版本>-source-deploy-<提交号>.zip`，可以解压到空目录、按锁文件安装并直接构建。包含全部 `src`、`public`、`assets`、`scripts`、构建配置及公告，含全部字体、音乐、分享图片和游戏内控制台使用的 `src/content/testing`；不包含 `.git`、`node_modules`、`dist`、测试、开发工具或历史审查数据。默认输出目录在 Windows 为 `F:/temp/codex/sigilwright-packages`，其他系统为临时目录下的 `sigilwright-packages`。

包内同时携带根目录 `AGENTS.md`、`README.md` 与 `template.json`，供部署 agent 直接核对当前技术栈。同步时一并更新这些文件；部署端其他旧指引若仍要求 Three.js，应移除该过期要求，保留其中仍有效的平台配置。平台初始化记录 `.manus-starter-init.json` 不作为技术栈依据，也不随部署包覆盖。

每个包附 SHA-256 校验和文件清单，记录完整提交 SHA、Git blob、原始字节数及是否能独立构建。脚本从 Git 提交导出，拒绝在有未提交或未跟踪修改时打包，避免遗漏刚完成的修复。可指定输出目录或其他用途：

```powershell
pnpm source:package -- --out "F:/temp/codex/my-release"
pnpm source:package -- --mode sync
pnpm source:package -- --mode full
```

`sync` 包复用部署端已有的 `public` 和 `assets`，仍带上所有 `src` 资源及字体，不能独立部署到空目录。`full` 包保留全部测试、工具和审查输入，供本地开发、复现与备份使用，不作为生产同步的默认选择。部分回归测试确实读取 `docs/reviews` 中的存档，不能直接删掉本地资料或把轻量部署包当作完整测试仓库。

## 向已有部署同步

推荐使用默认的完整部署包，按附带的文件清单更新部署仓库。ZIP 覆盖不能自动删除旧文件；部署仓库已有的 `docs/reviews`、`docs/audits`、`docs/designs`、测试或开发工具，应先保留到独立开发备份，再从部署仓库当前跟踪树移除。它们不参与游戏生产构建，只有实际从部署端移除后才能减小后续检查点与浅克隆的内容。保留本地完整开发仓库；这项同步不需要改写 Git 历史或清理整个工作目录。

当前毕业后续预览已重新接入，旧源码清理应以当前包的文件清单及 [SOURCE_PACKAGE.md](../SOURCE_PACKAGE.md) 为准，不能沿用历史撤下功能的删除清单。以平台 Dashboard 确认最终部署状态；本机通过构建与浏览器检查不能保证平台的克隆、安装和上传阶段必然在时限内完成。

## Steam 默认分支更新后的清理

在 GitHub Actions 手动运行 `Desktop builds`，勾选 `steam`。三个平台都会将各自的 SteamPipe ZIP 直接上传到 `steam-build-<run-id>` Release 草稿。确认工作流成功且草稿包含三个 ZIP 后，再下载并上传到 Steamworks。普通推送和 PR 执行构建及启动检查，打包产物只保留在 runner 上。

在 Steamworks 核对 `default` 指向本次 Build ID，且三个 Depot 的 Manifest ID 与上传回执一致。确认后，从对应 Release 草稿移除本次的三个 ZIP，并刷新确认。旧工作流生成的包仍从其对应运行的 Artifacts 清理。
