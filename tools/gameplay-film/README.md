# 法阵工学 · 实机快剪版

32 秒，1920 × 1080，60 fps，Rec.709，48 kHz 立体声。16 条 3072 × 1728 实机底片来自正式浏览器构建。片名取自主菜单上「法阵工学」四字的原始像素，其他可读文字均在游戏拍摄画面内。

## 剪辑

| 时间 | 画面 |
|---|---|
| 0–3.6 秒 | 六瓣星轮的套色细部沿斜口错开、对齐。切进新档的绘图笔尖，拉出三角、外接圆，存入阵图库。 |
| 3.6–8.4 秒 | 拖阵入蓝图，接通凝华器。镜头从炎出口跟到第一笔魔力，跳过攒钱间隔，买下墨质精炼。 |
| 8.4–12.8 秒 | 六重画笔落下圆与三角。镜头从六重炎轮缩略图退开，三座生成阵通过整流器、同心增幅阵汇至凝华器。 |
| 12.8–18.4 秒 | 移动阵位，依次拉出三条生效的地脉。切到星图点亮四颗星，回点已亮星触发演奏。 |
| 18.4–20.8 秒 | 三次落墨，每次给六个旋转对应的封闭区域着色。 |
| 20.8–24 秒 | 同一工坊、同一阵图、同一笔六重构造。默认、黄铜、蓝图、黑曜的四份实录从同一圆心展开，松手后重新合拢。 |
| 24–29.6 秒 | 镜头钻进母阵，沿一个阵位拖出子阵尺寸。六颗六瓣星轮同时入位，与中央一颗组成七曜轮，再沿中心推近。 |
| 29.6–32 秒 | 母阵中心的原生子阵收成小徽记，片名显现、定住。 |

独占默认皮肤的镜头共 28.8 秒。四分屏中左上也保留默认皮肤。开头的作品、接线、收入和购买来自同一个新档。后续镜头使用预置进度的独立拍摄存档，以游戏自己的控件完成操作。

## 从底片复渲

在工程包内使用 64 位 Python 3.14。默认输入为随包的 `plates/`。其 MP4 可直接导入剪辑软件，同名 JSON 保存原生坐标、逐帧指针、操作帧号和结果读数。

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe render.py
```

成片输出到 `output/Sigilwright-Gameplay-Cut.mp4`。`--preview` 生成 960 × 540、24 fps 工作样片。`--plates` 和 `--out` 可指定输入目录及输出文件。工程自带定版声轨，复渲直接封装其原始 AAC 音频包。

`timeline.py` 按 60 fps 帧数列出每次剪切及底片的入出点。`edit.py` 管理摄像机、光迹和分屏。`score.py` 生成 150 BPM 的原创电子乐，按剪辑后的真实操作时刻放置触点、钟音和子阵合拍。改剪后可重新生成声轨。

```powershell
.\.venv\Scripts\python.exe score.py --wav mix.wav
.\.venv\Scripts\python.exe render.py
.\.venv\Scripts\python.exe verify.py output/Sigilwright-Gameplay-Cut.mp4
```

校验使用 PATH 中的 FFprobe，检查完整解码、立体声、四轨指针与落笔同步、四个分区的成片像素，以及接通产线、星图、染色和子阵的实机结果。可加 `--opening 文件.mp4` 检查 15 秒剪辑。

## 从游戏重拍

在完整游戏仓库运行 `pnpm build` 与 `pnpm preview`。在另一终端进入 `tools/gameplay-film/`，使用安装有项目 Playwright 依赖及 Edge 的环境。

```powershell
$env:FFMPEG = (& .\.venv\Scripts\python.exe -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())").Trim()
node capture.mjs http://127.0.0.1:4173 .\plates
.\.venv\Scripts\python.exe score.py
```

录制命令的可选末项为 `opening`、`later`、`atlas`、`stars`、`default`、`brass`、`blueprint`、`obsidian`、`nest` 或 `title`。`stage.mjs` 用游戏的图元、填色、阵图引用及经济接口建立拍摄存档。`capture.mjs` 通过隔离的浏览器上下文录下正式游戏的渲染表面。四种皮肤锁定相同的绘图脚本和时间轴。`nest` 从 `default` 拍摄生成的 `plates/rosette.json` 读取玩家操作后保存的完整阵图。母阵入库后再回读一次存档，核对阵图内容以及七个子阵的引用。
