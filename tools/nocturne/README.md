# 法阵工学 · 夜蛾 / Nocturne

发售日宣传片长 60 秒，24 帧/秒。片尾与横版封面使用「STEAM ◆ 现已发售」。影片和封面供发售后使用。

## 镜头

| 时间 | 内容 |
| --- | --- |
| 0–12 秒 | 从翅纹的红月退到日食，朱线穿过多层刻度盘，六瓣阵图展开。 |
| 12–18 秒 | 工坊先用鼠标绘制两笔，再通过编辑器接口按组预览和提交几何图形。 |
| 18–24 秒 | 穿过拱廊，路面逐块坠落。 |
| 24–30 秒 | 将「夜蛾」放入蓝图，鼠标拖接八条通路。 |
| 30–40 秒 | 星鲸散开，星图依次点亮两圈星位，触发原生演奏彩蛋。 |
| 40–54 秒 | 合翅、赤日、穹顶、群蛾与回旋的海平线。音乐停顿时收光。 |
| 54–60 秒 | 中英文片名和发售信息。 |

游戏画面来自当前 Web 版，使用临时浏览器上下文和专用测试进度。操作按音乐节拍编排，镜头做了裁切、变速和调色。飞蛾、鲸、建筑与日食是宣传动画。两张专用美术纹理由 ImageGen 生成，分别用于翅膀网格和天空。标题字体沿用游戏中的 Noto Serif SC 与 Cormorant。

配乐和拟音由 `score.py` 逐音编排与合成。乐器采样来自 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)（CC0 1.0，Sam Gossner、Simon Dalzell 录制）。首次运行下载 57 个单音，后续使用本地缓存。

## 复现

在仓库根目录运行，沿用项目的 pnpm 依赖及本机 Edge。Python 3.12 使用独立环境，渲染需要 OpenGL 4.3。样片与 4K MP4 的编码设置使用 NVIDIA NVENC，ProRes 母版使用 CPU 编码。FFmpeg 由 imageio-ffmpeg 提供。

```powershell
py -3.12 -m venv shots/nocturne/env
$python = "shots/nocturne/env/Scripts/python.exe"
& $python -m pip install -r tools/nocturne/requirements.txt
node tools/nocturne/capture.mjs --uhd
& $python tools/nocturne/score.py
& $python tools/nocturne/film.py --master --cover
& $python tools/nocturne/exports.py
```

所有输出在 `shots/nocturne/`，重复执行会更新同名文件。保留 `uhd/` 下的 384 张采集帧和 `score.wav` 即可单独重渲。只做封面可运行 `film.py --cover --width 3840`。小样可先执行不带 `--uhd` 的采集，再用 `film.py --draft --samples 2`。按秒预览单帧可用 `film.py 3.2 32.7 56`。

- `Nocturne-4K.mov` 为 ProRes 422 HQ 母版，PCM 24 位立体声。
- `Nocturne-4K.mp4` 与 `Nocturne-1080p.mp4` 为 H.264 播放版，音频为 AAC 48 kHz 立体声。
- `Nocturne-cover.png` 为独立构图的横版封面。
