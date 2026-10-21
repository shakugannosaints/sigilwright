# 存档恢复清除功能与 SAVE 文件导入

启动失败页面与游戏内恢复弹窗均将提示改为「仅在你没有其他办法时删除网站数据」，并增加醒目的红色警告「该功能会彻底删除你的所有存档数据」及清除按钮。确认对话框再次说明删除范围；取消确认不触碰数据。

清除覆盖该网站的所有存档位、IndexedDB（含迁移前备份库）、localStorage、sessionStorage、Cache Storage 与 Service Worker。执行前停止当前页面的存档加载、模拟、自动保存和存储 Worker，并永久阻止旧内存状态写回，直至重新载入。只有清除完成后才重载；数据库被其他页面占用、权限不足或超时时显示部分清除提示，允许重试。异步存储未完成时保留本地恢复字节。

两个存档文件选择器共用 `SAVE_FILE_ACCEPT`，接受 `.txt`、`.json`、`.save`。按文件内容继续走现有 SW1 导入或兼容恢复流程；原始排障备份不会因更改扩展名而跳过恢复预览与覆盖确认。同步更新了不再适用的“仅支持 TXT”错误说明，并为新警告补齐「彻」字的中文字体子集。

## 验证

- 7 个相关测试文件、88 项检查通过，覆盖原存档读取与兼容恢复、清除取消、删除失败／阻塞／超时、数据库枚举权限限制、当前页面禁止再次写入，以及中英文文案。
- 隔离 Edge 上下文中的 19 项浏览器检查通过，见 [browser.json](browser.json)。实际清除三个测试存档位、浏览器备份、全部数据库与缓存，并确认取消操作保持数据不变。
- 从恢复弹窗真实下载原始备份，作为 `.save` 文件分别送入普通导入和损坏位恢复，验证恢复预览可重建二维作品且预览不覆盖活动位。
- 验证启动入口警告、游戏内中英文警告和 390px 手机布局。所有破坏性检查均在独立的本地测试源与新浏览器上下文中执行。
- `pnpm manus:build-source` 与字体缺字检查通过。

复现：分别在 `127.0.0.1:3214`、`127.0.0.1:5214` 启动 Vite，然后执行：

```powershell
node tools/audits/save-data-clear.mjs F:/temp/codex/save-data-clear-20261021
pnpm exec vitest run tests/site-data-clear.test.ts tests/startup-guard.test.ts tests/save-recovery-runtime.test.ts tests/save-loader.test.ts tests/save-compatibility.test.ts tests/i18n.test.ts tests/localization.test.ts --maxWorkers 1
```

清除只能作用于当前网站源，浏览器下载目录中的外部备份不在清除范围内。页面已提示先导出备份并关闭其他游戏标签页；浏览器拒绝存储操作时仍需在浏览器设置中手动清除。
