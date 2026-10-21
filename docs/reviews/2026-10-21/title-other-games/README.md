# 主页的其他游戏入口

主页左下角增加默认收起的「我的其他游戏」。点击向上展开，首项为 Shift Chess；整张作品卡可在新标签页打开指定 Steam 页面，使用 noopener／noreferrer。沿用主页金色细线、深色纸面与衬线字体。外部点击、关闭按钮和 Escape 均可收起，键盘打开后可直接访问游戏链接。

`src/ui/title/OtherGames.tsx` 内的 `OTHER_GAMES` 是后续作品的统一入口；每项提供稳定 ID、标题、简介翻译键、本地缩略图和商店 URL。列表高度受视口限制，新增多项后在面板内滚动。组件只在主页出现，不修改存档或游戏流程。

缩略图从用户指定的 [Steam 官方页面](https://store.steampowered.com/app/4746450/) 获取，保存在 `src/ui/title/images/shift-chess.jpg`（44,104 字节），随 Vite 输出为本地资源；只在展开后创建图片节点，不依赖玩家访问第三方图片服务。图片失效时保留几何备用图、标题与商店链接。来源记在 `public/licenses/NOTICE.txt`。

验证：

- `tools/audits/title-other-games.mjs`：隔离 Edge 的 45 项检查通过，见 [browser.json](browser.json)。覆盖 1440×900、390×844、320×568、844×390，以及英文 1.5 倍字号；检查收起入口不挡开始按钮、展开边界、图片加载、外部点击／Escape／键盘焦点、整卡新标签页跳转与无 opener、图片失效。向渲染后的列表临时复制条目，确认多游戏有内部滚动；没有添加虚构正式作品。
- 跳转测试截获 Steam 请求并返回本地测试响应，验证实际链接行为，不向商店写入数据。截图保存在 `F:/temp/codex/title-other-games-20261021`。
- 10 项中英文相关测试通过；补齐两份中文字体子集中的「商」「店」「棋」，覆盖检查无缺字。
- `pnpm manus:build-source` 的类型、正式构建和体积检查通过。没有推送或部署。
