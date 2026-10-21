# 已退出的无穷与墨律测试

同级的 `*.retired.ts` / `*.retired.tsx` 保留 0.2.1.1 的墨水生产、付墨、加工阵、旧突破演出、旧五项研究价格及加工用途断言，供历史核查。它们要求已经撤下的游戏内容，不能作为维度提升版本的验收；Vitest 的正常入口仍是 `*.test.*`，未增加全局 skip。

历史回放请检出 `c2a9f40`。后续三维阶段的 dimension／spatial／legacy-appearance 测试也已随三维玩法退出当前主线，不再作为当前验收入口。当前二维主线与旧阶段兼容保护见 `main-planar.test.ts`、`boundary-disabled.test.ts`，染色、存档、离线与 Worker 使用 `tests/` 中现有的 `*.test.*` 回归；不要为恢复历史测试而重新加入三维依赖。
