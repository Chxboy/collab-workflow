# 协作框架技能插件 0.4.1

本版把**四张角色卡并入插件**（`collab-core` / `collab-designer` / `collab-executor` / `collab-arbitrator`），插件现带 **10 个技能 + 2 个 agents + 1 个 command**；协议升到 **0.1.1**（新增 A5「锚带时效」：显式副本路径＋修复前完整 64 位 sha256＋失效声明）。接入、委托设计与交接时按 [项目角色路由](references/role-routing.md) 选择项目实际采用的规则。

入口：启用插件后说“在当前项目初始化协作框架”，或调用 collab-onboard。宿主模型读取项目，再用原生文件工具建立 .collab；插件加载本身不会写项目。

0.4.1 相对 0.3.6 的变化（协议 0.1.0→0.1.1、配置 schema 仍为 2）：
- **角色卡并入**：`collab-core`（总则）、`collab-executor`（执行）、`collab-designer`（设计）、`collab-arbitrator`（裁决）从个人 skill 迁入插件 `skills/`；个人副本废弃，宿主 `~/.zcode/agents` 只保留启动器。
- **agents / commands**：插件 `agents/` 提供 `collab-executor`、`collab-designer` 两个子代理规范源；`commands/collab-init`。
- **A5 锚带时效**：执行回单锚三件齐全（显式副本路径＋修复前完整 64 位 sha256＋失效声明），缺一不通过。
- **0.3.6 升级链**：新增 `compat/0.3.6.json` 与 `tests/fixtures/0.3.6`；支持 0.3.6→0.4.x 相邻升级。
- **check-project**：版本白名单加入 0.4.0/0.4.1，协议接受 0.1.0/0.1.1。
- **外厂 CLI 审计边界**：0.4.x 起「执行体必须罩 OS 笼且重测通过」；隔离单位＝命令执行（脑外、手内）。

0.3.6 相对 0.3.5 的变化（协议 0.1.0、配置 schema 2）：
- **README 命令示例**：`collab-onboard` 明确 `.collab/README.md` 的检查命令必须写绝对路径示例（Git Bash 用 `pwd -W`），不得写 `.`；`ledger-read` 同。
- **升级链**：新增 `compat/0.3.5.json`；支持 0.3.5→0.3.6 相邻升级。

0.3.5 相对 0.3.4 的变化（协议仍为 0.1.0、配置 schema 仍为 2）：
- **接入前置补齐**：项目根必须绝对路径（Git Bash 用 `pwd -W`）；`core.autocrlf=true` 时写 `.gitattributes -text` 四行；白名单仓显式放行 `.collab/**`。
- **ledgerBinding 告警**：env 未设时给出 warning，不再让 `PASS_SCOPED` 与“实际未绑定”并存。
- **checker 输出分列**：新增 `structure`、`runtime_verified`、`ledger_bound`；`PASS_SCOPED` 只表示结构/托管件就绪。
- **采用关系说明**：协议 manifest 可能标 `candidate`；采用关系与项目附加条款以 README/handoff/authority_docs 登记。
- **升级链**：新增 `compat/0.3.4.json`；支持 0.3.4→0.3.5 相邻升级，0.3.3 及更早返回 `STEP_REQUIRED`。

0.3.4 相对 0.3.3 的变化（协议仍为 0.1.0、配置 schema 仍为 2）：
- **裁决口回单 `by` 必填**：`TEAM_ROLE=ARBITRATOR` 代填回单必须显式 `--by`；缺失即拒绝且不落账，执行位自交缺省仍 `by=from`。
- **notes 容量保护 decision 类**：超 500 时先丢最旧非 decision；decision 自身超 500 时保留最新 500；未超限写入逐字节不变。
- **外厂 CLI 审计边界**：agy、doubao、Codex 等只作独立审计/调研，不做执行/设计权威；审计单元冻结对象、只读、clean-room 关记忆底座、带锚报告。见 [外厂 CLI 审计边界](references/external-audit.md)。
- **事项队列补充与 relay 参考随版**：`references/queue-rules.md`、`templates/queue.md`、`references/relay.md`；采用关系仍由项目登记，升级脚本不自动启用。
- **升级链**：新增 `compat/0.3.3.json`；支持 0.3.3→0.3.4 相邻升级，0.3.2 及更早返回 `STEP_REQUIRED`。

0.3.3 相对 0.3.2 的变化（协议仍为 0.1.0、配置 schema 仍为 2）：
- **载荷升级通道**：升级可替换 `.collab/resources/runtime/**`（与既有的两份托管脚本），协议正文（`framework/protocol/**`、`protocol/releases/**`）、schema/CONFIG 与示例**不自动替换**；计划中另列 `protocol_changes` 供人工判断。设计见 `docs/DESIGN_PAYLOAD_UPGRADE.md`。
- **逐版升级**：只允许相邻版本升级；跨版会以 `STEP_REQUIRED` 拒绝并给出应先到达的版本。
- 新增 `references/mainline.md`（协议补充 2：主线位置约定）。

0.3.2 相对 0.3.1 的变化（协议仍为 0.1.0、配置 schema 仍为 2、22 件 resources 与运行时字节保持不变）：
- 账本绑定检查：check-project 新增导出 ledgerBinding 与返回字段 ledger_binding——环境变量与 project.json 声明不一致即报错，并提示游离的 _default 账本（防第二账本）。这是 .collab/scripts 可升级面，旧项目升级即生效。
- 新增 references/filled-heavy-card.md：一张重卡 dispatch→receipt→verify→gate 的填好样例，含一次 HOLD 返修全过程与常见错法对照。属包级文档，不进入项目 payload。

0.3.1 及更早含接入、主动升级、设计与三份协作方法，共六个 skill，22 件 resources。插件加载不写项目，没有后台派工。

首次接入、已有项目续接的精确步骤都在 skills/collab-onboard/SKILL.md。设计方案、结构取舍或缺口评估按需用 [collab-design](skills/collab-design/SKILL.md)，方法按任务需要加载，不要求全部常驻。
兼容范围见 HOSTS.md，来源与取舍见 SKILL_SELECTION.md、THIRD_PARTY_NOTICES.md、ADAPTATIONS.md。
本插件不声称运行时强制scope或可选复验gate；工具能力与本任务授权须由模型核对。
自有内容采用 [0BSD](LICENSE)，Copyright © 2026 Chxboy；第三方内容按 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 保留各自 MIT 许可。公开发行包含此许可；旧版快照保留原样。
包检查：node scripts/check-package.mjs；项目检查：node scripts/check-project.mjs ABSOLUTE_PROJECT_ROOT --initial。
固定payload在resources/，源码来源在payload.lock.json；包完整性在package.manifest.json。上游未改原件位于third_party，文件名SOURCE.md避免额外skill发现。

已有项目升级请主动调用 collab-upgrade。先执行 `node scripts/upgrade.mjs inspect ABSOLUTE_PROJECT_ROOT`，只读输出绑定项目与包指纹的计划。用户明确升级请求即允许无冲突地保存计划并 apply；仅检查请求停在输出，新增授权冲突才询问。**只支持相邻版本逐版升级**（0.1.0→0.2.0→0.3.0→0.3.1→0.3.2→0.3.3→0.3.4→0.3.5→0.3.6），跨版返回 `STEP_REQUIRED` 并提示应先到达的版本。可自动替换：两份托管脚本、`.collab/resources/runtime/**`、`.collab/payload.lock.json` 与 `installation.json`；协议正文、schema/CONFIG 与示例不自动替换（计划里单列 `protocol_changes`）。配置、账本、项目业务文件保留。恢复用 `resume PROJECT --transaction ID`，回退用 `rollback PROJECT --transaction ID`，恢复到实际来源版本；备份与隔离件保留在项目 `.collab/artifacts/upgrades/`。旧事务由原包处理。升级会调用包内可信检查器，不启动孙子进程；旧 ledger-read.mjs 的 DSH 限权行为沿袭。

新接入由宿主模型复制 installation.template.json 到 .collab/installation.json。该记录和项目实际文件一起核验；同版仍检查托管字节。构建命令 `node scripts/build-package.mjs` 只重建本包元数据，无需历史测试目录。三宿主原生加载与真实项目接入未在本版复验，0.1.0 历史范围见 HOSTS.md。
