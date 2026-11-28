# 法阵工学 · 实机玩法宣传片

36 秒，1920 × 1080，60 fps，48 kHz 立体声。七条底片都录自正式浏览器构建。工程包内的 `plates/` 保留 3072 × 1728 游戏画面、逐帧指针位置、点击时间和实机读数。可将其中的 MP4 和定版声轨 `soundtrack.m4a` 直接导入剪辑软件。

## 复剪

解压工程，在本目录使用 64 位 Python 3.14。

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe render.py
```

成片输出到 `output/Sigilwright-Gameplay.mp4`。`--preview` 输出 960 × 540 的 24 fps 工作样片。`--plates` 和 `--out` 可指定底片目录和输出文件。编码器由 imageio-ffmpeg 随包提供。独立校验另需将 FFprobe 放入 PATH。

```powershell
.\.venv\Scripts\python.exe verify.py output/Sigilwright-Gameplay.mp4
```

## 时间轴

| 时间 | 实机操作和剪辑 |
|---|---|
| 0–5.5 秒 | 新档从圆心拉出正三角，画同半径的外接圆，保存「初火」。切入点已经起笔，绘图工具的吸附与预览线由游戏显示。 |
| 5.5–8.5 秒 | 从阵图库拖出「初火」。拖动时的缩略图取自当帧的原卡，松手后由蓝图节点接住。 |
| 8.5–15 秒 | 实际拖线，把生成阵的炎出口接入凝华器。镜头放大同一帧的游戏资源栏，保留余额和每秒收入两行。 |
| 15–19.5 秒 | 略过等待第一笔购买资金的时间。在同一个新档买一次「墨质精炼」，同一台凝华器的产速随之上升。 |
| 19.5–27.5 秒 | 在已习得对称画笔的示例档选六重模式。一个偏心圆和一个偏心三角各复制出六笔，原生界面确认保存。 |
| 27.5–33 秒 | 刚保存的「六重炎轮」收进其真实蓝图节点。它与八方岚轮、方庭磐阵汇入整流器，经同心增幅阵流向凝华器。高亮沿游戏输出的五条连线路径行进。 |
| 33–36 秒 | 取实机主菜单的原有字标与制图盘落版。 |

`edit.py` 控制取景、字幕、套色、光点和转场。`score.py` 以 120 BPM 写成十八小节，绘笔摩擦、触点和闭合音使用底片记录的实际输入时刻。片中速率、余额和节点图都取自游戏像素。字幕使用项目 Noto Serif SC 的字形子集，许可随附在 `assets/`。

## 从游戏重新拍摄

在完整游戏仓库中使用 `tools/gameplay-film/`。先运行 `pnpm build` 和 `pnpm preview`，另开终端，在工程目录运行以下命令。默认使用 Edge，可用 `FILM_BROWSER` 指定已安装的 Playwright Chromium 通道。

```powershell
$env:FFMPEG = (& .\.venv\Scripts\python.exe -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())").Trim()
node capture.mjs http://127.0.0.1:4173 .\plates
.\.venv\Scripts\python.exe score.py
```

`capture.mjs` 使用临时浏览器上下文，从真实绘图控件、拖放、端口和购买按钮进行操作。游戏时钟按帧采样。第一段用新档原生生产积攒购买所需的 15 魔力。第二段使用 `stage.mjs` 的独立进度布景，通过游戏自身的几何分析、阵位检查、端口连接和生产结算建立示例。重拍时可在录制命令末尾指定 `opening`、`later` 或 `title`。重拍或修改配乐后运行 `score.py`，按新的点击时刻混音。可加 `--wav mix.wav` 导出母带处理前的立体声 WAV。
