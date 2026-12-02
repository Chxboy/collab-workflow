# 0.3.5 发行说明（候选）

- 版本：0.3.5（协议 0.1.0／schema 2 不变）
- 基线：0.3.4；**只支持相邻版本升级**（0.3.4→0.3.5）。0.3.3 及更早返回 `STEP_REQUIRED`。
- 来源：0.3.4 首次接入反馈 CF-0029／CF-0030。

## 改了什么

1. **CF-0029 A–C：接入前置补齐**
   - `collab-onboard` 明确：项目根必须绝对路径，Git Bash 用 `pwd -W`；`core.autocrlf=true` 时先写 `.gitattributes -text` 四行；`.gitignore` 首行 `*` 的白名单仓必须放行 `.collab/**`。
2. **CF-0029 D：`ledgerBinding` 环境告警**
   - `TEAM_COLLAB_DATA_DIR`／`TEAM_COLLAB_WORKSPACE` 未设时给 warning；`PASS_SCOPED` 不再与“实际未绑定账本”并存。
3. **CF-0030 C：checker 输出分列**
   - `checkProject` 新增 `structure`、`runtime_verified`、`ledger_bound`；`PASS_SCOPED` 只表示结构/托管件就绪。
4. **CF-0030 D：采用关系说明**
   - `collab-onboard` 明确：协议 manifest 可能标 `candidate`；采用关系与项目附加条款以项目 README/handoff/authority_docs 登记，不以插件自标为生效依据。
5. **升级链**
   - 新增 `compat/0.3.4.json`；新增 `tests/fixtures/0.3.4`；升级套件适配 0.3.4→0.3.5，模拟下一版改为 0.3.6。
   - `check-project` 支持版本列表加 `0.3.5`。

## 未纳入

- **CF-0030 A**：`project.json` 的 `adoption` 字段是 schema 变更，另开设计卡。
- **CF-0030 B**：既有账本迁移/号段工具是新能力，另开设计卡；短期仍是“不迁不并”，用只读索引/交接登记。

## 验证

| 项 | 结果 |
|---|---|
| `regressions.test.mjs` | ledgerBinding 空 env 三条 warning、stray default 告警 |
| `upgrade.test.mjs` | 0.3.4→0.3.5 正路径、0.3.3 及更早 `STEP_REQUIRED`、回滚/中断/协议不替换 |
| `check-package.mjs` | 包清单与指纹 |
| `build-package.mjs` | version 0.3.5 |

## 已知限制

- 三宿主原生加载、真实项目接入未在本版复验。
- `PASS_SCOPED` 仍是结构结论；`runtime_verified=false`、`ledger_bound=false` 时必须按未验证处理。
- CF-0030 A/B 未解决：采用关系仍靠文本登记，历史账本仍无迁移工具。
