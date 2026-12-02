# 0.3.4 发行说明（候选）

- 版本：0.3.4（协议 0.1.0／schema 2 不变）
- 基线：0.3.3；**只支持相邻版本升级**（0.3.3→0.3.4）。0.3.2 及更早返回 `STEP_REQUIRED`，须先到 0.3.3。
- 状态：**候选，未发布**。宿主安装、项目升级与上传仍由用户执行。

## 改了什么

1. **账本身份：裁决口代填 `by` 必填**
   - `TEMPLATES` / receipt 语义不变，runtime `tools.js` 新增守卫：进程环境 `TEAM_ROLE=ARBITRATOR` 时，`team_receipt` 必须显式提供 `--by`；缺失即拒绝，且在写账本前返回（不落 error note、seq 不增长）。
   - 执行位自交（无 `TEAM_ROLE`）缺省 `by=from` 行为不变。
   - 卡：`DISPATCH-EXEC-20261129-01`（gate PASS，回单 seq 11）；测试 `d8.test.js` 7/7。

2. **notes 容量截断保护 decision 类**
   - 上限仍 500 条；超限时先丢最旧的非 decision；decision 自身超过 500 时保留最新 500 条。
   - 未超限写入逐字节不变（差分实测）。
   - 卡：`DISPATCH-EXEC-20261129-02`（gate PASS，回单 seq 12）；测试 `d9.test.js` 4/4；`regressions.test.mjs` 的 known-limitation 断言改为期望行为。

3. **配套参考随版**
   - `references/queue-rules.md`＋`templates/queue.md`（事项队列补充 1）：`collab-onboard` / `collab-upgrade` / `role-routing` 已引用；采用关系仍由项目登记，升级脚本不自动启用。
   - `references/relay.md`（中转站配套 3）：只作“查以前”的参照，不是账本；ZCode 环境不双写。

4. **升级链与夹具**
   - 新增 `compat/0.3.3.json`（0.3.3 为紧邻前驱）；0.3.2 起改为非相邻。
   - 新增 `tests/fixtures/0.3.3`；升级套件适配 0.3.3→0.3.4，模拟下一版改为 0.3.5。
   - `check-project` 支持版本列表加 `0.3.4`。

5. **外厂 CLI 审计边界**
   - 新增 `references/external-audit.md`：外厂 CLI 只作审计/调研，不做执行/设计权威；审计单元冻结对象、只读、clean-room 关记忆底座、带锚报告；CLI 沙箱不是边界，硬隔离用 VM/容器/低权用户。
   - `references/role-routing.md` 与 `collab-core` 增加对应指针/边界。

## 验证

| 项 | 结果 |
|---|---|
| `node test/d8.test.js` | 7/7，exit 0（RED 重放基线 5/7） |
| `node test/d9.test.js` | 4/4，exit 0（RED 旧实现 2/4） |
| `upgrade.test.mjs` | 14/14，exit 0（0.3.3→0.3.4 正路径、0.3.2 STEP_REQUIRED、回滚/中断/协议不替换） |
| `regressions.test.mjs` | 3/3，exit 0（decision 全保留、账本绑定、升级白名单） |
| `check-package.mjs` | 4/4，exit 0；包清单 70 件 |
| `build-package.mjs` | version 0.3.4，70 件 |

## 已知限制

- `d5.test.js` 的 F1 仍失败（`src` 计数硬编码 6，实际 9：`project-cli.js`/`project-context.js`/`testing-layout.js` 自 2026-11-07 起存在）；d6 F7、d7 F6 为其聚合传递失败，改前改后逐例一致，本版未改其断言。
- `team.js` 仍只有 gate 有 `TEAM_ROLE` 门；receipt/note 无角色门。“执行层不得写账本”仍是角色纪律级，是否机制硬门属 L2。
- 三宿主原生加载、真实项目接入、宿主安装验证未在本版复验。
- 包内包含工作树中的事项队列与 relay 参考；发布前须确认这些文件随版并完成提交。
