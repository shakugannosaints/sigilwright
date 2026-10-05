# 冕晶自动购买与自动升阶分离

`fam.crown`（冕晶使魔）负责自动购买冕晶升级及恢复已购冕晶升级／冕晶星图。`fam.ascend`（升阶使魔）只执行符合条件的升阶。两者首次归一后开放，新档默认关闭；沿用目标资金保护及恢复顺序。

存档反序列化仅在缺失新偏好时复制旧开关的显式状态；新偏好优先。归一预览恢复提示改为读取购买开关。模拟器原先包含购买的自动升阶策略明确同时设置两个开关。

## 验证

- `crown-automation.test.ts` 覆盖四种组合、关闭升阶时恢复旧档位、旧存档开启／关闭状态迁移、分离偏好保存、新档默认值及解锁条件。
- `pnpm exec vitest run tests/crown-automation.test.ts tests/familiars.test.ts tests/economy-v2.test.ts tests/simulator-automatic-unity.test.ts`：4 个文件、64 项通过。
- i18n 键覆盖及占位符检查通过；`pnpm typecheck`、`git diff --check` 通过。
- 完整 i18n 文件另有原有文案规范检查失败：`stars.needCurrency`、`bp.folder.empty`、`share.error.invalid`、`share.copy.failed`、`share.legacy.sub`。已确认这些文本与修改前 HEAD 一致，本次未改写。
- 内置浏览器访问 `tests/fixtures/crown-automation.html`，使用内存 localStorage，不读写玩家存档。仅开启冕晶使魔并推进，冕晶灌注从 0 到 6 级、升阶次数保持 1；关闭冕晶使魔并开启升阶使魔，升阶次数变为 2、冕晶灌注保持 6 级。截图分别为 `purchase-only.png`、`ascend-only.png`。
