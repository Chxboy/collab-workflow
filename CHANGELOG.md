# 变更记录

## 0.3.3 — 2026-11-13（公开试用版）
- 载荷升级通道：升级可替换 `.collab/resources/runtime/**` 与 `.collab/payload.lock.json`；协议正文（`framework/protocol/**`、`protocol/releases/**`）、schema/CONFIG/示例不自动替换，差异在计划 `protocol_changes` 单列。
- 逐版升级：仅允许相邻版本（如 0.3.2→0.3.3），跨版返回 `STEP_REQUIRED`；`compat/` 改为目录动态加载并补 `0.3.1`／`0.3.2` 定义（含 installation）。
- 新增 `references/mainline.md`（协议补充 2：主线位置约定）与 `docs/DESIGN_PAYLOAD_UPGRADE.md`（设计卡）。
- 测试：升级套件重写（0.3.2→0.3.3 正路径、逐版拒绝、模拟 0.3.4 验证载荷替换与回滚、协议文件不变）；回归套件补白名单单元断言。
- 已知限制：notes 容量截断的分类别保护仍未修（本版只建通道，后续版本经该通道交付）。

## 0.3.2 — 2026-11-11（公开试用版）
- `check-project.mjs` 新增 `ledgerBinding`：`TEAM_COLLAB_DATA_DIR`／`TEAM_COLLAB_WORKSPACE` 与 project.json 声明不一致即报错，`_default` 游离账本进入 warnings。属 `.collab/scripts` 可升级面，旧项目升级即生效。
- 新增 `references/filled-heavy-card.md`：一张重卡 dispatch→receipt→verify→gate 的填好样例，含一次 HOLD 返修与常见错法对照；包级文档，不进项目 payload。
- 构建器按现势字节重算全部托管文件哈希（旧实现只重算 scripts，载荷变动时会产出过期哈希）。
- 新增 `compat/0.3.1.json`，支持从 0.3.1 显式升级；协议 0.1.0／schema2／22 件 payload 与运行时字节不变。
- 已知限制：notes 容量截断仍不分类别，修复需改 payload，而升级通道只替换脚本与安装记录，留待载荷升级通道设计。
- 新增 `tests/regressions.test.mjs`；旧版夹具补 resources 快照；三宿主原生加载仍未复验。

## 0.3.1 — 2026-11-07（公开试用版）
- 添加自有内容 0BSD 许可与 Chxboy 署名；保留第三方 MIT 声明。
- 支持从可信 0.1.0、0.2.0、0.3.0 项目显式升级，并恢复到对应来源版本。
- 提供仓库内旧版测试夹具，公开安装/维护文档不依赖维护者本机路径。
- 六技能、协议 0.1.0、schema2 和固定资源不变。新版原生宿主加载尚未复验。

## 0.3.0 — 本地试用
- 增加 collab-design 与按项目选择规则的角色路由；六技能。
- DSH/ZCode 原生发现和加载均收到 6/6 通过回报；Codex 新版未验证。

## 0.2.0 / 0.1.0 — 本地验证版本
- 0.2.0 增加用户主动项目升级、备份/恢复和回退。
- 0.1.0 建立三宿主插件入口和模型驱动的项目内协作目录。
