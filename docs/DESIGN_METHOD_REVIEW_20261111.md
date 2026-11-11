# 外部设计方法评审 · 采纳记录（2026-11-11）

## 评审来源与地位

用户提供的外部评审文本（2026-11-11 会话内），对象为协议与方法本身（CORE/ROLES/TEMPLATES/CONFIG/schema＋配套 CLI 角色守卫）。评审不是规范；其中可行项按本记录处置，其余保留原样。

## 事实核对结论

评审的事实断言经实物核对全部成立（协议自陈不强制、schema const 钉死、backend 未实现 v2 调用入口、notes 500 截断、跨宿主通信排除在 check-package 之外）。一处低估：runtime 除 `TEAM_ROLE=ARBITRATOR` 外还有 dispatch/note 必填校验、receipt 卡号格式、verify 锚集合一致性等多道闸，但其结论（闸只管走 CLI 的写路径、身份靠自述环境变量）仍成立。

## 采纳与处置

| 评审建议 | 处置 | 去向 |
|---|---|---|
| #1 补执行点（写前 scope 校验的宿主 hook 约定或示例） | **采纳（本轮部分）**：filled-heavy-card.md 样例含前置 `check-project` 调用与 ledger_binding 拒绝行为；完整宿主 hook 约定属新设计，未纳入 | 0.3.2 |
| #2 术语表＋填好的重卡样例＋HOLD 返修记录 | **采纳（样例部分）**：`references/filled-heavy-card.md`（四步＋一次 HOLD＋常见错法）；术语表未做，正文仍为唯一词面权威 | 0.3.2 |
| #3 checker 核对"账本实际路径＝project.json 声明路径" | **采纳（已实现）**：`check-project.mjs` 新增 `ledgerBinding`，环境冲突即 exit 1，`_default` 游离账本进 warnings | 0.3.2 |
| #4 protocol 版本 const 改枚举 | **不采纳**：版本冻结是有意设计（升级走 collab-upgrade 显式通道＋compat 快照）；放宽 const 与"项目采用版本不被静默迁移"原则冲突 | 拒绝留档 |
| （评审指出的）notes 截断与证据保留矛盾 | **采纳但本轮不可达**：分类别保护需改 runtime payload，而升级通道实测只替换 `.collab/scripts/*` 与 installation.json，载荷字节不随升级更新。已用现状断言固定行为（`tests/regressions.test.mjs`），修复挂"载荷升级通道"独立设计任务 | 已知限制，RELEASE_0.3.2.md |

## 本轮实测对评审判断的补充

- 升级通道 3 条 change（两脚本＋installation）实测确认，载荷不可升级——比评审"版本冻结过死"更具体：**冻结点在升级通道本身**，schema const 只是表层。
- 评审"唯一账本靠人肉维持"在沙盒 run 复现（缺 `TEAM_COLLAB_WORKSPACE` 静默落 `_default`），#3 的 ledgerBinding 即针对此。

## 范围

本记录只登记采纳决定；评审原文以用户会话内容为准，不随包发布。上述改动均未安装宿主、未迁移项目。
