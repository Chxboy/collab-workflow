---
name: collab-onboard
description: 用户要求在项目接入或续接协作框架时，由宿主模型读取项目、创建或核对 .collab 配置与目录。插件setup可调用；不在普通问答或只读审查中安装。
---
# 模型驱动项目接入
本skill的包根为本文件上两级目录。使用宿主上下文确定插件真实路径与用户项目根，链接安装时解析真实包路径。所有项目判断由你读取后作出；没有自动安装器。

## 读取并决定
接入或续接前读 [项目角色路由](../../references/role-routing.md)，先核定配置与规则采用关系，再进入对应步骤。
1. 用户调用接入/setup即授权本次无冲突初始化；先读项目AGENTS、CLAUDE、README，并查看宿主能力与skill目录摘要。仅对当前任务需要且适用关系已核定的skill按需读取，不扫描目录或默认加载个人角色规范。确认根目录与宿主DSH/Codex/ZCode。现有指令冲突由你结合用户最新授权和旧宿主适用范围判断，能确定则直接推进，未决再问。
2. 已有有效.collab/project.json时，按路由读取其protocol.path、authority_docs、hosts及handoff，运行只读check，续用既有版本。未知/残缺/schema1或拟覆盖内容停在具体差异，不用包默认规则重建。已有根AGENTS优先保留；需要发现入口时只在读清兼容后追加短指针，先保存原字节；不能判定兼容才询问。
3. 无有效实例且已获无冲突的新接入授权时，读包内 ../../resources/framework/protocol/CORE.md、ROLES.md，以及 ../../resources/framework/project/CONFIG.md、TESTING.md 和三个schema，再按下表初始化。仅有testing不算实例；残缺或未知配置先按步骤2交回。保留用户可选复验和单一账本。

## 用原生文件工具建立实例

## 接入前置（Windows／白名单仓）

- 项目根必须传**绝对路径**；Git Bash 下用 `pwd -W`，不要传 `.`（checker 的 `safe()` 只接受绝对路径）。
- 若项目 `core.autocrlf=true`，先写 `.gitattributes` 四行，避免重克隆后 payload 行尾变化导致 SHA 失败：
  ```
  .collab/resources/** -text
  .collab/protocol/releases/** -text
  .collab/payload.lock.json -text
  .collab/installation.json -text
  ```
- `.gitignore` 首行 `*` 的白名单仓，必须显式放行 `.collab/**`；否则接入后无 diff／无历史／无回退面。

项目内只创建下表内容，使用宿主Write/Edit/文件复制能力，不修改业务源文件。复制是固定payload的逐字节副本，不是第二编辑权威。复制前核对包清单；原文件存在且一致可复用，不一致停下。

| 包内来源 | 项目内目的地 |
|---|---|
| resources/ 整目录（固定协议/schema/模板/config辅助和CLI） | .collab/resources/，逐字节 |
| payload.lock.json | .collab/payload.lock.json |
| installation.template.json | .collab/installation.json，逐字节复制，不手填哈希 |
| scripts/check-project.mjs、scripts/ledger-read.mjs | .collab/scripts/ 同名文件 |
| resources/framework/protocol/ 的4件 | .collab/protocol/releases/0.1.0/，逐字节 |
| resources/framework/project/examples/host-policy.json | .collab/hosts/policy.json，作为初值后按授权配置 |
| resources/framework/project/examples/host-local.json | .collab/hosts/local.json，host_id改为当前宿主，其他未知保持null/unknown，端点无授权 |

以 resources/framework/project/examples/code-project.json 或 document-project.json 为结构参考创建 .collab/project.json，严格遵守schema2。你需据项目事实修改以下字段，不能照抄示例的业务假设：
- project_id和ledger.workspace选择稳定非空ASCII标识（字母数字下划线连字符，禁_default）；ledger.path固定.collab/ledger。
- kind按内容选code/document；authority_docs引用实际存在文件，保留原名。读标题/相关正文判断依据，不能按文件名推断版本。缺权威时创建.collab/PROJECT_CONTEXT.md记录已观察事实与待定项，作为暂时依据，不虚构业务设计。
- scope.read默认['.']，scope.write默认[]，protected列实际保护区和.collab/protocol/releases。初始化授权只覆盖本次协作目录，不授予后续业务写权限。
- review.mode默认off；需要时按用户配置heavy/stage/heavy-and-stage。
- acceptance.criteria写当前可判断条件；commands只填已发现且适用于本任务的命令，无scripts/未知验证入口则[]，不发明node --test。工具id在host-local.tools中声明，未知executable为null。
- protocol.version/path沿用模板；manifest_sha256取实际发布manifest字节SHA256或经包核验的示例值，不手造哈希。
- hosts.allowed按用户范围采用三宿主，policy/local使用schema固定相对路径。本地工具绝对路径、机器/session/binding和能力证据只写local；未确认保留unknown，机器身份不授予外发。

建立唯一账本 .collab/ledger/<workspace>/ 六件初值（已有账本禁止重置）：
cards.json={"cards":{}}；receipts.json={"receipts":[],"next_seq":1}；members.json={"members":{}}；notes.json={"notes":[]}；proposals.json={"proposals":{},"next_seq":1}；workers.json={"workers":{}}。
建立.collab/artifacts/、.collab/testing/runs/。创建testing/owner.json：{"schema_version":1,"project_id":"与配置相同","owner_id":"生成UUID","testing_root":".collab/testing","created_at":"实际UTC ISO时间"}。不要创建假测试run或假业务任务。
建立.collab/README.md：读取project.json → protocol发布件 → hosts配置 → ledger → handoff；列出下述检查命令。**README 中的检查命令必须写绝对路径示例（Git Bash 用 `pwd -W`），不得写 `.`；`ledger-read` 同。** 建立.collab/handoff.md记录初始化事实、未确认能力、未运行业务验证及下一步；账本仍是状态权威。
新项目无冲突初始化还需读 [事项队列补充](../../references/queue-rules.md)：先找已有队列并复用；无入口才按 [空表模板](../../templates/queue.md) 创建 `.collab/queue.md`。把补充原字节复制为 `.collab/QUEUE_RULES.md` 并追加到 authority_docs，按补充要求在 README 登记版本、来源指纹、队列路径和维护责任；该步骤扩展上表允许创建的项目文件，不修改固定 payload。保持空表和空账本，不派示例任务。已有实例续接保留原采用关系，仅在用户授权采用本补充后另行接入，脚本升级不自动添加。
缺根AGENTS时创建短指针：本项目三宿主协作任务先读.collab/README.md；其他宿主旧分支不被自动启用。已有规则按前述兼容判断处理，不复制协议正文。

## 检查与交付
运行 node "<PROJECT>/.collab/scripts/check-project.mjs" "<PROJECT>" --initial；该工具只读，核配置/引用/指纹/目录/空账本。续接去掉--initial。再用 node "<PROJECT>/.collab/scripts/ledger-read.mjs" "<PROJECT>" state 查询空账本；该助手显式绑定两个环境变量，冲突拒绝，只开放state/brief。
`PASS_SCOPED` 只表示结构/托管件就绪；同时看 `structure`、`runtime_verified`、`ledger_bound`。env 未设时 `ledgerBinding` 会给 warning，`PASS_SCOPED` 不等于“实际已绑定账本”。协议 manifest 可能标 `candidate`；采用关系与项目附加条款以项目 README/handoff/authority_docs 登记，不以插件自标为生效依据。
退出码、实测值、创建文件行锚与缺项如实回报。没有业务任务时停在“项目协作已就绪”，不派假卡、不跑业务测试、不声称三宿主已实联。
采用队列补充时另按其“采用后核对”检查实际路径、空表或既有队列保留、来源指纹和引用；check-project 的 PASS 不包含队列语义验证。交付中注明采用的补充版本及队列入口。
复制resources时按payload.lock.files逐文件复制并核对SHA256，不使用通配树推断目录层级。Windows运行Node时选择Get-Command返回的单个Application路径；多个Source不能拼接作为执行命令。已有实例保持原采用版本；用户主动要求检查/升级时调用collab-upgrade，不因插件新版本而自动改项目。任何接入操作均不维护个人或宿主持久记忆。
复验、并行和完成核验按任务配置触发；可按需加载collab-completion-check、collab-parallel-work、collab-context-handoff。本包不提供新写账本包装器；重卡使用固定CLI需先按协议核授权、环境和项目保留策略，旧临时锁释放行为另行说明，不能宣称已具有schema2权限强制或复验gate锁。
