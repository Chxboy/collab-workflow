# 0.3.6 发行说明（补丁）

- 版本：0.3.6（协议 0.1.0／schema 2 不变）
- 基线：0.3.5；只支持相邻升级 0.3.5→0.3.6。
- 性质：0.3.5 的文档补丁，无运行时行为变化。

## 改了什么

- `collab-onboard` 明确：写入 `.collab/README.md` 的检查命令必须使用**绝对路径示例**（Git Bash 用 `pwd -W`），不得写 `.`；`ledger-read` 同。
- 新增 `compat/0.3.5.json` 与 `tests/fixtures/0.3.5`；升级套件适配 0.3.5→0.3.6，模拟下一版改为 0.3.7。
- `check-project` 支持版本列表加 `0.3.6`。

## 背景

0.3.4 首次接入时，项目 `.collab/README.md` §5 把检查命令写成 `node .collab/scripts/check-project.mjs . --initial`；checker 的 `safe()` 只接受绝对路径，照抄必报 `unsafe project path`。0.3.5 已补接入前置，但未钉死 README 示例；本补丁补齐这一句。

## 验证

| 项 | 结果 |
|---|---|
| `upgrade.test.mjs` | 0.3.5→0.3.6 正路径、0.3.4 及更早 `STEP_REQUIRED`、回滚/中断/协议不替换 |
| `regressions.test.mjs` | ledgerBinding 空 env 告警与升级白名单 |
| `check-package.mjs` | 包清单与指纹 |

## 已知限制

- 仅文档补丁；三宿主原生加载与真实项目接入未复验。
- 已生成的 0.3.5 项目 `.collab/README.md` 不会自动回改；需项目侧手改两行。
