# 设计卡 · 载荷升级通道（payload upgrade channel）

- 状态：设计稿（未实施、未发版）
- 触发：0.3.2 实测发现升级只替换 `.collab/scripts/*` 与 `installation.json`，payload（resources/、payload.lock.json）不随升级更新；因此 runtime 修复（notes 分类别保护、主线字段化）无法到达已接入项目
- 关联：CF 待登记（升级通道只换脚本）；`references/mainline.md` 的强机制部分；`docs/RELEASE_0.3.2.md`「已知限制」

## 1. 目标

让"修 runtime 的版本"能被已接入项目显式升级获得，同时满足三条不可让渡的约束：

1. **不动历史数据**：账本、artifacts、项目业务文件永不触碰；
2. **不静默改协议**：协议正文（`resources/framework/protocol/*` 与 `.collab/protocol/releases/*`）不进入自动替换；
3. **历史可追溯**：每次替换留 `before/` 备份与 transaction，可回滚；旧版本快照永久保留，审计记录绑定版本号。

## 2. 现状证据（实测）

- `upgrade.mjs inspect()` 对 0.1.0 项目只产出 3 条 change：`check-project.mjs`、`ledger-read.mjs`、`installation.json`；
- `project-release.json` 的 `files` 已含 30 条托管行（含 resources/），但 plan 生成只对两份脚本与安装记录出变更；
- 检查器 `checkProject` 会逐条校验 `installation.managed_files` 的哈希——升级后若安装记录换新、payload 仍是旧字节，校验必然失败。这是"payload 一变就不能升级"的机制根源。

## 3. 设计

### 3.1 可替换白名单（按路径）

| 类别 | 路径 | 是否自动替换 |
|---|---|---|
| runtime 可执行件 | `.collab/resources/runtime/**` | ✅ |
| 载荷清单 | `.collab/payload.lock.json` | ✅（必须与 runtime 同批替换，否则项目侧 checker 自相矛盾） |
| 维护性资源 | `.collab/resources/framework/tools/**`、`project/examples/**`、`project/*.schema.json`、`project/CONFIG.md`、`project/TESTING.md` | ✅（schema 变更须走兼容判据 3.3） |
| 协议正文 | `.collab/resources/framework/protocol/**`、`.collab/protocol/releases/**` | ❌ 仅由"显式采用新协议版本"动作处理 |
| 托管脚本 | `.collab/scripts/*` | ✅（现状即如此） |
| 安装记录 | `.collab/installation.json` | ✅（现状即如此） |
| 账本/产物/业务文件 | `.collab/ledger/**`、`.collab/artifacts/**`、项目其它路径 | ❌ 永不 |

白名单写成常量表（代码内），plan 生成只对表内且哈希不同的行出 change。

### 3.2 升级流程

1. `inspect`：只读，输出 scope（按白名单分组）、逐文件 before/after 哈希、协议正文差异**单列提示**（不自动应用）；
2. `apply`：沿用现有事务语义——逐件写入 `before/` → 校验暂存哈希 → rename → 写 transaction；本地改动冲突抛 `LOCAL_CONFLICT`，不覆盖；
3. `verify`：升级后自动跑三项（见 3.3）；
4. `rollback`：按 transaction 复原，含 runtime 与安装记录；
5. 中断恢复：沿用 `resume`，不把半成品当 checkpoint。

### 3.3 兼容判据（机械可核）

| 判据 | 方法 | 失败处置 |
|---|---|---|
| 旧账本可读 | 用新 runtime 对项目现势账本跑只读 `state` 与 `brief`，exit 0 且卡数/回单数不变 | 中止升级，保留现场 |
| 读语义不变 | 新旧 runtime 对同一账本输出关键字段（卡数、by_status、unread 数）逐字段相等 | 中止升级 |
| 数据只增不改 | 升级过程中不写账本；升级后账本文件哈希不变（与 before 逐字节比） | 视为致命缺陷 |
| 检查器自洽 | `check-project`（新脚本＋新 payload 哈希）PASS_SCOPED | 中止升级并回滚 |
| 可回滚 | 对同一 transaction 执行 rollback，逐文件哈希回到 before | 标记版本不可发布 |

### 3.4 版本与快照

- `installation.json` 的 `plugin_version` 记录采用版本（现状已有）；审计/回单/REVIEW 记录中写"绑定版本"；
- 旧版本快照永久保留：`distribution/collab-workflow-<ver>/` 与 GitHub release 资产不删除；
- 历史锚（file:line、SHA）只在对应版本快照上复跑；复跑命令写进审计模板。

## 4. 实施改动点（清单）

1. `scripts/upgrade.mjs`：新增白名单常量；`inspect` 的 plan 生成改为"白名单内且哈希不同"；协议正文差异只报告；
2. `scripts/build-package.mjs`：托管清单已逐件重算（0.3.2 已改），无需再改；
3. `scripts/check-project.mjs`：`installation.plugin_version` 允许列表随版本扩展（0.3.2 已加机制）；
4. `scripts/check-package.mjs`：增加"白名单外文件不得出现在 change 集合"的静态断言；
5. `tests/`：新增 `payload-upgrade.test.mjs`——旧账本读测试、账本哈希不变、回滚复原、协议正文不被替换、LOCAL_CONFLICT 拒绝；
6. 文档：README/MAINTENANCE/RELEASE 说明"payload 可升级范围"与"协议正文需显式采用"。

## 5. 不做什么

- 不迁移/重写账本，不补历史字段；
- 不自动替换协议正文，不改变项目的采用版本；
- 不删除旧快照，不覆盖本地改动；
- 不因升级而重跑历史审计（历史审计按版本快照复跑）。

## 6. 已裁定（2026-11-13 用户拍板）

1. **白名单首版范围**：只 `runtime/**` ＋ `.collab/scripts/*`；schema/CONFIG/协议正文/示例均不进自动替换（维护性资源留观察，将来要扩再加一行路径并补测试）。
2. **跨版本**：强制逐版；每条相邻版本组合单独定义与验证，不允许跳版直达。
3. **发版载体**：随 **0.3.3** 发布（属机制修正，不是协议升级；0.3.2 已发布包不受影响）。

实施顺序（待执行）：upgrade.mjs 白名单与 plan 生成 → 兼容判据自动化 → 新增 `tests/payload-upgrade.test.mjs` → check-package 静态断言 → 版本 0.3.3＋`compat/0.3.2.json`＋发行说明；**发布前须在沙盒跑完整升级/回滚/旧账本读三组，且由用户终端推送**。

实施记录（2026-11-13）：白名单已含 runtime＋scripts＋`payload.lock.json`＋installation；`compat/` 改动态加载并补 0.3.1／0.3.2（含 installation）；`inspect` 增加 `STEP_REQUIRED` 逐版与 `protocol_changes`；`build-package` 增加 `PAYLOAD_LOCK_STALE` 守卫（改 payload 后必须同步 payload.lock 再构建）；测试用模拟 0.3.4 包验证载荷替换与回滚。**发布未执行**。
