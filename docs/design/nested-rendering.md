# 复杂子阵绘图

暗色精密工坊皮肤撤回后，保留独立的子阵画质修复。`appearance.ts` 统一 SVG、缩略图、兼容位图与 Worker 的颜色和线宽；墨色沿用原 `--gold`，工坊和缩略图保留各自原有透明度。修改参数时更新外观版本，防止复用旧缓存。

小阵在展开路径数 ≤ 1200 时直接显示 SVG。大阵保留原始路径与引用 DAG，通过 `nested.worker.ts` 按可见视口绘制，512 物理像素分块，2 倍超采样后只下采样一次。

循环引用、深度截断和辅助线过滤由原 `buildNestedDrawing` 决定。射线使用与 SVG 相同的径向淡出范围与停靠点。只按保守包围范围裁掉完全不可见的内容，不删除细线、不用低细节几何替代。

每个编辑器只有一个 Worker 和最新请求。每约 6 ms 让出执行机会以处理取消；停止输入 60 ms 后开始细化。编辑轮廓与手柄始终是即时 SVG，已有像素随镜头变化；完整新帧到齐且所有图片预解码后一次替换，避免混合两个几何版本的瓦片、叠加透明度或冷缓存解码空白。停手后内部细节才反映最新实例变换。

每帧最多 4,194,304 像素（16 MiB 解码），最多保留旧帧与新帧；Worker 临时高采样／输出缓冲约 5.1 MiB（512 px 方块加边缘）。旧 Blob URL 在新帧提交后回收，离开编辑器取消并销毁 Worker。静态缩略图继续使用现有 12 MiB / 128 项缓存；不支持 Worker / OffscreenCanvas 的环境回退到原有限预算位图。

精细化耗时取决于真实实例数；该机制保障主线程能继续交互，并不承诺千万级结构瞬间完成。修改时须验证取消、离开画面和不同 DPR 的内存上限。

验证入口：

- `tests/fixtures/nested-quality.html`：原始 SVG、旧分层位图、新直接绘图的像素对照；`rays=1` 包含界外起点。
- `tests/fixtures/nested-interaction.html`：120 帧连续编辑／镜头变化，记录处理耗时、帧间隔、空帧、细化时间与浏览器堆内存。
- `pnpm test tests/render.test.ts tests/thumbnail.test.ts tests/nested-tiles.test.ts tests/performance.test.ts`。
- [历史画质与性能记录](../reviews/2026-10-02_nested-renderer/README.md)。
