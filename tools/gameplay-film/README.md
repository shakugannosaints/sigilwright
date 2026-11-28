# 法阵工学 · 绘阵开场版

32 秒实机宣传片，1920 × 1080、60 fps、Rec.709、48 kHz 立体声。开场在默认工坊从空白阵面落笔，完成的「六瓣星轮」随后进入蓝图和母阵。画面中文字取自实机界面，片尾字标取自主菜单「法阵工学」四字的原始像素。

## 时间轴

| 时间 | 镜头 |
|---|---|
| 0–4 秒 | 落笔拖出三角，点出外接圆、内切圆，沿阵心水平轴生成镜像。 |
| 4–7.6 秒 | 拖动三角顶点，两个圆和镜像跟着展开。再画外六边形、界环与中心环。 |
| 7.6–10.8 秒 | 切到六重画笔。两次偏心拖圆，分别形成六瓣和六个小圆。 |
| 10.8–16.4 秒 | 九次落笔为 49 个封闭区域着色，最后一点落在阵心。外环和三角边接着描彩。 |
| 16.4–19.6 秒 | 四种实机皮肤同步绘制最后一圈三角，从一个共用圆心展开成四屏，再合拢。 |
| 19.6–22 秒 | 同一座成品缩进蓝图的生成阵。拖线接通凝华器，能量沿线路流动。 |
| 22–24.8 秒 | 移动阵位，拉出三条地脉，再切到星图点亮四颗星。 |
| 24.8–29.6 秒 | 在母阵六个阵位画入同一座子阵，与中央一座组成七曜轮。 |
| 29.6–32 秒 | 推近中央子阵，收成片名。 |

## 从底片复渲

独立工程包含 17 条 3072 × 1728、60 fps 实机底片、录制时的逐帧指针与操作帧号，以及混好的原创立体声声轨。下载版解压后，在工程目录使用 64 位 Python 3.14 运行：

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe render.py
```

成片位于 `output/Sigilwright-Drawing-Cut.mp4`。加 `--preview` 可生成 960 × 540、24 fps 工作样片。`--plates` 与 `--out` 分别指定底片目录和输出文件。

`timeline.py` 按 60 fps 定义剪切和底片入出点。`edit.py` 按实机坐标处理取景、光迹和分屏。`score.py` 写入 150 BPM 的电子乐与绘图拟音。笔尖的擦响、点色、接线与子阵重拍跟随实际输入帧。修改剪切后可重新混音：

```powershell
.\.venv\Scripts\python.exe score.py --wav mix.wav
.\.venv\Scripts\python.exe render.py
.\.venv\Scripts\python.exe verify.py output/Sigilwright-Drawing-Cut.mp4
```

验证使用 PATH 中的 FFprobe。加 `--opening 文件.mp4` 可一并检查 15 秒节选与正片匹配。工程包内的 `SHA256SUMS.txt` 列出底片、声轨和脚本的校验值。

## 从游戏重拍

在完整游戏仓库启动正式构建的预览服务。进入 `tools/gameplay-film/`，使用项目的 Playwright 依赖、Edge 和 FFmpeg 录制：

```powershell
$env:FFMPEG = (& .\.venv\Scripts\python.exe -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())").Trim()
node capture.mjs http://127.0.0.1:4173 .\plates
.\.venv\Scripts\python.exe score.py
```

录制器使用独立的拍摄存档和浏览器上下文。`drawing` 用解锁构造和笔刷的存档进入工坊，清空起稿，再用真实工具从第一笔画到六瓣。`color` 读取这一笔笔画出的阵图，调用游戏面域求解器选取落笔点，通过界面上色。`default`、`brass`、`blueprint`、`obsidian` 用同一个已着色存档录下同步操作。`circuit` 和 `nest` 使用默认工坊最后保存的子阵，互相独立。其余可单独重拍的镜头为 `atlas`、`stars`、`title`。以上名称可作为录制命令末尾的可选参数。
