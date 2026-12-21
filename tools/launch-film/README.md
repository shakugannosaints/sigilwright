# 法阵工学 · 发售日宣传片

中英文版共享 38 秒正片与完整音轨。片尾用同一幅主阵向左右移开，38.5 秒开始出现字标，最后两秒定帧。所有镜头均由二维矢量图形逐帧绘制。八组铭文的笔画取自游戏内 `src/content/inscription/index.ts`，几何关系取自链环。镜头只暗示玩法，不读取玩家数据。

## 渲染和验收

在本目录用 PowerShell 执行。已在 Windows、Python 3.12 下验证。首次安装依赖需要联网或本地 wheel 缓存。渲染使用 imageio-ffmpeg 自带的 FFmpeg，验收另需 PATH 中的 `ffprobe`。安装依赖后，解压的独立源包可以离线重渲。

```powershell
py -3.12 -m venv .venv
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install -r requirements.txt
& $python render.py --preview
& $python render.py
& $python verify.py output/Sigilwright-Launch-ZH.mp4 output/Sigilwright-Launch-EN.mp4
```

- 正式版为 1920×1080、60 fps、42 秒、H.264、BT.709、立体声 AAC 48 kHz。两版写入 `output`，同名输出会被替换。预览版为 960×540、30 fps，文件名中带 Preview，省略快速运动的曝光采样。
- `--out <目录>` 指定输出位置，`--workers 2` 降低并发。渲染只暂存压缩分段，临时目录遵循系统的 TEMP 设置。
- `verify.py` 检查逐帧时间、前 38 秒视频包一致、两版音轨一致、色彩标签、末尾定帧和片尾差异，完整解码两版。文案需对照下表目视检查。
- `render.py --archive` 在输出目录生成独立工程 ZIP，含程序、字体、字体许可和本说明。仓库内默认使用 `src/ui/styles/fonts`，独立包内使用 `fonts`。
- 单独导出音乐可用 `& $python score.py output/Refraction.wav`。输出目录需已存在。用 `& $python render.py --audio output/Refraction.wav` 复用这条 42 秒的混音。

| 语言 | 主标题 | 发售信息 |
| --- | --- | --- |
| 中文 | 法阵工学 | Steam 现已发售 |
| 英文 | Sigilwright | Available Now on Steam |

## 镜头与音乐

| 秒 | 主要变化 | 编辑位置 |
| --- | --- | --- |
| 0–8 | 四个朱点依次就位，方、圆、切线与环纹展开，镜头追向一个朱点 | forms.py · chain |
| 8–18 | 铭文错拍横移，中间一行卷成圆环，收回十字与一枚圆 | forms.py · script_scene |
| 18–26 | 两圆相交，四枚方阵展开并变圆，圆间留白成为四角星 | resonance.py |
| 26–38 | 星芒由纸白变青，沿接点靠近子阵，再拉开看见完整金色主阵 | crown.py |
| 38–42 | 主阵分开，字标及发售信息显现 | crown.py、lettering.py |

`ink.py` 定义纸色、墨色、夜蓝、金色与青色，以及铭文和弧线的绘制方法。绘图坐标以画面中心为原点，字标以左上角为原点。时间统一以秒为单位。

原创配乐与拟音《折光》由 `score.py` 合成。120 BPM，4/4 拍，共 21 小节。开头四音 B、C♯、G♯、F♯ 对应四个落点。第 16 秒抽去密集节奏，第 26 秒低弦进入，第 36 秒主和弦展开。改旋律和和声用 `BARS`，改节奏和落点用 `GROOVES`、`arrange()`，混音及尾音在 `mix()`。工程不依赖外部采样或旧宣传片素材。
