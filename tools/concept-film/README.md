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

将 FFprobe 加入 PATH 后，`python verify.py output/Sigilwright-Concept.mp4` 会核对八个阵眼的落印顺序、解码完整影片、在 384 像素宽度比较关键画面和合阵前后的相邻帧，并将 AAC 与重建的原声波形对齐。

## 剪辑和声音

音乐使用 128 BPM、4/4 拍，共 24 小节。绘制函数以绝对节拍定位，时间轴和音轨共用同一原点。三音动机为 D、A、F。停针段收掉鼓和低音，全阵对位同时奏响三枚不同音高的金属音。

| 入点 | 镜头和动作 |
|---|---|
| 0.00 s | 刀尖压开朱砂圆，两道细亮边跟随各自的半圆离开，低音落在双三角上 |
| 3.75 s | 明黄条带打出八孔，转过岚轮上方的折点 |
| 7.38–9.84 s | 每次金属敲击，条带从一个阵眼上揭起，纸面进一格，留下一扇阵线 |
| 10.97 s | 黄线从圆心穿过右上阵眼，走过外环的六格色面，再沿右下射线返回圆心 |
| 18.75 s | 暖白留场，指针逐孔就位。八声金属音各点亮一枚阵眼，音高决定孔内刻纹的条数 |
| 22.50 s | 岚轮外环亮起三处交点，朱砂连成炎阵的第一枚外三角，其余三角依原稿角度展开 |
| 26.25 s | 沿三角边追至内切圆的切点，切点展开为放射扇面，接三色分版 |
| 29.59 s | 三扇斜窗陆续打开。朱砂三角边、黄底内切圆和群青射线在同一个切点交接，最后的三角边接入合阵镜头 |
| 33.75 s | 共轴炎阵的三层沿独立方向和相位收拢 |
| 37.50 s | 三层减速至同心，底盘和铭文提前显影。第 2250 帧（从零计）与重拍对位，外圈继续走完最后几度 |
| 41.25 s | 密阵由外向内撤去，最外层相对的两枚三角收成古金徽记，四个汉字依次就位 |
| 43.00–45.00 s | 字标定格，留出声音尾韵 |

`timeline.py` 定义公共时钟与八次落印的节拍。`wind_sequence.py` 编排飘带贴印和沿岚轮行进的镜头。`choreography.py` 从原阵顶点和切点绘制三色追逐。`plates.py` 编排开场、停针、合阵与落版。`drawing.py` 为原阵着色，并保留图元坐标。`score.py` 控制乐句、合成音色、鼓组与声像。各阶段和成片调用同一画面入口 `Film.at(seconds)`。

## 精修依据

Chromosphere 在《Forms in Nature》的分镜和色稿中用同一枚圆串起不同场景。本片把这个思路用在三色快切上，三角边、内切圆和径线各占一镜，三者的接触点在切镜时落在同一处。[制作手记与色稿](https://chromosphere-la.com/case-study/forms/)

Norman McLaren 的《Synchromy》把光学声轨上的图形印进彩色画面。本片的停针段让绘图与合成器共用八个音符，听到敲击时可以看见对应的阵眼和刻纹。[加拿大国家电影局作品页](https://www.nfb.ca/film/synchromy/)

## 素材来源

八方岚轮自带 64 个游戏图元，共轴炎阵自带 104 个三角、46 个圆、156 条射线及原生铭文。在完整游戏仓库中，可用 `import_art.py` 从 `docs/designs` 的原稿及项目徽记刷新素材，此操作另需 fontTools 和 Brotli。字标采用项目的 Noto Serif SC 和 Cormorant Garamond 轮廓，许可见 `assets/FONT-LICENSE.txt`。
