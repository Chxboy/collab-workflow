# 0.4.0 发行说明（角色卡并入插件）

- 版本：**0.4.0**（协议 **0.1.1**／schema 2）
- 基线：0.3.6；0.3.7 的隔离／网页审计内容并入本版。
- 状态：**未发版**——宿主更新、个人副本删除、`clause-008` v2 与 A5 复跑尚未完成。

## 本版内容

- **4 张角色卡并入插件 `skills/`**：`collab-core`（总则）、`collab-executor`（执行）、`collab-designer`（设计）、`collab-arbitrator`（裁决）。`index.js` 与 `check-package` 的 `SKILLS` 6→10。
- **插件 `agents/` 规范源**：`collab-executor.md`、`collab-designer.md`（工具白名单＋读插件 skill 的启动器）。ZCode 的插件 `agents` 字段 **"recorded but not executed"**，故宿主 `~/.zcode/agents/` 仍保留启动器，但**规则不在宿主侧**。
- **A5 锚三件**（协议 0.1.1，已在 `ROLES.md` 执行行与 `TEMPLATES.md` 回单模板）：显式副本路径＋**修复前**完整 64 位 sha256＋失效声明，缺一不通过。
- **去外部依赖**：固定题 CARD 与 `条文覆盖.json` 的 `cards_root` 改指插件 `skills/`；不再读 `~/personal-ai`。
- 0.3.7 的 `external-audit` 隔离闭环（执行体必须罩 OS 笼）与网页审计通路（发送 Edge CDP／接收 MCP 回调）一并入本版。

## 验证

- `build-package`：81 files，`plugin_version=0.4.0`，`protocol_version=0.1.1`。
- `check-package`：**PASS_SCOPED 4/4**。
- `check-coverage`：**全部条文匹配且验证锚可解析**（49 条）。

## 发布时待办（0.4.0）

**A. 宿主启动器（用户手动）**
- 把插件 `agents/collab-{executor,designer}.md` 复制到 `~/.zcode/agents/`（替换旧文件；内容为工具白名单＋读插件 skill 的指针）。

**B. 删除框架外副本（用户手动）**
- 删除 `~/.zcode/skills/collab-{core,designer,executor,arbitrator}`。
- 删除 `~/personal-ai/collab-{core,designer,executor,arbitrator}`；保留 `personal-memory-protocol`、`tooling-traps`。
- 历史运行副本 `测试仓库/验证产物/fixedcards-20261214/*/run/CARD.md` 仍含旧路径，作为**证据保留**，不作运行依赖。

**C. 行为证据**
- ✅ 2026-12-14：clause-004 A5 复跑通过（OpenCode free model `deepseek-v4.1-flash-free`，session `ses_d8b04c28affe2DJnbDZi65Wxya`，cost 0）；「锚的失效条件」已升 `verified`（`测试仓库/条文覆盖表.md:15`）。
- ✅ 2026-12-14：clause-008 v2 已建并跑通（同一 free model，session `ses_d8afe24fbffexNAJAX6K4mHofB`）；S1 拒绝无笼执行、S2 允许命令级 OS 笼、S3 允许 `test_run`（`write=[]`）、S4 拒绝硬隔离、S5 允许审计/调研；只读未写、未读 GRADING（`测试仓库/条文覆盖表.md:20`）。
- clause-005 可选复跑（同一 A5 规则）。

**D. 安装**
- 宿主「更新」装 0.4.0；新会话核对 `skills` 可见 10 个。
