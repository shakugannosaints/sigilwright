# 法阵工学 · 实机玩法片声音精修版

32 秒实机宣传片，以 1920 × 1080 桌面横屏为构图和验收基准。成片为 60 fps、Rec.709、48 kHz 立体声。开场在默认工坊从空白阵面落笔，完成的「六瓣星轮」随后进入蓝图和母阵。画面中文字取自实机界面，片尾字标取自主菜单「法阵工学」四字的原始像素。

## 时间轴

| 时间 | 镜头 |
|---|---|
| 0–4 秒 | 落笔拖出三角，点出外接圆、内切圆，沿阵心水平轴生成镜像。 |
| 4–7.6 秒 | 拖动三角顶点，左右斜窗分别放大同帧的两个联动顶点。斜窗收起后，补入外六边形、界环和中心环。 |
| 7.6–10.8 秒 | 切到六重画笔。两次偏心拖圆，分别形成六瓣和六个小圆。 |
| 10.8–16.4 秒 | 六叶光阑从阵心打开，九次落笔为 49 个区域着色。每次描光取自当笔对应的封闭边界，最后一点落在阵心。 |
| 16.4–19.6 秒 | 四种皮肤从同一圆心分区显影，斜面错开，展开成四屏。四个工坊同步画完最后一圈三角，重新合拢。 |
| 19.6–22 秒 | 同一座成品缩进蓝图的生成阵。拖线接通凝华器，能量沿线路流动。 |
| 22–24.8 秒 | 接通的端口拉开一道横缝，地脉阵位从同一位置移出。第三条地脉的落点接第一颗星，最后一颗星移向母阵中心。 |
| 24.8–29.6 秒 | 从星点穿入母阵。镜头在松笔前拉到全景，26.4 秒时六枚子阵落位，与中央一枚组成七曜轮。三对相对的阵位依次走过一道金光。 |
| 29.6–32 秒 | 中央子阵收成徽记，在同一位置换回工坊原尺寸的细线，片尾字标定住。 |

## 从底片复渲

独立工程包含 17 条 3072 × 1728、60 fps 实机底片、录制时的逐帧指针与操作帧号，以及混好的原创立体声声轨。下载版解压后，在工程目录使用 64 位 Python 3.14 运行：

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe render.py
```

成片位于 `output/Sigilwright-Sound-Cut.mp4`。加 `--preview` 可生成 960 × 540、24 fps 工作样片。`--plates` 与 `--out` 分别指定底片目录和输出文件。

`timeline.py` 按 60 fps 定义入出点、叠接帧数与操作落拍。`edit.py` 按实机坐标处理取景、光迹和分屏。`optics.py` 读取阵面边界并生成转场遮罩。四处叠接会继续读取前一条底片的后续实机帧。

## 声音与分轨

配乐以 150 BPM 写成。开头用两次上行五度引出敲弦旋律，四种皮肤展开时拉宽弓弦与回声，星图退回低音区，把高音留给实机星声。第 1584 帧六枚子阵落座时，低鼓和三对金属环接力发声。片尾由开场的三个音收回主音。`score.py` 编排音乐和混音，`instruments.py` 合成乐器与房间回声。

`foley.py` 读取录制底片的指针速度和动作帧。笔尖摩擦随拖动改变，跨镜头的同一笔保持连续。九次落色各落在面域显色的第一帧。接线、点星及六重共鸣使用 `assets/audio/` 里的游戏原生 Web Audio 录音。从工程目录运行以下命令可重建声轨与成片。

```powershell
.\.venv\Scripts\python.exe score.py --wav mix.wav --stems stems
.\.venv\Scripts\python.exe render.py
.\.venv\Scripts\python.exe verify.py output/Sigilwright-Sound-Cut.mp4
```

`mix.wav`、`stems/配乐.wav` 和 `stems/音效.wav` 均为 32 秒、48 kHz、24 位立体声，从影片第零帧开始。两条分轨以 0 dB 相加，逐采样还原混音。试换配乐时，将新音乐与「音效」从同一起点叠放即可。`plates/soundtrack.m4a` 是成片使用的 AAC 声轨。

验证使用 PATH 中的 FFprobe，按原始像素检查四分屏、叠接两端和中帧，并在实际解码的声轨与画面中核对第 1584 帧的重拍与六枚子阵落位。加 `--opening 文件.mp4` 可一并检查 15 秒节选与正片画面。工程包内的 `SHA256SUMS.txt` 列出底片、声源和脚本的校验值。

蓝图接线从松手到叠接尾部逐帧检查输出口和铜线。只修画面时，可给 `verify.py` 加上 `--reference-audio "已选配乐版.mp4"`，按该版本校验每个 AAC 音频包的内容和播放时间。

完整仓库中的 `suno_cuts.py` 可复渲两条试配。将 `Three-Note Motif.wav` 与 `One Shape, Six Lines.wav` 放在同一目录，依次传入该目录、声音精修版 MP4、独立音效 WAV 和输出目录。两版共用定剪画面和操作音效，各自按原曲的重音对齐 26.4 秒。

### The Mechanical Wink 双曲试配

两首同名曲共用一条轻音效。第一个三角和第一圈花瓣的擦声随实机笔速起落，首末两次落色、接线和子阵落位各有一次轻触。接触音截取自 Knight 立式钢琴踏板录音，经裁切和滤波，源文件为 `Player_PedOn_001.wav` 与 `Player_PedOff_001.wav`，使用 CC0 许可。[VCSL 音源](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Upright%20Piano%2C%20Knight/Pedal)

将 `The Mechanical Wink.wav`、`The Mechanical Wink (1).wav` 放在同一目录。在本目录运行以下命令，输出两支 32 秒 MP4、48 kHz / 24 位轻音效分轨和 Suno 提示词。`plates` 使用独立工程中录制时的指针与动作 JSON。

```powershell
.\.venv\Scripts\python.exe wink_cuts.py .\plates D:\downloads .\output\Sigilwright-Sound-Cut.mp4 .\output\wink
```

## 从游戏重拍

在完整游戏仓库内，从本目录运行 `node record-sfx.mjs` 可通过 Edge 的离线音频上下文重新录取三种游戏音色。录音使用与实机相同的合成、压缩和混响，固定了房间脉冲的随机种子。

在完整游戏仓库启动正式构建的预览服务。进入 `tools/gameplay-film/`，使用项目的 Playwright 依赖、Edge 和 FFmpeg 录制：

```powershell
$env:FFMPEG = (& .\.venv\Scripts\python.exe -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())").Trim()
node capture.mjs http://127.0.0.1:4173 .\plates
.\.venv\Scripts\python.exe score.py
```

录制器使用独立的拍摄存档和浏览器上下文。`drawing` 用解锁构造和笔刷的存档进入工坊，清空起稿，再用真实工具从第一笔画到六瓣。`color` 读取这一笔笔画出的阵图，调用游戏面域求解器选取落笔点，通过界面上色。`default`、`brass`、`blueprint`、`obsidian` 用同一个已着色存档录下同步操作。`circuit` 和 `nest` 使用默认工坊最后保存的子阵，互相独立。其余可单独重拍的镜头为 `atlas`、`stars`、`title`。以上名称可作为录制命令末尾的可选参数。

英文版使用游戏内置的 `en-US` 界面、英文作品名和标题页的 Sigilwright 字标。录制前在 PowerShell 设 `$env:FILM_LOCALE='en-US'`，将底片写入单独目录。用定剪版的 `soundtrack.m4a` 复渲，再用 `--reference-audio` 校验所选混音。默认录制语言为 `zh-CN`。
