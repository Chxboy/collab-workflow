# 0.3.3 发行说明（候选）

- 版本：0.3.3（协议 0.1.0／schema 2／22 件 resources 不变）
- 基线：0.3.2；**只支持相邻版本升级**（逐版），跨版返回 `STEP_REQUIRED`
- 范围：升级机制＋文档；不含宿主实机加载验证、项目接入或账本迁移

## 改了什么

1. **载荷升级通道（核心）**
   - `upgrade.mjs` 的可替换范围从"两份脚本＋installation"扩展为：`.collab/resources/runtime/**` ＋ 两份托管脚本 ＋ installation。
   - **协议正文不自动替换**：`.collab/resources/framework/**` 与 `.collab/protocol/**` 的差异只在计划的 `protocol_changes` 中列出，供人工判断。
   - 事务语义沿用：逐件 `before/` 备份 → 暂存哈希校验 → rename → transaction；冲突抛 `LOCAL_CONFLICT`；支持 `resume`/`rollback`。
   - 白名单实现：`SCRIPT_ROWS`、`PAYLOAD_PREFIX`、`sourceOf()`；`TRANSACTION_SCOPE` 由固定列表改为白名单谓词，installation 固定为最后一项。

2. **逐版升级**
   - `inspect()` 校验 `from` 是当前版本的紧邻前驱，否则 `STEP_REQUIRED` 并给出应先到达的版本。
   - `compat/` 定义改为按目录动态加载；新增 `compat/0.3.1.json`（0.3.2 版已发）/`compat/0.3.2.json`，均含 `installation` 记录。

3. **新增文档**
   - `references/mainline.md`（协议补充 2：主线位置约定，轻版本）；
   - `docs/DESIGN_PAYLOAD_UPGRADE.md`（设计卡：白名单、兼容判据、回滚判据、已裁定三项）。

4. **测试**
   - `tests/upgrade.test.mjs` 重写：0.3.2→0.3.3 正路径、逐版拒绝（0.1.0/0.2.0/0.3.0）、**模拟下一版（0.3.4）验证载荷替换与回滚**、协议文件不被替换、旧账本/自定义配置/证据保留、回滚/中断恢复。

## 已知限制

- notes 容量截断的分类别保护**仍未修**：它本身是 runtime 改动，本版只建成通道，可在后续版本（如 0.3.4）用该通道交付；本次不夹带载荷变更，避免把"通道"和"首个载荷升级"绑在一个版本里验证。
- 三宿主原生加载、真实项目接入仍按原结论未复验。

## 验证（2026-11-13 沙盒实测）

```bash
node tools/build.mjs                                  # 0.3.3，68 件清单
node plugins/collab-workflow/scripts/check-package.mjs # PASS 4/4
node tests/regressions.test.mjs <包根>                 # PASS 3/3（含白名单单元断言）
node tests/upgrade.test.mjs <新输出目录>               # PASS 14/14
```

- 升级套件含：0.3.2→0.3.3 正路径与回滚、0.1.0/0.2.0/0.3.0 的 `STEP_REQUIRED` 拒绝、**模拟 0.3.4 载荷替换与回滚**（协议文件哈希不变）、三宿主空账本。
- 证据：`.collab/testing/runs/release-033-…/evidence/`（check-package／regressions／upgrade-run／REPORT.md）。
- **未发布**：仅本地工作树；commit／push／tag／release 待用户执行。
