# 模拟输入的固定与核验

`calibrate.mjs` 在启动时一次读取 SIM_START、SIM_PRICE_MAP、SIM_TUNING，固定实际字节，并记录绝对路径、SHA256 与长度。后续解析使用这份内容；训练输出即使写到同一价格路径，也不会改变本次输入。完整报告和进度报告均带 `inputFiles`。

固定新档验收要求 `inputFiles` 存在且为空，防止显式输入的空调参文件误混入验收；历史报告不补造字段。

五分钟续档烟测完成 300 秒，未注资、未训练，START 与 PRICE_MAP 的 SHA 独立核对通过，见 [检查](check.json) 和 [日志](run.log)。此烟测只证明输入记录与运行正常，不证明新档毕业、价格或完整节奏。

另外完成五分钟无注资新档烟测，`freshSave=true`、`inputFiles={}`、无价格／调参输入、未开启训练，见 [新档检查](fresh-check.json)、[原始报告](fresh-smoke.json.gz) 和 [日志](fresh-run.log)。五分钟尚未毕业，完整固定价格验收仍须独立完成。
