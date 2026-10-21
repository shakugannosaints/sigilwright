# 扩展异常不再阻断游戏

玩家提供的 `sigilwright-startup-1792574109132.json` 在启动 18ms、仅进入 `loading-game-module` 时报告 `Cannot read properties of null (reading 'forEach')`。首帧与后续主要帧来自浏览器扩展内的 `Lanzou直链解析.user.js`。该诊断没有存档损坏证据；当时存档读取接口尚未挂接。

原全局 error 监听只按 filename 跳过 Chrome／Edge 扩展，filename 为空或指向页面时会漏判；unhandledrejection 完全没有来源筛选。两路都可能主动停止游戏并显示恢复页。

现在仅对全局事件按首个堆栈帧识别扩展来源，支持 Chrome／Edge／Firefox／Safari 扩展 scheme 与跨 realm 错误对象。没有可识别来源时才回退到明确的扩展 filename。不能因为消息包含扩展 URL 或扩展出现在后续调用帧就忽略游戏异常。普通第三方 HTTP URL 不自动视为扩展；未知来源仍走恢复。入口 import／CSS、React 边界的显式 fail 保留，启动超时保留，不调用 preventDefault，浏览器仍可原生报告外部异常。

验证：

- `pnpm exec vitest run tests/startup-guard.test.ts`：25 项通过，涵盖扩展 stack-only error／rejection、页面 filename、Firefox 栈、跨 realm 对象、游戏首帧与扩展调用、未知拒绝值、显式 fail、启动超时和已有恢复清理行为。
- `pnpm manus:build-source`：类型、正式构建、体积检查通过。
- `node tools/audits/startup-extension-browser.mjs`：隔离 Edge 上 13 项检查通过。3214 夹具用 sourceURL 模拟扩展来源，真实执行抛错与 Promise 拒绝，并补充缺失 filename 的 ErrorEvent；挂载前后均可点击按钮，runtime 未停止。游戏抛错且扩展为调用方时仍恢复；原有可选统计资源、原生 ResizeObserver 通知仍不阻断；真实 render／effect／async／timeout 均停止。
- 结果见 [browser.json](browser.json)，截图保留于 `F:/temp/codex/startup-extension-20261021/extension-healthy.png`。

没有安装或执行玩家实际用户脚本，没有改动玩家存档或生产、数值规则。验证证明本地异常分类边界，不代表扩展本身已修好；未推送或部署。
