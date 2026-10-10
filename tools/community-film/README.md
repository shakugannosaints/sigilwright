# 玩家投稿宣传集锦

本地可修改的 70 秒镜头工程。1920×1080、30fps；按用户修订删除原26–31秒的“阵图56”，后续镜头前移5秒。不改游戏、玩家存档或投稿几何。

## 预览与再渲染

源工程包自带 `generated/`：原生 SVG、标题图、120 帧 Bad Apple、字幕字体、混音及原始选段音频。重新编排与渲染不依赖游戏运行。

需要 Node.js、FFmpeg/FFprobe，以及本机 Edge 或 Chrome。首次在独立源工程中运行 `npm install`，然后：

```powershell
node render.mjs --serve
# 打开输出的本地 ?preview 地址。播放、拖动时间轴、试听音量；控件不会录入成片。
node render.mjs --stills
node render.mjs --render
node verify.mjs
node playback.mjs
node playback.mjs --phone
```

`SW_FILM_OUTPUT` 指定输出目录，默认 `D:/downloads/法阵工学/宣传片成片/70秒修订版`；`SW_FILM_TEMP` 指定可清理的中间目录，默认 `F:/temp/codex/sigilwright-film-<pid>`。浏览器可用 `SW_FILM_BROWSER` 指定；`SW_FILM_WORKERS=1..4` 控制独立浏览器数量，默认3。准备阶段也可通过 `SW_FILM_RUNTIME` 复用已经安装的依赖目录，避免重复安装。

修改 `timeline.js` 的分镜、题名与署名，修改 `film.js` 的镜头与排版。画面、混音、输出帧数与验收共用此时间轴，音效跟随对应镜头。所有运动只依赖绝对时间 `renderFilm(t)`，没有实时录屏计时漂移。画面截帧与最终编码使用同一函数。最终音频单独由 FFmpeg 编码，不受网页播放音量影响。

## 素材与保真

- 本片采用八件投稿；原75秒版在27秒附近出现的“阵图56”已移出时间轴，旧版36秒附近的“玄e11”现位于31–36秒。未引用的原始素材可以留存于工程，但不会加载或出镜。
- SWDP1 通过游戏的 `importDesignPackage → albumArtwork → artworkSvg` 导出。完整图及分层 SVG 共用同一范围、笔画、射线渐隐、铭文与有限子阵展开。
- `generated/artworks.json` 保存文件映射、原稿散列、题名和图元数。编号和生产率不进入视频字幕。
- 幸运星包含4901条线段；镜头推进中央头像。三柱保留状态图标、血条及原铭文内容。
- Bad Apple 截取原片50–62秒，解码120个原始帧；每帧在30fps时间轴上保持3帧。仅等比取景与小幅亮度调整，不生成补间人物轮廓。
- 投稿作者按用户提供次序统一致谢：时系、柒彩陆芒星、小郑、FrokKILLET。
- Noto 字体针对实际字幕与署名检查字形并生成子集，许可证在 `generated/FONT-LICENSE.txt`。GSAP 文件保留上游头部版本与许可链接。

## 声音

`node audio.mjs` 可从包内原始音频重新混音：工坊·夜目标−18 LUFS，Bad Apple −19 LUFS；58–58.6秒交叉淡化，69.2–70秒淡出。背景音乐连续播放，避免直接剪掉混音中段造成跳音。小音效由确定性波形合成。所有轨道混合后再次进行两遍响度规范化，最终MP4再次检测，目标−18±1 LUFS、真峰≤−1.5dBTP。

## 从游戏重新准备资产

仅重新导出投稿时需要完整游戏仓库及已安装的 Vite；`node prepare.mjs` 使用本地5186端口的隔离页面，不进入游戏界面、不写玩家存档。`SW_FILM_INPUT` 可修改原始投稿目录，默认 `D:/downloads/法阵工学`。字幕子集准备需 Python fontTools 和安装的 Noto Sans/Serif SC，字体目录可用 `SW_FILM_FONT_DIR` 指定。

主工程依赖现有游戏的 Playwright/Vite；单独源包的播放/重渲只需 Playwright。准备时 GSAP 3.15.0 可从已有依赖目录获取，或在此工程安装，不修改游戏依赖。

## 验证

`--stills` 检查27个关键帧（含新的26秒转场）、反向拖动确定性、字体加载与手机尺寸；`verify.mjs` 检查2100帧、时长/分辨率/编码、八件投稿覆盖、删除段缺席、解码错误、响度、Bad Apple 段响度、非预期黑帧和AAC与母带波形对齐。`playback.mjs` 在隔离浏览器内完整播放编码后的MP4并记录桌面/手机尺寸截图；自动播放静音，不能视为主观听感认证。逐帧输出采用暂停的 GSAP 时间轴和 Chromium 截图，再流式交给 FFmpeg，避免 Windows HyperFrames CLI 的浏览器探测不稳定。合成保留 HyperFrames 数据属性与时间轴注册，可另用 `--hyperframes-check` 审计；该工具结果与实际浏览器/成片检查分开记录。

分镜与授权依据见 `导演稿.md`、`direction-approved.md`。原素材不做覆盖修改。生成目录、成片及临时文件均不提交到游戏 Git。
