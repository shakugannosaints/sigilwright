# 玩家存档在“继续”前无法读取的排查

结论：当前源码未复现这份存档自身无法读取的问题。原始分片完整，当前迁移与主界面启动成功。人为拒绝迁移备份写入时可复现启动受阻，但缺少玩家实际失败原因，不能将此认定为本次反馈的根因。未修改游戏读取逻辑。

## 输入与验证边界

- 输入：`sigilwright-recovery-slot1-1792122471723.json`，203,781 字节。
- SHA-256：`62b9194414b66ee08d813fce44e88b77b883c4738c8719c01f7c30318f0d222e`。
- 开始检查时 HEAD 为 `0c8ae03`；2026-10-16 本地 Vite，隔离 Edge 无头浏览器。检查后段发现另一个工作流正在修改经济／空间模块，因此本记录是本地工作区验证，不能视为对该 commit 的冻结发布包验收；相关并行改动未纳入本次提交。
- 文件格式为 `sigilwright-raw-save-v1` 排障备份，不是可直接导入的 `SW1.` TXT。
- 数据库清单为 schema 13、economyVersion 11，第三章、35 张阵图、约 61.51 小时；当前迁移至 schema 18。
- 35 个阵图分片加 1 个绘图草稿分片全部成功解压、JSON 解析和拼接，拼接后 UTF-8 为 796,870 字节。未发现缺失分片。
- 当前 `readSaveSynchronously`、`Game` 构造、序列化回读、`BackgroundSaves.initialize/load` 均通过；迁移后普通 `SW1.` 导出再导入成功。
- 原附件未修改；恢复后的普通 TXT 单独放在下载目录，不将玩家完整数据提交进仓库。

## 点击“继续”之前的浏览器验证

通过空白同源页面写入附件中的原始数据库清单及压缩字节，再导航至真实首页。每个场景使用独立临时浏览器 context，不使用现有玩家 profile，不刷新 lastSeen、不禁用使魔、不改动存档内容，也不点击“继续”。

| 场景 | 结果 |
| --- | --- |
| 原始 IndexedDB 数据，正常 Worker | `saved`、`canPlay=true`、35 张阵图，“继续”可点击 |
| Worker 构造被拒绝，走同步兼容路径 | 同样正常读取，“继续”可点击 |
| 人为拒绝 `sigilwright.retired-stage-backups.v1` 的打开操作 | `blocked`、存档位标为 damaged、按钮禁用；失败原因明确是迁移备份数据库被拒绝 |

结构化结果见 [browser.json](browser.json) 和 [data-check.json](data-check.json)。三种场景均没有未处理的 pageerror。浏览器测量约 1–2 秒，不代表慢设备或生产网络的性能保证。

## 为什么环境问题也可能表现为“无法读取”

`needsChapterMigrationBackup` 判断本存档需要迁移前备份。`createSaveLoader` 在采纳迁移结果前等待 `backupRetiredStage` 持久化原始数据；写入失败会一路传至 `BackgroundSaves.recover`，最终由 runtime 禁止进入并保留原始存档。因此“标为 damaged”也可能表示加载或备份环节失败，不能据此证明数据已经损坏。

附件的 `errors={}`、`database.available=true` 仅能证明下载备份时这些读取成功。`rawSaveBackup` 不包含当时的 `saveStatus.detail`，也未检查迁移备份数据库的写入能力，故不能用它排除权限、配额、迁移备份失败或读取超时。源码中的主界面提示实际为“请重新导入该存档，或选择其他存档位”，没有找到主界面专用的“无法识别”原文。

要定位玩家原始故障，最有价值的是异常出现时顶部存档状态栏或存档管理中“查看失败原因”的完整文本，以及当时的游戏版本、浏览器和打开网址。这里没有把人为注入的失败当作玩家的真实原因，也未绕过迁移前备份保护。

## 复核入口

先启动本地 Vite，再运行：

```powershell
node tools/audits/raw-save-startup-browser.mjs http://127.0.0.1:5196 D:/downloads/sigilwright-recovery-slot1-1792122471723.json F:/temp/codex/sigilwright-save-diagnosis
```

脚本只接受本地地址，输出三种场景的截图与状态 JSON。它是启动诊断采集工具，输出结果需要结合输入存档判断；对不需要旧版迁移的新存档，拒绝迁移备份不一定触发 blocked。

本次只验证存档结构、迁移及进入前流程，没有验证点击“继续”后的离线结算、完整游戏操作、玩家原浏览器环境或旧发布包。
