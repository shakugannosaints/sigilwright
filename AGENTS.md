# Sigilwright 项目约定

当前版本是二维浏览器游戏，技术栈为 TypeScript、React、SVG、Canvas 2D、Zustand、@xyflow/react 与 Vite。依赖以 `package.json` 和 `pnpm-lock.yaml` 为准，模板描述见 `template.json`。

- Three.js、三维玩法及维度过渡组件已从当前主线移除，不是构建或部署的保留要求。不要为满足旧模板说明而重新安装 Three.js／@types/three 或恢复旧三维代码。
- `src/ui/bg/background.ts` 使用 Canvas 2D。`src/ui/sigil/gpu-painter.ts` 的原生 WebGL2 仍用于复杂二维子阵绘图，不依赖 Three.js；保留其 Canvas 回退与相关 Worker。
- 旧三维／无穷／墨水资料、历史审查报告与备份分支用于核查，不作为当前功能或技术栈要求。存档兼容识别、原始档案封存及兼容恢复仍需保留，不能因玩法退役而删除玩家数据保护。
- 部署请先读 `SOURCE_PACKAGE.md` 与 `docs/deployment.md`。按当前源码包及其清单同步，避免把部署目录残留的旧文件与要求重新混入；删除旧资料前先备份。`.manus-starter-init.json` 是平台初始化记录，不是当前依赖清单，不要凭其历史模板推断技术栈。
- `pnpm build` 执行类型检查、Vite 构建、体积检查与分享元数据生成，产物为 `dist`；本地构建不代表已经发布。`pnpm source:package` 从干净的已提交 HEAD 导出源码，不执行 push 或部署。
- 修改前检查 Git 状态，保留无关改动；按影响运行相关测试。完整开发仓库的长期约束见 `docs/agent-handoff.md`，部署包不含完整测试与历史资料。
