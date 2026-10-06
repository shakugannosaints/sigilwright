# 图录高清快照

图录原先把固定 120 像素的缓存图铺满卡片，复杂子阵还经过多层位图重采样。各层保持屏幕像素线宽，密集子阵容易叠成色块；圆形裁切与过早渐隐则让射线在法阵边缘失去表现。

现在卡片和详情按实际显示尺寸绘制，提供「查看大图」与「保存高清快照」。保存生成 2048×2048 PNG，包含 1792×1792 的原始曲线画面、作品名、认可阶段和记录的品质。深蓝／金色基线保持原样。

- 自动取景包含外伸有限图形、铭文和子阵。射线完整保留到工坊既有的渐隐范围，再留出边距。
- 图录子阵的线宽随几何尺寸缩放，能分辨嵌套层次。编辑器和普通阵图库仍使用原有线宽与紧凑取景。
- 图录共用一个串行绘图 Worker，取消旧请求并在空闲 1.5 秒后释放；显示图片限制为 128～1024 像素，沿用 12 MiB 图片池预算。绘制与 PNG 编码均异步进行。
- 未修改核心解算、收录资格、奖励、品质计算、资源支付或存档结构。

验证：

- `pnpm typecheck` 通过。
- `album-artwork`、`performance`、`album-cache`、`nested-scene-cache`、`nested-tiles` 五组测试，51 项通过。
- Vite 生产构建通过。
- 实际 Album 界面检查了十二射线、三层密集子阵与环形铭文的 PNG 下载；三份示例均为 2048×2048，完整 PNG CRC、解压长度与 SHA-256 校验见 [png-validation.json](png-validation.json)。
- 保存／查看前后序列化的游戏状态一致，存储写入计数不变。关闭正在生成的弹窗后下载数为零，绘图 Worker 最大并发为一，空闲后为零；见 [browser-validation.json](browser-validation.json)。
- Native dialog 与兼容弹窗均检查了 Tab 循环、Escape 关闭和焦点返回；关闭 OffscreenCanvas 后仍能生成完整展示图。
- 手机检查使用 390 像素容器和手机抽屉布局，验证了大图与保存入口，关闭按钮为 44×44。该检查不代表实体手机性能测量。

[新旧展示对照](quality-comparison.png) · [图录界面](gallery.png) · [复杂作品大图](nested-dialog.png) · [手机布局入口](phone-dialog.png)

实际下载示例：[射线作品](ray-snapshot.png) · [三层嵌套作品](nested-snapshot.png) · [铭文作品](inscription-snapshot.png)

没有 OffscreenCanvas 的兼容分支沿用有限子阵位图 DAG，避免展开巨大的 SVG；其深层嵌套细节仍受旧位图层的 512 像素上限影响。
