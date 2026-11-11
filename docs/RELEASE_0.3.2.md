# 0.3.2 发行说明（候选）

- 版本：0.3.2（协议 0.1.0／schema 2／22 件 resources 与运行时字节均不变）
- 基线：0.3.1；支持从可信 0.1.0／0.2.0／0.3.0／0.3.1 显式升级，可回退到来源版本
- 范围：`.collab/scripts` 可升级面＋包级文档；不含宿主实机加载、项目接入或账本迁移

## 改了什么

1. **账本绑定检查（`scripts/check-project.mjs`，可升级面）**
   - 新增导出 `ledgerBinding(root, project, env)`；`checkProject` 返回 `ledger_binding`。
   - `TEAM_COLLAB_DATA_DIR` 与声明路径不一致、或 `TEAM_COLLAB_WORKSPACE` 与 `ledger.workspace` 不一致 ⇒ exit 1。
   - `<ledger>/_default/` 游离账本在 `warnings` 中提示。
   - 动机：runtime 缺 workspace 时静默落 `_default`，配置声明与工具链实际写入路径此前脱钩（CF-0006 同型）。

2. **新增包级样例 `references/filled-heavy-card.md`**
   - 一张重卡 dispatch→receipt→verify→gate 的填好记录，含一次 HOLD 返修与常见错法对照。
   - 放 `references/` 而非 `resources/`：包级文档随插件安装分发，不进入项目 payload，不影响升级核验。

3. **构建器修正（`scripts/build-package.mjs`，包内工具）**
   - 托管清单哈希改为逐件按现势字节重算（旧实现只重算 `.collab/scripts/*`，载荷一旦变动会产出过期哈希）。

4. **版本面**：package/plugin/`.zcode-plugin` 三处 0.3.2；新增 `compat/0.3.1.json`（0.3.1 冻结指纹）；`collab-upgrade` 技能与 README 同步。

## 已知限制（本轮实测）+ 为什么 notes 修复没进这版

`scripts/upgrade.mjs inspect()` 对 0.1.0 项目实测只产出 **3 条 change**：

```
.collab/scripts/check-project.mjs   → 替换
.collab/scripts/ledger-read.mjs     → 替换（无变化时同哈希）
.collab/installation.json           → 替换
```

即升级通道**不替换任何 payload 字节**（resources/、payload.lock.json）。后果：

- 任何 payload 字节变化都会让升级后的项目带着旧字节＋新安装清单，`checkProject` 的托管件校验必然失败；
- 因此"notes 容量保护（decision 类不被截断）"这类 runtime 修复**无法通过升级到达旧项目**，本轮撤出，登记为待载荷升级通道落地后实施；
- 同时撤出"payload.lock 增至 23 件"，示例文档改走包级 `references/`。

这条限制与外部评审"版本冻结过死、协议是快照而非可演进协议"的判断一致（见 `docs/DESIGN_METHOD_REVIEW.md` 的采纳记录）。载荷升级通道（把 payload 行纳入 change 集合，保留 before/ 备份与回退语义）是一项独立设计任务，需单独派卡。

## 验证（按实际执行记录）

```bash
node tools/build.mjs                                   # 重建元数据（0.3.2）
node plugins/collab-workflow/scripts/check-package.mjs # 包检查
node tests/regressions.test.mjs <包根>                  # 绑定检查＋notes 现状断言
node tests/upgrade.test.mjs <新输出目录>                # 升级/回退全链
```

- 未验证：三宿主原生发现与加载（沿用 0.3.1 的未复验状态）、项目内真实接入、账本迁移；跨宿主通信维持排除。
- 旧快照 `distribution/collab-workflow-0.3.1/` 保持不变；0.3.2 另建目录。
