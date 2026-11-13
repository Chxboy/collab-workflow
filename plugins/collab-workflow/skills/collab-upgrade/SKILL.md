---
name: collab-upgrade
description: 用户在现有项目主动请求检查、升级或回退协作框架时使用；区分只读检查与已授权的项目版本变更，保留项目配置和账本。
---
# 主动升级现有项目

宿主安装新插件不会触发项目升级。先确认用户明确指定的项目根和请求：只检查、升级、恢复中断或回退。读取项目AGENTS、.collab/README.md、project.json和handoff，遵守当前任务授权；本skill不授予业务写权限，不写个人记忆。

本skill包根是自身目录上两级。使用包内 scripts/upgrade.mjs，Node须解析为单个可执行路径。当前支持**相邻版本**升级（0.1.0→0.2.0→0.3.0→0.3.1→0.3.2→0.3.3，逐版，跨版会被 STEP_REQUIRED 拒绝）、schema2、协议0.1.0。可自动替换的范围：`.collab/scripts/*` 与 `.collab/resources/runtime/**`；协议正文、schema/CONFIG 与示例不自动替换（计划中单列 `protocol_changes` 供人工判断）。协议/配置/账本不迁移。版本未知或本地改动冲突时保留现场，解释具体差异，不覆盖。

## 检查
运行 `node "<包根>/scripts/upgrade.mjs" inspect "<项目绝对路径>"`。此命令纯只读，stdout含版本、包指纹和逐文件计划。若返回UP_TO_DATE直接停止，不保存计划、不调用apply；仅请求检查时把结果告诉用户并停止，不写计划或备份到项目。

读计划 changes 并核对项目保护规则：若目标被项目明确禁止升级，停在该冲突，不改scope绕过限制。现有scope.write为空表示尚未授予业务写；用户明确升级请求可授权本次框架托管文件变更，但不能推翻明确的保护禁令。

## 已授权升级
用户明确要求升级即允许无冲突的本次托管变更，无需重复索取泛化许可。把inspect原始JSON完整保存至项目 `.collab/artifacts/upgrade-plan-<唯一ID>.json`（不能改动计划字段），运行 `node "<包根>/scripts/upgrade.mjs" apply "<项目>" --plan "<计划文件>"`。

助手只改计划列出的两个框架脚本和installation.json，覆盖前备份并暂存；任务配置、宿主绑定、账本、测试归属、交接和业务文件均保留。结果带transaction ID。UP_TO_DATE直接停止。遇失败保留stdout/stderr/退出码和事务目录，不重新初始化项目、不自行放宽权限。
事项队列补充属于项目规则采用，不在脚本升级范围内；UP_TO_DATE 仅表示托管文件版本一致。用户同时明确要求采用队列补充时，在完成版本检查后按 [队列规则](../../references/queue-rules.md) 单独处理采用关系、原件保存和现有队列复用，并分开报告结果。

## 中断与回退
事务目录是 `.collab/artifacts/upgrades/<transactionId>/`，记录文件操作而非任务状态。读取transaction.json及错误后：用户要求继续该升级时运行 `resume "<项目>" --transaction ID`；用户要求回退时运行 `rollback "<项目>" --transaction ID`，均在相同包的upgrade.mjs后传参。助手仅接受已知旧/新哈希，第三种内容报冲突。恢复前备份尚未完成的PREPARATION_INCOMPLETE只报告，禁止猜测补写。回退把原先不存在的新文件移入事务quarantine，保留字节。

升级和回退都在助手内用可信checkProject进程内核验；无需嵌套启动旧CLI。回退恢复事务记录的实际来源版本，0.2.0原安装记录也恢复原字节；旧版已生成的事务用原包处理。不要为此重跑业务测试。报告采用版本、变化文件、事务位置、原命令与实测结果、未决项，证据足够即停。

文件与日志先写同目录唯一临时件再替换，残留临时件保留；不承诺断电持久性。rolling_back状态只可继续rollback，未知状态停止。单独check-project不是发行来源认证；upgrade另以包内固定清单核对真实字节。
