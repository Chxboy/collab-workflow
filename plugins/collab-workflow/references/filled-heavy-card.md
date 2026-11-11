# 重卡四步 · 填好样例（含一次 HOLD 返修）

> 本文件是**示例**，不是模板字段清单（清单见 protocol/TEMPLATES.md）。目的：让接手的人看到一次完整重卡在账本里长什么样、每一步的锚应该细到什么程度。
> 示例中的路径、卡号、哈希均为演示值，不可直接抄进真实账本。

## 0. 前置（范例项目根 `/demo/project`）

```bash
export TEAM_COLLAB_DATA_DIR=/demo/project/.collab/ledger
export TEAM_COLLAB_WORKSPACE=demo
export TEAM_ROLE=ARBITRATOR          # 仅裁决层；执行层不设
node .collab/scripts/check-project.mjs /demo/project
# ⇒ ledger_binding.ok = true；若只给 DATA_DIR 不给 WORKSPACE，CLI 会写进 _default，checker 直接拒
```

## 1. dispatch（裁决层派卡）

```bash
node .collab/resources/runtime/team-cli/src/team.js dispatch --layer EXEC \
  --title "修复 parseAmount 对空串返回 NaN" \
  --content "范围：src/money.js 的 parseAmount；不改调用方；空串返回 0 并记 warning。" \
  --scope src/money.js \
  --changes "空串分支由 NaN 改为 0"
```

决策四元组（写进卡的 content 或 note）：结论＝空串返回 0；成立前提＝调用方均把 0 视为「未填写」；重评触发器＝出现需要区分「未填写」与「填写为0」的账位；时点＝2026-01-02。

## 2. receipt（执行层回单）

```bash
node .collab/resources/runtime/team-cli/src/team.js receipt --card DISPATCH-EXEC-20260102-01 \
  --from EXEC --verdict REPORT \
  --conclusion "parseAmount 空串分支已改，src/money.js 单测 12/12" \
  --anchor "src/money.js:41:pass:空串提前返回 0" \
  --anchor "node --test test/money.test.js:pass:12 passed / 0 failed / exit 0" \
  --three-state code,verification \
  --acceptance "A1:pass:空串返回 0（单测 + 直调各一次）" \
  --acceptance "A2:fail:未跑调用方回归"
```

要点：
- `--anchor` 每条必须**可机械复算**：文件:行号、命令+参数+退出码、产物路径、指纹。
- 三态只写**真做了**的：本例 verification 未完整（A2 fail），所以 verdict 用 `REPORT` 而不是让裁决猜。
- `REPORT` 只是报告，不参与验收判据。

## 3. verify（裁决层逐锚复跑）

```bash
node .collab/resources/runtime/team-cli/src/team.js verify --card DISPATCH-EXEC-20260102-01 \
  --anchor "src/money.js:41:pass:复跑确认提前返回 0" \
  --anchor "node --test test/money.test.js:pass:亲跑 12/12 exit 0" \
  --acceptance "A1:pass:亲跑单测 + 直调" \
  --acceptance "A2:fail:调用方回归未跑"
```

要点：`expected_count` 必须等于回单声明的锚数；**不许用 exit 0、计数或历史 PASS 代替当前验收**。

## 4. gate（仅裁决口）

```bash
TEAM_ROLE=ARBITRATOR node .collab/resources/runtime/team-cli/src/team.js gate \
  --card DISPATCH-EXEC-20260102-01 --verdict HOLD \
  --reason "A2 未跑调用方回归；补齐后重提"
```

### 一次 HOLD 返修（同层返工，不重走设计）

```bash
# 执行层补证据后重新回单（同一张卡，不新建卡）
node .collab/resources/runtime/team-cli/src/team.js receipt --card DISPATCH-EXEC-20260102-01 \
  --from EXEC --verdict REPORT \
  --conclusion "补跑调用方回归 38/38，A2 已覆盖" \
  --anchor "node --test test/:pass:38 passed / 0 failed / exit 0" \
  --three-state code,verification \
  --acceptance "A2:pass:调用方 38 例全过（含 money 12 例）"

node .collab/resources/runtime/team-cli/src/team.js verify --card DISPATCH-EXEC-20260102-01 \
  --anchor "node --test test/:pass:亲跑 38/38 exit 0"

# 裁决层通关
TEAM_ROLE=ARBITRATOR node .collab/resources/runtime/team-cli/src/team.js gate \
  --card DISPATCH-EXEC-20260102-01 --verdict PASS --reason "A1/A2 全过，范围未扩"
```

返修规则（CORE.md「核验与裁决」）：累计**两轮** HOLD 向用户提示；**三轮**转设计、拆卡或交用户，不许无限返修。原失败证据保留，不得改写使历史变绿。

## 5. 常见错法（都能被账本看出来）

| 错法 | 账本表现 |
|---|---|
| 执行层自己 gate | 未设 `TEAM_ROLE=ARBITRATOR` ⇒ exit 1 拒绝 |
| 用「已改完」代替三态 | receipt 缺 `--three-state` 或三项皆空 |
| 锚写成「已通过」 | verify 的锚无法复算，`expected_count` 对不上 |
| 只写 REPORT 就当完成 | 卡停在已回单，gate 从未发生 |
| 分支返工另开新卡 | 旧卡冻结在 HOLD，新卡无 deps 回指 ⇒ 主线断链 |
