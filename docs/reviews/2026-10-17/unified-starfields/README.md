# 三片主星空与外围染色星群

按星尘、冕晶、律印组织三个顶层入口，Ⅰ～Ⅴ保留为星尘内部星座。染色星位位于对应主星座外围，与主星座共用 SVG、相机、购买交互和提示；工具栏与阵律详情通过移动同一画布的镜头定位目标。律印中央纹样仅为背景装饰，不新增付费节点或权益。

主星座及染色的批量购买分别标明范围，避免连带消费可选分支。内部 `paintDust/paintCrown/paintSeal` 继续用于费用和永久权益分组；注册表、星位 ID、价格、前置和旧档兼容保持原有定义。本轮不做数值校准。

## 弹奏

保留点击已购星位弹奏、点击未购星位尝试购买的原交互，没有额外演奏模式。音高使用星位固定横坐标，外围延续 C 大调并跨八度，避免所有外围音符挤在最低／最高音。标签避让、字号、镜头和已购列表不改变音高，提示包含八度。键盘 Enter／空格仍可使用；原主题 14 个音级触发星屑，效果覆盖整个星空并保留减少动态设置。

## 验证

- 相关 17 个测试文件 **107/107 通过**，覆盖分组／经济定义只读、外围坐标、扩展音域、扩展相机边界、三入口与旧定位兼容、星图购买、染色权限与迁移、重置、图录／大书库。
- 浏览器布局覆盖中英两种语言、100%／150% 字号、星尘五个内部星座及冕晶／律印，共 **28 个布局场景**，标签与价格交叠为 0。
- 实际点击基础染色扣除星尘；再次点击通过原生 Web Audio 调度产生对应 F5。主星座批量购买保留未购染色星位。键盘演奏完整主题触发 72 个星芒，切换星空清除彩蛋状态。
- 手机 390×844、英文 150% 字号验证三入口、外围定位、真实购买、平移、拖动后不误购及页面横向尺寸。三层重置与保存重载保留染色；工具栏定位仍在同屏星空，精研比较仍可使用。
- 音乐、镜头及 Worker 比较均核验资源和进度快照。夹具只归零独立的自动保存时间戳 `lastSeen`，其余字段完整比较；所有存储均在夹具隔离的内存中，未读取玩家存档。
- `pnpm build` 通过 TypeScript、Vite、资源体积检查；字体检查为 0 个缺失汉字。浏览器异常为 0。

此处验证是 Edge 桌面浏览器及移动视口仿真，不含实体手机或音色听评。音频证据为原生 AudioParam／OscillatorNode 的调度和频率；完整经济流程与数值平衡仍未校准。本轮只跑相关测试，全量历史失败参照 [前一轮记录](../paint-stars/README.md)。

测试、浏览器与字体结果见 [verification.json](verification.json)，构建输出见 [build.txt](build.txt)。

## 复现

```powershell
pnpm exec vite --host 127.0.0.1 --port 5198 --strictPort
# 另一终端运行：
node tools/audits/paint-stars.mjs http://127.0.0.1:5198 F:/temp/codex/sigilwright-unified-stars
pnpm exec vitest run tests/star-field.test.ts tests/star-camera.test.ts tests/star-melody.test.ts tests/stars-ui.test.ts tests/paint-research.test.ts --maxWorkers=2 --testTimeout=20000
pnpm build
```

场景夹具为 `tests/fixtures/paint-stars.html`。图片使用测试钱包和构筑研究，展示同屏布局，不代表正常游戏进度或耗时。

![星尘主星座与外围染色](stardust.png)

![冕晶主星座与外围染色](crown.png)

![律印星空](seal.png)

![手机英文大字号定位](mobile-en-large.png)
