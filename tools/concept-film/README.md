# 法阵工学 · 高彩概念宣传片

45 秒，1920×1080，60 fps，48 kHz 立体声。画面由 Skia 逐帧绘制，配乐和拟音由程序合成。自带两套完整法阵、铭文矢量层、项目徽记与片尾字标。

## 独立复渲

在本目录使用 64 位 Python 3.12。Windows 下可运行

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe render.py master
```

成片位于 `output/Sigilwright-Concept.mp4`。FFmpeg 编码器随 `imageio-ffmpeg` 安装。四种输出都接受 `--out 目录`。

| 命令 | 产物 |
|---|---|
| `python render.py stills` | 切圆、停针、全阵对位的三张 1080p PNG |
| `python render.py animatic` | 带声全长动态分镜，800×450、24 fps |
| `python render.py proof` | 22.5–41.25 秒追逐与合阵试片，1280×720、60 fps |
| `python render.py master` | H.264、Rec.709、AAC 立体声 MP4 |
| `python score.py score.wav` | 可独立用于剪辑的 48 kHz 立体声原声 |

将 FFprobe 加入 PATH 后，`python verify.py output/Sigilwright-Concept.mp4` 会核对流信息、解码完整影片，在 384 像素宽度比较关键画面，并将 AAC 与重建的原声波形对齐。

## 剪辑和声音

音乐使用 128 BPM、4/4 拍，共 24 小节。绘制函数以绝对节拍定位，时间轴和音轨共用同一原点。三音动机为 D、A、F。停针段收掉鼓和低音，全阵对位同时奏响三枚不同音高的金属音。

| 入点 | 镜头和动作 |
|---|---|
| 0.00 s | 朱砂圆被切开，首记低音在双三角完整时落下 |
| 3.75 s | 明黄条带打出八孔，依次错相转动，折入八方岚轮 |
| 11.25 s | 沿原阵射线推进，刃口展开条纹，双版干涉后合成窄缝 |
| 18.75 s | 暖白留场，八孔依次扫亮 |
| 22.50 s | 三色切换于三角、圆缺、交点、放射扇面与分版窗口之间 |
| 33.75 s | 共轴炎阵的三层沿独立方向和相位收拢 |
| 37.50 s | 第 2250 帧（从零计）完整对位，外圈继续走完最后几度 |
| 41.25 s | 密阵由外向内撤去，显出徽记与项目名 |
| 43.00–45.00 s | 字标定格，留出声音尾韵 |

`timeline.py` 定义公共时钟。`plates.py` 编排开场、停针与片尾，`choreography.py` 编排穿孔、干涉与追逐。`drawing.py` 为原阵着色，并保留原始图元坐标。`score.py` 可更改乐句、合成音色、鼓组与声像。各阶段和成片调用同一画面入口 `Film.at(seconds)`。

## 素材来源

八方岚轮自带 64 个游戏图元，共轴炎阵自带 104 个三角、46 个圆、156 条射线及原生铭文。在完整游戏仓库中，可用 `import_art.py` 从 `docs/designs` 的原稿及项目徽记刷新素材，此操作另需 fontTools 和 Brotli。字标采用项目的 Noto Serif SC 和 Cormorant Garamond 轮廓，许可见 `assets/FONT-LICENSE.txt`。
