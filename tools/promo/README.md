# 宣传片制作流程（2026-10-01）

60 秒实录宣传片：全部画面来自真实游戏运行（生产构建），无 AI 生成画面；配乐为 AI 生成器乐。

1. `pnpm build && npx vite preview --port 4173` ；`Xvfb :99 -screen 0 1920x1300x24`
2. `DISPLAY=:99 node capture.mjs [scene…]` — 有头 Chromium + ffmpeg x11grab，按场景录制到 `/home/ubuntu/promo/clips`（存档默认取 `/tmp/inssave.txt`，可用 `SAVE=` 指定）。
3. `python3 cards.py` — 字幕条与片尾卡（思源宋体、金/墨配色，与游戏视觉一致）。
4. `python3 build.py` — 剪辑、变速、淡入淡出、配乐响度归一（-16 LUFS），输出 `Sigilwright_Trailer.mp4`。

结构：标题(6s) → 绘制与即时乘区(12s) → 铭环落成(7s) → 蓝图汇流(6s) → 阵位图/阵律典/图录/星图(8s) → 图录构型蒙太奇(11s) → 片尾卡(10s)。
