# 法阵 WASM 对照测试

这是独立的性能实验，不接入生产解算或玩家存档。

`kernel.rs` 提供点在线上判定、稀疏索引输出、间隙数字解算和坐标投影。`bridge.mjs` 包含相同数据布局的 JS 对照与批量 WASM 接口。`prepare.mjs` 从当前 `chapter2.ts` 生成临时对照模块，保留原有点去重、输入次序和容差，再构建独立生产测试页。生成模块、样本和二进制不提交。

## 复现

在项目根目录使用已有 Node/Rust 环境，输出目录优先放在 `F:/temp/codex/`。Rust 编译器必须具有匹配版本的 `wasm32-unknown-unknown` 标准库。

```powershell
rustc tools/audits/wasm-bench/kernel.rs --edition=2021 --crate-type=cdylib --target wasm32-unknown-unknown -C opt-level=3 -C panic=abort -C strip=symbols -o F:/temp/codex/sigilwright-wasm-bench/kernel.wasm
node tools/audits/wasm-bench/prepare.mjs F:/temp/codex/sigilwright-wasm-bench <增幅阵包JSON> <934图形阵包JSON>
```

输入包是已解码的 `{ designs: [{ doc: ... }] }`；755 图形样本直接读取 `tests/fixtures/dense-editor-code.txt`。默认玩家样本路径指向本次审计临时目录，可通过上述位置参数替换。已有 `samples.json` 时可以添加 `--reuse`，跳过昂贵的冷解算。

用本机静态服务器打开生成的 `web/tools/audits/wasm-bench/index.html`，点击“运行测试”。页面输出 JSON；追加 `?numeric=1` 测数字间隙解算，追加 `?render=1` 测默认 Canvas 的交错帧提交。`profile.mjs <输出目录>` 另存完整冷解算 CPU 采样与规则/命名判定耗时。

`node tools/audits/wasm-bench/full.mjs <输出目录>` 在全新 Node 子进程中，交替运行 JS/WASM 的完整冷解算，每种模式每个密集样本三次；只替换本进程注册表中的间隙规则，不修改项目源码。保存完整阵核摘要与 `full-results.json`，供核对总输出和每个阵核的归属。

共享工作区存在并行修改时，先运行 `freeze.mjs <新的快照目录>`。该目录保存源码与解算所需依赖，不依赖跨盘目录链接。在执行 `full.mjs` 和 `summarize.mjs` 的终端中设置 `SIGIL_BENCH_SNAPSHOT` 为该目录，确保两种模式使用相同版本；该环境变量仅作用于本次终端进程。

## 解释边界

- 原始 JS、相同布局的 JS、WASM 都做对照。完整间隙计时包括 JS 去重、数据打包、WASM 调用、结果搬运和结果重建。
- 数字解算原型从生产 JS 去重后的点开始；交点提取、全阵对称性、其他规则、命名识别和经济结算仍是 JS。
- 完整性能对照只测冷缓存。正式接入应保留几何事实与间隙缓存，替换未命中分支的数值计算；实验规则包装不能直接用作生产暖缓存路径。
- 本次完整数字解算固定支持 `[3,4,6]`，面向有限护阵几何。不是可以直接替换任意生产调用的通用 ABI。
- 点在线上矩阵、CSR 版本要求结果一致。数字解算要求阵核数、次序、顶点和支撑图形一致，中心与半径误差不超过 `1e-12`。
- 接回完整规则时，JS 根据接受的顶点重新计算中心及半径，保留 `Math.hypot` 的最终位和同半径排序。直接使用 Rust 的半径虽然误差只有一个浮点末位，也会改变部分阵核编号和高亮归属。
- 默认 Canvas 帧测试只测几何投影与路径提交，保留浏览器绘制。带 readback 的对照强制完成像素绘制，使用 `willReadFrequently`，不能当成 GPU 帧时。
- 绘制使用实际曲线和射线长度，统一笔色与线宽；未包含编辑器选区、悬浮提示、射线渐隐、嵌套展开及 React 提交。像素一致性只约束该对照场景。
- WASM 使用 f64 与普通优化，未启用 SIMD/线程。整体解算收益需要迁移整个热点后另测，不能把局部倍数直接当成全游戏倍数。
