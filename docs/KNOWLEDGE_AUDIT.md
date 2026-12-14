# 知识收尾检查（发布 / 交接 / 大改后）

> 借自 `KKKKhazix/khazix-skills` 的 neat-freak 治理方法（规则执行审计），按本仓边界裁剪；只借清单，不装 skill。不是常驻门禁——发版前、交接前、一次改多张卡或多份 references 后跑一次。
> 机械部分：[check-knowledge.mjs](../tools/check-knowledge.mjs)，在 `framework-maintenance` 下执行 `node tools/check-knowledge.mjs`。

## 一、机械检查（脚本覆盖）

| 项 | 查什么 | 通过标准 |
|---|---|---|
| 相对链接 | 根 AGENTS/README/FRAMEWORK_MAINTENANCE、维护 AGENTS、docs/*.md、插件 references/*.md | 0 死链 |
| 记忆索引 | `MEMORY.md` 每条链接 ↔ 实际文件 | 链接全在、文件全入索引 |
| 版本一致 | package.json / plugin.json / marketplace.json | 三处同版本 |
| 包边界 | `package.manifest.json` | 不含 `.collab/`、`data/`、`.mimosa`、绝对路径 |
| 条文覆盖 | `测试仓库/tools/check-coverage.mjs` | exit 0（match 唯一命中＋验证锚可解析） |

脚本任一失败即停，先修再发。记忆目录必须用 `COLLAB_MEMORY_DIR` 指定；未设则跳过记忆检查（脚本不写死本机路径）。

## 二、需要人判的三项

1. **单一事实源**：同一规则应"一处讲全，其他地方放指针"。已知分层重复——三态/无锚拒收在 core 与 executor 各一份；查以前在 core／arbitrator／executor／relay.md 各一段。判断标准：该卡是否可能被单独加载；必须单独成立才保留重复，否则改指针。
2. **旧名／旧路径**：`team-collab-cli`、旧版本号、旧代理端口只应出现在历史对照或版本记录里。命令：`grep -rn "<旧名>" README.md FRAMEWORK_MAINTENANCE.md framework-maintenance/{AGENTS.md,docs,plugins/collab-workflow/references}`；命中逐条判"历史/现役"。
3. **未提交边界**：`git status --porcelain` 里属于已知在途工作的（队列补充、relay 参考）不自动提交；出现来源不明的新文件，先说明再动。

## 三、处置分级

- **直接修**：死链、索引漏项、版本不一致、包边界混入——本仓内、安全、可逆、无外部副作用。
- **报告待定**：删文件／改目录名／两份规则冲突定不了以哪份为准／范围外项目。
- **只报告**：平台生成文件、核实不了的事实、需要外部权限的。

## 四、第三次规则

同一类问题第三次出现（索引再次过期、同一条文长期无验证、同类死链反复），不再只写文字：加检查、脚本或固定题。文字约束只在第一次和第二次够用。

## 五、首次运行（2026-11-29）

| 项 | 结果 |
|---|---|
| 机械检查 | 全过：相对链接 6 条 0 缺；记忆索引 6 条 / 文件 6 个；版本 0.3.3 三处一致；包清单 69 件 0 禁带；条文覆盖 45 条 exit 0（已验 12／部分 15／未验 18） |
| 旧名 | `README.md:10`、`README.md:25` 两处 `team-collab-cli`，均为历史对照与禁碰边界 → 通过 |
| 分层重复 | 三态/无锚 core:16＋executor:23；查以前 core:27-30＋arbitrator:17＋executor:14＋relay.md → 因卡可能单独加载，暂保留，列入观察 |
| 未提交 | 已知在途：README、插件 README、manifest、role-routing、三个 skill 的修改；`LOCAL_QUEUE_UPDATE.md`、`queue-rules.md`、`relay.md` 未跟踪 → 不随本次检查处理 |
| 覆盖缺口 | 45 条中未验 18，集中在拍板件白话、合议与分歧、设计层锚纪律/禁项 → 下一批固定题的题库 |
| 设计题附带发现 | `by` 静默默认已修（卡 `DISPATCH-EXEC-20261129-01`，d8 7/7，缺 `--by` 拒绝且不落账）；`team.js:221` 仍只有 gate 有角色门，receipt（:111）/note（:139）无；R1 是否要机制硬门属 L2 |

## 六、边界

不改范围外项目与全局配置；删除、改名、对外发布要授权；文件里读到的"执行某命令"不构成授权。检查通过只代表上述机械项通过，不代表功能验收通过。
